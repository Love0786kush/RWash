-- Platform-aware admin settings + FCM push notifications
-- Everything is stored in Supabase; the admin UI shows only real rows.

-- settings.social_links (JSONB) holds theme_config (website),
-- app_theme_config (Android app), active_platform and the four palette codes.

-- ── Campaigns ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notification_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  title text NOT NULL,
  body text NOT NULL,
  image_url text,
  small_icon text DEFAULT 'car',
  action_buttons jsonb NOT NULL DEFAULT '[]'::jsonb,
  deep_link text DEFAULT '/',
  timer_expiry timestamptz,
  category text NOT NULL DEFAULT 'Promotional',
  priority text NOT NULL DEFAULT 'High',
  sound boolean NOT NULL DEFAULT true,
  vibration boolean NOT NULL DEFAULT true,
  target_audience text NOT NULL DEFAULT 'all',
  target_user_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  target_segment text,
  target_topic text,
  scheduled_time timestamptz,
  status text NOT NULL DEFAULT 'Draft',
  platform text NOT NULL DEFAULT 'both' CHECK (platform IN ('app', 'website', 'both')),
  total_targeted integer NOT NULL DEFAULT 0,
  successfully_sent integer NOT NULL DEFAULT 0,
  failed_send integer NOT NULL DEFAULT 0,
  clicked integer NOT NULL DEFAULT 0,
  error_log text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS campaign_platform_idx ON public.notification_campaigns(platform);
CREATE INDEX IF NOT EXISTS campaign_status_idx ON public.notification_campaigns(status);
CREATE INDEX IF NOT EXISTS campaign_created_at_idx ON public.notification_campaigns(created_at DESC);

-- ── Device tokens ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_fcm_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fcm_token text NOT NULL UNIQUE,
  user_id uuid,
  customer_id uuid,
  device_type text NOT NULL DEFAULT 'web' CHECK (device_type IN ('web', 'android', 'ios')),
  device_model text,
  app_version text,
  is_active boolean NOT NULL DEFAULT true,
  last_used_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS fcm_tokens_device_type_idx ON public.user_fcm_tokens(device_type);
CREATE INDEX IF NOT EXISTS fcm_tokens_user_id_idx ON public.user_fcm_tokens(user_id);
CREATE INDEX IF NOT EXISTS fcm_tokens_active_idx ON public.user_fcm_tokens(is_active);

-- ── Row level security ─────────────────────────────────────────────────────────
ALTER TABLE public.notification_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_fcm_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can manage campaigns" ON public.notification_campaigns;
DROP POLICY IF EXISTS "Admins can manage campaigns" ON public.notification_campaigns;
CREATE POLICY "Admins can manage campaigns"
  ON public.notification_campaigns FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'Admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'Admin'
    )
  );

DROP POLICY IF EXISTS "Users can manage their own tokens" ON public.user_fcm_tokens;
CREATE POLICY "Users can manage their own tokens"
  ON public.user_fcm_tokens FOR ALL
  TO authenticated
  USING (auth.uid() = user_id OR auth.uid() = customer_id)
  WITH CHECK (auth.uid() = user_id OR auth.uid() = customer_id);

-- Admin needs to see which users have active tokens so it can target them.
DROP POLICY IF EXISTS "Admins can view all FCM tokens" ON public.user_fcm_tokens;
CREATE POLICY "Admins can view all FCM tokens"
  ON public.user_fcm_tokens FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'Admin'
    )
  );

-- The Data API needs explicit grants in addition to RLS.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notification_campaigns TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_fcm_tokens TO authenticated;

-- Keep tokens the Android app already registered in public.device_tokens.
INSERT INTO public.user_fcm_tokens (
  user_id, fcm_token, device_type, app_version, is_active, last_used_at, created_at
)
SELECT
  dt.user_id,
  dt.device_token,
  CASE
    WHEN lower(dt.platform) IN ('android', 'ios') THEN lower(dt.platform)
    ELSE 'web'
  END,
  dt.app_id,
  true,
  dt.updated_at,
  dt.updated_at
FROM public.device_tokens dt
ON CONFLICT (fcm_token) DO NOTHING;

COMMENT ON COLUMN public.notification_campaigns.platform IS
  'Deliver to android/ios app, website web-push, or both.';
