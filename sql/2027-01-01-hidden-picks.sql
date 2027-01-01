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
-- Admins can also merge two copies of a title, once both are visible to
-- the whole family, or mark them as not the same. Merging moves hidden
-- picks without showing them.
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

    -- Titles picked in the active year and no other. Whoever picked one
    -- first counts as having added it, so that they still see it if they
    -- delete their pick.
    update public.media_items m
    set hidden_until_year_id = y.id,
        added_by = coalesce(m.added_by, (
          select r.family_member_id from public.recommendations r
          where r.media_item_id = m.id and r.year_id = y.id
          order by r.created_at, r.id
          limit 1
        ))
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
-- 5. Policies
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
-- Drop every existing policy, whatever its name: a forgotten one that
-- allows more would otherwise still apply.
do $$
declare p record;
begin
  for p in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('recommendations', 'media_items')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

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
create policy media_items_insert_family on public.media_items
  for insert to authenticated with check ((select private.is_family_member()));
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

-- ------------------------------------------------------------
-- 7. Duplicate titles: pairs marked "not the same"
-- ------------------------------------------------------------
-- The smaller id always goes in item_a, so a pair is stored only once.
create table if not exists public.media_item_not_duplicates (
  item_a uuid references public.media_items(id) on delete cascade,
  item_b uuid references public.media_items(id) on delete cascade,
  primary key (item_a, item_b),
  check (item_a < item_b)
);

alter table public.media_item_not_duplicates enable row level security;

-- Supabase grants everything on new tables by default
revoke all on public.media_item_not_duplicates from public, anon, authenticated;
grant select, insert on public.media_item_not_duplicates to authenticated;

drop policy if exists media_item_not_duplicates_select_admin on public.media_item_not_duplicates;
drop policy if exists media_item_not_duplicates_insert_admin on public.media_item_not_duplicates;

create policy media_item_not_duplicates_select_admin on public.media_item_not_duplicates
  for select to authenticated using ((select private.is_admin()));
-- As with picks, both titles must be ones the admin can see. Otherwise
-- the foreign keys would reveal whether a hidden title's id exists.
create policy media_item_not_duplicates_insert_admin on public.media_item_not_duplicates
  for insert to authenticated
  with check (
    (select private.is_admin())
    and exists (select 1 from public.media_items m where m.id = item_a)
    and exists (select 1 from public.media_items m where m.id = item_b)
  );

-- ------------------------------------------------------------
-- 8. Duplicate titles: merging two copies
-- ------------------------------------------------------------
-- Moves every pick of p_drop_id to p_keep_id, then deletes p_drop_id.
-- SECURITY DEFINER so that hidden picks move too, instead of being
-- deleted with the title. Returns nothing about them. Any error undoes
-- the whole merge.
create or replace function public.merge_media_items(p_keep_id uuid, p_drop_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Only admins can merge titles' using errcode = '42501';
  end if;

  -- Lock the titles, which also blocks new picks of them, and then
  -- their picks, so that nothing changes during the merge
  perform 1 from public.media_items
  where id in (p_keep_id, p_drop_id)
  order by id for update;
  perform 1 from public.recommendations
  where media_item_id in (p_keep_id, p_drop_id)
  order by id for update;

  -- One message for every reason, so it can't reveal a hidden title
  if not exists (
    select 1
    from public.media_items k
    join public.media_items d on d.media_type = k.media_type and d.id <> k.id
    where k.id = p_keep_id and d.id = p_drop_id
      and private.is_item_released(k.id)
      and private.is_item_released(d.id)
  ) then
    raise exception 'These titles cannot be merged';
  end if;

  -- Where someone picked both copies in the same year, combine the two
  -- picks. The result is hidden if either was.
  with dropped as (
    delete from public.recommendations d
    using public.recommendations k
    where d.media_item_id = p_drop_id
      and k.media_item_id = p_keep_id
      and k.family_member_id = d.family_member_id
      and k.year_id = d.year_id
    returning d.*
  )
  update public.recommendations k
  set notes = nullif(concat_ws(E'\n\n',
        nullif(k.notes, ''),
        case when d.notes is distinct from k.notes then nullif(d.notes, '') end), ''),
      rating = coalesce(k.rating, d.rating),
      is_main_pick = k.is_main_pick or d.is_main_pick,
      created_at = least(k.created_at, d.created_at),
      released_at = case
        when k.released_at is not null and d.released_at is not null
        then least(k.released_at, d.released_at)
      end
  from dropped d
  where k.media_item_id = p_keep_id
    and k.family_member_id = d.family_member_id
    and k.year_id = d.year_id;

  update public.recommendations
  set media_item_id = p_keep_id
  where media_item_id = p_drop_id;

  -- Fill in details the kept title lacks
  update public.media_items k
  set creator      = coalesce(nullif(k.creator, ''), d.creator),
      cover_image  = coalesce(nullif(k.cover_image, ''), d.cover_image),
      description  = coalesce(nullif(k.description, ''), d.description),
      release_year = coalesce(k.release_year, d.release_year),
      external_url = coalesce(nullif(k.external_url, ''), d.external_url),
      external_id  = coalesce(nullif(k.external_id, ''), d.external_id),
      metadata     = coalesce(d.metadata, '{}')
                     || coalesce(jsonb_strip_nulls(k.metadata), '{}')
  from public.media_items d
  where k.id = p_keep_id and d.id = p_drop_id;

  delete from public.media_items where id = p_drop_id;

  -- Both copies were visible to the family, so the kept one must stay
  -- visible even if its only released pick has just become hidden
  update public.media_items
  set hidden_until_year_id = null
  where id = p_keep_id and not private.is_item_released(id);
end $$;

revoke execute on function public.merge_media_items(uuid, uuid) from public, anon;
grant execute on function public.merge_media_items(uuid, uuid) to authenticated;

commit;

-- Tell the Supabase API about the new columns, table and function
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- Verify: every recommendations policy should mention
-- is_year_released, and every media_items policy except insert should
-- mention can_see_item. Both media_item_not_duplicates policies should
-- mention is_admin. All should be {authenticated}, none with
-- qual = 'true', and there should be none on books.
-- ------------------------------------------------------------
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename in
  ('recommendations', 'media_items', 'media_item_not_duplicates', 'books')
order by tablename, cmd;
