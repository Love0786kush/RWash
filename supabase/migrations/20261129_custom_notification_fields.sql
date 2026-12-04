-- Custom notification fields: subtitle + live clock configuration.
-- Applied remotely under the name 20261129_custom_notification_fields.

ALTER TABLE public.notification_campaigns
  ADD COLUMN IF NOT EXISTS subtitle text,
  ADD COLUMN IF NOT EXISTS live_clock boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS clock_timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  ADD COLUMN IF NOT EXISTS clock_format text NOT NULL DEFAULT 'HH:mm:ss';
