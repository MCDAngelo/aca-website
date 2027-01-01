-- ============================================================
-- Tests for sql/2027-01-01-hidden-picks.sql. Run with run.sh.
-- ============================================================
-- Each test is a rolled-back transaction, so tests don't affect each
-- other. "set local role authenticated" plus "set local test.uid"
-- signs in as someone; "reset role" goes back to the superuser, who
-- sees everything. Hidden rows are always looked up by id, as someone
-- poking at the API would.

-- Sign-ins (auth.users.id)
\set ann_uid      '00000000-0000-0000-0000-0000000000a1'
\set bob_uid      '00000000-0000-0000-0000-0000000000b1'
\set cleo_uid     '00000000-0000-0000-0000-0000000000c1'
\set stranger_uid '00000000-0000-0000-0000-0000000000d1'
-- Members (family_members.id). Cleo is the admin.
\set ann          '00000000-0000-0000-0000-0000000000a2'
\set bob          '00000000-0000-0000-0000-0000000000b2'
\set cleo         '00000000-0000-0000-0000-0000000000c2'
-- Years. 2026 is the active one.
\set y2025        '00000000-0000-0000-0000-000000002025'
\set y2026        '00000000-0000-0000-0000-000000002026'
-- Titles
\set old          '00000000-0000-0000-0000-000000000e01'
\set new          '00000000-0000-0000-0000-000000000e02'
\set both         '00000000-0000-0000-0000-000000000e03'
\set unpicked     '00000000-0000-0000-0000-000000000e04'
-- Picks
\set ann_new_2026  '00000000-0000-0000-0000-000000000f02'
\set ann_both_2025 '00000000-0000-0000-0000-000000000f03'
\set bob_both_2026 '00000000-0000-0000-0000-000000000f04'

-- ------------------------------------------------------------
-- First run
-- ------------------------------------------------------------
begin;
select test.expect('first run: 2025 is released as of its created_at',
  (select released_at = created_at from public.years where id = :'y2025'), true);
select test.expect('first run: 2026 is not released',
  (select released_at is null from public.years where id = :'y2026'), true);
select test.expect('first run: only titles picked in 2026 alone are marked hidden, until 2026',
  (select string_agg(title || ':' || hidden_until_year_id, ',' order by title)
   from public.media_items where hidden_until_year_id is not null),
  'new:' || :'y2026' || ',shared:' || :'y2026' || ',tied:' || :'y2026');
select test.expect('first run: a hidden title was added by whoever picked it first, then by pick id',
  (select string_agg(m.title || ':' || f.name, ',' order by m.title)
   from public.media_items m left join public.family_members f on f.id = m.added_by
   where m.hidden_until_year_id is not null),
  'new:Ann,shared:Bob,tied:Bob');
select test.expect('first run: titles that stay visible have no added_by',
  (select count(*) from public.media_items
   where hidden_until_year_id is null and added_by is not null), 0::bigint);
select test.expect('first run: leftover policies are gone',
  (select count(*) from pg_policies
   where schemaname = 'public' and policyname = 'Anyone can read'), 0::bigint);
select test.expect('first run: no pick is released individually',
  (select count(*) from public.recommendations where released_at is not null), 0::bigint);
rollback;
-- Only the tests above need these, and the rest count 2026's picks
delete from public.media_items where title in ('shared', 'tied');

-- ------------------------------------------------------------
-- Who sees what before any release
-- ------------------------------------------------------------
begin;
set local role authenticated;
set local test.uid = :'ann_uid';
select test.expect('Ann sees her hidden title',
  (select count(*) from public.media_items where id = :'new'), 1::bigint);
select test.expect('Ann sees her hidden pick',
  (select count(*) from public.recommendations where id = :'ann_new_2026'), 1::bigint);
rollback;

begin;
set local role authenticated;
set local test.uid = :'bob_uid';
select test.expect('Bob cannot see Ann''s hidden title',
  (select count(*) from public.media_items where id = :'new'), 0::bigint);
select test.expect('Bob cannot see Ann''s hidden pick',
  (select count(*) from public.recommendations where id = :'ann_new_2026'), 0::bigint);
set local test.uid = :'cleo_uid';
select test.expect('Cleo (admin) cannot see Ann''s hidden title',
  (select count(*) from public.media_items where id = :'new'), 0::bigint);
select test.expect('Cleo (admin) cannot see Ann''s hidden pick',
  (select count(*) from public.recommendations where id = :'ann_new_2026'), 0::bigint);
rollback;

