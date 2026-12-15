-- ============================================
-- Registrar — Undo a stock movement (idempotent)
--
-- Nothing is ever deleted. undo_movement() undoes one save from the stock
-- dialog (one batch) by recording the opposite movement:
--   stock in  -> the same quantities go back out
--   stock out -> they come back in
--   transfer  -> they go back to where they came from
-- The original stays in the history, marked "undone" (who, when, why).
-- It reuses record_movement (11): all-or-nothing, never below 0.
--
-- Who can undo:
--   * admins: any movement, any time
--   * staff: their own movements, within 24 hours
-- An undo can't itself be undone (record the movement again instead).
--
-- Also: movements now remember who recorded them by account
-- (moved_by_id), not only by name — names can change.
--
-- Run after 11. Safe to run more than once.
-- ============================================

-- ---------- columns ----------
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS moved_by_id uuid;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS undone_at timestamptz;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS undone_by text;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS undo_reason text;
-- On the opposite entries: the batch they undo
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS undoes_batch_id uuid;

-- Older movements: fill in the account where the recorded name matches
-- exactly one person in that business
UPDATE public.stock_movements m
   SET moved_by_id = u.id
  FROM public.users u
 WHERE m.moved_by_id IS NULL
   AND u.business_id = m.business_id
   AND lower(btrim(u.name)) = lower(btrim(m.moved_by))
   AND (SELECT count(*) FROM public.users u2
        WHERE u2.business_id = m.business_id
          AND lower(btrim(u2.name)) = lower(btrim(m.moved_by))) = 1;

-- ---------- who recorded it: name and account ----------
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
    NEW.moved_by_id := auth.uid();
    SELECT nullif(btrim(name), '') INTO v_name FROM public.users WHERE id = auth.uid();
    IF v_name IS NOT NULL THEN
      NEW.moved_by := v_name;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- ---------- the function ----------
-- Returns {"undo_batch_id": uuid, "lines": [...]} (lines as in record_movement)
-- SECURITY DEFINER because history rows can't be edited from the browser
-- (08); every check below is done for the signed-in user explicitly.
CREATE OR REPLACE FUNCTION public.undo_movement(
  p_batch_id uuid,
  p_reason   text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_business uuid := public.get_my_business_id();
  v_admin    boolean := public.is_admin();
  v_me       uuid := auth.uid();
  v_name     text;
  v_first    record;
  v_items    jsonb;
  v_type     text;
  v_from     uuid;
  v_to       uuid;
  v_undo_id  uuid := gen_random_uuid();
  v_result   jsonb;
BEGIN
  IF v_business IS NULL OR v_me IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;

  -- One undo at a time per batch
  PERFORM pg_advisory_xact_lock(hashtextextended('undo:' || p_batch_id::text, 0));

  SELECT type, from_warehouse_id, to_warehouse_id, moved_by_id, created_at,
         undone_at, undoes_batch_id
    INTO v_first
  FROM public.stock_movements
  WHERE batch_id = p_batch_id AND business_id = v_business
  ORDER BY created_at
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_first.undone_at IS NOT NULL THEN
    RAISE EXCEPTION 'This has already been undone' USING ERRCODE = 'P0001';
  END IF;
  IF v_first.undoes_batch_id IS NOT NULL THEN
    RAISE EXCEPTION 'An undo can''t be undone — record the movement again instead'
      USING ERRCODE = 'P0001';
  END IF;
  IF NOT v_admin THEN
    IF v_first.moved_by_id IS DISTINCT FROM v_me THEN
      RAISE EXCEPTION 'You can only undo movements you recorded' USING ERRCODE = '42501';
    END IF;
    IF v_first.created_at < now() - interval '24 hours' THEN
      RAISE EXCEPTION 'Staff can undo within 24 hours — ask an admin' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- The opposite movement
  v_type := CASE v_first.type WHEN 'in' THEN 'out' WHEN 'out' THEN 'in' ELSE 'transfer' END;
  v_from := CASE v_first.type WHEN 'in' THEN v_first.to_warehouse_id
                              WHEN 'out' THEN NULL
                              ELSE v_first.to_warehouse_id END;
  v_to   := CASE v_first.type WHEN 'in' THEN NULL
                              WHEN 'out' THEN v_first.from_warehouse_id
                              ELSE v_first.from_warehouse_id END;

  SELECT jsonb_agg(jsonb_build_object('product_id', product_id, 'quantity', quantity))
    INTO v_items
  FROM public.stock_movements
  WHERE batch_id = p_batch_id AND business_id = v_business;

  v_result := public.record_movement(
    v_undo_id, v_type, v_from, v_to, v_items,
    'Undo' || CASE WHEN nullif(btrim(p_reason), '') IS NOT NULL
                   THEN ': ' || btrim(p_reason) ELSE '' END);

  UPDATE public.stock_movements
     SET undoes_batch_id = p_batch_id
   WHERE batch_id = v_undo_id;

  SELECT nullif(btrim(name), '') INTO v_name FROM public.users WHERE id = v_me;
  UPDATE public.stock_movements
     SET undone_at = now(),
         undone_by = coalesce(v_name, 'someone'),
         undo_reason = nullif(btrim(p_reason), '')
   WHERE batch_id = p_batch_id AND business_id = v_business;

  RETURN jsonb_build_object('undo_batch_id', v_undo_id, 'lines', v_result->'lines');
END;
$$;

REVOKE ALL ON FUNCTION public.undo_movement(uuid, text) FROM public;
GRANT EXECUTE ON FUNCTION public.undo_movement(uuid, text) TO authenticated;

-- ---------- Check ----------
SELECT count(*) FILTER (WHERE batch_id IS NOT NULL) AS movements_that_can_be_undone,
       count(*) FILTER (WHERE undone_at IS NOT NULL) AS undone
FROM public.stock_movements;
