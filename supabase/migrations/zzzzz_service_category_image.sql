-- Category cover images.
--
-- A category is more than a label: the admin can give it a cover image that
-- the client website (catalogue tabs, package cards) shows next to the name.
-- Files live in the public `rwash-images` bucket under `categories/`.
--
-- Additive and idempotent: safe to run on any environment, including one
-- where the migration was already applied through the Supabase MCP server.

alter table public.service_categories
  add column if not exists image_url text;

comment on column public.service_categories.image_url is
  'Public URL of the category cover image in the rwash-images storage bucket (folder: categories/).';

-- Public catalogue reads this table with the anon key.
grant select on public.service_categories to anon, authenticated;