begin;
set local role authenticated;
set local test.uid = :'ann_uid';
select test.expect('Ann sees old, both and unpicked',
  (select count(*) from public.media_items where id in (:'old', :'both', :'unpicked')), 3::bigint);
set local test.uid = :'bob_uid';
select test.expect('Bob sees old, both and unpicked',
  (select count(*) from public.media_items where id in (:'old', :'both', :'unpicked')), 3::bigint);
set local test.uid = :'cleo_uid';
select test.expect('Cleo sees old, both and unpicked',
  (select count(*) from public.media_items where id in (:'old', :'both', :'unpicked')), 3::bigint);
select test.expect('Cleo sees only Ann''s 2025 pick of "both"',
  (select string_agg(id::text, ',') from public.recommendations where media_item_id = :'both'),
  :'ann_both_2025');
rollback;

begin;
select test.expect('the legacy books row for "new" still exists',
  (select count(*) from public.books where id = :'new'), 1::bigint);
set local role authenticated;
set local test.uid = :'ann_uid';
select test.expect('Ann cannot read the legacy books table',
  (select count(*) from public.books), 0::bigint);
set local test.uid = :'bob_uid';
select test.expect('Bob cannot read the legacy books table',
  (select count(*) from public.books), 0::bigint);
set local test.uid = :'cleo_uid';
select test.expect('Cleo cannot read the legacy books table',
  (select count(*) from public.books), 0::bigint);
rollback;

begin;
set local role authenticated;
set local test.uid = :'stranger_uid';
select test.expect('non-family account sees no titles',
  (select count(*) from public.media_items), 0::bigint);
select test.expect('non-family account sees no picks',
  (select count(*) from public.recommendations), 0::bigint);
select test.expect('non-family account sees no years',
  (select count(*) from public.years), 0::bigint);
select test.expect('non-family account sees no family members',
  (select count(*) from public.family_members), 0::bigint);
rollback;

-- ------------------------------------------------------------
-- Deleting a pick that existed before the first run
-- ------------------------------------------------------------
begin;
set local role authenticated;
set local test.uid = :'ann_uid';
delete from public.recommendations where id = :'ann_new_2026';
select test.expect('Ann''s pick is deleted',
  (select count(*) from public.recommendations where id = :'ann_new_2026'), 0::bigint);
select test.expect('Ann still sees its title',
  (select count(*) from public.media_items where id = :'new'), 1::bigint);
set local test.uid = :'bob_uid';
select test.expect('Bob cannot see the title of the pick Ann deleted',
  (select count(*) from public.media_items where id = :'new'), 0::bigint);
set local test.uid = :'cleo_uid';
select test.expect('Cleo (admin) cannot see the title of the pick Ann deleted',
  (select count(*) from public.media_items where id = :'new'), 0::bigint);
rollback;

-- ------------------------------------------------------------
-- Adding a title
-- ------------------------------------------------------------
begin;
set local role authenticated;
set local test.uid = :'ann_uid';
insert into public.media_items (media_type, title) values ('book', 'added by Ann')
  returning id as added, added_by, hidden_until_year_id as hidden_until \gset
select test.expect('a new title records who added it', :'added_by'::text, :'ann');
select test.expect('a new title is hidden until 2026', :'hidden_until'::text, :'y2026');
select test.expect('Ann sees the title she added, before picking it',
  (select count(*) from public.media_items where id = :'added'), 1::bigint);
set local test.uid = :'bob_uid';
select test.expect('Bob cannot see the title Ann added',
  (select count(*) from public.media_items where id = :'added'), 0::bigint);
rollback;

begin;
update public.years set is_active = false;
set local role authenticated;
set local test.uid = :'ann_uid';
insert into public.media_items (media_type, title) values ('book', 'added by Ann')
  returning hidden_until_year_id as hidden_until \gset
select test.expect('no active year: a new title is hidden until the unreleased year',
  :'hidden_until'::text, :'y2026');
rollback;

begin;
update public.years set released_at = now() where id = :'y2026';
set local role authenticated;
set local test.uid = :'ann_uid';
insert into public.media_items (media_type, title) values ('book', 'added by Ann')
  returning id as added, hidden_until_year_id is null as not_hidden \gset
select test.expect('every year released: a new title is not hidden', :'not_hidden'::text, 't');
set local test.uid = :'bob_uid';
select test.expect('every year released: Bob sees the title Ann added',
  (select count(*) from public.media_items where id = :'added'), 1::bigint);
rollback;

