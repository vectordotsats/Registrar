-- ============================================
-- Registrar — Keep every business's data to itself (idempotent)
--
-- Postgres combines policies on a table with OR, so the old open policies
-- ("USING (true)", or just is_admin()) let users see — and partly change —
-- other businesses' warehouses, stock, movements and suppliers.
-- This replaces them with business-scoped ones, and also:
--   * otp_codes: server-only (no one can read sign-up codes with the public key)
--   * users: people can't change their own role, business, username or email
--   * businesses: only the server creates businesses
--
-- Run this in the Supabase SQL Editor. Safe to run more than once.
-- Uses get_my_business_id() (already live) and is_admin() (02_warehouse_admin_rls.sql).
-- ============================================

-- ---------- warehouses: everyone in the business reads; only its admins change ----------
ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "read warehouses"                          ON public.warehouses;
DROP POLICY IF EXISTS "admin insert warehouses"                  ON public.warehouses;
DROP POLICY IF EXISTS "admin update warehouses"                  ON public.warehouses;
DROP POLICY IF EXISTS "admin delete warehouses"                  ON public.warehouses;
DROP POLICY IF EXISTS "Users can read own business warehouses"   ON public.warehouses;
DROP POLICY IF EXISTS "Users can insert own business warehouses" ON public.warehouses;
DROP POLICY IF EXISTS "Users can update own business warehouses" ON public.warehouses;
DROP POLICY IF EXISTS "Users can delete own business warehouses" ON public.warehouses;
DROP POLICY IF EXISTS "warehouses: read own business"            ON public.warehouses;
DROP POLICY IF EXISTS "warehouses: admin insert"                 ON public.warehouses;
DROP POLICY IF EXISTS "warehouses: admin update"                 ON public.warehouses;
DROP POLICY IF EXISTS "warehouses: admin delete"                 ON public.warehouses;

CREATE POLICY "warehouses: read own business" ON public.warehouses
  FOR SELECT TO authenticated
  USING (business_id = public.get_my_business_id());
CREATE POLICY "warehouses: admin insert" ON public.warehouses
  FOR INSERT TO authenticated
  WITH CHECK (business_id = public.get_my_business_id() AND public.is_admin());
CREATE POLICY "warehouses: admin update" ON public.warehouses
  FOR UPDATE TO authenticated
  USING      (business_id = public.get_my_business_id() AND public.is_admin())
  WITH CHECK (business_id = public.get_my_business_id() AND public.is_admin());
CREATE POLICY "warehouses: admin delete" ON public.warehouses
  FOR DELETE TO authenticated
  USING (business_id = public.get_my_business_id() AND public.is_admin());

-- ---------- warehouse_stock: anyone in the business (staff record stock in/out) ----------
ALTER TABLE public.warehouse_stock ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated read warehouse_stock"   ON public.warehouse_stock;
DROP POLICY IF EXISTS "Authenticated insert warehouse_stock" ON public.warehouse_stock;
DROP POLICY IF EXISTS "Authenticated update warehouse_stock" ON public.warehouse_stock;
DROP POLICY IF EXISTS "Authenticated delete warehouse_stock" ON public.warehouse_stock;
DROP POLICY IF EXISTS "Users can read own business stock"    ON public.warehouse_stock;
DROP POLICY IF EXISTS "Users can insert own business stock"  ON public.warehouse_stock;
DROP POLICY IF EXISTS "Users can update own business stock"  ON public.warehouse_stock;
DROP POLICY IF EXISTS "Users can delete own business stock"  ON public.warehouse_stock;
DROP POLICY IF EXISTS "warehouse_stock: own business"        ON public.warehouse_stock;

CREATE POLICY "warehouse_stock: own business" ON public.warehouse_stock
  FOR ALL TO authenticated
  USING      (business_id = public.get_my_business_id())
  WITH CHECK (business_id = public.get_my_business_id());

-- ---------- stock_movements: a log — read and add within the business, never edit ----------
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated read stock_movements"   ON public.stock_movements;
DROP POLICY IF EXISTS "Authenticated insert stock_movements" ON public.stock_movements;
DROP POLICY IF EXISTS "stock_movements: read own business"   ON public.stock_movements;
DROP POLICY IF EXISTS "stock_movements: add own business"    ON public.stock_movements;

CREATE POLICY "stock_movements: read own business" ON public.stock_movements
  FOR SELECT TO authenticated
  USING (business_id = public.get_my_business_id());
CREATE POLICY "stock_movements: add own business" ON public.stock_movements
  FOR INSERT TO authenticated
  WITH CHECK (business_id = public.get_my_business_id());

-- ---------- suppliers: the business's admins only ----------
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin all suppliers"           ON public.suppliers;
DROP POLICY IF EXISTS "suppliers: own business admin" ON public.suppliers;

CREATE POLICY "suppliers: own business admin" ON public.suppliers
  FOR ALL TO authenticated
  USING      (business_id = public.get_my_business_id() AND public.is_admin())
  WITH CHECK (business_id = public.get_my_business_id() AND public.is_admin());

-- ---------- otp_codes: server only (the app's /api/otp uses the service role) ----------
ALTER TABLE public.otp_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anon can insert otp"    ON public.otp_codes;
DROP POLICY IF EXISTS "Anyone can insert otp"  ON public.otp_codes;
DROP POLICY IF EXISTS "Anon can read otp"      ON public.otp_codes;
DROP POLICY IF EXISTS "Anyone can read otp"    ON public.otp_codes;
DROP POLICY IF EXISTS "Anon can update otp"    ON public.otp_codes;
DROP POLICY IF EXISTS "Anyone can update otp"  ON public.otp_codes;

-- ---------- businesses: created by the server (/api/register uses the service role) ----------
DROP POLICY IF EXISTS "Anyone can insert business" ON public.businesses;

-- ---------- users: no one promotes themselves or moves business ----------
-- The app only ever lets people change their name from the browser; role,
-- business, username and email are set by the server (service role).
CREATE OR REPLACE FUNCTION public.protect_user_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND (
       NEW.role        IS DISTINCT FROM OLD.role
    OR NEW.business_id IS DISTINCT FROM OLD.business_id
    OR NEW.username    IS DISTINCT FROM OLD.username
    OR NEW.email       IS DISTINCT FROM OLD.email
  ) THEN
    RAISE EXCEPTION 'role, business, username and email can only be changed by the server'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS users_protect_fields ON public.users;
CREATE TRIGGER users_protect_fields
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.protect_user_fields();

-- ---------- Check ----------
-- 1. Rows with no business_id are now invisible to everyone in the app.
--    All zeros = nothing lost.
SELECT 'warehouses' AS table_name, count(*) AS rows_without_business FROM public.warehouses WHERE business_id IS NULL
UNION ALL SELECT 'warehouse_stock', count(*) FROM public.warehouse_stock WHERE business_id IS NULL
UNION ALL SELECT 'stock_movements', count(*) FROM public.stock_movements WHERE business_id IS NULL
UNION ALL SELECT 'suppliers',       count(*) FROM public.suppliers       WHERE business_id IS NULL;
