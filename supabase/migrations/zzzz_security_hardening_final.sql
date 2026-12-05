-- ============================================================================
-- RWash final security hardening
-- Idempotent. Runs last (zzzz_ prefix) so a full migration replay always ends
-- in a safe state, regardless of what the legacy migrations re-opened.
--
-- Fixes:
--   * profiles.role self-promotion (customer -> Admin)
--   * customers counters / status tampering
--   * bookings payment / status / coupon / price tampering
--   * coupon minting by customers
--   * anon writes + TRUNCATE grants
--   * public / cross-folder storage writes
--   * public check_registration execution
--   * RLS left disabled by legacy migrations
-- ============================================================================
begin;

-- ----------------------------------------------------------------------------
-- 1. Trusted write helper
--    Trusted: service_role, SQL editor / migration runner (no JWT role),
--             or an existing admin. Everything else is treated as a customer.
-- ----------------------------------------------------------------------------
create or replace function public.rwash_is_trusted_write()
returns boolean
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select (auth.role() is null)
      or (coalesce(auth.role(), '') = 'service_role')
      or (auth.uid() is not null and public.is_admin());
$$;

grant execute on function public.rwash_is_trusted_write() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. profiles: role can never be set/changed by a customer
-- ----------------------------------------------------------------------------
create or replace function public.guard_profile_role()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if public.rwash_is_trusted_write() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.id := coalesce(new.id, auth.uid());
    if new.id is null or new.id <> auth.uid() then
      raise exception 'invalid profile id';
    end if;
    new.role := 'Customer';
  else
    new.id := old.id;
    new.role := old.role;
    new.created_at := old.created_at;
  end if;

  return new;
end;
$$;

drop trigger if exists guard_profile_role on public.profiles;
create trigger guard_profile_role
  before insert or update on public.profiles
  for each row execute function public.guard_profile_role();

-- ----------------------------------------------------------------------------
-- 3. customers: counters, status and ownership are server-controlled
-- ----------------------------------------------------------------------------
create or replace function public.guard_customer_write()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if public.rwash_is_trusted_write() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.profile_id := auth.uid();
    new.total_bookings := 0;
    new.total_spent := 0;
    new.loyalty_points := 0;
    new.status := 'Active';
  else
    new.user_id := old.user_id;
    new.profile_id := old.profile_id;
    new.total_bookings := old.total_bookings;
    new.total_spent := old.total_spent;
    new.loyalty_points := old.loyalty_points;
    new.status := old.status;
    new.created_at := old.created_at;
  end if;

  return new;
end;
$$;

drop trigger if exists guard_customer_write on public.customers;
create trigger guard_customer_write
  before insert or update on public.customers
  for each row execute function public.guard_customer_write();

-- ----------------------------------------------------------------------------
-- 4. bookings: status/payment/price/coupon are server-controlled.
--    Customers may only cancel their own booking.
-- ----------------------------------------------------------------------------
alter table public.bookings add column if not exists cancelled_at timestamptz;
alter table public.bookings add column if not exists cancel_reason text;

create or replace function public.guard_booking_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_coupon_id uuid;
  v_coupon_discount numeric := 0;
  v_service_price numeric := 0;
