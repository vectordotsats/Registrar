-- ============================================
-- Registrar — Removing products safely + "Done by" (idempotent)
--
-- 1. Products can be removed without losing records:
--    * still has stock         -> can't be removed (stock it out first)
--    * has movement history    -> ARCHIVED: hidden from lists and pickers,
--                                 history keeps its name
--    * never used              -> deleted permanently
--    Deleting used to cascade and wipe a product's stock and movement history,
--    and there was no delete policy at all, so "Delete" silently did nothing.
--    Only the business's admins can archive, restore or delete.
--
-- 2. "Done by" on stock movements is always the signed-in user's current name,
--    stamped by the database (the app no longer asks who did it).
--
-- Run after 08_business_isolation.sql. Safe to run more than once.
-- ============================================

-- ---------- 1. Archive column ----------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- Guard archive / restore: admins only, and never while stock is left
-- Runs as the caller (not SECURITY DEFINER) so current_user tells browser
-- users apart from the server; it only reads the caller's own business stock.
CREATE OR REPLACE FUNCTION public.guard_product_archive()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_left numeric;
BEGIN
  IF NEW.archived_at IS NOT DISTINCT FROM OLD.archived_at THEN
    RETURN NEW;
  END IF;

  -- Browser callers must be an admin of this product's business
  IF current_user IN ('authenticated', 'anon')
     AND NOT (public.is_admin() AND OLD.business_id = public.get_my_business_id()) THEN
    RAISE EXCEPTION 'Only an admin can archive or restore products'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.archived_at IS NOT NULL THEN
    SELECT coalesce(sum(quantity), 0) INTO v_left
    FROM public.warehouse_stock
    WHERE product_id = OLD.id;

    IF v_left > 0 THEN
      RAISE EXCEPTION 'This product still has % in stock — stock it out first', v_left
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_guard_archive ON public.products;
CREATE TRIGGER products_guard_archive
  BEFORE UPDATE OF archived_at ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.guard_product_archive();

-- ---------- 2. Delete: admins, own business, only products never used ----------
DROP POLICY IF EXISTS "products: admin delete unused" ON public.products;
CREATE POLICY "products: admin delete unused" ON public.products
  FOR DELETE TO authenticated
  USING (
    business_id = public.get_my_business_id()
    AND public.is_admin()
    AND NOT EXISTS (SELECT 1 FROM public.stock_movements m WHERE m.product_id = products.id)
    AND NOT EXISTS (SELECT 1 FROM public.warehouse_stock s WHERE s.product_id = products.id AND s.quantity > 0)
  );

-- ---------- 3. "Done by" = the signed-in user's current name ----------
CREATE OR REPLACE FUNCTION public.stamp_moved_by()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    SELECT nullif(btrim(name), '') INTO v_name FROM public.users WHERE id = auth.uid();
    IF v_name IS NOT NULL THEN
      NEW.moved_by := v_name;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS stock_movements_stamp_moved_by ON public.stock_movements;
CREATE TRIGGER stock_movements_stamp_moved_by
  BEFORE INSERT ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.stamp_moved_by();

-- ---------- Check ----------
SELECT count(*) FILTER (WHERE archived_at IS NULL)     AS active_products,
       count(*) FILTER (WHERE archived_at IS NOT NULL) AS archived_products
FROM public.products;
