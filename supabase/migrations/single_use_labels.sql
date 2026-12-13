-- ============================================================================
-- Migration: Single-Use Label Lifecycle ('generated' -> 'in_stock' -> 'stocked_out')
-- ============================================================================

-- 1. Create or upgrade public.inventory_units
CREATE TABLE IF NOT EXISTS public.inventory_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  unit_code TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'generated' CHECK (status IN ('generated', 'in_stock', 'stocked_out')),
  stocked_in_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  stocked_in_at TIMESTAMPTZ,
  stocked_out_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  stocked_out_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safely upgrade existing inventory_units if unique_qr_units.sql was previously run
ALTER TABLE public.inventory_units
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE public.inventory_units
  ALTER COLUMN stocked_in_at DROP NOT NULL;

ALTER TABLE public.inventory_units
  ALTER COLUMN stocked_in_at DROP DEFAULT;

ALTER TABLE public.inventory_units
  DROP CONSTRAINT IF EXISTS inventory_units_status_check;

ALTER TABLE public.inventory_units
  ADD CONSTRAINT inventory_units_status_check
  CHECK (status IN ('generated', 'in_stock', 'stocked_out'));

ALTER TABLE public.inventory_units
  ALTER COLUMN status SET DEFAULT 'generated';

CREATE INDEX IF NOT EXISTS idx_inventory_units_product_id ON public.inventory_units(product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_units_unit_code ON public.inventory_units(unit_code);
CREATE INDEX IF NOT EXISTS idx_inventory_units_status ON public.inventory_units(status);

-- 2. Ensure unit_code exists on inventory_transactions
ALTER TABLE public.inventory_transactions
  ADD COLUMN IF NOT EXISTS unit_code TEXT;

CREATE INDEX IF NOT EXISTS idx_inv_tx_unit_code ON public.inventory_transactions(unit_code);

-- 3. Ensure barcode_logs supports QRCODE, CODE128, EAN13
ALTER TABLE public.barcode_logs
  DROP CONSTRAINT IF EXISTS barcode_logs_barcode_format_check;

ALTER TABLE public.barcode_logs
  ADD CONSTRAINT barcode_logs_barcode_format_check
  CHECK (barcode_format IN ('QRCODE', 'CODE128', 'EAN13'));

-- 4. Enable RLS on inventory_units (authenticated read)
ALTER TABLE public.inventory_units ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view inventory units" ON public.inventory_units;
CREATE POLICY "Authenticated users can view inventory units"
  ON public.inventory_units FOR SELECT
  TO authenticated
  USING (true);

-- 5. Remove older 3-argument scan_unit_stock_in overload if present
DROP FUNCTION IF EXISTS public.scan_unit_stock_in(TEXT, UUID, TEXT);

-- 6. Atomic RPC: Single-Use Stock-In (only valid when status = 'generated')
CREATE OR REPLACE FUNCTION public.scan_unit_stock_in(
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

  SELECT * INTO v_unit
  FROM public.inventory_units iu
  WHERE iu.unit_code = v_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNKNOWN_LABEL: Code % is not a valid generated label.', v_code;
  END IF;

  IF v_unit.status = 'in_stock' THEN
    RAISE EXCEPTION 'DUPLICATE_SCAN: Label % was already stocked in on %. Duplicate blocked.',
      v_unit.unit_code,
      to_char(COALESCE(v_unit.stocked_in_at, v_unit.created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS UTC');
  END IF;

  IF v_unit.status = 'stocked_out' THEN
    RAISE EXCEPTION 'ALREADY_USED: Label % was already stocked out on % and cannot be reused.',
      v_unit.unit_code,
      to_char(COALESCE(v_unit.stocked_out_at, v_unit.created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS UTC');
  END IF;

  -- Only when status = 'generated'
  UPDATE public.inventory_units
  SET status = 'in_stock',
      stocked_in_by = v_user_id,
      stocked_in_at = now()
  WHERE id = v_unit.id;

  SELECT * INTO v_product
  FROM public.products p
  WHERE p.id = v_unit.product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent product not found for label: %', v_code;
  END IF;

  v_new_stock := v_product.stock_quantity + 1;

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
    v_unit.unit_code,
    COALESCE(p_note, '')
  );

  RETURN QUERY SELECT v_product.id, v_product.name, v_unit.unit_code, v_new_stock;
END;
$$;

-- 7. Atomic RPC: Single-Use Stock-Out (only valid when status = 'in_stock')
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

  SELECT * INTO v_unit
  FROM public.inventory_units iu
  WHERE iu.unit_code = v_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNKNOWN_LABEL: Code % is not registered in inventory.', v_code;
  END IF;

  IF v_unit.status = 'generated' THEN
    RAISE EXCEPTION 'NOT_IN_STOCK: Label % has not been stocked in yet.', v_unit.unit_code;
  END IF;

  IF v_unit.status = 'stocked_out' THEN
    RAISE EXCEPTION 'DUPLICATE_STOCK_OUT: Label % was already stocked out on %. Duplicate blocked.',
      v_unit.unit_code,
      to_char(COALESCE(v_unit.stocked_out_at, v_unit.created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS UTC');
  END IF;

  -- Only when status = 'in_stock'
  UPDATE public.inventory_units
  SET status = 'stocked_out',
      stocked_out_by = v_user_id,
      stocked_out_at = now()
  WHERE id = v_unit.id;

  SELECT * INTO v_product
  FROM public.products p
  WHERE p.id = v_unit.product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent product not found for label: %', v_code;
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

-- 8. Grants
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON public.inventory_units TO service_role;
GRANT SELECT ON public.inventory_units TO authenticated;

REVOKE ALL ON FUNCTION public.scan_unit_stock_in(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.scan_unit_stock_in(TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.scan_unit_stock_out(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.scan_unit_stock_out(TEXT, TEXT) TO authenticated, service_role;