-- ------------------------------------------------------------
-- Releasing one pick, and hiding it again
-- ------------------------------------------------------------
begin;
set local role authenticated;
set local test.uid = :'ann_uid';
insert into public.media_items (media_type, title) values ('book', 'second')
  returning id as second \gset
insert into public.recommendations (media_item_id, family_member_id, year_id)
  values (:'second', :'ann', :'y2026') returning id as ann_second_2026 \gset
with changed as (
  update public.recommendations set released_at = now() where id = :'ann_new_2026' returning 1
)
select test.expect('Ann can release one pick', (select count(*) from changed), 1::bigint);

set local test.uid = :'bob_uid';
select test.expect('Bob sees the released pick',
  (select count(*) from public.recommendations where id = :'ann_new_2026'), 1::bigint);
select test.expect('Bob sees the released pick''s title',
  (select count(*) from public.media_items where id = :'new'), 1::bigint);
select test.expect('Ann''s other pick stays hidden from Bob',
  (select count(*) from public.recommendations where id = :'ann_second_2026'), 0::bigint);
select test.expect('the title of Ann''s other pick stays hidden from Bob',
  (select count(*) from public.media_items where id = :'second'), 0::bigint);

set local test.uid = :'ann_uid';
with changed as (
  update public.recommendations set released_at = null where id = :'ann_new_2026' returning 1
)
select test.expect('Ann can hide the pick again', (select count(*) from changed), 1::bigint);
set local test.uid = :'bob_uid';
select test.expect('Bob no longer sees the pick',
  (select count(*) from public.recommendations where id = :'ann_new_2026'), 0::bigint);
select test.expect('Bob no longer sees its title',
  (select count(*) from public.media_items where id = :'new'), 0::bigint);
rollback;

-- ------------------------------------------------------------
-- Releasing what isn't yours
-- ------------------------------------------------------------
begin;
set local role authenticated;
set local test.uid = :'bob_uid';
with changed as (
  update public.recommendations set released_at = now() where id = :'ann_new_2026' returning 1
)
select test.expect('Bob cannot update Ann''s hidden pick', (select count(*) from changed), 0::bigint);
set local test.uid = :'ann_uid';
with changed as (
  update public.years set released_at = now() where id = :'y2026' returning 1
)
select test.expect('Ann cannot release a year', (select count(*) from changed), 0::bigint);
reset role;
select test.expect('Ann''s pick is still unreleased',
  (select released_at is null from public.recommendations where id = :'ann_new_2026'), true);
select test.expect('2026 is still unreleased',
  (select released_at is null from public.years where id = :'y2026'), true);
rollback;

\ir hidden_writes_test.sql
\ir merge_test.sql

-- ------------------------------------------------------------
-- Admin releases the year, then undoes it
-- ------------------------------------------------------------
begin;
set local role authenticated;
set local test.uid = :'ann_uid';
insert into public.media_items (media_type, title) values ('book', 'second')
  returning id as second \gset
insert into public.recommendations (media_item_id, family_member_id, year_id)
  values (:'second', :'ann', :'y2026');
update public.recommendations set released_at = now() where id = :'ann_new_2026';

set local test.uid = :'cleo_uid';
with changed as (
  update public.years set released_at = now() where id = :'y2026' returning 1
)
select test.expect('Cleo can release 2026', (select count(*) from changed), 1::bigint);

-- 2026 picks: Ann's "new" and "second", and Bob's "both"
select test.expect('year released: Cleo sees all 2026 picks',
  (select count(*) from public.recommendations where year_id = :'y2026'), 3::bigint);
select test.expect('year released: Cleo sees all 2026 titles',
  (select count(*) from public.media_items where id in (:'new', :'second', :'both')), 3::bigint);
set local test.uid = :'bob_uid';
select test.expect('year released: Bob sees all 2026 picks',
  (select count(*) from public.recommendations where year_id = :'y2026'), 3::bigint);
select test.expect('year released: Bob sees all 2026 titles',
  (select count(*) from public.media_items where id in (:'new', :'second', :'both')), 3::bigint);
set local test.uid = :'ann_uid';
select test.expect('year released: Ann sees all 2026 picks',
  (select count(*) from public.recommendations where year_id = :'y2026'), 3::bigint);
select test.expect('year released: Ann sees all 2026 titles',
  (select count(*) from public.media_items where id in (:'new', :'second', :'both')), 3::bigint);

insert into public.recommendations (media_item_id, family_member_id, year_id)
  values (:'unpicked', :'ann', :'y2026') returning id as late \gset