begin
  if public.rwash_is_trusted_write() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if auth.uid() is not null and new.customer_id is not null then
      if not exists (
        select 1 from public.customers c
        where c.id = new.customer_id
          and (c.user_id = auth.uid() or c.profile_id = auth.uid())
      ) then
        raise exception 'invalid customer';
      end if;
    end if;

    new.status := 'Pending';
    new.payment_status := 'pending';
    new.payment_amount := null;
    new.payment_reference := null;
    new.cashfree_order_id := null;
    new.payment_currency := 'INR';

    if new.service_id is not null then
      select coalesce(offer_price, price, 0)
        into v_service_price
        from public.services
       where id = new.service_id;
    end if;
    v_service_price := coalesce(v_service_price, 0);

    -- Validate the coupon server-side and consume it atomically.
    if new.coupon_code is not null and length(trim(new.coupon_code)) > 0 then
      select c.id, c.discount_amount
        into v_coupon_id, v_coupon_discount
        from public.coupons c
       where upper(trim(c.code)) = upper(trim(new.coupon_code))
         and coalesce(c.is_used, false) = false
         and (c.expires_at is null or c.expires_at > now())
         and (
           c.user_id = auth.uid()
           or c.customer_id = new.customer_id
           or (c.user_id is null and c.customer_id is null)
         )
       order by c.discount_amount desc
       limit 1;

      if v_coupon_id is not null then
        new.discount_amount := least(
          greatest(coalesce(v_coupon_discount, 0), 0),
          greatest(v_service_price, 0)
        );
        update public.coupons set is_used = true where id = v_coupon_id;
      else
        new.discount_amount := 0;
        new.coupon_code := null;
      end if;
    else
      new.discount_amount := 0;
    end if;

    -- Never allow an absurd client-supplied total.
    if new.price_breakdown is not null and jsonb_typeof(new.price_breakdown) = 'object' then
      new.price_breakdown := jsonb_set(
        new.price_breakdown,
        '{total}',
        to_jsonb(least(greatest(coalesce((new.price_breakdown->>'total')::numeric, 0), 0), 1000000)),
        true
      );
      new.price_breakdown := jsonb_set(
        new.price_breakdown,
        '{discount}',
        to_jsonb(greatest(coalesce(new.discount_amount, 0), 0)),
        true
      );
    end if;

    return new;
  end if;

  -- UPDATE: restore every protected column, then allow only a safe cancellation.
  new.customer_id := old.customer_id;
  new.service_id := old.service_id;
  new.booking_source := old.booking_source;
  new.booking_date := old.booking_date;
  new.booking_time := old.booking_time;
  new.payment_status := old.payment_status;
  new.payment_amount := old.payment_amount;
  new.payment_reference := old.payment_reference;
  new.cashfree_order_id := old.cashfree_order_id;
  new.payment_currency := old.payment_currency;
  new.discount_amount := old.discount_amount;
  new.coupon_code := old.coupon_code;
  new.price_breakdown := old.price_breakdown;
  new.add_ons := old.add_ons;
  new.client_id := old.client_id;
  new.display_id := old.display_id;
  new.sync_source := old.sync_source;
  new.sync_updated_at := old.sync_updated_at;

  if new.status is distinct from old.status then
    if new.status <> 'Cancelled' or old.status in ('Completed', 'Cancelled') then
      new.status := old.status;
    end if;
  end if;

  if new.status <> 'Cancelled' then
    new.cancelled_at := old.cancelled_at;
    new.cancel_reason := old.cancel_reason;
  end if;

  return new;
end;
$$;

drop trigger if exists guard_booking_write on public.bookings;
create trigger guard_booking_write
  before insert or update on public.bookings
  for each row execute function public.guard_booking_write();

-- Deleting a booking must never erase an active/paid job.
create or replace function public.guard_booking_delete()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if public.rwash_is_trusted_write() then
    return old;
  end if;

  if old.payment_status in ('paid', 'Paid', 'Partial')
     or old.status in ('Completed', 'In Progress', 'Accepted', 'Assigned', 'Confirmed') then
    raise exception 'cannot delete an active or paid booking';
  end if;

  return old;
end;
$$;

drop trigger if exists guard_booking_delete on public.bookings;
create trigger guard_booking_delete
  before delete on public.bookings
  for each row execute function public.guard_booking_delete();

-- ----------------------------------------------------------------------------
-- 5. Policy fixes (row ownership split from financial/identity columns)
-- ----------------------------------------------------------------------------
drop policy if exists "own profile write" on public.profiles;
drop policy if exists "own profile select" on public.profiles;
drop policy if exists "own profile insert" on public.profiles;
drop policy if exists "own profile update" on public.profiles;
create policy "own profile select" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "own profile insert" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "own profile update" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "own customer all" on public.customers;
drop policy if exists "own customer select" on public.customers;
drop policy if exists "own customer insert" on public.customers;
drop policy if exists "own customer update" on public.customers;
drop policy if exists "Customers can view own profile by profile_id or auth" on public.customers;
drop policy if exists "Customers can update own profile" on public.customers;
drop policy if exists "Customers can insert own profile" on public.customers;
create policy "own customer select" on public.customers
  for select to authenticated
  using (user_id = auth.uid() or profile_id = auth.uid());
create policy "own customer insert" on public.customers
  for insert to authenticated
  with check (user_id = auth.uid() or profile_id = auth.uid());
