-- Flat-rupee catalogue discounts alongside percentage discounts.
--
-- Admins can now discount a service either by percent (`discount_percent`)
-- or by a straight rupee amount (`discount_amount`); the flat amount wins
-- when both are set. `offer_price` remains the rounded customer price and
-- is maintained by the trigger below.

alter table public.services
  add column if not exists discount_amount numeric not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.services'::regclass
      and conname = 'services_discount_amount_check'
  ) then
    alter table public.services
      add constraint services_discount_amount_check
      check (discount_amount >= 0);
  end if;
end
$$;

create or replace function public.sync_service_offer_price()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.discount_amount > 0 then
    new.offer_price := greatest(0, round(new.price - new.discount_amount));
  elsif new.discount_percent > 0 then
    new.offer_price := greatest(
      0,
      round(new.price * (1 - (new.discount_percent::numeric / 100)))
    );
  else
    new.offer_price := null;
  end if;

  return new;
end;
$$;

drop trigger if exists services_sync_offer_price on public.services;
create trigger services_sync_offer_price
before insert or update of price, discount_percent, discount_amount on public.services
for each row
execute function public.sync_service_offer_price();

-- Backfill through the trigger used for future writes.
update public.services
set discount_amount = discount_amount;

comment on column public.services.discount_amount is
  'Flat rupee catalogue discount. When > 0 it wins over discount_percent; offer_price is maintained by the trigger.';
