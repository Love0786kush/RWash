-- OTP bookkeeping tables are server-only.
--
-- Every reader/writer is a Supabase Edge Function using the service-role key,
-- which bypasses RLS. Exposing these tables through the Data API would let
-- anyone with the anon key read OTP codes, rate-limit state and the audit log.
--
-- Idempotent: safe to re-run on any environment.

alter table public.otp_challenges   enable row level security;
alter table public.otp_rate_limits  enable row level security;
alter table public.otp_audit_log    enable row level security;

-- Defence in depth: remove the Data API privileges entirely. No policies are
-- added on purpose — only the service role may touch these tables.
revoke all on table public.otp_challenges  from anon, authenticated;
revoke all on table public.otp_rate_limits from anon, authenticated;
revoke all on table public.otp_audit_log   from anon, authenticated;
