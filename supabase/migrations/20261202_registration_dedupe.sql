-- Registration dedupe across web + app.
-- One account per normalized email / phone across profiles and customers.

CREATE OR REPLACE FUNCTION public.normalized_phone(p_phone text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT NULLIF(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), '')
$$;

UPDATE public.customers SET phone = NULL WHERE phone IS NOT NULL AND btrim(phone) = '';

CREATE UNIQUE INDEX IF NOT EXISTS customers_email_unique ON public.customers (lower(email)) WHERE email IS NOT NULL AND btrim(email) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS customers_phone_unique ON public.customers (public.normalized_phone(phone)) WHERE phone IS NOT NULL AND btrim(phone) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_unique ON public.profiles (lower(email)) WHERE email IS NOT NULL AND btrim(email) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS profiles_phone_unique ON public.profiles (public.normalized_phone(phone_number)) WHERE phone_number IS NOT NULL AND btrim(phone_number) <> '';

CREATE OR REPLACE FUNCTION public.check_registration(p_email text DEFAULT NULL, p_phone text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_phone text := public.normalized_phone(p_phone);
  v_email_exists boolean := false;
  v_phone_exists boolean := false;
BEGIN
  IF v_email <> '' THEN
    SELECT EXISTS (
      SELECT 1 FROM auth.users u WHERE lower(u.email) = v_email
      UNION ALL SELECT 1 FROM public.profiles p WHERE lower(p.email) = v_email
      UNION ALL SELECT 1 FROM public.customers c WHERE lower(c.email) = v_email
    ) INTO v_email_exists;
  END IF;

  IF v_phone IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM auth.users u WHERE public.normalized_phone(u.phone) = v_phone
      UNION ALL SELECT 1 FROM public.profiles p WHERE public.normalized_phone(p.phone_number) = v_phone
      UNION ALL SELECT 1 FROM public.customers c WHERE public.normalized_phone(c.phone) = v_phone
    ) INTO v_phone_exists;
  END IF;

  RETURN jsonb_build_object(
    'exists', v_email_exists OR v_phone_exists,
    'byEmail', v_email_exists,
    'byPhone', v_phone_exists
  );
END; $$;

REVOKE EXECUTE ON FUNCTION public.check_registration(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_registration(text, text) TO anon, authenticated, service_role;
