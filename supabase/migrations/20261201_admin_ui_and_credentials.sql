-- Admin UI preferences and optional credential mirror.
-- Passwords remain managed by Supabase Auth; admin_credentials stores a bcrypt
-- hash mirror only for admin-side record keeping, never exposed to client roles.

CREATE TABLE IF NOT EXISTS public.admin_ui_settings (
  admin_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  avatar_url text,
  theme_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  custom_colors jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_ui_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin own ui settings" ON public.admin_ui_settings;
CREATE POLICY "admin own ui settings" ON public.admin_ui_settings
  FOR ALL TO authenticated
  USING (admin_id = auth.uid() AND public.is_admin())
  WITH CHECK (admin_id = auth.uid() AND public.is_admin());
REVOKE ALL ON public.admin_ui_settings FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_ui_settings TO authenticated;

CREATE TABLE IF NOT EXISTS public.admin_credentials (
  admin_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_credentials ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin own credentials" ON public.admin_credentials;
CREATE POLICY "admin own credentials" ON public.admin_credentials
  FOR ALL TO authenticated
  USING (admin_id = auth.uid() AND public.is_admin())
  WITH CHECK (admin_id = auth.uid() AND public.is_admin());
REVOKE ALL ON public.admin_credentials FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_credentials TO service_role;
