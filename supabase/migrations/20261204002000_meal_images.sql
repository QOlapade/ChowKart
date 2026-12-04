-- Real photos for dishes: a public-read bucket that only admins can write, and the link on each recipe.
alter table public.catalog_recipes add column if not exists image_url text check (image_url is null or char_length(image_url) <= 500);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('meal-images', 'meal-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "meal-images: admins add" on storage.objects for insert to authenticated
  with check (bucket_id = 'meal-images' and (select public.is_admin()));
create policy "meal-images: admins replace" on storage.objects for update to authenticated
  using (bucket_id = 'meal-images' and (select public.is_admin()))
  with check (bucket_id = 'meal-images' and (select public.is_admin()));
create policy "meal-images: admins remove" on storage.objects for delete to authenticated
  using (bucket_id = 'meal-images' and (select public.is_admin()));
