-- Service gallery images (detail page).
--
-- Admins can attach up to 6 extra compressed images per service. Files live
-- in the public `rwash-images` bucket under `services/gallery/`. The main
-- `image_url` stays the cover; this array feeds the detail-page gallery.

alter table public.services
  add column if not exists gallery_images jsonb not null default '[]'::jsonb;

comment on column public.services.gallery_images is
  'Up to 6 extra gallery image URLs shown on the client service detail page (compressed uploads in rwash-images/services/gallery/).';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.services'::regclass
      and conname = 'services_gallery_images_check'
  ) then
    alter table public.services
      add constraint services_gallery_images_check
      check (jsonb_typeof(gallery_images) = 'array' and jsonb_array_length(gallery_images) <= 6);
  end if;
end
$$;
