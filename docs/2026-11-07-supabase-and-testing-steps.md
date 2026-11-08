# Supabase & Testing Steps — 2026-11-07

Steps to take the multi-media feature (branch `feature/multi-media-recommendations`, worktree `.worktrees/multi-media-recommendations/`) from "code done" to "live". Do them in order; each step says how to check it worked before moving on.

## 1. Lock the database down to family members

**Where:** Supabase dashboard → SQL Editor
**Run:** the whole of `sql/2026-10-31-family-only-access.sql` (on `main`, project root)

**Check:** the query at the end of the script lists every policy. Each row's `roles` should be `{authenticated}` and no `qual` should be `true`.

**Then:** log in to the live site as a family member and confirm the Years page still shows recommendations. If login breaks, the script can be re-run safely after a fix. The old public scripts in `sql/archive/` must **not** be re-run; they would undo this.

## 2. Create the `media_items` table (migration Phase A)

**First check:** Supabase → Table Editor. Does a `media_items` table already exist?
- **No:** run `sql/database_migration_media_items.sql` from the worktree, **only down to the "PHASE B" line**.
- **Yes (Phase A ran in Feb):** run only these lines from it:
  ```sql
  ALTER TABLE recommendations ALTER COLUMN book_id DROP NOT NULL;
  CREATE INDEX IF NOT EXISTS recommendations_media_item_id_idx ON recommendations (media_item_id);
  ```
  Then re-run step 1's script so `media_items` gets the family-only rules.

**Check:** run the two verification queries in the file:
```sql
SELECT count(*) FROM media_items;   -- same number as: SELECT count(*) FROM books;
SELECT count(*) FROM recommendations WHERE media_item_id IS NULL;   -- 0
```

## 3. Set up the worktree's environment file

The worktree has no `.env`. Copy yours and add a TMDB key (free: themoviedb.org → Settings → API):

```bash
cp .env .worktrees/multi-media-recommendations/.env
```

Then add this line to the copied file:
```
REACT_APP_TMDB_API_KEY=<your key>
```

## 4. Smoke-test the new site locally

```bash
cd .worktrees/multi-media-recommendations
npm start
```

Log in and check:
- [ ] Navbar shows **Collection** and **Add to Collection**
- [ ] Collection page loads, with tabs: All, Books, Films & TV, Music, Podcasts, Special
- [ ] Existing books appear under All and Books
- [ ] Add to Collection → pick each category and search:
  - [ ] Book: search fills title/author/cover
  - [ ] Film / TV: search fills title/year/poster (needs TMDB key)
  - [ ] Music: song and album results appear
  - [ ] Podcast: results appear
  - [ ] Special: no search box; manual entry and a link work
- [ ] Saving goes to the item's detail page, which shows type-specific details
- [ ] Edit an item, save, confirm the change
- [ ] `/books` redirects to `/collection`
- [ ] Years → a year → recommendations show as cards
- [ ] Log out → visiting `/collection` sends you to the login page

Tell Claude the result (anything broken, with the page and what happened).

## 5. Finish the code (Claude: Task 15)

Delete the old book pages and the placeholder test, then run the full test suite and production build. Then a final whole-branch review, then merge.

## 6. Drop the old books table (migration Phase B) — permanent

**Only after** step 5 is merged and deployed, and the live site works. In the Supabase SQL Editor:

```sql
ALTER TABLE recommendations ALTER COLUMN media_item_id SET NOT NULL;
ALTER TABLE recommendations DROP COLUMN book_id;
DROP TABLE books;
```

This cannot be undone. Consider a backup first (Supabase → Database → Backups).
