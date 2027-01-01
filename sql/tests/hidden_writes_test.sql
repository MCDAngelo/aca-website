-- ============================================================
-- Nobody can change, release or delete what they can't see, or use
-- a write to find out that it exists.
-- ============================================================
-- Included by hidden_picks_test.sql, which sets the names used here,
-- once after the first run and again after each re-run of a script.
-- Needs 2026 to be unreleased.
--

-- ------------------------------------------------------------
-- Updates and deletes of everything
-- ------------------------------------------------------------
-- These have no WHERE on purpose: Postgres applies select policies to
-- a write only if it reads a column, so these rely on the write
-- policies alone. Results are checked as the superuser.

begin;
set local role authenticated;
set local test.uid = :'bob_uid';
update public.media_items set hidden_until_year_id = null;
reset role;
select test.expect('Bob''s update of every title leaves Ann''s hidden one alone',
  (select hidden_until_year_id from public.media_items where id = :'new'), :'y2026'::uuid);
rollback;

begin;
set local role authenticated;
set local test.uid = :'cleo_uid';
update public.recommendations set released_at = now();
reset role;
select test.expect('Cleo''s update of every pick releases no hidden ones',
  (select count(*) from public.recommendations
   where year_id = :'y2026' and released_at is null), 2::bigint);
select test.expect('Cleo''s update of every pick does reach visible ones',
  (select released_at is not null from public.recommendations where id = :'ann_both_2025'), true);
rollback;

begin;
set local role authenticated;
set local test.uid = :'cleo_uid';
delete from public.recommendations;
reset role;
select test.expect('Cleo''s delete of every pick leaves exactly the hidden ones',
  (select string_agg(id::text, ',' order by id) from public.recommendations),
  :'ann_new_2026' || ',' || :'bob_both_2026');
rollback;

-- Deleting a visible title still deletes hidden picks of it, by design,
-- so only Ann's hidden title and its pick are left.
begin;
set local role authenticated;
set local test.uid = :'cleo_uid';
delete from public.media_items;
reset role;
select test.expect('Cleo''s delete of every title leaves exactly the hidden one',
  (select string_agg(title, ',') from public.media_items), 'new');
select test.expect('Cleo''s delete of every title leaves the hidden title''s pick',
  (select count(*) from public.recommendations where id = :'ann_new_2026'), 1::bigint);
rollback;

-- ------------------------------------------------------------
-- Picking a hidden title by its id, which would reveal it
-- ------------------------------------------------------------
begin;
set local role authenticated;
set local test.uid = :'bob_uid';
select test.expect_refused('Bob cannot pick Ann''s hidden title', format(
  'insert into public.recommendations (media_item_id, family_member_id, year_id) values (%L, %L, %L)',
  :'new', :'bob', :'y2026'));
select test.expect_refused('Bob cannot switch his pick to Ann''s hidden title', format(
  'update public.recommendations set media_item_id = %L where id = %L',
  :'new', :'bob_both_2026'));
rollback;

-- ------------------------------------------------------------
-- Admin writing picks for others
-- ------------------------------------------------------------
-- Bob has a hidden 2026 pick of "both" and none of "old". Cleo must
-- get the same answer for each, or the difference gives his away.
begin;
set local role authenticated;
set local test.uid = :'cleo_uid';
select test.expect_refused('Cleo cannot add the 2026 pick Bob already has', format(
  'insert into public.recommendations (media_item_id, family_member_id, year_id) values (%L, %L, %L)',
  :'both', :'bob', :'y2026'));
select test.expect_refused('Cleo cannot add a 2026 pick Bob does not have', format(
  'insert into public.recommendations (media_item_id, family_member_id, year_id) values (%L, %L, %L)',
  :'old', :'bob', :'y2026'));
select test.expect_refused('Cleo cannot add the 2026 pick Bob already has, as released', format(
  'insert into public.recommendations (media_item_id, family_member_id, year_id, released_at) values (%L, %L, %L, now())',
  :'both', :'bob', :'y2026'));
select test.expect_refused('Cleo cannot add a 2026 pick Bob does not have, as released', format(
  'insert into public.recommendations (media_item_id, family_member_id, year_id, released_at) values (%L, %L, %L, now())',
  :'old', :'bob', :'y2026'));

insert into public.recommendations (media_item_id, family_member_id, year_id)
  values (:'both', :'cleo', :'y2026') returning id as cleo_both_2026 \gset
select test.expect_refused('Cleo cannot turn her hidden pick into Bob''s', format(
  'update public.recommendations set family_member_id = %L where id = %L',
  :'bob', :'cleo_both_2026'));
-- Without a WHERE, only the update policy's own check stands in the way
select test.expect_refused('Cleo cannot turn every pick she sees into Bob''s', format(
  'update public.recommendations set family_member_id = %L', :'bob'));

with added as (
  insert into public.recommendations (media_item_id, family_member_id, year_id)
  values (:'old', :'bob', :'y2025') returning 1
)
select test.expect('Cleo can add a pick for Bob in released 2025',
  (select count(*) from added), 1::bigint);
rollback;

-- ------------------------------------------------------------
-- What must keep working
-- ------------------------------------------------------------
begin;
set local role authenticated;
set local test.uid = :'ann_uid';
insert into public.media_items (media_type, title) values ('book', 'just added')
  returning id as just_added \gset
with added as (
  insert into public.recommendations (media_item_id, family_member_id, year_id)
  values (:'just_added', :'ann', :'y2026') returning 1
)
select test.expect('Ann can pick a title she has just added',
  (select count(*) from added), 1::bigint);
rollback;

begin;
set local role authenticated;
set local test.uid = :'ann_uid';
with changed as (
  update public.media_items set description = 'edited' where id = :'new' returning 1
)
select test.expect('Ann can edit her hidden title', (select count(*) from changed), 1::bigint);
with changed as (
  update public.recommendations set notes = 'edited' where id = :'ann_new_2026' returning 1
)
select test.expect('Ann can edit her hidden pick', (select count(*) from changed), 1::bigint);
with changed as (
  update public.recommendations set released_at = now() where id = :'ann_new_2026' returning 1
)
select test.expect('Ann can release her hidden pick', (select count(*) from changed), 1::bigint);

set local test.uid = :'cleo_uid';
with changed as (
  update public.recommendations set notes = 'by Cleo' where id = :'ann_new_2026' returning 1
)
select test.expect('Cleo can edit a pick Ann released', (select count(*) from changed), 1::bigint);
with changed as (
  delete from public.recommendations where id = :'ann_new_2026' returning 1
)
select test.expect('Cleo can delete a pick Ann released', (select count(*) from changed), 1::bigint);
with changed as (
  delete from public.recommendations where id = :'ann_both_2025' returning 1
)
select test.expect('Cleo can delete Ann''s pick from a released year',
  (select count(*) from changed), 1::bigint);
with changed as (
  delete from public.media_items where id = :'old' returning 1
)
select test.expect('Cleo can delete a visible title', (select count(*) from changed), 1::bigint);
rollback;

begin;
set local role authenticated;
set local test.uid = :'ann_uid';
with changed as (
  delete from public.recommendations where id = :'ann_new_2026' returning 1
)
select test.expect('Ann can delete her hidden pick', (select count(*) from changed), 1::bigint);
rollback;
