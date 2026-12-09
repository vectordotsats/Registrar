-- ============================================
-- Registrar — Business codes for staff sign-in (idempotent)
--
-- Staff sign in with: business code + username + password.
-- The code is made from the business name, letters and numbers only:
-- "Mama Put Foods" -> "mamaputfoods". If that is taken, a number is added:
-- mamaputfoods2, mamaputfoods3, ...
-- Usernames only need to be unique inside one business.
--
-- Run this in the Supabase SQL Editor BEFORE deploying the app change.
-- Safe to run more than once.
-- ============================================

-- 1. The column
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS code text;

-- If an earlier version of this script already ran, clear its hyphenated codes
-- so step 5 rebuilds them (oldest business first).
ALTER TABLE public.businesses ALTER COLUMN code DROP NOT NULL;
DROP TRIGGER IF EXISTS businesses_set_code ON public.businesses;
UPDATE public.businesses SET code = NULL WHERE code ~ '[^a-z0-9]';

-- 2. Name -> code base: accents removed, lowercase, letters/numbers only (no spaces or hyphens), max 30 chars
CREATE OR REPLACE FUNCTION public.business_code_base(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT coalesce(
    nullif(
      left(
        regexp_replace(
          -- strip accents first: "Ọ̀jà Èkó" -> "oja eko"
          regexp_replace(normalize(lower(coalesce(p_name, '')), NFD), '[\u0300-\u036f]', '', 'g'),
          '[^a-z0-9]', '', 'g'),
        30
      ),
      ''
    ),
    'business'
  );
$$;

-- 3. First free code for a name: base, base2, base3, ...
CREATE OR REPLACE FUNCTION public.generate_business_code(p_name text, p_exclude uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v_base text := public.business_code_base(p_name);
  v_candidate text := v_base;
  v_n int := 1;
BEGIN
  WHILE EXISTS (
    SELECT 1 FROM public.businesses
    WHERE code = v_candidate
      AND (p_exclude IS NULL OR id <> p_exclude)
  ) LOOP
    v_n := v_n + 1;
    v_candidate := v_base || v_n;
  END LOOP;
  RETURN v_candidate;
END;
$$;

-- 4. Every new business gets a code automatically; codes are always stored normalised
CREATE OR REPLACE FUNCTION public.set_business_code()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.code IS NULL OR btrim(NEW.code) = '' THEN
    NEW.code := public.generate_business_code(NEW.name, NEW.id);
  ELSE
    NEW.code := public.business_code_base(NEW.code);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS businesses_set_code ON public.businesses;
CREATE TRIGGER businesses_set_code
  BEFORE INSERT OR UPDATE OF code ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.set_business_code();

-- 5. Backfill existing businesses (oldest first, so the earliest business keeps the clean code).
--    Also redoes any code from an earlier version of this script that had hyphens.
DO $$
DECLARE
  b record;
  has_created_at boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'businesses' AND column_name = 'created_at'
  ) INTO has_created_at;

  FOR b IN EXECUTE format(
    'SELECT id, name FROM public.businesses WHERE code IS NULL ORDER BY %s id',
    CASE WHEN has_created_at THEN 'created_at NULLS LAST,' ELSE '' END
  ) LOOP
    UPDATE public.businesses
      SET code = public.generate_business_code(b.name, b.id)
      WHERE id = b.id;
  END LOOP;
END $$;

ALTER TABLE public.businesses ALTER COLUMN code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS businesses_code_key ON public.businesses (code);

-- 6. Usernames: unique per business (the same username can exist in different businesses)
DO $$
DECLARE
  dupes text;
  shared int;
BEGIN
  -- Same username twice INSIDE one business: must be fixed by hand before the rule can apply
  SELECT string_agg(format('business %s -> "%s" (%s accounts)', business_id, username, n), E'\n')
  INTO dupes
  FROM (
    SELECT business_id, username, count(*) AS n
    FROM public.users
    WHERE username IS NOT NULL
    GROUP BY business_id, username
    HAVING count(*) > 1
  ) d;

  IF dupes IS NOT NULL THEN
    RAISE EXCEPTION E'Duplicate usernames inside the same business — rename one of each, then re-run:\n%', dupes;
  END IF;

  -- Same username in DIFFERENT businesses: fine from now on, reported for info only
  SELECT count(*) INTO shared FROM (
    SELECT username FROM public.users
    WHERE username IS NOT NULL
    GROUP BY username
    HAVING count(DISTINCT business_id) > 1
  ) s;
  RAISE NOTICE 'Usernames shared across businesses (now OK): %', shared;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS users_business_username_key
  ON public.users (business_id, username)
  WHERE username IS NOT NULL;

-- 7. Check: every business and its code
SELECT name, code FROM public.businesses ORDER BY code;
