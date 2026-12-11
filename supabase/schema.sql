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

-- 5. ATOMIC STOCK ADJUSTMENT FUNCTION (Prevents Double-Counting)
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
  v_product public.products%ROWTYPE;
  v_new_stock INTEGER;
  v_is_active BOOLEAN;
BEGIN
  -- Ensure user is logged in and active
  SELECT is_active INTO v_is_active
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Unauthorized or inactive account';
  END IF;

  -- Lock row for atomic update
  SELECT * INTO v_product
  FROM public.products
  WHERE barcode = p_barcode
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
  VALUES (v_product.id, auth.uid(), p_change, p_type, COALESCE(p_note, ''));

  RETURN QUERY SELECT v_product.id, v_product.name, v_new_stock;
END;
$$;

-- 6. ROW LEVEL SECURITY (Admin vs. Staff)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barcode_logs ENABLE ROW LEVEL SECURITY;

-- Profiles policies
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Admins can update all profiles" ON public.profiles;
CREATE POLICY "Admins can update all profiles"
  ON public.profiles FOR UPDATE
  USING (public.is_admin());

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
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete products" ON public.products;
CREATE POLICY "Admins can delete products"
  ON public.products FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- Inventory transactions policies
DROP POLICY IF EXISTS "Admins can view all transactions, staff view own" ON public.inventory_transactions;
CREATE POLICY "Admins can view all transactions, staff view own"
  ON public.inventory_transactions FOR SELECT
  TO authenticated
  USING (public.is_admin() OR user_id = auth.uid());

-- Barcode logs policies
DROP POLICY IF EXISTS "Authenticated users can insert barcode logs" ON public.barcode_logs;
CREATE POLICY "Authenticated users can insert barcode logs"
  ON public.barcode_logs FOR INSERT
  TO authenticated
  WITH CHECK (generated_by = auth.uid());

DROP POLICY IF EXISTS "Admins can view all barcode logs, staff view own" ON public.barcode_logs;
CREATE POLICY "Admins can view all barcode logs, staff view own"
  ON public.barcode_logs FOR SELECT
  TO authenticated
  USING (public.is_admin() OR generated_by = auth.uid());

-- 7. REQUIRED POSTGRES GRANTS FOR SUPABASE API ROLES
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT ON public.inventory_transactions TO authenticated;
GRANT SELECT, INSERT ON public.barcode_logs TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_inventory_stock(TEXT, INTEGER, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
