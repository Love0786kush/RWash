-- Replace the security-definer view with a sanitized, RLS-protected table.
-- Client reads stay identical (`.from('public_settings')`) while secrets never
-- leave the database. A trigger keeps the public copy in sync with `settings`.

DROP VIEW IF EXISTS public.public_settings;

CREATE TABLE IF NOT EXISTS public.public_settings (
  id integer PRIMARY KEY,
  business_name text,
  phone_number text,
  email text,
  address text,
  logo_url text,
  working_hours text,
  auto_new_user_discount_enabled boolean,
  auto_new_user_discount_amount numeric,
  whatsapp_support_number text,
  updated_at timestamptz,
  social_links jsonb
);

ALTER TABLE public.public_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public read settings" ON public.public_settings;
CREATE POLICY "public read settings" ON public.public_settings
  FOR SELECT TO anon, authenticated USING (true);

REVOKE ALL ON public.public_settings FROM PUBLIC;
GRANT SELECT ON public.public_settings TO anon, authenticated;
GRANT ALL ON public.public_settings TO service_role;

CREATE OR REPLACE FUNCTION public.sync_public_settings()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_social jsonb := COALESCE(NEW.social_links, '{}'::jsonb)
    - 'omni_otp' - 'httpsms' - 'captcha_secret_key';
BEGIN
  INSERT INTO public.public_settings (
    id, business_name, phone_number, email, address, logo_url, working_hours,
    auto_new_user_discount_enabled, auto_new_user_discount_amount,
    whatsapp_support_number, updated_at, social_links
  ) VALUES (
    NEW.id, NEW.business_name, NEW.phone_number, NEW.email, NEW.address,
    NEW.logo_url, NEW.working_hours, NEW.auto_new_user_discount_enabled,
    NEW.auto_new_user_discount_amount, NEW.whatsapp_support_number,
    NEW.updated_at, v_social
  )
  ON CONFLICT (id) DO UPDATE SET
    business_name = EXCLUDED.business_name,
    phone_number = EXCLUDED.phone_number,
    email = EXCLUDED.email,
    address = EXCLUDED.address,
    logo_url = EXCLUDED.logo_url,
    working_hours = EXCLUDED.working_hours,
    auto_new_user_discount_enabled = EXCLUDED.auto_new_user_discount_enabled,
    auto_new_user_discount_amount = EXCLUDED.auto_new_user_discount_amount,
    whatsapp_support_number = EXCLUDED.whatsapp_support_number,
    updated_at = EXCLUDED.updated_at,
    social_links = EXCLUDED.social_links;
  RETURN NEW;
END; $$;

REVOKE EXECUTE ON FUNCTION public.sync_public_settings() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_public_settings() TO service_role, postgres;

DROP TRIGGER IF EXISTS settings_sync_public ON public.settings;
CREATE TRIGGER settings_sync_public AFTER INSERT OR UPDATE ON public.settings
  FOR EACH ROW EXECUTE FUNCTION public.sync_public_settings();

INSERT INTO public.public_settings (
  id, business_name, phone_number, email, address, logo_url, working_hours,
  auto_new_user_discount_enabled, auto_new_user_discount_amount,
  whatsapp_support_number, updated_at, social_links
)
SELECT
  id, business_name, phone_number, email, address, logo_url, working_hours,
  auto_new_user_discount_enabled, auto_new_user_discount_amount,
  whatsapp_support_number, updated_at,
  COALESCE(social_links, '{}'::jsonb) - 'omni_otp' - 'httpsms' - 'captcha_secret_key'
FROM public.settings
ON CONFLICT (id) DO UPDATE SET
  business_name = EXCLUDED.business_name,
  phone_number = EXCLUDED.phone_number,
  email = EXCLUDED.email,
  address = EXCLUDED.address,
  logo_url = EXCLUDED.logo_url,
  working_hours = EXCLUDED.working_hours,
  auto_new_user_discount_enabled = EXCLUDED.auto_new_user_discount_enabled,
  auto_new_user_discount_amount = EXCLUDED.auto_new_user_discount_amount,
  whatsapp_support_number = EXCLUDED.whatsapp_support_number,
  updated_at = EXCLUDED.updated_at,
  social_links = EXCLUDED.social_links;

-- Service-only tables: explicit deny policies to satisfy the no-policy linter.
DROP POLICY IF EXISTS "no client access" ON public.rate_limit_events;
CREATE POLICY "no client access" ON public.rate_limit_events
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "no client access" ON public.webhook_events;
CREATE POLICY "no client access" ON public.webhook_events
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
