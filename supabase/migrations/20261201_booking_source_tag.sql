-- Bookings now carry an explicit source tag: app or website.
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS booking_source text;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bookings_booking_source_check') THEN
    ALTER TABLE public.bookings ADD CONSTRAINT bookings_booking_source_check
      CHECK (booking_source IN ('app', 'website'));
  END IF;
END $$;

-- Backfill legacy rows that were synced from Android.
UPDATE public.bookings SET booking_source = 'app'
WHERE sync_source ILIKE '%android%' OR sync_source ILIKE '%app%';
UPDATE public.bookings SET booking_source = 'website' WHERE booking_source IS NULL;

-- Future inserts: honour explicit source, otherwise infer from sync_source.
CREATE OR REPLACE FUNCTION public.set_booking_source()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.booking_source IS NULL THEN
    IF NEW.sync_source ILIKE '%android%' OR NEW.sync_source ILIKE '%app%' THEN
      NEW.booking_source := 'app';
    ELSE
      NEW.booking_source := 'website';
    END IF;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS bookings_set_source ON public.bookings;
CREATE TRIGGER bookings_set_source BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.set_booking_source();
