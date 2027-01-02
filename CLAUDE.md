# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## About This App

A private family website for tracking annual book recommendations ("Culture Awards" / ACA). Only pre-registered family members can log in — if a user authenticates successfully with Supabase but has no matching `family_members` record (by `user_id` or email), they are automatically signed out.

## Commands

```bash
npm start          # Dev server at localhost:3000
npm run build      # Production build
npm test           # Run Jest tests
npm test -- --testPathPattern=<filename>  # Run a single test file
```

## Environment Variables

Requires a `.env` file:
```
REACT_APP_SUPABASE_URL=
REACT_APP_SUPABASE_ANON_KEY=
REACT_APP_GOOGLE_BOOKS_API_KEY=   # Optional — falls back to manual entry
```

## Architecture

**Stack**: React 19 + TypeScript (strict), Tailwind CSS, Supabase (Postgres + Auth + Storage), TanStack React Query v5, React Router v7, React Hook Form + Zod.

**Key architectural layers:**
- `src/services/supabaseService.ts` — all database CRUD; this is the single point of contact with Supabase tables
- `src/services/storageService.ts` — Supabase Storage for book cover images (bucket: `book-covers`)
- `src/services/googleBooksApi.ts` — Google Books API search and metadata fetch
- `src/context/AuthContext.tsx` — auth state, family member linking logic, and admin flag; wraps the entire app
- `src/hooks/` — custom React Query hooks (`useBookSearch`, `useRecommendations`) that call the service layer
- `src/utils/validation.ts` — Zod schemas used in forms via React Hook Form

**Auth flow quirk**: `AuthContext` first looks up `family_members` by `user_id`, then falls back to email matching (for members who were pre-seeded before they ever logged in). When email-matched, it writes the `user_id` back to the record. A 10-second timeout safety mechanism forces auth loading to resolve.

**Database tables**: `books` (legacy), `media_items`, `family_members`, `years`, `recommendations`, `media_item_not_duplicates`. All have RLS enabled. `is_admin` on `family_members` controls admin access throughout the app.

**Access rules**: All data is family-only. RLS policies on the database tables are built on `private.is_family_member()` / `private.is_admin()`, defined in `sql/2026-10-31-family-only-access.sql`. New tables must use these helpers — never `USING (true)` (the GitHub repo is public and the anon key ships in the bundle). The scripts in `sql/archive/` are obsolete and git-ignored because they contain real family emails.

**Hidden picks**: `recommendations.released_at` releases one pick and `years.released_at` a whole year; until one is set, only the owner can see the pick (admins get no exception). A title (`media_items.added_by`, `hidden_until_year_id`) is hidden from everyone but whoever added or picked it until that year, or any pick of it, is released. On a new database run `sql/2027-01-01-hidden-picks.sql` after the family-only, media items (Phase A) and recommendation picks scripts. The policies on `recommendations` and `media_items` are duplicated in the family-only script, so change both together. Test the SQL with `bash sql/tests/run.sh` (throwaway local Postgres).

**Browsing**: `/years` lists every visible pick, filtered by year, type and person. Filters live only in the address; the rules are in `src/utils/recommendationFilters.ts`. No `year` means the latest released year with picks, and `year=all` means every year.

**Routing**: All pages are `React.lazy()`-loaded in `App.tsx`. Route order matters — specific paths must come before dynamic `:id` routes.

## Styling

Uses a custom vintage library palette defined in `tailwind.config.js`. Colors live under the `library` key, e.g. `library-brown`, `library-teal`, `library-gold`, `library-cream`, `library-saddle`, `library-wood`. Fonts: Libre Baskerville (headings), Source Sans Pro (body).

## React StrictMode

StrictMode is intentionally disabled in `index.tsx` to avoid double-invocation issues with the Supabase auth listener.

## Query Configuration

React Query stale time: 5 min, cache time: 10 min (see `src/config/constants.ts`). Mutations should invalidate relevant query keys after success.
