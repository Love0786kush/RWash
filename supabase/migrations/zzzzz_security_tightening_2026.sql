-- Security tightening (audit 2026-12-20).
--
-- 1. Sensitive tables had a blanket SELECT grant for `anon`. RLS already
--    denied anon rows (no anon policies exist), but the grant is removed
--    as defence-in-depth so a future permissive policy cannot expose them.
-- 2. Catalogue public-read policies were `qual = true`, exposing inactive
--    services and hidden banners through the Data API. They now only
--    expose live rows; admins keep full access via their ALL policies.

revoke select on public.bookings, public.customers, public.coupons, public.subscriptions from anon;

alter policy "public read services" on public.services
  using (status = 'Active');

alter policy "public read banners" on public.banners
  using (is_visible = true);