create policy "own customer update" on public.customers
  for update to authenticated
  using (user_id = auth.uid() or profile_id = auth.uid())
  with check (user_id = auth.uid() or profile_id = auth.uid());

drop policy if exists "own booking all" on public.bookings;
drop policy if exists "own booking select" on public.bookings;
drop policy if exists "own booking insert" on public.bookings;
drop policy if exists "own booking update" on public.bookings;
drop policy if exists "own booking delete" on public.bookings;
create policy "own booking select" on public.bookings
  for select to authenticated
  using (customer_id in (
    select c.id from public.customers c
    where c.user_id = auth.uid() or c.profile_id = auth.uid()
  ));
create policy "own booking insert" on public.bookings
  for insert to authenticated
  with check (customer_id in (
    select c.id from public.customers c
    where c.user_id = auth.uid() or c.profile_id = auth.uid()
  ));
create policy "own booking update" on public.bookings
  for update to authenticated
  using (customer_id in (
    select c.id from public.customers c
    where c.user_id = auth.uid() or c.profile_id = auth.uid()
  ))
  with check (customer_id in (
    select c.id from public.customers c
    where c.user_id = auth.uid() or c.profile_id = auth.uid()
  ));

drop policy if exists "Users can update own profile" on public.profiles;

-- Coupons: customers may only read their own/global coupons. Admin keeps full control.
drop policy if exists "coupons_insert_own" on public.coupons;
drop policy if exists "coupons_update_own" on public.coupons;
drop policy if exists "coupons_delete_own" on public.coupons;
drop policy if exists "coupons_select_own_or_global" on public.coupons;
drop policy if exists "admin all coupons" on public.coupons;
create policy "coupons_select_own_or_global" on public.coupons
  for select to authenticated
  using (
    user_id = auth.uid()
    or customer_id in (
      select c.id from public.customers c
      where c.user_id = auth.uid() or c.profile_id = auth.uid()
    )
    or (user_id is null and customer_id is null)
  );
create policy "admin all coupons" on public.coupons
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- 6. Remove legacy open policies that a fresh migration replay could recreate
-- ----------------------------------------------------------------------------
do $$
declare
  p record;
begin
  for p in
    select tablename, policyname
      from pg_policies
     where schemaname = 'public'
       and (
         policyname ilike 'allow all%'
         or policyname ilike 'allow_all%'
         or policyname ilike 'allow full access%'
         or policyname ilike 'allow public insert%'
         or policyname ilike 'allow public update%'
         or policyname ilike 'allow public delete%'
         or policyname ilike 'allow public uploads%'
         or policyname ilike 'allow public updates%'
         or policyname ilike 'allow authenticated uploads%'
         or policyname ilike 'allow authenticated updates%'
         or policyname ilike 'allow authenticated deletes%'
         or policyname ilike 'public and admin%'
         or policyname ilike 'public and app token%'
         or policyname ilike 'public can insert%'
         or policyname ilike 'public can update%'
         or policyname ilike 'public can delete%'
         or policyname ilike 'public insert%'
         or policyname ilike 'public update%'
         or policyname ilike 'public delete%'
         or policyname in (
           'Allow public select on profiles',
           'Allow public select on customers',
           'Allow public view vehicles',
           'Allow public view bookings',
           'Allow public view notifications',
           'Allow public read of customers',
           'Allow public read of profiles',
           'Allow public read of vehicles',
           'Allow public read of subscriptions',
           'Allow public read of coupons',
           'Allow public read access to settings',
           'Allow public read access to campaign logs',
           'Customers can view own profile by profile_id or auth'
         )
       )
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- Keep only the intended catalogue reads public.
do $$
declare
  t text;
