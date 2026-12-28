-- zzzzz_client_security_hardening.sql
-- -----------------------------------------------------------------------------
-- Client-side audit follow-up (production hardening).
--
-- WHY THIS FILE EXISTS
-- zzzz_security_hardening_final.sql removes legacy open policies by name
-- PATTERN. A few policies do not match those patterns and therefore survive
-- into the final schema state:
--   * "settings_read"                         -> any authenticated user could read
--                                                the raw settings row (legacy
--                                                social_links / api keys).
--   * "Allow public select on subscriptions"  -> ANONYMOUS read of every
--                                                customer's subscription.
--   * "workers_authenticated"                 -> any signed-in customer could read
--                                                staff name / phone / email.
--   * "public read reviews"                   -> created by zzzz with USING(true),
--                                                exposing unpublished reviews.
--   * "payments_insert"                       -> customers could insert forged
--                                                status='Success' payment rows.
--   * "Allow public read access to campaigns" -> legacy campaigns table readable
--                                                by anonymous users.
--
-- This migration is named so it sorts AFTER zzzz_security_hardening_final.sql
-- and is idempotent (safe to re-run).
-- Apply with:  supabase db push   (never paste SQL manually into the dashboard)
-- -----------------------------------------------------------------------------

begin;

-- -----------------------------------------------------------------------------
-- 1. settings — raw table is admin-only. The client app reads the sanitized
--    public_settings table instead.
-- -----------------------------------------------------------------------------
drop policy if exists "settings_read" on public.settings;

create policy "settings_admin_read" on public.settings
  for select to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 2. subscriptions — a customer may read only their own subscription rows.
-- -----------------------------------------------------------------------------
drop policy if exists "Allow public select on subscriptions" on public.subscriptions;
drop policy if exists "public read subscriptions" on public.subscriptions;
drop policy if exists "Allow public insert/update/delete on subscriptions" on public.subscriptions;
drop policy if exists "subscriptions_own_read" on public.subscriptions;

create policy "subscriptions_own_read" on public.subscriptions
  for select to authenticated
  using (
    public.is_admin()
    or customer_id in (
      select c.id from public.customers c
      where c.user_id = (select auth.uid()) or c.profile_id = (select auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- 3. workers — staff PII (name / phone / email) is admin-only.
-- -----------------------------------------------------------------------------
drop policy if exists "workers_authenticated" on public.workers;

create policy "workers_admin_read" on public.workers
  for select to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. reviews — only PUBLISHED reviews are public; unpublished stay admin-only.
-- -----------------------------------------------------------------------------
drop policy if exists "public read reviews" on public.reviews;
drop policy if exists "reviews_public_read" on public.reviews;

create policy "reviews_public_read" on public.reviews
  for select to anon, authenticated
  using (is_published = true or public.is_admin());

-- -----------------------------------------------------------------------------
-- 5. payments — customers can no longer write payment rows at all.
--    Payment records are written by the Cashfree edge functions (service role)
--    or by admins, so revenue reports can never be forged from the client.
-- -----------------------------------------------------------------------------
drop policy if exists "payments_insert" on public.payments;

create policy "payments_insert" on public.payments
  for insert to authenticated
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 6. legacy campaigns table — no anonymous listing of campaign audiences.
-- -----------------------------------------------------------------------------
do $$
declare
  p record;
begin
  if to_regclass('public.campaigns') is not null then
    for p in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = 'campaigns'
    loop
      execute format('drop policy if exists %I on public.campaigns', p.policyname);
    end loop;

    create policy "campaigns_admin_read" on public.campaigns
      for select to authenticated
      using (public.is_admin());
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 7. notification_campaigns — keep admin-only access (drops any leftover
--    anon / authenticated read of target_user_ids).
-- -----------------------------------------------------------------------------
do $$
declare
  p record;
begin
  if to_regclass('public.notification_campaigns') is not null then
    for p in
      select policyname from pg_policies
      where schemaname = 'public'
        and tablename = 'notification_campaigns'
        and policyname not in ('campaigns_admin', 'Admins can manage campaigns')
    loop
      execute format('drop policy if exists %I on public.notification_campaigns', p.policyname);
    end loop;

    create policy "campaigns_admin_read" on public.notification_campaigns
      for select to authenticated
      using (public.is_admin());
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 8. Grant hygiene (belt & braces): anonymous users get no row access to the
--    sensitive tables, even if a future migration re-creates a loose policy.
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['settings', 'subscriptions', 'workers', 'payments'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on public.%I from anon', t);
      execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    end if;
  end loop;
end $$;

commit;
