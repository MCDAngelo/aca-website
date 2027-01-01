-- ============================================================
-- ACA Archive — Recommendation picks (2026-11-07)
-- ============================================================
-- 1. Adds recommendations.is_main_pick (main pick vs honourable mention)
-- 2. Stops duplicate recommendations: one per member, item and year
-- 3. Replaces the "any family member can write" recommendation
--    policies with "your own, or admin" policies
--
-- NOTE: sql/2026-10-31-family-only-access.sql defines the same
-- own-or-admin policies, so the two scripts can be re-run in any order.
-- Once sql/2027-01-01-hidden-picks.sql has run, its stricter policies
-- apply instead, and re-running this script leaves them in place.
--
-- Who can do what after this runs (before hidden picks):
--   Family members: read everything; add, edit and delete ONLY
--                   their own recommendations
--   Admins:         add, edit and delete anyone's recommendations
--
-- Run in Supabase -> SQL Editor, AFTER
--   sql/2026-10-31-family-only-access.sql and
--   sql/database_migration_media_items.sql (Phase A).
-- Safe to run more than once. If duplicates exist it stops and
-- lists them; it never deletes anything.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. Main-pick flag
-- ------------------------------------------------------------
alter table public.recommendations
  add column if not exists is_main_pick boolean not null default false;

-- ------------------------------------------------------------
-- 2. Duplicate guard (never auto-deletes)
-- ------------------------------------------------------------
do $$
declare dupes text;
begin
  select string_agg(
           format('(member %s, item %s, year %s) x%s',
                  family_member_id, media_item_id, year_id, n),
           '; ')
    into dupes
  from (
    select family_member_id, media_item_id, year_id, count(*) as n
    from public.recommendations
    group by family_member_id, media_item_id, year_id
    having count(*) > 1
  ) d;

  if dupes is not null then
    raise exception 'Duplicate recommendations must be resolved before adding the unique index: %', dupes;
  end if;
end $$;

-- ------------------------------------------------------------
-- 3. No duplicates: one recommendation per member, item and year
-- ------------------------------------------------------------
create unique index if not exists recommendations_member_item_year_key
  on public.recommendations (family_member_id, media_item_id, year_id);

-- ------------------------------------------------------------
-- 4. Helper: the signed-in user's family_members.id
-- ------------------------------------------------------------
create schema if not exists private;
grant usage on schema private to authenticated;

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

revoke execute on function private.my_family_member_id() from public, anon;
grant execute on function private.my_family_member_id() to authenticated;

-- ------------------------------------------------------------
-- 5. Own-or-admin write policies (select policy is unchanged)
-- ------------------------------------------------------------
-- Skipped once sql/2027-01-01-hidden-picks.sql has run: it replaces
-- these with stricter versions, which must stay in place.
drop policy if exists recommendations_insert_family on public.recommendations;
drop policy if exists recommendations_update_family on public.recommendations;
drop policy if exists recommendations_delete_family on public.recommendations;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'recommendations'
      and column_name = 'released_at'
  ) then
    drop policy if exists recommendations_insert_own_or_admin on public.recommendations;
    drop policy if exists recommendations_update_own_or_admin on public.recommendations;
    drop policy if exists recommendations_delete_own_or_admin on public.recommendations;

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

commit;

-- ------------------------------------------------------------
-- Verify: select + the three own_or_admin policies, all
-- {authenticated}, none with qual = 'true'.
-- ------------------------------------------------------------
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'recommendations'
order by cmd, policyname;
