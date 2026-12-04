-- Customers carry the source of their first login/booking: app or website.
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS first_login_source text;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customers_first_login_source_check') THEN
    ALTER TABLE public.customers ADD CONSTRAINT customers_first_login_source_check
      CHECK (first_login_source IN ('app', 'website'));
  END IF;
END $$;

UPDATE public.customers c SET first_login_source = 'app'
WHERE EXISTS (
  SELECT 1 FROM public.bookings b
  WHERE b.customer_id = c.id AND b.booking_source = 'app'
);
UPDATE public.customers SET first_login_source = 'website' WHERE first_login_source IS NULL;