begin
  foreach t in array array[
    'banners', 'blogs', 'gallery', 'offers', 'reviews',
    'services', 'service_categories', 'subscription_plans', 'public_settings'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists %I on public.%I', 'public read ' || t, t);
      execute format(
        'create policy %I on public.%I for select to anon, authenticated using (true)',
        'public read ' || t, t
      );
    end if;
  end loop;
end $$;

-- Re-enable RLS everywhere (legacy migrations disable it on some tables).
do $$
declare
  r record;
begin
  for r in
    select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p')
       and not c.relrowsecurity
  loop
    execute format('alter table public.%I enable row level security', r.relname);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 7. Storage: no public writes, no cross-folder writes, admin keeps its tools
-- ----------------------------------------------------------------------------
do $$
declare
  p record;
begin
  for p in
    select policyname
      from pg_policies
     where schemaname = 'storage'
       and tablename = 'objects'
       and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
       and ('anon' = any(roles) or 'public' = any(roles))
  loop
    execute format('drop policy if exists %I on storage.objects', p.policyname);
  end loop;
end $$;

drop policy if exists "rwash_images_read" on storage.objects;
drop policy if exists "rwash_images_insert" on storage.objects;
drop policy if exists "rwash_images_update" on storage.objects;
drop policy if exists "rwash_images_delete" on storage.objects;

create policy "rwash_images_read" on storage.objects
  for select to authenticated
  using (bucket_id = 'rwash-images');

create policy "rwash_images_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'rwash-images'
    and (
      public.is_admin()
      or ((storage.foldername(name))[1] in ('avatars', 'vehicles')
          and split_part(name, '/', 2) = auth.uid()::text)
    )
  );

create policy "rwash_images_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'rwash-images'
    and (
      public.is_admin()
      or ((storage.foldername(name))[1] in ('avatars', 'vehicles')
          and split_part(name, '/', 2) = auth.uid()::text)
    )
  )
  with check (
    bucket_id = 'rwash-images'
    and (
      public.is_admin()
      or ((storage.foldername(name))[1] in ('avatars', 'vehicles')
          and split_part(name, '/', 2) = auth.uid()::text)
    )
  );

create policy "rwash_images_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'rwash-images'
    and (
      public.is_admin()
      or ((storage.foldername(name))[1] in ('avatars', 'vehicles')
          and split_part(name, '/', 2) = auth.uid()::text)
    )
  );

-- ----------------------------------------------------------------------------
-- 8. Grant hygiene: anon never writes, nobody truncates
-- ----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p')
  loop
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from anon', r.relname);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', r.relname);
  end loop;

  for r in
    select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('v', 'm')
  loop
    execute format('revoke insert, update, delete on public.%I from anon, authenticated', r.relname);
  end loop;
end $$;

alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;

-- check_registration is an internal RPC; the Edge Function uses the service role.
revoke execute on function public.check_registration(text, text) from public, anon, authenticated;
grant execute on function public.check_registration(text, text) to service_role;

-- ----------------------------------------------------------------------------
-- 9. Payment status integrity (live default is lowercase)
-- ----------------------------------------------------------------------------
alter table public.bookings drop constraint if exists bookings_payment_status_check;
alter table public.bookings add constraint bookings_payment_status_check
  check (
    payment_status in (
      'pending', 'paid', 'failed', 'refunded',
      'Pending', 'Unpaid', 'Partial', 'Paid', 'Refunded'
    )
  );

-- ----------------------------------------------------------------------------
-- 10. System actions (payment webhook) have no human actor
-- ----------------------------------------------------------------------------
alter table public.admin_audit_log alter column actor drop not null;

-- ----------------------------------------------------------------------------
-- 11. Subscriptions: customers may only cancel their own subscription.
--     Plans/prices/dates stay server-controlled.
-- ----------------------------------------------------------------------------
create or replace function public.guard_subscription_write()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if public.rwash_is_trusted_write() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    raise exception 'subscriptions are created by the team';
  end if;

  new.customer_id := old.customer_id;
  new.plan_name := old.plan_name;
  new.price := old.price;
  new.billing_cycle := old.billing_cycle;
  new.start_date := old.start_date;
  new.end_date := old.end_date;
  new.created_at := old.created_at;

  if new.status is distinct from old.status then
    if not (new.status = 'Cancelled' and old.status = 'Active') then
      new.status := old.status;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists guard_subscription_write on public.subscriptions;
create trigger guard_subscription_write
  before insert or update on public.subscriptions
  for each row execute function public.guard_subscription_write();

drop policy if exists "own subscription update" on public.subscriptions;
create policy "own subscription update" on public.subscriptions
  for update to authenticated
  using (customer_id in (
    select c.id from public.customers c
    where c.user_id = auth.uid() or c.profile_id = auth.uid()
  ))
  with check (customer_id in (
    select c.id from public.customers c
    where c.user_id = auth.uid() or c.profile_id = auth.uid()
  ));

commit;
