-- Private bucket for the downscaled copies of Drive images that have no Drive thumbnail
-- (see lib/drive-preview.ts). Only the server reads and writes it, with the service role key,
-- so no storage policies are needed.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('drive-previews', 'drive-previews', false, 20971520, array['image/webp'])
on conflict (id) do nothing;
