-- ============================================================
-- Merging two copies of the same title, and remembering pairs that
-- are not duplicates.
-- ============================================================
-- Included by hidden_picks_test.sql, which sets the names used here.
-- Needs 2026 to be unreleased. Cleo, the admin, does the merging.

-- Two copies of one title, both visible to the whole family unless a
-- test says otherwise. Copy A is the one kept.
\set copy_a  '00000000-0000-0000-0000-000000000e0a'
\set copy_b  '00000000-0000-0000-0000-000000000e0b'
\set missing '00000000-0000-0000-0000-000000000e0f'
\set cannot_merge 'These titles cannot be merged'

-- ------------------------------------------------------------
-- Refused merges
-- ------------------------------------------------------------
begin;
insert into public.media_items (id, media_type, title, added_by, hidden_until_year_id) values
  (:'copy_a', 'book', 'copy', null, null),
  (:'copy_b', 'book', 'copy', null, null);
insert into public.media_items (media_type, title, hidden_until_year_id)
  values ('film_tv', 'copy', null) returning id as film \gset
insert into public.media_items (media_type, title, added_by, hidden_until_year_id)
  values ('book', 'copy', :'cleo', :'y2026') returning id as cleo_hidden \gset
insert into public.recommendations (media_item_id, family_member_id, year_id) values
  (:'copy_a', :'ann', :'y2025'),
  (:'copy_b', :'bob', :'y2025');
select test.titles_and_picks() as before \gset

set local role authenticated;
set local test.uid = :'ann_uid';
select test.expect_error('Ann cannot merge titles',
  format('select public.merge_media_items(%L, %L)', :'copy_a', :'copy_b'),
  'Only admins can merge titles');
set local test.uid = :'stranger_uid';
select test.expect_error('a non-family account cannot merge titles',
  format('select public.merge_media_items(%L, %L)', :'copy_a', :'copy_b'),
  'Only admins can merge titles');

set local test.uid = :'cleo_uid';
select test.expect_error('a hidden title cannot be dropped',
  format('select public.merge_media_items(%L, %L)', :'copy_a', :'new'), :'cannot_merge');
select test.expect_error('a hidden title cannot be kept',
  format('select public.merge_media_items(%L, %L)', :'new', :'copy_a'), :'cannot_merge');
select test.expect_error('Cleo''s own title, hidden from the family, cannot be merged',
  format('select public.merge_media_items(%L, %L)', :'copy_a', :'cleo_hidden'), :'cannot_merge');
select test.expect_error('a missing title cannot be dropped',
  format('select public.merge_media_items(%L, %L)', :'copy_a', :'missing'), :'cannot_merge');
select test.expect_error('a missing title cannot be kept',
  format('select public.merge_media_items(%L, %L)', :'missing', :'copy_a'), :'cannot_merge');
select test.expect_error('titles in different categories cannot be merged',
  format('select public.merge_media_items(%L, %L)', :'copy_a', :'film'), :'cannot_merge');
select test.expect_error('a title cannot be merged with itself',
  format('select public.merge_media_items(%L, %L)', :'copy_a', :'copy_a'), :'cannot_merge');

reset role;
select test.expect('refused merges change nothing', test.titles_and_picks(), :'before');
select test.expect('logged-out visitors cannot call the merge',
  has_function_privilege('anon', 'public.merge_media_items(uuid, uuid)', 'execute'), false);
rollback;

-- ------------------------------------------------------------
-- Picks by different people
-- ------------------------------------------------------------
begin;
insert into public.media_items (id, media_type, title, hidden_until_year_id) values
  (:'copy_a', 'book', 'copy', null),
  (:'copy_b', 'book', 'copy', null);
insert into public.recommendations (media_item_id, family_member_id, year_id, notes) values
  (:'copy_a', :'ann', :'y2025', 'from Ann'),
  (:'copy_b', :'bob', :'y2025', 'from Bob');
insert into public.recommendations (media_item_id, family_member_id, year_id)
  values (:'copy_b', :'bob', :'y2026') returning id as bob_hidden \gset

set local role authenticated;
set local test.uid = :'cleo_uid';
select public.merge_media_items(:'copy_a', :'copy_b');
select test.expect('Cleo still cannot see Bob''s hidden pick after the merge',
  (select count(*) from public.recommendations where id = :'bob_hidden'), 0::bigint);

