-- ============================================================
-- ACA Archive — Family-only access (2026-10-31)
-- ============================================================
-- Makes all data readable and writable ONLY by registered family
-- members. Replaces the public-read policies from the old setup
-- scripts (now in sql/archive/ — do not re-run those).
--
-- Who can do what after this runs:
--   Logged-out visitors / non-family accounts: nothing
--   Family members: read everything, except other people's hidden
--                   picks and titles (see below); add and edit media
--                   items (and books, if that legacy table still
--                   exists); add, edit and delete ONLY their own
--                   recommendations
--   Admins: also delete media items (and books), manage years and
--           family members, and edit/delete anyone's recommendations
--           they can see
--   First-time login: a person can see and claim (link) ONLY the
--           family_members row whose email matches their login
--           email, and only once Supabase has confirmed that email
--
-- Hidden picks are respected: once sql/2027-01-01-hidden-picks.sql
-- has been run, re-running this file keeps all of that script's rules,
-- including no access to the legacy books table.
--
-- Safe to run more than once, at any stage of the media_items
-- migration: it applies rules to media_items and books only if
-- those tables exist.
-- Run in Supabase → SQL Editor, then re-run sql/setup_storage.sql.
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

-- The signed-in user's family_members.id (for "own row" checks)
create or replace function private.my_family_member_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.family_members
  where user_id = (select auth.uid())
  limit 1;
$$;

-- The signed-in user's email, but ONLY if Supabase has confirmed it.
-- Read from auth.users rather than the JWT so an unconfirmed
-- email/password sign-up can never claim a family member's row.
create or replace function private.my_confirmed_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(email) from auth.users
  where id = (select auth.uid())
    and email_confirmed_at is not null;
$$;

revoke execute on function private.is_family_member() from public, anon;
revoke execute on function private.is_admin() from public, anon;
revoke execute on function private.my_family_member_id() from public, anon;
revoke execute on function private.my_confirmed_email() from public, anon;
grant execute on function private.is_family_member() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.my_family_member_id() to authenticated;
grant execute on function private.my_confirmed_email() to authenticated;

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

alter table public.years           enable row level security;
alter table public.family_members  enable row level security;
alter table public.recommendations enable row level security;

-- ------------------------------------------------------------
-- 3. books (legacy — skipped once migration Phase B drops the table)
-- ------------------------------------------------------------
-- Once hidden picks exist, books gets no policies, so nobody can reach
-- it through the API: it holds copies of titles that may be hidden.
do $$
begin
  if to_regclass('public.books') is not null then
    execute 'alter table public.books enable row level security';
  end if;
  if to_regclass('public.books') is not null and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'recommendations'
      and column_name = 'released_at'
  ) then
    execute 'create policy books_select_family on public.books
      for select to authenticated using ((select private.is_family_member()))';
    execute 'create policy books_insert_family on public.books
      for insert to authenticated with check ((select private.is_family_member()))';
    execute 'create policy books_update_family on public.books
      for update to authenticated
      using ((select private.is_family_member()))
      with check ((select private.is_family_member()))';
    execute 'create policy books_delete_admin on public.books
      for delete to authenticated using ((select private.is_admin()))';
  end if;
end $$;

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
-- Writes: your own recommendations, or anyone's if you are an admin.
-- Once hidden picks exist, keep these identical to the policies in
-- sql/2027-01-01-hidden-picks.sql. Before that, they are the same as
-- in sql/2026-11-07-recommendation-picks.sql.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'recommendations'
      and column_name = 'released_at'
  ) then
    create policy recommendations_select_family on public.recommendations
      for select to authenticated using (
        (select private.is_family_member())
        and (
          family_member_id = (select private.my_family_member_id())
          or released_at is not null
          or private.is_year_released(year_id)
        )
      );
    create policy recommendations_insert_own_or_admin on public.recommendations
      for insert to authenticated
      with check (
        (
          family_member_id = (select private.my_family_member_id())
          or ((select private.is_admin()) and private.is_year_released(year_id))
        )
        and exists (
          select 1 from public.media_items m
          where m.id = recommendations.media_item_id
        )
      );
    create policy recommendations_update_own_or_admin on public.recommendations
      for update to authenticated
      using (
        family_member_id = (select private.my_family_member_id())
        or (
          (select private.is_admin())
          and (released_at is not null or private.is_year_released(year_id))
        )
      )
      with check (
        (
          family_member_id = (select private.my_family_member_id())
          or (
            (select private.is_admin())
            and (released_at is not null or private.is_year_released(year_id))
          )
        )
        and exists (
          select 1 from public.media_items m
          where m.id = recommendations.media_item_id
        )
      );
    create policy recommendations_delete_own_or_admin on public.recommendations
      for delete to authenticated
      using (
        family_member_id = (select private.my_family_member_id())
        or (
          (select private.is_admin())
          and (released_at is not null or private.is_year_released(year_id))
        )
      );
  else
    create policy recommendations_select_family on public.recommendations
      for select to authenticated using ((select private.is_family_member()));
    create policy recommendations_insert_own_or_admin on public.recommendations
      for insert to authenticated
      with check (
        family_member_id = (select private.my_family_member_id())
        or (select private.is_admin())
      );
    create policy recommendations_update_own_or_admin on public.recommendations
      for update to authenticated
      using (
        family_member_id = (select private.my_family_member_id())
        or (select private.is_admin())
      )
      with check (
        family_member_id = (select private.my_family_member_id())
        or (select private.is_admin())
      );
    create policy recommendations_delete_own_or_admin on public.recommendations
      for delete to authenticated
      using (
        family_member_id = (select private.my_family_member_id())
        or (select private.is_admin())
      );
  end if;
end $$;

-- ------------------------------------------------------------
-- 6. family_members
-- ------------------------------------------------------------
-- Read: family members see everyone. A not-yet-linked person can see
-- only the unclaimed row matching their CONFIRMED login email, which is how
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
      and lower(email) = (select private.my_confirmed_email())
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
      and lower(email) = (select private.my_confirmed_email())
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
    execute 'create policy media_items_insert_family on public.media_items
      for insert to authenticated with check ((select private.is_family_member()))';
    -- Same rules as sql/2027-01-01-hidden-picks.sql, once that has run
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'recommendations'
        and column_name = 'released_at'
    ) then
      execute 'create policy media_items_select_family on public.media_items
        for select to authenticated
        using ((select private.is_family_member()) and private.can_see_item(id, added_by))';
      execute 'create policy media_items_update_family on public.media_items
        for update to authenticated
        using ((select private.is_family_member()) and private.can_see_item(id, added_by))
        with check ((select private.is_family_member()))';
      execute 'create policy media_items_delete_admin on public.media_items
        for delete to authenticated
        using ((select private.is_admin()) and private.can_see_item(id, added_by))';
    else
      execute 'create policy media_items_select_family on public.media_items
        for select to authenticated using ((select private.is_family_member()))';
      execute 'create policy media_items_update_family on public.media_items
        for update to authenticated
        using ((select private.is_family_member()))
        with check ((select private.is_family_member()))';
      execute 'create policy media_items_delete_admin on public.media_items
        for delete to authenticated using ((select private.is_admin()))';
    end if;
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
