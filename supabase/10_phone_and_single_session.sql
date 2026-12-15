-- ============================================
-- Registrar — Phone login + one device at a time (idempotent)
--
-- 1. users.phone: Nigerian number in +234 form (e.g. +2348012345678),
--    unique, so you can sign in with phone + password.
-- 2. users.active_session_id: the session of the latest sign-in.
--    Signing in on a new device makes every other device sign out.
-- 3. Both can only be changed by the server, like role and business (08).
--
-- Run after 09. Safe to run more than once.
-- ============================================

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS phone text;
-- An older version may have created phone as a number type: make it text
DO $$
BEGIN
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'phone')
     NOT IN ('text', 'character varying') THEN
    ALTER TABLE public.users ALTER COLUMN phone TYPE text USING phone::text;
  END IF;
END $$;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS active_session_id uuid;

-- Any text -> +234 form (0801…, 801…, 234801…, "+234 801 …"), or NULL if
-- it isn't a Nigerian mobile number. Same rules as src/lib/phone.ts.
CREATE OR REPLACE FUNCTION public.normalise_ng_phone(p text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
BEGIN
  IF d LIKE '234%' AND length(d) > 10 THEN d := substr(d, 4); END IF;
  IF d LIKE '0%' THEN d := substr(d, 2); END IF;
  IF d ~ '^[789][01][0-9]{8}$' THEN RETURN '+234' || d; END IF;
  RETURN NULL;
END;
$$;

-- Tidy phone numbers already in the table (an older version had this column):
-- empty or invalid values are cleared, real numbers are put in +234 form.
-- Runs before the protect trigger below is (re)created, so it isn't blocked.
DROP TRIGGER IF EXISTS users_protect_fields ON public.users;
DO $$
DECLARE
  n_cleared int;
  n_fixed int;
  n_dupes int;
BEGIN
  SELECT count(*) FILTER (WHERE public.normalise_ng_phone(phone) IS NULL),
         count(*) FILTER (WHERE public.normalise_ng_phone(phone) IS NOT NULL
                            AND public.normalise_ng_phone(phone) <> phone)
    INTO n_cleared, n_fixed
  FROM public.users
  WHERE phone IS NOT NULL;

  UPDATE public.users
     SET phone = public.normalise_ng_phone(phone)
   WHERE phone IS NOT NULL
     AND phone IS DISTINCT FROM public.normalise_ng_phone(phone);

  -- Same real number on several accounts: keep it on the oldest account
  -- (admins first), clear it on the others. Numbers aren't verified yet,
  -- so the owners can add it back in My Profile.
  WITH ranked AS (
    SELECT id, row_number() OVER (
             PARTITION BY phone
             ORDER BY (role = 'admin') DESC, id
           ) AS rn
    FROM public.users
    WHERE phone IS NOT NULL
  )
  UPDATE public.users u SET phone = NULL
    FROM ranked r
   WHERE u.id = r.id AND r.rn > 1;
  GET DIAGNOSTICS n_dupes = ROW_COUNT;

  RAISE NOTICE 'Phone numbers: % empty/invalid cleared, % reformatted to +234, % duplicates cleared',
    n_cleared, n_fixed, n_dupes;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS users_phone_key
  ON public.users (phone)
  WHERE phone IS NOT NULL;

-- Only accept the +234 form the app stores
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_phone_format;
ALTER TABLE public.users ADD CONSTRAINT users_phone_format
  CHECK (phone IS NULL OR phone ~ '^\+234[789][01][0-9]{8}$');

-- Browser users can't change these (role/business/username/email from 08,
-- plus phone and active session)
CREATE OR REPLACE FUNCTION public.protect_user_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND (
       NEW.role              IS DISTINCT FROM OLD.role
    OR NEW.business_id       IS DISTINCT FROM OLD.business_id
    OR NEW.username          IS DISTINCT FROM OLD.username
    OR NEW.email             IS DISTINCT FROM OLD.email
    OR NEW.phone             IS DISTINCT FROM OLD.phone
    OR NEW.active_session_id IS DISTINCT FROM OLD.active_session_id
  ) THEN
    RAISE EXCEPTION 'role, business, username, email, phone and session can only be changed by the server'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS users_protect_fields ON public.users;
CREATE TRIGGER users_protect_fields
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.protect_user_fields();

-- Check: every account, and how many have a phone number now
SELECT count(*) AS accounts,
       count(phone) AS with_phone
FROM public.users;