reset role;
select test.expect('both 2025 picks are on the kept title',
  (select string_agg(notes, ', ' order by notes) from public.recommendations
   where media_item_id = :'copy_a' and year_id = :'y2025'),
  'from Ann, from Bob');
select test.expect('Bob''s hidden pick moved to the kept title, still hidden',
  (select media_item_id = :'copy_a' and released_at is null
   from public.recommendations where id = :'bob_hidden'), true);
select test.expect('the dropped title is gone',
  (select count(*) from public.media_items where id = :'copy_b'), 0::bigint);
rollback;

-- ------------------------------------------------------------
-- One person's picks of both copies in the same year
-- ------------------------------------------------------------
begin;
insert into public.media_items (id, media_type, title, hidden_until_year_id) values
  (:'copy_a', 'book', 'copy', null),
  (:'copy_b', 'book', 'copy', null);
insert into public.recommendations
  (media_item_id, family_member_id, year_id, notes, is_main_pick, created_at, released_at) values
  -- Different notes, main pick on the dropped copy only
  (:'copy_a', :'ann',  :'y2025', 'x',    false, '2025-03-02', null),
  (:'copy_b', :'ann',  :'y2025', 'y',    true,  '2025-03-01', null),
  -- Identical notes, main pick on the kept copy only, both released
  (:'copy_a', :'bob',  :'y2025', 'same', true,  '2025-03-01', '2025-12-02'),
  (:'copy_b', :'bob',  :'y2025', 'same', false, '2025-03-02', '2025-12-01'),
  -- Notes on the dropped copy only
  (:'copy_a', :'cleo', :'y2025', '',     false, '2025-03-01', null),
  (:'copy_b', :'cleo', :'y2025', 'z',    false, '2025-03-02', null),
  -- One released, one hidden, each way round
  (:'copy_a', :'ann',  :'y2026', null,   false, '2026-03-01', '2026-12-01'),
  (:'copy_b', :'ann',  :'y2026', null,   false, '2026-03-02', null),
  (:'copy_a', :'bob',  :'y2026', null,   false, '2026-03-01', null),
  (:'copy_b', :'bob',  :'y2026', null,   false, '2026-03-02', '2026-12-01');

-- Ratings on both copies, on the dropped one only, and on neither
update public.recommendations r set rating = v.rating
from (values
  (:'copy_a'::uuid, :'ann'::uuid, 4),
  (:'copy_b', :'ann', 2),
  (:'copy_b', :'bob', 3)
) v (item, member, rating)
where r.media_item_id = v.item and r.family_member_id = v.member and r.year_id = :'y2025';

set local role authenticated;
set local test.uid = :'cleo_uid';
select public.merge_media_items(:'copy_a', :'copy_b');
select test.expect('Cleo sees no 2026 pick that was hidden on either copy',
  (select count(*) from public.recommendations
   where media_item_id = :'copy_a' and year_id = :'y2026'), 0::bigint);

reset role;
select test.expect('each person has one pick per year',
  (select count(*) from public.recommendations where media_item_id = :'copy_a'), 5::bigint);
select test.expect('both notes are kept, separated by a blank line',
  (select notes from public.recommendations
   where media_item_id = :'copy_a' and family_member_id = :'ann' and year_id = :'y2025'),
  E'x\n\ny');
select test.expect('the combined pick is main if the dropped one was',
  (select is_main_pick from public.recommendations
   where media_item_id = :'copy_a' and family_member_id = :'ann' and year_id = :'y2025'), true);
select test.expect('the combined pick has the earlier created_at',
  (select created_at from public.recommendations
   where media_item_id = :'copy_a' and family_member_id = :'ann' and year_id = :'y2025'),
  '2025-03-01'::timestamptz);
select test.expect('identical notes are not repeated',
  (select notes from public.recommendations
   where media_item_id = :'copy_a' and family_member_id = :'bob' and year_id = :'y2025'), 'same');
select test.expect('the combined pick is main if the kept one was',
  (select is_main_pick from public.recommendations
   where media_item_id = :'copy_a' and family_member_id = :'bob' and year_id = :'y2025'), true);
select test.expect('two released picks combine as released at the earlier time',
  (select released_at from public.recommendations
   where media_item_id = :'copy_a' and family_member_id = :'bob' and year_id = :'y2025'),
  '2025-12-01'::timestamptz);
