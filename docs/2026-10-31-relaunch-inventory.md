# Relaunch Inventory — 2026-10-31

Snapshot of where the ACA Archive stands before relaunch, focused on the multi-media recommendations extension (books → books, film/TV, music, podcasts, "special").

## Summary

The extension is **3 of 15 tasks done**. The foundation (database migration script, data types, service layer) exists. None of the user-facing parts exist yet: no film/music/podcast search, no new pages, no new routes.

## Where the work lives

| Branch | State |
|---|---|
| `main` | 3 commits ahead of GitHub (design doc, plan, `.worktrees` ignore), not pushed. Book-only app. |
| `feature/multi-media-recommendations` | 4 commits on top of `main`, checked out at `.worktrees/multi-media-recommendations/`. Clean. |

The live progress tracker is the worktree's copy of `docs/plans/2026-02-21-multi-media-recommendations-plan.md`. The copy on `main` is older and has no progress section.

## Feature progress

**Done**
1. Task 1: `database_migration_media_items.sql` creates a `media_items` table with a `media_type` (book, film_tv, music, podcast, generic) and copies existing books into it.
2. Task 2: `Book` type replaced by `MediaItem` with typed metadata per media kind. Google Books converter updated.
3. Task 3: `supabaseService.ts` reads and writes `media_items`. `AdminPage` and `HomePage` updated. TypeScript upgraded 4.9 → 5.9 (fixes Zod v4 errors).

**Not started**
- Tasks 4–6: search services for TMDB (film/TV), Spotify (music), iTunes (podcasts)
- Tasks 7–11: `MediaCard`, `MediaForm`, Add/Edit/Collection/Detail pages
- Tasks 12–14: switch `YearDetailPage`, `App.tsx` routes, `Navbar` to the new pages
- Task 15: delete old book pages, then run the destructive "Phase B" SQL that drops `books`

**Branch health (checked 2026-10-31)**
- Does not build: type errors in the 6 old book files (`BookCard`, `BookForm`, `BooksPage`, `AddBookPage`, `EditBookPage`, `BookDetailPage`). Expected; Tasks 7–15 replace them.
- Tests: 6 new type tests pass. `src/App.test.tsx` fails because it is the default Create React App placeholder ("learn react"); this predates the extension.
- Unknown: whether migration Phase A was run in Supabase. Check the dashboard for a `media_items` table.

## Issues found

1. **The whole database is publicly readable.** The newest setup scripts (`fix_rls_policies.sql`, `database_setup_complete.sql`, Dec 2025) set `USING (true)` read rules on `books`, `years`, `recommendations`, and `family_members` (which holds email addresses). The Supabase URL and anon key are in the public website bundle, so anyone can query them. Write rules only check "signed in", which means any Supabase account, not just family members. Any signed-in user could also edit their own `family_members` row, including `is_admin`.
   → Fixed on 2026-10-31 by `sql/2026-10-31-family-only-access.sql` (must be run in Supabase).
2. **The migration made `media_items` public too** (`USING (true)`).
   → Fixed on 2026-10-31 in the feature branch's migration file.
3. **The Spotify secret would be visible to anyone.** The plan puts `REACT_APP_SPOTIFY_CLIENT_SECRET` in the frontend. `REACT_APP_*` values are built into the public JavaScript. Needs a server-side function before Task 5. (TMDB's read-only API key in Task 4 has the same exposure but is lower risk.)
4. **The GitHub repo is public.** `database_setup_complete.sql` contains family members' real email addresses and must never be committed.
5. **Non-book recommendations could not be saved before Phase B.** `recommendations.book_id` was `NOT NULL`, so the Task 14 smoke test (adding a film) would have failed.
   → Fixed on 2026-10-31: Phase A now drops the `NOT NULL` (safe, reversible) and indexes `media_item_id`.

Both SQL files were tested on 2026-10-31 against a throwaway local Postgres with Supabase-style roles. Logged-out visitors and non-family accounts see nothing. Family members can read and add but not delete, manage years, or make themselves admin. A pre-registered member's first login can claim only their own row. Admins can delete. Both scripts can be re-run safely.

## Files that were outdated (tidied 2026-10-31)

| File | Status | Moved to |
|---|---|---|
| `proposal.md` | Describes the original Express/EJS app | `docs/archive/` |
| `testing_plan.md` | Book-era manual checklist, pre-magic-link | `docs/archive/` |
| `CODE_REVIEW.md`, `code_review_prompt.md` | One-off Dec 2025 review | `docs/archive/` |
| `OAUTH_SETUP.md`, `OAUTH_REDIRECT_SETUP.md`, `QUICK_OAUTH_REFERENCE.md`, `VERIFICATION_CHECKLIST.md` | Google OAuth notes; still useful reference | `docs/setup/` |
| `DATABASE_SETUP.md` | Describes the old SQL scripts | `docs/setup/` |
| `setup_storage.sql` | Still valid (cover image bucket) | `sql/` |
| `database_setup_complete.sql`, `database_setup_private.sql`, `fix_rls_policies.sql` | Superseded; re-running them would undo the security fix; one contains real emails | `sql/archive/` (git-ignored) |
| `ACAs_logo.png`, `ACA_book_plate_logo.png` (root) | Unused originals (root book-plate logo differs from `src/assets/` copy) | `docs/assets/` |
| `eugenio-mazzone-…-unsplash.jpg` (root) | Exact duplicate of `src/assets/` copy | Deleted |
| `CLAUDE.md` | Named colors `vintage-*`; actual Tailwind names are `library-*` | Corrected in place |

Still outdated but left alone:
- `README.md` and `CLAUDE.md` describe a books-only app. Update after the feature merges.
- `build/`: Dec 2025 production build. Git-ignored and regenerated by `npm run build`.
- `src/App.test.tsx` and `src/logo.svg`: Create React App leftovers.
- Book pages and components: removed by Task 15.

## Status update — 2026-11-07

- Tasks 4–14 are built, reviewed and committed on the feature branch. Music search uses iTunes instead of Spotify, so no secret is needed.
- Remaining steps are in `docs/2026-11-07-supabase-and-testing-steps.md`: Supabase SQL → local smoke test → Task 15 → Phase B.
- Open: the category picker in `MediaForm` keeps hidden data from the previous category (decision pending).
- Gap noticed: the site has no page for *creating* a recommendation (linking a member + year to an item). Today that is done in the Supabase dashboard.

## Next steps (original, 2026-10-31)

1. Run `sql/2026-10-31-family-only-access.sql` in the Supabase SQL Editor, then confirm login still works.
2. Check whether migration Phase A was already run. If not, run it after step 1, ideally close to deploying the new app. Books and recommendations added through the old app after Phase A are not copied into `media_items` automatically. (If Phase A was already run, run just the new `ALTER COLUMN book_id DROP NOT NULL` and index lines from it.)
3. Resume the plan at Task 4 (TMDB) in the worktree.
4. Before Task 5, decide how to keep the Spotify secret server-side.
