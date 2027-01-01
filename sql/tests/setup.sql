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
-- 3. Assertion helper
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