select test.expect('the kept pick''s rating wins, and a missing one is filled in',
  (select string_agg(coalesce(rating::text, 'none'), ',' order by family_member_id)
   from public.recommendations where media_item_id = :'copy_a' and year_id = :'y2025'),
  '4,3,none');
select test.expect('empty notes add nothing',
  (select notes from public.recommendations
   where media_item_id = :'copy_a' and family_member_id = :'cleo' and year_id = :'y2025'), 'z');
select test.expect('a pick hidden on either copy stays hidden',
  (select count(*) from public.recommendations
   where media_item_id = :'copy_a' and year_id = :'y2026' and released_at is null), 2::bigint);
rollback;

-- ------------------------------------------------------------
-- Title details
-- ------------------------------------------------------------
begin;
insert into public.media_items
  (id, media_type, title, creator, cover_image, description, release_year,
   external_url, external_id, metadata, hidden_until_year_id) values
  (:'copy_a', 'book', 'Kept', '', null, 'kept description', null, null, '',
   '{"isbn": "kept"}', null),
  (:'copy_b', 'book', 'Dropped', 'creator', 'cover', 'dropped description', 1999, 'url', 'id',
   '{"isbn": "dropped", "page_count": 5}', null);

set local role authenticated;
set local test.uid = :'cleo_uid';
select public.merge_media_items(:'copy_a', :'copy_b');
select test.expect('the kept title keeps its details and gains the ones it lacked',
  (select concat_ws(' | ', title, creator, cover_image, description, release_year,
                    external_url, external_id)
   from public.media_items where id = :'copy_a'),
  'Kept | creator | cover | kept description | 1999 | url | id');
select test.expect('metadata is combined, preferring the kept title''s',
  (select metadata from public.media_items where id = :'copy_a'),
  '{"isbn": "kept", "page_count": 5}'::jsonb);
rollback;

-- Nulls inside the metadata count as missing
begin;
insert into public.media_items (id, media_type, title, metadata, hidden_until_year_id) values
  (:'copy_a', 'book', 'copy', '{"isbn": null, "page_count": 7}', null),
  (:'copy_b', 'book', 'copy', '{"isbn": "123", "page_count": 5}', null);
set local role authenticated;
set local test.uid = :'cleo_uid';
select public.merge_media_items(:'copy_a', :'copy_b');
select test.expect('a null in the kept metadata is filled, and a real value wins',
  (select metadata from public.media_items where id = :'copy_a'),
  '{"isbn": "123", "page_count": 7}'::jsonb);
rollback;

begin;
insert into public.media_items (id, media_type, title, metadata, hidden_until_year_id) values
  (:'copy_a', 'book', 'copy', null, null),
  (:'copy_b', 'book', 'copy', '{"isbn": "123"}', null);
set local role authenticated;
set local test.uid = :'cleo_uid';
select public.merge_media_items(:'copy_a', :'copy_b');
select test.expect('kept metadata that is null takes the dropped title''s',
  (select metadata from public.media_items where id = :'copy_a'), '{"isbn": "123"}'::jsonb);
rollback;

begin;
insert into public.media_items (id, media_type, title, metadata, hidden_until_year_id) values
  (:'copy_a', 'book', 'copy', '{"isbn": "123"}', null),
  (:'copy_b', 'book', 'copy', null, null);
set local role authenticated;
set local test.uid = :'cleo_uid';
select public.merge_media_items(:'copy_a', :'copy_b');
select test.expect('dropped metadata that is null leaves the kept title''s',
  (select metadata from public.media_items where id = :'copy_a'), '{"isbn": "123"}'::jsonb);
rollback;

-- ------------------------------------------------------------
-- The kept title stays visible
-- ------------------------------------------------------------
-- Copy A is visible only through Ann's released pick, which becomes
-- hidden when combined with her hidden pick of copy B.
begin;
insert into public.media_items (id, media_type, title, hidden_until_year_id) values
  (:'copy_a', 'book', 'copy', :'y2026'),
  (:'copy_b', 'book', 'copy', null);
insert into public.recommendations (media_item_id, family_member_id, year_id, released_at) values
  (:'copy_a', :'ann', :'y2026', now()),
  (:'copy_b', :'ann', :'y2026', null);
set local role authenticated;
set local test.uid = :'cleo_uid';
select public.merge_media_items(:'copy_a', :'copy_b');
set local test.uid = :'bob_uid';
select test.expect('Bob still sees the kept title after its only released pick is hidden',
  (select count(*) from public.media_items where id = :'copy_a'), 1::bigint);
