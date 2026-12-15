-- ============================================
-- Registrar — Record stock movements safely (idempotent)
--
-- record_movement() saves one "Record" from the stock dialog — one or more
-- items — as a single all-or-nothing step inside the database:
--   * Two people at once: the stock row is locked while it changes, so one
--     change can't overwrite another.
--   * Network drops: stock and history change together or not at all. Each
--     save carries a batch id made on the phone, so pressing Record again
--     (or syncing later) never counts it twice.
--   * Never below 0: stock stops at 0. The movement keeps the full quantity
--     and notes the "shortfall" (how much more than recorded went out), so
--     a stock count can catch it later. A transfer still adds the full
--     quantity to the receiving warehouse — the goods did arrive.
--
-- Run after 10. Safe to run more than once.
-- ============================================

-- ---------- columns ----------
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS batch_id uuid;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS shortfall integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS stock_movements_batch_idx ON public.stock_movements (batch_id);

-- ---------- stock never below 0 ----------
DO $$
DECLARE n int;
BEGIN
  UPDATE public.warehouse_stock SET quantity = 0 WHERE quantity < 0;
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'Stock rows below 0 set to 0: %', n;
END $$;

ALTER TABLE public.warehouse_stock DROP CONSTRAINT IF EXISTS warehouse_stock_not_negative;
ALTER TABLE public.warehouse_stock ADD CONSTRAINT warehouse_stock_not_negative
  CHECK (quantity >= 0);

-- ---------- the function ----------
-- p_items: [{"product_id": "...", "quantity": 7}, ...]
-- Returns {"duplicate": bool, "lines": [{"product_id", "quantity", "shortfall"}]}
-- Runs as the caller, so the business-only rules (08) still apply.
CREATE OR REPLACE FUNCTION public.record_movement(
  p_batch_id uuid,
  p_type     text,
  p_from     uuid,
  p_to       uuid,
  p_items    jsonb,
  p_notes    text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_business uuid := public.get_my_business_id();
  v_item     record;
  v_have     integer;
  v_take     integer;
  v_short    integer;
  v_lines    jsonb := '[]'::jsonb;
BEGIN
  IF v_business IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;
  IF p_batch_id IS NULL THEN
    RAISE EXCEPTION 'Missing batch id' USING ERRCODE = '22023';
  END IF;
  IF p_type NOT IN ('in', 'out', 'transfer') THEN
    RAISE EXCEPTION 'Unknown movement type: %', p_type USING ERRCODE = '22023';
  END IF;
  IF p_type IN ('out', 'transfer') AND p_from IS NULL THEN
    RAISE EXCEPTION 'Choose the warehouse the stock is leaving' USING ERRCODE = '22023';
  END IF;
  IF p_type IN ('in', 'transfer') AND p_to IS NULL THEN
    RAISE EXCEPTION 'Choose the warehouse receiving the stock' USING ERRCODE = '22023';
  END IF;
  IF p_type = 'transfer' AND p_from = p_to THEN
    RAISE EXCEPTION 'From and to must be different warehouses' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Add at least one item' USING ERRCODE = '22023';
  END IF;

  -- Same batch saved twice (retry, double tap, offline sync): do nothing
  PERFORM pg_advisory_xact_lock(hashtextextended(p_batch_id::text, 0));
  IF EXISTS (SELECT 1 FROM public.stock_movements WHERE batch_id = p_batch_id) THEN
    RETURN jsonb_build_object('duplicate', true, 'lines', '[]'::jsonb);
  END IF;

  -- Warehouses must belong to this business
  IF p_from IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.warehouses WHERE id = p_from AND business_id = v_business) THEN
    RAISE EXCEPTION 'Warehouse not found' USING ERRCODE = '42501';
  END IF;
  IF p_to IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.warehouses WHERE id = p_to AND business_id = v_business) THEN
    RAISE EXCEPTION 'Warehouse not found' USING ERRCODE = '42501';
  END IF;

  -- One line per product (quantities of repeated products added up), in a
  -- fixed order so two saves can't lock rows in opposite order
  FOR v_item IN
    SELECT (x->>'product_id')::uuid AS product_id,
           sum((x->>'quantity')::integer)::integer AS quantity
    FROM jsonb_array_elements(p_items) AS x
    GROUP BY 1
    ORDER BY 1
  LOOP
    IF v_item.quantity IS NULL OR v_item.quantity <= 0 THEN
      RAISE EXCEPTION 'Quantities must be more than 0' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
         SELECT 1 FROM public.products
         WHERE id = v_item.product_id AND business_id = v_business) THEN
      RAISE EXCEPTION 'Product not found' USING ERRCODE = '42501';
    END IF;

    v_short := 0;

    -- Take out of the source (locked while it changes), never below 0
    IF p_type IN ('out', 'transfer') THEN
      SELECT quantity INTO v_have
      FROM public.warehouse_stock
      WHERE warehouse_id = p_from AND product_id = v_item.product_id
      FOR UPDATE;

      v_have  := coalesce(v_have, 0);
      v_take  := least(v_item.quantity, v_have);
      v_short := v_item.quantity - v_take;

      IF v_take > 0 THEN
        UPDATE public.warehouse_stock
           SET quantity = quantity - v_take, updated_at = now()
         WHERE warehouse_id = p_from AND product_id = v_item.product_id;
      END IF;
    END IF;

    -- Add to the destination (one atomic step, creates the row if needed)
    IF p_type IN ('in', 'transfer') THEN
      INSERT INTO public.warehouse_stock (business_id, warehouse_id, product_id, quantity, updated_at)
      VALUES (v_business, p_to, v_item.product_id, v_item.quantity, now())
      ON CONFLICT (warehouse_id, product_id)
      DO UPDATE SET quantity = public.warehouse_stock.quantity + EXCLUDED.quantity,
                    updated_at = now();
    END IF;

    -- History (moved_by is stamped from the signed-in user — 09)
    INSERT INTO public.stock_movements
      (business_id, product_id, type, from_warehouse_id, to_warehouse_id,
       quantity, shortfall, notes, batch_id)
    VALUES
      (v_business, v_item.product_id, p_type,
       CASE WHEN p_type = 'in'  THEN NULL ELSE p_from END,
       CASE WHEN p_type = 'out' THEN NULL ELSE p_to   END,
       v_item.quantity, v_short, coalesce(btrim(p_notes), ''), p_batch_id);

    v_lines := v_lines || jsonb_build_object(
      'product_id', v_item.product_id,
      'quantity',   v_item.quantity,
      'shortfall',  v_short);
  END LOOP;

  RETURN jsonb_build_object('duplicate', false, 'lines', v_lines);
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_movement(uuid, text, uuid, uuid, jsonb, text) TO authenticated;

-- ---------- Check ----------
SELECT count(*) AS stock_rows,
       count(*) FILTER (WHERE quantity = 0) AS at_zero
FROM public.warehouse_stock;
