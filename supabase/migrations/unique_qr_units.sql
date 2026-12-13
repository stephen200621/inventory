-- ============================================================================
-- Migration: Strict Single-Use Serialized QR / Barcode Units
-- ============================================================================

-- 1. Create inventory_units table (one unique code per physical unit)
CREATE TABLE IF NOT EXISTS public.inventory_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  unit_code TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_stock' CHECK (status IN ('in_stock', 'stocked_out')),
  stocked_in_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  stocked_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  stocked_out_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  stocked_out_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_inventory_units_product_id ON public.inventory_units(product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_units_unit_code ON public.inventory_units(unit_code);
CREATE INDEX IF NOT EXISTS idx_inventory_units_status ON public.inventory_units(status);

-- 2. Add unit_code column to inventory_transactions
ALTER TABLE public.inventory_transactions
  ADD COLUMN IF NOT EXISTS unit_code TEXT;

CREATE INDEX IF NOT EXISTS idx_inv_tx_unit_code ON public.inventory_transactions(unit_code);

-- 3. Allow QRCODE format in barcode_logs alongside CODE128 and EAN13
ALTER TABLE public.barcode_logs
  DROP CONSTRAINT IF EXISTS barcode_logs_barcode_format_check;

ALTER TABLE public.barcode_logs
  ADD CONSTRAINT barcode_logs_barcode_format_check
  CHECK (barcode_format IN ('QRCODE', 'CODE128', 'EAN13'));

-- 4. Enable RLS on inventory_units (read-only via REST; mutations via atomic RPCs)
ALTER TABLE public.inventory_units ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view inventory units" ON public.inventory_units;
CREATE POLICY "Authenticated users can view inventory units"
  ON public.inventory_units FOR SELECT
  TO authenticated
  USING (true);

-- 5. Atomic RPC: Single-Use Stock-In
CREATE OR REPLACE FUNCTION public.scan_unit_stock_in(
  p_unit_code TEXT,
  p_product_id UUID,
  p_note TEXT DEFAULT ''
)
RETURNS TABLE (
  product_id UUID,
  product_name TEXT,
  unit_code TEXT,
  new_stock INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_is_active BOOLEAN;
  v_code TEXT;
  v_existing public.inventory_units%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_new_stock INTEGER;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required';
  END IF;

  SELECT is_active INTO v_is_active
  FROM public.profiles
  WHERE id = v_user_id;

  IF v_is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Unauthorized or inactive account';
  END IF;

  v_code := TRIM(COALESCE(p_unit_code, ''));
  IF v_code = '' THEN
    RAISE EXCEPTION 'Unit code is required';
  END IF;

  IF p_product_id IS NULL THEN
    RAISE EXCEPTION 'Product selection is required for Stock-In';
  END IF;

  -- Check if this exact unit code was EVER used (in_stock or stocked_out)
  SELECT * INTO v_existing
  FROM public.inventory_units iu
  WHERE iu.unit_code = v_code
  FOR UPDATE;

  IF FOUND THEN
    RAISE EXCEPTION 'DUPLICATE_STOCK_IN: Code % was already used on % and cannot be scanned again.',
      v_existing.unit_code,
      to_char(v_existing.stocked_in_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS UTC');
  END IF;

  -- Lock parent product row
  SELECT * INTO v_product
  FROM public.products p
  WHERE p.id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found for Stock-In';
  END IF;

  v_new_stock := v_product.stock_quantity + 1;

  INSERT INTO public.inventory_units (
    product_id,
    unit_code,
    status,
    stocked_in_by,
    stocked_in_at
  )
  VALUES (
    v_product.id,
    v_code,
    'in_stock',
    v_user_id,
    now()
  );

  UPDATE public.products
  SET stock_quantity = v_new_stock,
      updated_at = now()
  WHERE id = v_product.id;

  INSERT INTO public.inventory_transactions (
    product_id,
    user_id,
    change_amount,
    type,
    unit_code,
    note
  )
  VALUES (
    v_product.id,
    v_user_id,
    1,
    'stock_in',
    v_code,
    COALESCE(p_note, '')
  );

  RETURN QUERY SELECT v_product.id, v_product.name, v_code, v_new_stock;
END;
$$;

-- 6. Atomic RPC: Single-Use Stock-Out
CREATE OR REPLACE FUNCTION public.scan_unit_stock_out(
  p_unit_code TEXT,
  p_note TEXT DEFAULT ''
)
RETURNS TABLE (
  product_id UUID,
  product_name TEXT,
  unit_code TEXT,
  new_stock INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_is_active BOOLEAN;
  v_code TEXT;
  v_unit public.inventory_units%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_new_stock INTEGER;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required';
  END IF;

  SELECT is_active INTO v_is_active
  FROM public.profiles
  WHERE id = v_user_id;

  IF v_is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Unauthorized or inactive account';
  END IF;

  v_code := TRIM(COALESCE(p_unit_code, ''));
  IF v_code = '' THEN
    RAISE EXCEPTION 'Unit code is required';
  END IF;

  -- Lock the unit row
  SELECT * INTO v_unit
  FROM public.inventory_units iu
  WHERE iu.unit_code = v_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNIT_NOT_FOUND: Code % is not registered in inventory.', v_code;
  END IF;

  IF v_unit.status = 'stocked_out' THEN
    RAISE EXCEPTION 'DUPLICATE_STOCK_OUT: Code % was already stocked out on % and cannot be scanned out again.',
      v_unit.unit_code,
      to_char(COALESCE(v_unit.stocked_out_at, now()) AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS UTC');
  END IF;

  UPDATE public.inventory_units
  SET status = 'stocked_out',
      stocked_out_by = v_user_id,
      stocked_out_at = now()
  WHERE id = v_unit.id;

  -- Lock parent product row
  SELECT * INTO v_product
  FROM public.products p
  WHERE p.id = v_unit.product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent product not found for code: %', v_code;
  END IF;

  v_new_stock := GREATEST(0, v_product.stock_quantity - 1);

  UPDATE public.products
  SET stock_quantity = v_new_stock,
      updated_at = now()
  WHERE id = v_product.id;

  INSERT INTO public.inventory_transactions (
    product_id,
    user_id,
    change_amount,
    type,
    unit_code,
    note
  )
  VALUES (
    v_product.id,
    v_user_id,
    -1,
    'stock_out',
    v_unit.unit_code,
    COALESCE(p_note, '')
  );

  RETURN QUERY SELECT v_product.id, v_product.name, v_unit.unit_code, v_new_stock;
END;
$$;

-- 7. Grants
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON public.inventory_units TO service_role;
GRANT SELECT ON public.inventory_units TO authenticated;

REVOKE ALL ON FUNCTION public.scan_unit_stock_in(TEXT, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.scan_unit_stock_in(TEXT, UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.scan_unit_stock_out(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.scan_unit_stock_out(TEXT, TEXT) TO authenticated, service_role;
