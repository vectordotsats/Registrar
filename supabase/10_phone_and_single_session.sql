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
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS active_session_id uuid;

-- Same number can't belong to two accounts
DO $$
DECLARE
  dupes text;
BEGIN
  SELECT string_agg(format('%s (%s accounts)', phone, n), ', ') INTO dupes
  FROM (SELECT phone, count(*) AS n FROM public.users
        WHERE phone IS NOT NULL GROUP BY phone HAVING count(*) > 1) d;
  IF dupes IS NOT NULL THEN
    RAISE EXCEPTION 'These phone numbers are on more than one account — clear the extras, then re-run: %', dupes;
  END IF;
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

-- Check
SELECT count(*) AS accounts,
       count(phone) AS with_phone
FROM public.users;
