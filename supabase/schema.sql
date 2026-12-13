-- 1. PROFILES TABLE (Admin & Staff Roles)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'staff')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Auto-create a profile row whenever a new user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    NEW.email,
    'staff'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Backfill any existing auth users missing a profile row
INSERT INTO public.profiles (id, full_name, email, role)
SELECT
  id,
  COALESCE(raw_user_meta_data->>'full_name', ''),
  email,
  'staff'
FROM auth.users
WHERE email IS NOT NULL
ON CONFLICT (id) DO NOTHING;

-- Helper function to check Admin role without RLS recursion
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin' AND is_active = true
  );
$$;

-- 2. PRODUCTS TABLE
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barcode TEXT UNIQUE NOT NULL,
  sku TEXT UNIQUE,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  category TEXT DEFAULT 'General',
  price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  image_url TEXT,
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  reorder_level INTEGER NOT NULL DEFAULT 5 CHECK (reorder_level >= 0),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_barcode ON public.products(barcode);

-- 2B. INVENTORY UNITS TABLE (Single-Use Label Lifecycle)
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

-- 3. INVENTORY TRANSACTIONS (Audit Ledger)
CREATE TABLE IF NOT EXISTS public.inventory_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  change_amount INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('stock_in', 'stock_out', 'adjustment')),
  unit_code TEXT,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.inventory_transactions
  ADD COLUMN IF NOT EXISTS unit_code TEXT;

CREATE INDEX IF NOT EXISTS idx_inv_tx_product ON public.inventory_transactions(product_id);
CREATE INDEX IF NOT EXISTS idx_inv_tx_created ON public.inventory_transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inv_tx_unit_code ON public.inventory_transactions(unit_code);

-- 4. BARCODE LOGS (Staff & Admin Label Prints)
CREATE TABLE IF NOT EXISTS public.barcode_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  generated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  barcode_format TEXT NOT NULL CHECK (barcode_format IN ('QRCODE', 'CODE128', 'EAN13')),
  quantity_printed INTEGER NOT NULL DEFAULT 1 CHECK (quantity_printed > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.barcode_logs
  DROP CONSTRAINT IF EXISTS barcode_logs_barcode_format_check;

ALTER TABLE public.barcode_logs
  ADD CONSTRAINT barcode_logs_barcode_format_check
  CHECK (barcode_format IN ('QRCODE', 'CODE128', 'EAN13'));

-- 5. ATOMIC RPC FUNCTIONS (Strict Single-Use Label Serialization)
DROP FUNCTION IF EXISTS public.scan_unit_stock_in(TEXT, UUID, TEXT);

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

-- Legacy general stock adjustment helper (Admin manual adjustments)
CREATE OR REPLACE FUNCTION public.adjust_inventory_stock(
  p_barcode TEXT,
  p_change INTEGER,
  p_type TEXT,
  p_note TEXT DEFAULT ''
)
RETURNS TABLE (
  product_id UUID,
  product_name TEXT,
  new_stock INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_user_role TEXT;
  v_is_active BOOLEAN;
  v_product public.products%ROWTYPE;
  v_new_stock INTEGER;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required';
  END IF;

  SELECT role, is_active INTO v_user_role, v_is_active
  FROM public.profiles
  WHERE id = v_user_id;

  IF v_is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Unauthorized or inactive account';
  END IF;

  IF p_type = 'adjustment' AND v_user_role <> 'admin' THEN
    RAISE EXCEPTION 'Only administrators can perform manual adjustments';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE barcode = TRIM(COALESCE(p_barcode, ''))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found for barcode: %', p_barcode;
  END IF;

  v_new_stock := v_product.stock_quantity + p_change;
  IF v_new_stock < 0 THEN
    RAISE EXCEPTION 'Insufficient stock (current: %, requested change: %)', v_product.stock_quantity, p_change;
  END IF;

  UPDATE public.products
  SET stock_quantity = v_new_stock, updated_at = now()
  WHERE id = v_product.id;

  INSERT INTO public.inventory_transactions (product_id, user_id, change_amount, type, note)
  VALUES (v_product.id, v_user_id, p_change, p_type, COALESCE(p_note, ''));

  RETURN QUERY SELECT v_product.id, v_product.name, v_new_stock;
END;
$$;

-- 6. ROW LEVEL SECURITY (Admin vs. Staff)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barcode_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = id OR public.is_admin());

DROP POLICY IF EXISTS "Admins can update all profiles" ON public.profiles;
CREATE POLICY "Admins can update all profiles"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Authenticated users can view products" ON public.products;
CREATE POLICY "Authenticated users can view products"
  ON public.products FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can insert products" ON public.products;
CREATE POLICY "Admins can insert products"
  ON public.products FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can update products" ON public.products;
CREATE POLICY "Admins can update products"
  ON public.products FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete products" ON public.products;
CREATE POLICY "Admins can delete products"
  ON public.products FOR DELETE
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Authenticated users can view inventory units" ON public.inventory_units;
CREATE POLICY "Authenticated users can view inventory units"
  ON public.inventory_units FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can view all transactions, staff view own" ON public.inventory_transactions;
CREATE POLICY "Admins can view all transactions, staff view own"
  ON public.inventory_transactions FOR SELECT
  TO authenticated
  USING (public.is_admin() OR user_id = (select auth.uid()));

DROP POLICY IF EXISTS "Authenticated users can insert barcode logs" ON public.barcode_logs;
CREATE POLICY "Authenticated users can insert barcode logs"
  ON public.barcode_logs FOR INSERT
  TO authenticated
  WITH CHECK (generated_by = (select auth.uid()));

DROP POLICY IF EXISTS "Admins can view all barcode logs, staff view own" ON public.barcode_logs;
CREATE POLICY "Admins can view all barcode logs, staff view own"
  ON public.barcode_logs FOR SELECT
  TO authenticated
  USING (public.is_admin() OR generated_by = (select auth.uid()));

-- 7. REQUIRED POSTGRES GRANTS FOR SUPABASE API ROLES
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT ON public.inventory_units TO authenticated;
GRANT SELECT ON public.inventory_transactions TO authenticated;
GRANT SELECT, INSERT ON public.barcode_logs TO authenticated;

REVOKE ALL ON FUNCTION public.scan_unit_stock_in(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.scan_unit_stock_in(TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.scan_unit_stock_out(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.scan_unit_stock_out(TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.adjust_inventory_stock(TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.adjust_inventory_stock(TEXT, INTEGER, TEXT, TEXT) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
