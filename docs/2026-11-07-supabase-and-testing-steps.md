# Supabase & Testing Steps — 2026-11-07

Steps to take the multi-media feature (branch `feature/multi-media-recommendations`, worktree `.worktrees/multi-media-recommendations/`) from "code done" to "live". Do them in order; each step says how to check it worked before moving on.

## 1. Lock the database down to family members

**Where:** Supabase dashboard → SQL Editor
**Run:** the whole of `sql/2026-10-31-family-only-access.sql`, then the whole of `sql/setup_storage.sql` (book cover storage rules)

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

## 3. Recommendation picks and permissions

**Where:** Supabase dashboard → SQL Editor
**Run:** the whole of `sql/2026-11-07-recommendation-picks.sql` from the worktree (`.worktrees/multi-media-recommendations/`). Run it after steps 1 and 2. It is safe to run more than once.

`sql/2026-10-31-family-only-access.sql` now contains the same own-or-admin policies, so re-running either script in any order is safe.

**If it stops on duplicates:** it lists them in the error message and changes nothing. In the Table Editor, delete one of each listed duplicate from `recommendations`, then re-run the script.

**Check:** the query at the end of the script lists the policies on `recommendations`. It should include `recommendations_insert_own_or_admin`, `recommendations_update_own_or_admin` and `recommendations_delete_own_or_admin`, each with roles `{authenticated}` and no `qual` of `true`.

## 4. Set up the worktree's environment file

The worktree has no `.env`. Copy yours and add a TMDB key (free: themoviedb.org → Settings → API):

```bash
# from the repo root
cp .env .worktrees/multi-media-recommendations/.env
```

Then add this line to the copied file:
```
REACT_APP_TMDB_API_KEY=<your key>
```

## 5. Smoke-test the new site locally

```bash
# from the repo root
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
- [ ] Recommend an item from its page (try both Main pick and Honourable mention)
- [ ] Recommending the same item for the same year shows the "already recommended" message
- [ ] Edit and delete your own recommendation. As a non-admin, there are no Edit buttons on others'
- [ ] Add a new item: you land on its page with the Recommend form open
- [ ] The year page shows main picks first, with badges
- [ ] Add an "Other" item with kind "Recipe"; the badge shows "Recipe"
- [ ] Admin → Import CSV with one book row, one music row and one `other` row: the preview matches, the import summary is correct, and the rows appear on the year page

Tell Claude the result (anything broken, with the page and what happened).

## 6. Finish the code (Claude: Task 15)

Delete the old book pages and the placeholder test, then run the full test suite and production build. Then a final whole-branch review, then merge.

## 7. Drop the old books table (migration Phase B) — permanent

**Only after** step 6 is merged and deployed, and the live site works. In the Supabase SQL Editor:

```sql
ALTER TABLE recommendations ALTER COLUMN media_item_id SET NOT NULL;
ALTER TABLE recommendations DROP COLUMN book_id;
DROP TABLE books;
```

This cannot be undone. Consider a backup first (Supabase → Database → Backups).
