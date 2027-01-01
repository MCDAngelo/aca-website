#!/usr/bin/env bash
# Runs the SQL scripts and their tests against a throwaway local
# Postgres. It never connects to Supabase and needs no .env.
#
# Usage: bash sql/tests/run.sh   (needs initdb, pg_ctl and psql)
set -euo pipefail

PATH="$PATH:/opt/homebrew/bin"
export LC_ALL=C
# Ignore any PG* settings that could point psql at another server
unset ${!PG@}

tests_dir="$(cd "$(dirname "$0")" && pwd)"
sql_dir="$(dirname "$tests_dir")"

# Keep this path short: Unix socket paths are limited to ~103 characters
work_dir="$(mktemp -d "${TMPDIR:-/tmp}/aca.XXXXXX")"

cleanup() {
  if [ -f "$work_dir/data/postmaster.pid" ]; then
    pg_ctl -D "$work_dir/data" -m immediate stop >/dev/null || true
  fi
  rm -rf "$work_dir"
}
trap cleanup EXIT

initdb -D "$work_dir/data" -U postgres -A trust -E UTF8 >/dev/null
# listen_addresses='' means no TCP: only the socket in $work_dir
pg_ctl -D "$work_dir/data" -l "$work_dir/log" -w \
  -o "-c listen_addresses='' -k '$work_dir'" start >/dev/null \
  || { cat "$work_dir/log" >&2; exit 1; }

run_psql() {
  PGOPTIONS='-c client_min_messages=warning' \
    psql -X -qAt -v ON_ERROR_STOP=1 -h "$work_dir" -U postgres -d postgres "$@"
}

# The scripts end by listing policies, which is only noise here
run_script() {
  echo "== $(basename "$1")"
  run_psql -f "$1" >/dev/null
}

run_script "$tests_dir/setup.sql"
run_script "$sql_dir/2026-10-31-family-only-access.sql"
run_script "$sql_dir/database_migration_media_items.sql"
run_script "$sql_dir/2026-11-07-recommendation-picks.sql"

# Data that exists before hidden picks are introduced. The tests refer
# to these ids by the names set at the top of hidden_picks_test.sql.
echo "== fixtures"
run_psql <<'SQL'
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'ann@example.com',      now()),
  ('00000000-0000-0000-0000-0000000000b1', 'bob@example.com',      now()),
  ('00000000-0000-0000-0000-0000000000c1', 'cleo@example.com',     now()),
  ('00000000-0000-0000-0000-0000000000d1', 'stranger@example.com', now());

insert into public.family_members (id, name, email, is_admin, user_id) values
  ('00000000-0000-0000-0000-0000000000a2', 'Ann',  'ann@example.com',  false, '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000b2', 'Bob',  'bob@example.com',  false, '00000000-0000-0000-0000-0000000000b1'),
  ('00000000-0000-0000-0000-0000000000c2', 'Cleo', 'cleo@example.com', true,  '00000000-0000-0000-0000-0000000000c1');

insert into public.years (id, academic_year, is_active, created_at) values
  ('00000000-0000-0000-0000-000000002025', '2025', false, '2025-01-01'),
  ('00000000-0000-0000-0000-000000002026', '2026', true,  '2026-01-01');

insert into public.media_items (id, media_type, title) values
  ('00000000-0000-0000-0000-000000000e01', 'book', 'old'),
  ('00000000-0000-0000-0000-000000000e02', 'book', 'new'),
  ('00000000-0000-0000-0000-000000000e03', 'book', 'both'),
  ('00000000-0000-0000-0000-000000000e04', 'book', 'unpicked'),
  ('00000000-0000-0000-0000-000000000e05', 'book', 'shared'),
  ('00000000-0000-0000-0000-000000000e06', 'book', 'tied');

-- The legacy copy of "new": same id, separate table
insert into public.books (id, title, author) values
  ('00000000-0000-0000-0000-000000000e02', 'new', 'Someone');

insert into public.recommendations (id, media_item_id, family_member_id, year_id) values
  ('00000000-0000-0000-0000-000000000f01', '00000000-0000-0000-0000-000000000e01',
   '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000002025'),
  ('00000000-0000-0000-0000-000000000f02', '00000000-0000-0000-0000-000000000e02',
   '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000002026'),
  ('00000000-0000-0000-0000-000000000f03', '00000000-0000-0000-0000-000000000e03',
   '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000002025'),
  ('00000000-0000-0000-0000-000000000f04', '00000000-0000-0000-0000-000000000e03',
   '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000002026');

-- Titles two people picked in 2026: Bob first, then both at once. The
-- first-run tests delete these when they finish.
insert into public.recommendations (id, media_item_id, family_member_id, year_id, created_at) values
  ('00000000-0000-0000-0000-000000000f05', '00000000-0000-0000-0000-000000000e05',
   '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000002026', '2026-03-02'),
  ('00000000-0000-0000-0000-000000000f06', '00000000-0000-0000-0000-000000000e05',
   '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000002026', '2026-03-01'),
  ('00000000-0000-0000-0000-000000000f08', '00000000-0000-0000-0000-000000000e06',
   '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000002026', '2026-03-01'),
  ('00000000-0000-0000-0000-000000000f07', '00000000-0000-0000-0000-000000000e06',
   '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000002026', '2026-03-01');

-- Leftover policies under names the scripts don't know
create policy "Anyone can read" on public.media_items for select using (true);
create policy "Anyone can read" on public.recommendations for select using (true);
SQL

run_script "$sql_dir/2027-01-01-hidden-picks.sql"

echo "== hidden_picks_test.sql"
run_psql -f "$tests_dir/hidden_picks_test.sql"

echo "ALL SQL TESTS PASSED"
