-- ============================================================
-- Test setup: the parts of Supabase the SQL scripts rely on, plus
-- the original tables as they were before any script in sql/ ran.
-- Only for the throwaway database that run.sh starts.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Supabase stand-ins
-- ------------------------------------------------------------
create role anon nologin;
create role authenticated nologin;

create schema auth;
grant usage on schema auth to anon, authenticated;

create table auth.users (
  id uuid primary key,
  email text,
  email_confirmed_at timestamptz
);

-- Tests sign in with: set local test.uid = '<auth.users.id>'
create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;

-- Supabase grants table access to both API roles; RLS does the rest.
grant usage on schema public to anon, authenticated;
alter default privileges in schema public
  grant all on tables to anon, authenticated;

-- ------------------------------------------------------------
-- 2. Original tables
-- ------------------------------------------------------------
create table public.books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text not null,
  publication_year integer,
  cover_image text,
  isbn text,
  google_books_id text,
  description text,
  page_count integer,
  categories text[],
  created_at timestamptz default now()
);

create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text,
  avatar_url text,
  is_admin boolean default false,
  user_id uuid,
  created_at timestamptz default now()
);

create table public.years (
  id uuid primary key default gen_random_uuid(),
  academic_year text not null unique,
  is_active boolean default false,
  created_at timestamptz default now()
);

create table public.recommendations (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  family_member_id uuid not null references public.family_members(id) on delete cascade,
  year_id uuid not null references public.years(id) on delete cascade,
  notes text,
  rating integer,
  created_at timestamptz default now(),
  updated_at timestamptz
);

-- ------------------------------------------------------------
-- 3. Assertion helpers
-- ------------------------------------------------------------
-- Stops the run (ON_ERROR_STOP) unless actual and expected match.
create schema test;
grant usage on schema test to authenticated;

create function test.expect(label text, actual anyelement, expected anyelement)
returns text
language plpgsql
as $$
begin
  if actual is distinct from expected then
    raise exception 'FAILED: % (expected %, got %)',
      label, coalesce(expected::text, 'null'), coalesce(actual::text, 'null');
  end if;
  return 'ok - ' || label;
end $$;

-- The statement must be refused by row-level security. Any other error,
-- such as a duplicate key, is a failure: it would tell the person
-- something about rows they can't see.
create function test.expect_refused(label text, statement text)
returns text
language plpgsql
as $$
declare outcome text := 'it succeeded';
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = '42501' and sqlerrm like '%row-level security policy%' then
      return 'ok - ' || label;
    end if;
    outcome := sqlerrm;
  end;
  raise exception 'FAILED: % (expected a row-level security error, got: %)', label, outcome;
end $$;

-- The statement must fail with exactly this message
create function test.expect_error(label text, statement text, message text)
returns text
language plpgsql
as $$
declare outcome text := 'it succeeded';
begin
  begin
    execute statement;
  exception when others then
    if sqlerrm = message then
      return 'ok - ' || label;
    end if;
    outcome := sqlerrm;
  end;
  raise exception 'FAILED: % (expected the error "%", got: %)', label, message, outcome;
end $$;

-- Every title and pick, as text, for comparing
create function test.titles_and_picks()
returns text
language plpgsql -- not sql, which would need media_items to exist already
as $$
begin
  return concat_ws(E'\n',
    (select string_agg(m::text, E'\n' order by id) from public.media_items m),
    (select string_agg(r::text, E'\n' order by id) from public.recommendations r));
end $$;

-- Every policy on the app's tables, as text, for comparing
create function test.policies()
returns text
language sql
as $$
  select string_agg(p::text, E'\n' order by tablename, policyname)
  from pg_policies p
  where schemaname = 'public';
$$;