set local test.uid = :'bob_uid';
select test.expect('year released: Bob sees a pick Ann adds afterwards',
  (select count(*) from public.recommendations where id = :'late'), 1::bigint);

set local test.uid = :'cleo_uid';
with changed as (
  update public.years set released_at = null where id = :'y2026' returning 1
)
select test.expect('Cleo can undo the release', (select count(*) from changed), 1::bigint);
set local test.uid = :'bob_uid';
select test.expect('release undone: of Ann''s 2026 picks, Bob sees only the one she released',
  (select string_agg(id::text, ',') from public.recommendations
   where year_id = :'y2026' and family_member_id = :'ann'),
  :'ann_new_2026');
select test.expect('release undone: Bob sees the title Ann released, not her other one',
  (select string_agg(title, ',') from public.media_items where id in (:'new', :'second')), 'new');
rollback;

-- ------------------------------------------------------------
-- Re-running the scripts
-- ------------------------------------------------------------
-- The scripts commit, so these can't be rolled back. The last step
-- puts 2026 back as it was for any tests added after this.
-- 2026 is made inactive first: it is then a hidden year that the
-- first-run step would release if it wrongly ran again.
-- "\o /dev/null" silences the scripts' own verification queries.
update public.years set is_active = false where id = :'y2026';
select test.policies() as policies \gset

\o /dev/null
\ir ../2027-01-01-hidden-picks.sql
\o
begin;
select test.expect('hidden-picks re-run: policies are unchanged', test.policies(), :'policies');
select test.expect('hidden-picks re-run: 2026 is still unreleased',
  (select released_at is null from public.years where id = :'y2026'), true);
set local role authenticated;
set local test.uid = :'bob_uid';
select test.expect('hidden-picks re-run: Bob still cannot see Ann''s pick',
  (select count(*) from public.recommendations where id = :'ann_new_2026'), 0::bigint);
select test.expect('hidden-picks re-run: Bob still cannot see Ann''s title',
  (select count(*) from public.media_items where id = :'new'), 0::bigint);
rollback;
\echo -- writes, hidden-picks re-run
\ir hidden_writes_test.sql

\o /dev/null
\ir ../2026-10-31-family-only-access.sql
\o
begin;
select test.expect('family-only re-run: policies are unchanged', test.policies(), :'policies');
select test.expect('family-only re-run: 2026 is still unreleased',
  (select released_at is null from public.years where id = :'y2026'), true);
set local role authenticated;
set local test.uid = :'bob_uid';
select test.expect('family-only re-run: Bob still cannot see Ann''s pick',
  (select count(*) from public.recommendations where id = :'ann_new_2026'), 0::bigint);
select test.expect('family-only re-run: Bob still cannot see Ann''s title',
  (select count(*) from public.media_items where id = :'new'), 0::bigint);
set local test.uid = :'ann_uid';
select test.expect('family-only re-run: Ann still sees her hidden title and pick',
  (select count(*) from public.recommendations r
   join public.media_items m on m.id = r.media_item_id
   where r.id = :'ann_new_2026'), 1::bigint);
rollback;
\echo -- writes, family-only re-run
\ir hidden_writes_test.sql

\o /dev/null
\ir ../2027-01-01-hidden-picks.sql
\o
begin;
select test.expect('hidden-picks after family-only: policies are unchanged', test.policies(), :'policies');
select test.expect('hidden-picks after family-only: 2026 is still unreleased',
  (select released_at is null from public.years where id = :'y2026'), true);
set local role authenticated;
set local test.uid = :'bob_uid';
select test.expect('hidden-picks after family-only: Bob still cannot see Ann''s pick',
  (select count(*) from public.recommendations where id = :'ann_new_2026'), 0::bigint);
select test.expect('hidden-picks after family-only: Bob still cannot see Ann''s title',
  (select count(*) from public.media_items where id = :'new'), 0::bigint);
rollback;
\echo -- writes, hidden-picks after family-only
\ir hidden_writes_test.sql

\o /dev/null
\ir ../2026-11-07-recommendation-picks.sql
\o
select test.expect('recommendation-picks re-run: policies are unchanged',
  test.policies(), :'policies');
\echo -- writes, recommendation-picks re-run
\ir hidden_writes_test.sql

update public.years set released_at = '2026-12-25' where id = :'y2026';
\o /dev/null
\ir ../2027-01-01-hidden-picks.sql
\o
select test.expect('hidden-picks re-run after release: 2026 is still released',
  (select released_at from public.years where id = :'y2026'), '2026-12-25'::timestamptz);
update public.years set released_at = null, is_active = true where id = :'y2026';
