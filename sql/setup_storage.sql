-- ============================================================
-- ACA Archive — Cover image storage (family-only writes)
-- The bucket is still called book-covers; it holds covers for
-- every media type.
-- ============================================================
-- Who can do what after this runs:
--   Anyone with an image URL: can view that image (the bucket is
--     public so <img> tags work without signed URLs; covers are
--     not sensitive)
--   Family members: list, upload and replace covers
--   Admins: also delete covers
--   Any other signed-in Google account: nothing
--
-- "authenticated" alone is NOT enough: any Google account can sign
-- in and get a valid token before the app signs them out.
--
-- Safe to run more than once. Run in Supabase → SQL Editor, AFTER
-- sql/2026-10-31-family-only-access.sql (it defines the helpers).
-- ============================================================

begin;

insert into storage.buckets (id, name, public)
values ('book-covers', 'book-covers', true)
on conflict (id) do nothing;

-- Drop every existing policy that mentions this bucket, whatever it
-- was called (older versions used quoted English names).
do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (coalesce(qual, '') like '%book-covers%'
           or coalesce(with_check, '') like '%book-covers%')
  loop
    execute format('drop policy %I on storage.objects', p.policyname);
  end loop;
end $$;

-- Listing / API reads (public URLs work without this policy).
-- Uploads use upsert, which also needs select + update.
create policy book_covers_select_family on storage.objects
  for select to authenticated
  using (bucket_id = 'book-covers' and (select private.is_family_member()));

create policy book_covers_insert_family on storage.objects
  for insert to authenticated
  with check (bucket_id = 'book-covers' and (select private.is_family_member()));

create policy book_covers_update_family on storage.objects
  for update to authenticated
  using (bucket_id = 'book-covers' and (select private.is_family_member()))
  with check (bucket_id = 'book-covers' and (select private.is_family_member()));

create policy book_covers_delete_admin on storage.objects
  for delete to authenticated
  using (bucket_id = 'book-covers' and (select private.is_admin()));

-- Legacy column on the old books table (gone after migration Phase B)
do $$
begin
  if to_regclass('public.books') is not null then
    execute 'alter table public.books add column if not exists cover_image_path text';
  end if;
end $$;

commit;

-- ------------------------------------------------------------
-- Verify: four book_covers_* policies, all {authenticated}.
-- ------------------------------------------------------------
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
order by cmd, policyname;
