-- zzzzz_audit_fixes_2026-12-06.sql
-- -----------------------------------------------------------------------------
-- Security & QA audit follow-up (docs/SECURITY_AUDIT_REPORT_2026-12-06.md),
-- DB part. Idempotent: safe to re-run.
--
-- WHAT THIS COVERS (live DB was inspected first on 2026-12-06):
--   * M1/M2/M3 were already fixed live (settings admin-only, captcha_secret_key
--     already only in secure_settings, profiles/customers inserts already
--     tight, workers table absent, first-user->Admin absent). The guards below
--     keep them fixed even if an old source migration is re-run.
--   * M6  defence-in-depth: self-update of a profile can no longer change role.
--   * L7  a device FCM token can never be re-assigned to another account
--         (closes the check-then-upsert race in register-fcm-token).
--   * L4  legacy "settings_read" landmine dropped if it ever exists.
-- Verified safe against zzzz_security_hardening_final.sql — nothing there is
-- regressed (no grants widened, no policy loosened).
-- -----------------------------------------------------------------------------

begin;

-- -----------------------------------------------------------------------------
-- 1. M1/L4 — settings is admin-only; drop the legacy open read policy if an
--    old migration re-created it. The client reads the sanitized
--    public_settings table (secrets are stripped by sync_public_settings).
-- -----------------------------------------------------------------------------
drop policy if exists "settings_read" on public.settings;
drop policy if exists "settings_admin_read" on public.settings;
create policy "settings_admin_read" on public.settings
  for select to authenticated
  using (public.is_admin());

-- Secrets must never live in the client-readable settings row (M1).
-- (Live check 2026-12-06: captcha_secret_key absent from settings.social_links
--  and present in secure_settings — this UPDATE is a no-op guard.)
update public.settings
set social_links = (coalesce(social_links, '{}'::jsonb) - 'captcha_secret_key' - 'omni_otp' - 'httpsms')
where social_links ? 'captcha_secret_key'
   or social_links ? 'omni_otp'
   or social_links ? 'httpsms';

-- -----------------------------------------------------------------------------
-- 2. M2 — workers table (staff PII): admin-only SELECT, if the table exists.
--    Live DB has no workers table; this is a guard for fresh environments.
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.workers') is not null then
    drop policy if exists "workers_authenticated" on public.workers;
    drop policy if exists "workers_admin_read" on public.workers;
    create policy "workers_admin_read" on public.workers
      for select to authenticated
      using (public.is_admin());
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3. M3 — tighten the legacy open insert policies if they exist (live DB has
--    the tight variants already: "own profile insert" / "own customer insert").
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_policies
             where schemaname = 'public' and tablename = 'profiles'
               and policyname = 'profiles_insert') then
    drop policy "profiles_insert" on public.profiles;
    create policy "profiles_insert" on public.profiles
      for insert to authenticated
      with check (auth.uid() = id and auth.role() = 'authenticated');
  end if;

  if exists (select 1 from pg_policies
             where schemaname = 'public' and tablename = 'customers'
               and policyname = 'customers_insert') then
    drop policy "customers_insert" on public.customers;
    create policy "customers_insert" on public.customers
      for insert to authenticated
      with check (
        auth.role() = 'authenticated'
        and (public.is_admin() or user_id = auth.uid() or profile_id = auth.uid())
      );
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 4. M6 — defence in depth on self-update of profiles: the only guard against
--    `UPDATE profiles SET role = 'Admin'` was the guard_profile_role trigger.
--    The self-update policy now also requires the NEW row's role to equal the
--    caller's stored role (read via a SECURITY DEFINER helper that bypasses RLS
--    and sees the pre-statement snapshot — no policy recursion).
-- -----------------------------------------------------------------------------
create or replace function public.own_profile_role()
returns text
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select role::text from public.profiles where id = auth.uid();
$$;

revoke execute on function public.own_profile_role() from public, anon;
grant execute on function public.own_profile_role() to authenticated;

drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role is not distinct from public.own_profile_role()
  );

-- Note: admins can still legitimately change any role through the permissive
-- "admin all profiles" policy (is_admin()); guard_profile_role keeps guarding
-- both paths at trigger level. This is additive defence in depth.

-- -----------------------------------------------------------------------------
-- 5. L7 — FCM token ownership is immutable after first registration.
--    Closes the check-then-upsert race: even if two requests interleave, an
--    INSERT ... ON CONFLICT (upsert) can never move a token to another account.
-- -----------------------------------------------------------------------------
create or replace function public.keep_original_fcm_token_owner()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    new.user_id := old.user_id; -- original owner keeps the token forever
  end if;
  return new;
end;
$$;

revoke execute on function public.keep_original_fcm_token_owner() from public, anon, authenticated;

drop trigger if exists fcm_token_owner_immutable on public.user_fcm_tokens;
create trigger fcm_token_owner_immutable
  before update on public.user_fcm_tokens
  for each row
  execute function public.keep_original_fcm_token_owner();

-- -----------------------------------------------------------------------------
-- 6. Policy hygiene: remove duplicate/legacy open SELECT policy names if an
--    older migration re-created them (public_settings stays readable — the
--    row is sanitized by design; keep exactly one policy).
-- -----------------------------------------------------------------------------
drop policy if exists "public read settings" on public.public_settings;

commit;

-- -----------------------------------------------------------------------------
-- Verification (run manually, read-only):
--   select tablename, policyname, cmd, qual from pg_policies
--    where schemaname='public' and tablename in
--      ('settings','profiles','customers','user_fcm_tokens','public_settings')
--    order by 1,2;
-- Expected: settings -> admin only; profiles self-insert/update own-or-admin;
--           user_fcm_tokens -> own/admin; public_settings -> public read.
-- -----------------------------------------------------------------------------
