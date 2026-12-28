-- Service catalogue discounts.
--
-- `price` remains the regular/list price. `discount_percent` is the admin's
-- percentage input and `offer_price` is the rounded integer price the customer
-- pays before any booking coupon. A trigger keeps the stored offer consistent
-- even when a service is changed outside the admin UI.

alter table public.services
  add column if not exists discount_percent integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.services'::regclass
      and conname = 'services_discount_percent_check'
  ) then
    alter table public.services
      add constraint services_discount_percent_check
      check (discount_percent between 0 and 100);
  end if;
end
$$;

-- Preserve any offer prices that predate the percentage field.
update public.services
set discount_percent = greatest(
  0,
  least(100, round((1 - (offer_price / nullif(price, 0))) * 100)::integer)
)
where offer_price is not null
  and price > 0
  and discount_percent = 0;

create or replace function public.sync_service_offer_price()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.discount_percent > 0 then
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
before insert or update of price, discount_percent on public.services
for each row
execute function public.sync_service_offer_price();

-- Backfill through the same trigger used for future writes.
update public.services
set discount_percent = discount_percent;

comment on column public.services.discount_percent is
  'Whole-number catalogue discount from 0 to 100. price is the original price; offer_price is the rounded final price.';
comment on column public.services.offer_price is
  'Rounded customer price after the catalogue discount, before booking coupons. Maintained by services_sync_offer_price.';
