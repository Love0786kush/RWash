-- Security hardening — 29 Nov 2026
-- Supabase Security Advisor fixes + checklist items: RLS, IDOR, admin audit, CORS-adjacent DB surface.

-- 1. Stable search paths for SECURITY DEFINER functions
ALTER FUNCTION public.set_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION public.handle_new_user() SET search_path = public, pg_temp;
ALTER FUNCTION public.is_admin() SET search_path = public, pg_temp;
ALTER FUNCTION public.log_app_event(text,text,text,text,text,jsonb) SET search_path = public, pg_temp;
ALTER FUNCTION public.ensure_customer_for_current_user(text,text,text) SET search_path = public, pg_temp;
ALTER FUNCTION public.sync_customer_bundle(jsonb,jsonb,jsonb,jsonb) SET search_path = public, pg_temp;
ALTER FUNCTION public.sync_customer_bundle(jsonb,jsonb,jsonb,jsonb,jsonb) SET search_path = public, pg_temp;

-- 2. Internal trigger/helper functions must not be callable over REST (PUBLIC grant is the real grant)
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC;
-- RLS policies call is_admin(), so client roles need EXECUTE on the helper.
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.log_app_event(text,text,text,text,text,jsonb) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.ensure_customer_for_current_user(text,text,text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.sync_customer_bundle(jsonb,jsonb,jsonb,jsonb) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.sync_customer_bundle(jsonb,jsonb,jsonb,jsonb,jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.log_app_event(text,text,text,text,text,jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ensure_customer_for_current_user(text,text,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_customer_bundle(jsonb,jsonb,jsonb,jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_customer_bundle(jsonb,jsonb,jsonb,jsonb,jsonb) TO authenticated, service_role;

-- 3. Admin audit log: admins can read; writers use service role / SECURITY DEFINER helpers
DROP POLICY IF EXISTS "Admins can read audit log" ON public.admin_audit_log;
CREATE POLICY "Admins can read audit log" ON public.admin_audit_log FOR SELECT TO authenticated
  USING (public.is_admin());

-- 4. App events: authorise via profile role, not app_metadata
DROP POLICY IF EXISTS "app_events_admin_read" ON public.app_events;
CREATE POLICY "app_events_admin_read" ON public.app_events FOR SELECT TO authenticated
  USING (public.is_admin());

-- 5. Views must enforce the caller's RLS, not the creator's
ALTER VIEW public.users SET (security_invoker = true);
ALTER VIEW public.app_notification_delivery SET (security_invoker = true);
ALTER VIEW public.app_device_health SET (security_invoker = true);
ALTER VIEW public.app_feature_health SET (security_invoker = true);

-- 6. Replace permissive `public ALL` policies with role/owner-scoped policies.
-- Dropped: admins, banners, blogs, bookings, customers, gallery, notifications,
-- offers, profiles, reviews, service_categories, services, settings,
-- subscription_plans, subscriptions, vehicles (all old `Allow public ...` / `Allow all ...`).
CREATE POLICY "public read banners" ON public.banners FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "public read blogs" ON public.blogs FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "public read gallery" ON public.gallery FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "public read offers" ON public.offers FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "public read reviews" ON public.reviews FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "public read service_categories" ON public.service_categories FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "public read services" ON public.services FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "public read settings" ON public.settings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "public read subscription_plans" ON public.subscription_plans FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "admin all admins" ON public.admins FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
-- Same `admin all <table>` policy was created for every table in the drop list.

CREATE POLICY "own profile select" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "own profile write" ON public.profiles FOR ALL TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "own customer all" ON public.customers FOR ALL TO authenticated
  USING (user_id = auth.uid() OR profile_id = auth.uid())
  WITH CHECK (user_id = auth.uid() OR profile_id = auth.uid());
CREATE POLICY "own vehicle all" ON public.vehicles FOR ALL TO authenticated
  USING (customer_id IN (SELECT c.id FROM public.customers c WHERE c.user_id = auth.uid() OR c.profile_id = auth.uid()))
  WITH CHECK (customer_id IN (SELECT c.id FROM public.customers c WHERE c.user_id = auth.uid() OR c.profile_id = auth.uid()));
CREATE POLICY "own booking all" ON public.bookings FOR ALL TO authenticated
  USING (customer_id IN (SELECT c.id FROM public.customers c WHERE c.user_id = auth.uid() OR c.profile_id = auth.uid()))
  WITH CHECK (customer_id IN (SELECT c.id FROM public.customers c WHERE c.user_id = auth.uid() OR c.profile_id = auth.uid()));
CREATE POLICY "own notification select" ON public.notifications FOR SELECT TO authenticated
  USING (customer_id IN (SELECT c.id FROM public.customers c WHERE c.user_id = auth.uid() OR c.profile_id = auth.uid()));
CREATE POLICY "own subscription select" ON public.subscriptions FOR SELECT TO authenticated
  USING (customer_id IN (SELECT c.id FROM public.customers c WHERE c.user_id = auth.uid() OR c.profile_id = auth.uid()));
CREATE POLICY "own review insert" ON public.reviews FOR INSERT TO authenticated
  WITH CHECK (customer_id IN (SELECT c.id FROM public.customers c WHERE c.user_id = auth.uid() OR c.profile_id = auth.uid()));

-- 7. Storage: remove anonymous upload/update/delete; admin gets scoped full access.
DROP POLICY IF EXISTS "Allow public uploads to assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow public updates to assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes to assets" ON storage.objects;
CREATE POLICY "admin storage all" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'rwash-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'rwash-images' AND public.is_admin());

-- 8. Server-side rate limiting for public and privileged Edge Functions.
CREATE TABLE IF NOT EXISTS public.rate_limit_events (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  bucket_key text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rate_limit_events_key_time_idx ON public.rate_limit_events (bucket_key, occurred_at DESC);
ALTER TABLE public.rate_limit_events ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.check_rate_limit(p_key text, p_max integer DEFAULT 10, p_window_seconds integer DEFAULT 60)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_count integer;
BEGIN
  IF p_key IS NULL OR length(p_key) > 200 THEN RETURN false; END IF;
  DELETE FROM public.rate_limit_events WHERE occurred_at < now() - (p_window_seconds || ' seconds')::interval;
  SELECT count(*) INTO v_count FROM public.rate_limit_events WHERE bucket_key = p_key;
  IF v_count >= p_max THEN RETURN false; END IF;
  INSERT INTO public.rate_limit_events (bucket_key) VALUES (p_key);
  RETURN true;
END; $$;
REVOKE EXECUTE ON FUNCTION public.check_rate_limit(text,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text,integer,integer) TO service_role;

-- 9. Public settings projection: brand/theme only, never provider credentials.
DROP POLICY IF EXISTS "public read settings" ON public.settings;
REVOKE ALL ON public.settings FROM anon;
DROP VIEW IF EXISTS public.public_settings;
CREATE VIEW public.public_settings AS
SELECT id, business_name, phone_number, email, address, logo_url, working_hours,
       auto_new_user_discount_enabled, auto_new_user_discount_amount,
       whatsapp_support_number, updated_at,
       COALESCE(social_links, '{}'::jsonb) - 'omni_otp' - 'httpsms' - 'captcha_secret_key' AS social_links
FROM public.settings;
ALTER VIEW public.public_settings SET (security_invoker = false);
REVOKE ALL ON public.public_settings FROM anon, authenticated;
GRANT SELECT ON public.public_settings TO anon, authenticated;

CREATE TABLE IF NOT EXISTS public.secure_settings (
  key text PRIMARY KEY,
  value text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.secure_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.secure_settings FROM anon;
GRANT ALL ON public.secure_settings TO authenticated, service_role;
DROP POLICY IF EXISTS "admin all secure settings" ON public.secure_settings;
CREATE POLICY "admin all secure settings" ON public.secure_settings FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.secure_settings (key, value)
SELECT 'omni_api_key', COALESCE(social_links #>> '{omni_otp,api_key}', '') FROM public.settings WHERE id = 1
ON CONFLICT (key) DO NOTHING;
INSERT INTO public.secure_settings (key, value) VALUES ('captcha_secret_key', '')
ON CONFLICT (key) DO NOTHING;
UPDATE public.settings
SET social_links = jsonb_set(social_links, '{omni_otp}', (social_links -> 'omni_otp') - 'api_key')
WHERE id = 1 AND social_links ? 'omni_otp';
UPDATE public.settings
SET social_links = jsonb_set(social_links, '{httpsms}', (social_links -> 'httpsms') - 'api_key')
WHERE id = 1 AND social_links ? 'httpsms';

REVOKE ALL ON public.notification_campaigns FROM anon;
REVOKE ALL ON public.user_fcm_tokens FROM anon;

-- 10. Webhook replay protection and admin action audit triggers.
CREATE TABLE IF NOT EXISTS public.webhook_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.webhook_events FROM anon, authenticated;
GRANT ALL ON public.webhook_events TO service_role;

CREATE OR REPLACE FUNCTION public.audit_admin_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_actor uuid := auth.uid(); v_id text;
BEGIN
  IF v_actor IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN v_id := OLD.id::text; ELSE v_id := NEW.id::text; END IF;
  INSERT INTO public.admin_audit_log (actor, action, target_type, target_id, metadata, source)
  VALUES (v_actor, 'admin_' || lower(TG_OP), TG_TABLE_NAME, v_id,
          jsonb_build_object('table', TG_TABLE_NAME), 'db_trigger');
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END; $$;
REVOKE EXECUTE ON FUNCTION public.audit_admin_change() FROM PUBLIC;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['services','bookings','customers','settings','notification_campaigns','offers','banners','reviews','subscriptions','profiles']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS audit_admin_changes ON public.%I', t);
    EXECUTE format('CREATE TRIGGER audit_admin_changes AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change()', t);
  END LOOP;
END $$;
