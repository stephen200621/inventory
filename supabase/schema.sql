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

-- 2B. SERIALIZED PRODUCT UNITS TABLE (Single-Use Unit Barcodes)
CREATE TABLE IF NOT EXISTS public.product_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  unit_barcode TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_stock' CHECK (status IN ('in_stock', 'stocked_out')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  stocked_out_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  stocked_out_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_units_product_id ON public.product_units(product_id);
CREATE INDEX IF NOT EXISTS idx_product_units_unit_barcode ON public.product_units(unit_barcode);

-- 3. INVENTORY TRANSACTIONS (Audit Ledger)
CREATE TABLE IF NOT EXISTS public.inventory_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  change_amount INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('stock_in', 'stock_out', 'adjustment')),
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inv_tx_product ON public.inventory_transactions(product_id);
CREATE INDEX IF NOT EXISTS idx_inv_tx_created ON public.inventory_transactions(created_at DESC);

-- 4. BARCODE LOGS (Staff & Admin Label Prints)
CREATE TABLE IF NOT EXISTS public.barcode_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  generated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  barcode_format TEXT NOT NULL CHECK (barcode_format IN ('CODE128', 'EAN13')),
  quantity_printed INTEGER NOT NULL DEFAULT 1 CHECK (quantity_printed > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. ATOMIC STOCK ADJUSTMENT FUNCTION (Single-Use Stock-Out Barcodes + Row Locking)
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
  v_trimmed_barcode TEXT;
  v_unit public.product_units%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_new_stock INTEGER;
  v_final_note TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required';
  END IF;

  -- Ensure user is logged in and active
  SELECT role, is_active INTO v_user_role, v_is_active
  FROM public.profiles
  WHERE id = v_user_id;

  IF v_is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Unauthorized or inactive account';
  END IF;

  IF p_type NOT IN ('stock_in', 'stock_out', 'adjustment') THEN
    RAISE EXCEPTION 'Invalid transaction type: %', p_type;
  END IF;

  IF p_type = 'adjustment' AND v_user_role <> 'admin' THEN
    RAISE EXCEPTION 'Only administrators can perform manual stock adjustments';
  END IF;

  v_trimmed_barcode := TRIM(COALESCE(p_barcode, ''));
  IF v_trimmed_barcode = '' THEN
    RAISE EXCEPTION 'Barcode is required';
  END IF;

  -- 1. Check serialized unit barcodes first
  SELECT * INTO v_unit
  FROM public.product_units
  WHERE unit_barcode = v_trimmed_barcode
  FOR UPDATE;

  IF FOUND THEN
    IF v_unit.status = 'stocked_out' THEN
      RAISE EXCEPTION 'Barcode "%" has already been stocked out and cannot be used again', v_trimmed_barcode;
    END IF;

    IF p_type = 'stock_in' THEN
      RAISE EXCEPTION 'Serialized barcode "%" is already registered as in stock and cannot be stocked in twice', v_trimmed_barcode;
    END IF;

    IF p_type = 'stock_out' AND p_change <> -1 THEN
      RAISE EXCEPTION 'Serialized unit barcode "%" represents 1 item; set quantity to 1', v_trimmed_barcode;
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_unit.product_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Parent product not found for unit barcode: %', v_trimmed_barcode;
    END IF;

    v_new_stock := v_product.stock_quantity + p_change;
    IF v_new_stock < 0 THEN
      RAISE EXCEPTION 'Insufficient stock (current: %, requested change: %)', v_product.stock_quantity, p_change;
    END IF;

    UPDATE public.products
    SET stock_quantity = v_new_stock, updated_at = now()
    WHERE id = v_product.id;

    IF p_type = 'stock_out' THEN
      UPDATE public.product_units
      SET status = 'stocked_out',
          stocked_out_by = v_user_id,
          stocked_out_at = now()
      WHERE id = v_unit.id;
    END IF;

    v_final_note := TRIM(BOTH ' ' FROM CONCAT('[Unit: ', v_trimmed_barcode, '] ', COALESCE(p_note, '')));

    INSERT INTO public.inventory_transactions (product_id, user_id, change_amount, type, note)
    VALUES (v_product.id, v_user_id, p_change, p_type, v_final_note);

    RETURN QUERY SELECT v_product.id, v_product.name, v_new_stock;
    RETURN;
  END IF;

  -- 2. Otherwise match master product barcode (single-use for stock_out)
  SELECT * INTO v_product
  FROM public.products
  WHERE barcode = v_trimmed_barcode
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found for barcode: %', v_trimmed_barcode;
  END IF;

  v_new_stock := v_product.stock_quantity + p_change;
  IF v_new_stock < 0 THEN
    RAISE EXCEPTION 'Insufficient stock (current: %, requested change: %)', v_product.stock_quantity, p_change;
  END IF;

  UPDATE public.products
  SET stock_quantity = v_new_stock, updated_at = now()
  WHERE id = v_product.id;

  -- Retire the scanned barcode on stock_out so it cannot be scanned out a second time
  IF p_type = 'stock_out' THEN
    INSERT INTO public.product_units (
      product_id,
      unit_barcode,
      status,
      created_by,
      stocked_out_by,
      stocked_out_at
    )
    VALUES (
      v_product.id,
      v_trimmed_barcode,
      'stocked_out',
      v_user_id,
      v_user_id,
      now()
    );
  END IF;

  INSERT INTO public.inventory_transactions (product_id, user_id, change_amount, type, note)
  VALUES (v_product.id, v_user_id, p_change, p_type, COALESCE(p_note, ''));

  RETURN QUERY SELECT v_product.id, v_product.name, v_new_stock;
END;
$$;

-- 6. ROW LEVEL SECURITY (Admin vs. Staff)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barcode_logs ENABLE ROW LEVEL SECURITY;

-- Profiles policies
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

-- Products policies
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

-- Product units policies
DROP POLICY IF EXISTS "Authenticated users can view product units" ON public.product_units;
CREATE POLICY "Authenticated users can view product units"
  ON public.product_units FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Active users can insert in-stock product units" ON public.product_units;
CREATE POLICY "Active users can insert in-stock product units"
  ON public.product_units FOR INSERT
  TO authenticated
  WITH CHECK (
    status = 'in_stock'
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = (select auth.uid()) AND is_active = true
    )
  );

DROP POLICY IF EXISTS "Admins can manage product units" ON public.product_units;
CREATE POLICY "Admins can manage product units"
  ON public.product_units FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Inventory transactions policies
DROP POLICY IF EXISTS "Admins can view all transactions, staff view own" ON public.inventory_transactions;
CREATE POLICY "Admins can view all transactions, staff view own"
  ON public.inventory_transactions FOR SELECT
  TO authenticated
  USING (public.is_admin() OR user_id = (select auth.uid()));

-- Barcode logs policies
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
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_units TO authenticated;
GRANT SELECT ON public.inventory_transactions TO authenticated;
GRANT SELECT, INSERT ON public.barcode_logs TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_inventory_stock(TEXT, INTEGER, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
