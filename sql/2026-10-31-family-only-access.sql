-- ============================================================
-- ACA Archive — Family-only access (2026-10-31)
-- ============================================================
-- Makes all data readable and writable ONLY by registered family
-- members. Replaces the public-read policies from the old setup
-- scripts (now in sql/archive/ — do not re-run those).
--
-- Who can do what after this runs:
--   Logged-out visitors / non-family accounts: nothing
--   Family members: read everything; add and edit books,
--                   media items and recommendations
--   Admins: also delete books/media items, manage years and
--           family members
--   First-time login: a person can see and claim (link) ONLY the
--           family_members row whose email matches their login email
--
-- Safe to run more than once. Run in Supabase → SQL Editor.
-- Run this BEFORE sql/database_migration_media_items.sql.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. Helper functions
-- ------------------------------------------------------------
-- They live in a "private" schema, which the Supabase API does not
-- expose. SECURITY DEFINER lets them read family_members without
-- triggering family_members' own policies (avoids infinite recursion).

create schema if not exists private;
grant usage on schema private to authenticated;

create or replace function private.is_family_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.family_members
    where user_id = (select auth.uid())
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.family_members
    where user_id = (select auth.uid()) and is_admin = true
  );
$$;

revoke execute on function private.is_family_member() from public, anon;
revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_family_member() to authenticated;
grant execute on function private.is_admin() to authenticated;

-- The helpers look up by user_id on every request
create index if not exists family_members_user_id_idx
  on public.family_members (user_id);

-- ------------------------------------------------------------
-- 2. Remove every existing policy on the app's tables
-- ------------------------------------------------------------
-- Policy names have changed across old scripts, so drop whatever exists.

do $$
declare p record;
begin
  for p in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('books', 'years', 'family_members', 'recommendations', 'media_items')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

alter table public.books           enable row level security;
alter table public.years           enable row level security;
alter table public.family_members  enable row level security;
alter table public.recommendations enable row level security;

-- ------------------------------------------------------------
-- 3. books
-- ------------------------------------------------------------
create policy books_select_family on public.books
  for select to authenticated using ((select private.is_family_member()));
create policy books_insert_family on public.books
  for insert to authenticated with check ((select private.is_family_member()));
create policy books_update_family on public.books
  for update to authenticated
  using ((select private.is_family_member()))
  with check ((select private.is_family_member()));
create policy books_delete_admin on public.books
  for delete to authenticated using ((select private.is_admin()));

-- ------------------------------------------------------------
-- 4. years (admins manage; the app only reads)
-- ------------------------------------------------------------
create policy years_select_family on public.years
  for select to authenticated using ((select private.is_family_member()));
create policy years_insert_admin on public.years
  for insert to authenticated with check ((select private.is_admin()));
create policy years_update_admin on public.years
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));
create policy years_delete_admin on public.years
  for delete to authenticated using ((select private.is_admin()));

-- ------------------------------------------------------------
-- 5. recommendations
-- ------------------------------------------------------------
create policy recommendations_select_family on public.recommendations
  for select to authenticated using ((select private.is_family_member()));
create policy recommendations_insert_family on public.recommendations
  for insert to authenticated with check ((select private.is_family_member()));
create policy recommendations_update_family on public.recommendations
  for update to authenticated
  using ((select private.is_family_member()))
  with check ((select private.is_family_member()));
create policy recommendations_delete_family on public.recommendations
  for delete to authenticated using ((select private.is_family_member()));

-- ------------------------------------------------------------
-- 6. family_members
-- ------------------------------------------------------------
-- Read: family members see everyone. A not-yet-linked person can see
-- only the unclaimed row matching their login email, which is how
-- AuthContext finds pre-seeded members on their first login.
-- "user_id = auth.uid()" keeps your own row visible in the same
-- statement that claims it (otherwise the claim is rejected).
create policy family_members_select on public.family_members
  for select to authenticated
  using (
    (select private.is_family_member())
    or user_id = (select auth.uid())
    or (
      user_id is null
      and lower(email) = lower((select auth.jwt() ->> 'email'))
    )
  );

-- Update: only your own row, or claiming your unclaimed row.
-- After the update the row must belong to you.
create policy family_members_update_own on public.family_members
  for update to authenticated
  using (
    user_id = (select auth.uid())
    or (
      user_id is null
      and lower(email) = lower((select auth.jwt() ->> 'email'))
    )
  )
  with check (user_id = (select auth.uid()));

-- Column lock: the app only ever writes user_id. Without this, any
-- member could set is_admin = true on their own row.
revoke update on public.family_members from anon, authenticated;
grant update (user_id) on public.family_members to authenticated;

create policy family_members_insert_admin on public.family_members
  for insert to authenticated with check ((select private.is_admin()));
create policy family_members_delete_admin on public.family_members
  for delete to authenticated using ((select private.is_admin()));

-- ------------------------------------------------------------
-- 7. media_items (only if the migration has already been run)
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.media_items') is not null then
    execute 'alter table public.media_items enable row level security';
    execute 'create policy media_items_select_family on public.media_items
      for select to authenticated using ((select private.is_family_member()))';
    execute 'create policy media_items_insert_family on public.media_items
      for insert to authenticated with check ((select private.is_family_member()))';
    execute 'create policy media_items_update_family on public.media_items
      for update to authenticated
      using ((select private.is_family_member()))
      with check ((select private.is_family_member()))';
    execute 'create policy media_items_delete_admin on public.media_items
      for delete to authenticated using ((select private.is_admin()))';
  end if;
end $$;

commit;

-- ------------------------------------------------------------
-- Verify: every policy should list {authenticated} as roles and
-- none should have qual = 'true'.
-- ------------------------------------------------------------
select tablename, policyname, cmd, roles, qual
from pg_policies
where schemaname = 'public'
order by tablename, cmd;
