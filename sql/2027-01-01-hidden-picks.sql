-- ============================================================
-- ACA Archive — Hidden picks (2027-01-01)
-- ============================================================
-- Keeps each person's picks, and the titles behind them, hidden from
-- everyone else until they are released.
--
-- Who can see what after this runs:
--   A pick:  its owner; the whole family once that pick, or its
--            whole year, is released
--   A title: whoever added it and anyone who has picked it; the
--            whole family if it isn't marked hidden, once the year it
--            is hidden until is released, or once any pick of it is
--            visible to the whole family
--   Admins:  nothing extra. Hidden picks are hidden from them too.
--
-- Who can change what: as before, except that
--   Nobody, admins included, can edit, release or delete a pick or
--   title that is hidden from them, or pick a title they can't see.
--   Admins can add picks for someone else only in a released year.
--   Members release their own picks; admins release a whole year.
--   (Deleting a visible title still deletes every pick of it, hidden
--   ones included.)
--
-- The legacy books table, if it still exists, is closed to everyone
-- because it holds copies of the same titles. Its data is kept.
--
-- The first run marks every year except the active one as released,
-- and hides the active year's picks and the titles picked only then.
-- Later runs never change what is released or hidden.
--
-- Run in Supabase -> SQL Editor, AFTER
--   sql/2026-10-31-family-only-access.sql,
--   sql/database_migration_media_items.sql (Phase A) and
--   sql/2026-11-07-recommendation-picks.sql.
-- Safe to run more than once. Those scripts can be re-run after it
-- too: they keep these rules in place. (Except the media_items
-- migration, which only ever runs once.)
-- Tests: bash sql/tests/run.sh
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. Columns
-- ------------------------------------------------------------
alter table public.recommendations
  add column if not exists released_at timestamptz;

-- Added without defaults: a default here would be applied to every
-- existing title and hide them all. Section 4 sets the defaults.
alter table public.media_items
  add column if not exists added_by uuid
    references public.family_members(id) on delete set null,
  add column if not exists hidden_until_year_id uuid
    references public.years(id) on delete set null;

-- ------------------------------------------------------------
-- 2. First run only: years.released_at and the existing data
-- ------------------------------------------------------------
-- The column not existing yet is what marks a first run. Repeating
-- this later could release a year that is meant to be hidden.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'years'
      and column_name = 'released_at'
  ) then
    alter table public.years add column released_at timestamptz;

    update public.years
    set released_at = coalesce(created_at, now())
    where is_active is not true;

    -- Titles picked in the active year and no other
    update public.media_items m
    set hidden_until_year_id = y.id
    from public.years y
    where y.is_active
      and exists (
        select 1 from public.recommendations r
        where r.media_item_id = m.id and r.year_id = y.id
      )
      and not exists (
        select 1 from public.recommendations r
        where r.media_item_id = m.id and r.year_id <> y.id
      );
  end if;
end $$;

-- ------------------------------------------------------------
-- 3. Helper functions
-- ------------------------------------------------------------
-- SECURITY DEFINER lets them look at picks the signed-in user can't
-- see, and avoids the policies on recommendations and media_items
-- calling each other.

create or replace function private.is_year_released(p_year_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.years
    where id = p_year_id and released_at is not null
  );
$$;

-- Is this title visible to the whole family?
create or replace function private.is_item_released(p_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.media_items m
    where m.id = p_item_id
      and (
        m.hidden_until_year_id is null
        or private.is_year_released(m.hidden_until_year_id)
        or exists (
          select 1 from public.recommendations r
          where r.media_item_id = m.id
            and (r.released_at is not null or private.is_year_released(r.year_id))
        )
      )
  );
$$;

-- Has the signed-in member picked this title, in any year?
create or replace function private.have_picked(p_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.recommendations
    where media_item_id = p_item_id
      and family_member_id = (select private.my_family_member_id())
  );
$$;

-- Can the signed-in member see this title? added_by is passed in
-- because a title being inserted can't be looked up yet.
create or replace function private.can_see_item(p_item_id uuid, p_added_by uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_added_by = (select private.my_family_member_id()), false)
    or private.is_item_released(p_item_id)
    or private.have_picked(p_item_id);
$$;

-- The year a newly added title stays hidden until: the unreleased
-- year, preferring the active one. Null if every year is released.
create or replace function private.default_hidden_year_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.years
  where released_at is null
  order by is_active desc nulls last, academic_year desc
  limit 1;
$$;

revoke execute on function private.is_year_released(uuid) from public, anon;
revoke execute on function private.is_item_released(uuid) from public, anon;
revoke execute on function private.have_picked(uuid) from public, anon;
revoke execute on function private.can_see_item(uuid, uuid) from public, anon;
revoke execute on function private.default_hidden_year_id() from public, anon;
grant execute on function private.is_year_released(uuid) to authenticated;
grant execute on function private.is_item_released(uuid) to authenticated;
grant execute on function private.have_picked(uuid) to authenticated;
grant execute on function private.can_see_item(uuid, uuid) to authenticated;
grant execute on function private.default_hidden_year_id() to authenticated;

-- ------------------------------------------------------------
-- 4. Defaults for titles added from now on
-- ------------------------------------------------------------
alter table public.media_items
  alter column added_by set default private.my_family_member_id(),
  alter column hidden_until_year_id set default private.default_hidden_year_id();

-- ------------------------------------------------------------
-- 5. Policies (insert on media_items is unchanged)
-- ------------------------------------------------------------
-- The update and delete policies repeat the visibility rule because
-- Postgres skips select policies for a write that reads no columns,
-- such as an update with no WHERE.
-- The "exists ... media_items" checks run as the signed-in person, so
-- they pass only for a title that person can see. Without them,
-- picking a hidden title by its id would reveal it.
-- The year check on admin inserts stops a duplicate-key error from
-- giving away that someone already has a hidden pick.
-- Keep these identical to sections 5 and 7 of
-- sql/2026-10-31-family-only-access.sql.
drop policy if exists recommendations_select_family on public.recommendations;
drop policy if exists recommendations_insert_own_or_admin on public.recommendations;
drop policy if exists recommendations_update_own_or_admin on public.recommendations;
drop policy if exists recommendations_delete_own_or_admin on public.recommendations;
drop policy if exists media_items_select_family on public.media_items;
drop policy if exists media_items_update_family on public.media_items;
drop policy if exists media_items_delete_admin on public.media_items;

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

create policy media_items_select_family on public.media_items
  for select to authenticated
  using ((select private.is_family_member()) and private.can_see_item(id, added_by));
create policy media_items_update_family on public.media_items
  for update to authenticated
  using ((select private.is_family_member()) and private.can_see_item(id, added_by))
  with check ((select private.is_family_member()));
create policy media_items_delete_admin on public.media_items
  for delete to authenticated
  using ((select private.is_admin()) and private.can_see_item(id, added_by));

-- ------------------------------------------------------------
-- 6. books (legacy): no policies, so no access through the API
-- ------------------------------------------------------------
do $$
declare p record;
begin
  if to_regclass('public.books') is not null then
    alter table public.books enable row level security;
    for p in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = 'books'
    loop
      execute format('drop policy %I on public.books', p.policyname);
    end loop;
  end if;
end $$;

commit;

-- Tell the Supabase API about the new columns
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- Verify: every recommendations policy should mention
-- is_year_released, and every media_items policy except insert should
-- mention can_see_item. All should be {authenticated}, none with
-- qual = 'true', and there should be none on books.
-- ------------------------------------------------------------
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename in ('recommendations', 'media_items', 'books')
order by tablename, cmd;
