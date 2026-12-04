-- Push notification tracking: per-send logs and click counters.

CREATE TABLE IF NOT EXISTS public.notification_campaign_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.notification_campaigns(id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN ('sent','failed','clicked')),
  platform text NOT NULL DEFAULT 'both',
  user_id uuid,
  token_hint text,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notification_campaign_logs_campaign_created_idx
  ON public.notification_campaign_logs (campaign_id, created_at DESC);

ALTER TABLE public.notification_campaign_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read campaign logs" ON public.notification_campaign_logs;
CREATE POLICY "Admins can read campaign logs" ON public.notification_campaign_logs
  FOR SELECT TO authenticated USING (public.is_admin());
GRANT SELECT ON public.notification_campaign_logs TO authenticated;

CREATE OR REPLACE FUNCTION public.increment_campaign_click(p_campaign_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE public.notification_campaigns
     SET clicked = COALESCE(clicked, 0) + 1, updated_at = now()
   WHERE id = p_campaign_id;
END; $$;

REVOKE EXECUTE ON FUNCTION public.increment_campaign_click(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_campaign_click(uuid) TO service_role;
