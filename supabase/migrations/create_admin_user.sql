-- ====================================================================
-- ONE-OFF ADMIN BOOTSTRAP (no hardcoded identities)
-- Set the target account before running, e.g.:
--   select set_config('rwash.admin_email', 'admin@yourdomain.com', false);
-- Then run this file. Without the setting it is a no-op.
-- ====================================================================

do $$
declare
  v_email text := nullif(trim(current_setting('rwash.admin_email', true)), '');
begin
  if v_email is null then
    raise notice 'rwash.admin_email not set - admin bootstrap skipped';
    return;
  end if;

  -- 1. Confirm email so Supabase allows login immediately without email verification
  update auth.users
     set email_confirmed_at = coalesce(email_confirmed_at, now())
   where lower(email) = lower(v_email);

  -- 2. Make sure profile exists and set role to 'Admin'
  insert into public.profiles (id, full_name, email, role)
  select id, 'Admin', email, 'Admin'
    from auth.users
   where lower(email) = lower(v_email)
  on conflict (id) do update set role = 'Admin';

  -- 3. Register user in the legacy admins table when it exists
  if to_regclass('public.admins') is not null then
    execute $sql$
      insert into public.admins (id, email)
      select id, email from public.profiles where lower(email) = lower($1)
      on conflict (id) do nothing
    $sql$ using v_email;
  end if;
end $$;

-- 4. Verify status for the configured account
select p.id, p.full_name, p.email, p.role, u.email_confirmed_at
  from public.profiles p
  join auth.users u on u.id = p.id
 where lower(p.email) = lower(coalesce(nullif(trim(current_setting('rwash.admin_email', true)), ''), '__unset__'));