select test.expect('Bob cannot see the combined pick',
  (select count(*) from public.recommendations where media_item_id = :'copy_a'), 0::bigint);
reset role;
select test.expect('the combined pick exists, hidden',
  (select string_agg((released_at is null)::text, ',') from public.recommendations
   where media_item_id = :'copy_a'), 'true');
rollback;

-- Otherwise it is still tied to its year, so undoing the year's release
-- hides it again
begin;
update public.years set released_at = now() where id = :'y2026';
insert into public.media_items (id, media_type, title, hidden_until_year_id) values
  (:'copy_a', 'book', 'copy', :'y2026'),
  (:'copy_b', 'book', 'copy', null);
insert into public.recommendations (media_item_id, family_member_id, year_id) values
  (:'copy_a', :'ann', :'y2026'),
  (:'copy_b', :'bob', :'y2026');
set local role authenticated;
set local test.uid = :'cleo_uid';
select public.merge_media_items(:'copy_a', :'copy_b');
reset role;
select test.expect('a kept title that is still released stays tied to its year',
  (select hidden_until_year_id from public.media_items where id = :'copy_a'), :'y2026'::uuid);
rollback;

-- ------------------------------------------------------------
-- A failure part-way through
-- ------------------------------------------------------------
begin;
insert into public.media_items (id, media_type, title, cover_image, hidden_until_year_id) values
  (:'copy_a', 'book', 'copy', null,    null),
  (:'copy_b', 'book', 'copy', 'cover', null);
insert into public.recommendations (media_item_id, family_member_id, year_id, notes) values
  (:'copy_a', :'ann', :'y2025', 'x'),
  (:'copy_b', :'ann', :'y2025', 'y'),
  (:'copy_b', :'bob', :'y2026', 'z');
select test.titles_and_picks() as before \gset

create function test.fail_delete() returns trigger language plpgsql
as $$ begin raise exception 'delete failed on purpose'; end $$;
create trigger fail_delete before delete on public.media_items
  for each row execute function test.fail_delete();

set local role authenticated;
set local test.uid = :'cleo_uid';
select test.expect_error('the merge fails if the title cannot be deleted',
  format('select public.merge_media_items(%L, %L)', :'copy_a', :'copy_b'),
  'delete failed on purpose');
reset role;
select test.expect('a failed merge changes nothing', test.titles_and_picks(), :'before');
rollback;

-- ------------------------------------------------------------
-- Pairs marked "not the same"
-- ------------------------------------------------------------
begin;
set local role authenticated;
set local test.uid = :'cleo_uid';
with added as (
  insert into public.media_item_not_duplicates (item_a, item_b)
  values (:'old', :'both') returning 1
)
select test.expect('Cleo can mark a pair as not duplicates',
  (select count(*) from added), 1::bigint);
select test.expect('Cleo can read the pairs',
  (select count(*) from public.media_item_not_duplicates), 1::bigint);
-- A hidden title and a missing one must get the same answer
select test.expect_refused('Cleo cannot mark a pair with a title hidden from her', format(
  'insert into public.media_item_not_duplicates (item_a, item_b) values (%L, %L)', :'old', :'new'));
select test.expect_refused('Cleo cannot mark a pair with a missing title', format(
  'insert into public.media_item_not_duplicates (item_a, item_b) values (%L, %L)', :'old', :'missing'));

set local test.uid = :'ann_uid';
select test.expect('Ann cannot read the pairs',
  (select count(*) from public.media_item_not_duplicates), 0::bigint);
select test.expect_refused('Ann cannot mark a pair', format(
  'insert into public.media_item_not_duplicates (item_a, item_b) values (%L, %L)',
  :'old', :'unpicked'));

reset role;
select test.expect('the API roles have only select and insert, for signed-in users',
  (select string_agg(grantee || ' ' || privilege_type, ', ' order by grantee, privilege_type)
   from information_schema.role_table_grants
   where table_schema = 'public' and table_name = 'media_item_not_duplicates'
     and grantee in ('anon', 'authenticated', 'PUBLIC')),
  'authenticated INSERT, authenticated SELECT');
delete from public.media_items where id = :'old';
select test.expect('deleting a title forgets its pairs',
  (select count(*) from public.media_item_not_duplicates), 0::bigint);
rollback;
