# Hidden picks: going live and release day — 2027-01-01

With this change, each person's 2026 picks stay hidden until they are released. Do steps 1 to 5 in order, ideally in one sitting. Step 6 is for the day you all share.

All SQL goes in the Supabase dashboard: open your project, click **SQL Editor**, start a new query, paste, and click **Run**.

## Before you start

- **Picks disappear as soon as the script runs (step 3).** 2026 picks already entered will be visible only to the person who made them. Nothing is deleted. If your live site is the current `main` version, it keeps working, but it has no release buttons until you deploy (step 4). If the live site is older, or anything on it stops working after the script, carry on to step 4: deploying the new site is the fix.
- **Titles** picked only in 2026 are hidden too. Titles also picked in an earlier year, and titles with no picks, stay visible.
- You may want to tell the family first, and ask them not to add picks until you have finished.

## 1. Back up

In the SQL Editor, run each of these separately and download the results as a CSV file (look for **Export** by the results):

```sql
select * from public.recommendations;
```
```sql
select * from public.media_items;
```

If the editor limits results to 100 rows, change it to **No limit** and run again.

**You should have:** two CSV files on your computer. Keep them private.

## 2. Two checks before running the script

### 2a. Which year is active?

```sql
select academic_year, is_active from public.years order by academic_year;
```

**You should see:** `true` next to 2026 only, and no year later than 2026.

This matters because the script marks every year that is not active as already released.

- **2026 is not `true`, or another year is also `true`:** fix it first. In **Table Editor** → `years`, set `is_active` to true for 2026 and false for the others. Run the query again.
- **A later year (such as 2027) is already there:** the script will mark it as released. Carry on, and hide it again straight after the script, as shown in step 3.

### 2b. Have the three earlier scripts been run?

This only looks; it changes nothing.

```sql
select
  to_regprocedure('private.is_family_member()') is not null as family_only_access,
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'recommendations'
      and column_name = 'media_item_id'
  ) as media_items_phase_a,
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'recommendations'
      and column_name = 'is_main_pick'
  ) as recommendation_picks,
  not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'recommendations'
      and column_name = 'book_id' and is_nullable = 'NO'
  ) as book_id_optional;
```

**You should see:** one row with `true` four times. If so, go to the last check, below.

If anything is `false`, fix it as below. The first three point to [the earlier steps](2026-11-07-supabase-and-testing-steps.md). Those mention a `.worktrees/multi-media-recommendations/` folder, which no longer exists: ignore that wording. All the scripts are now in the `sql/` folder of the main project.

- `family_only_access` is false: its step 1.
- `media_items_phase_a` is false: its step 2. **Do not run `sql/database_migration_media_items.sql` if this column says `true`.** It is not safe to run twice. Never run the part below its "PHASE B" line here.
- `recommendation_picks` is false: its step 3.
- `book_id_optional` is false (and `media_items_phase_a` is true): saving new picks would fail. Run only this line. Do not run Phase A again.
  ```sql
  alter table public.recommendations alter column book_id drop not null;
  ```

Then run this check again.

**Last check, only once all four are `true`** (otherwise it can fail with an error). It makes sure every pick is linked to its title:

```sql
select not exists (
  select 1 from public.recommendations where media_item_id is null
) as every_pick_has_a_title;
```

**You should see:** `true`. Go to step 3.

If it is `false`, stop: do not run the script. Send Claude the output of this check and of the one above.

## 3. Run the script

Paste the whole of `sql/2027-01-01-hidden-picks.sql` and click **Run**. If the editor warns that the query has destructive operations, that is expected: confirm. The script replaces access rules and does not delete any of your picks or titles.

**You should see:** a table with 10 rows, one for each policy (access rule) below. It has more columns than shown here, and the names are grouped by table for brevity.

| tablename | policyname |
|---|---|
| `media_item_not_duplicates` | `media_item_not_duplicates_insert_admin`, `media_item_not_duplicates_select_admin` |
| `media_items` | `media_items_delete_admin`, `media_items_insert_family`, `media_items_select_family`, `media_items_update_family` |
| `recommendations` | `recommendations_delete_own_or_admin`, `recommendations_insert_own_or_admin`, `recommendations_select_family`, `recommendations_update_own_or_admin` |

Check that:

- every `roles` value is `{authenticated}`, and no `qual` is just `true`;
- there are no extra rows, and none for `books`.

If you see something else, or an error, stop and send Claude the output. After an error nothing has changed. The script is safe to run again.

**If you found a later year in step 2a,** run this now, straight after the script. Change `2027` to that year's name exactly as step 2a showed it, and run it once for each later year.

```sql
update public.years set released_at = null where academic_year = '2027';
```

If people had already added picks to that year, those picks are now hidden, but their titles stay visible.

Then check the years:

```sql
select academic_year, released_at is not null as released from public.years order by academic_year;
```

**You should see:** `false` for 2026 (and for any later year), and `true` for every earlier year.

If not:

- **2026 shows `true`:** do step 2a again first, because only 2026 should be active. If it isn't, fix it in **Table Editor** → `years`. Then hide 2026: run both statements below. The second hides the titles picked only in 2026, and records who picked each one first so that they can always see it.
  ```sql
  update public.years set released_at = null where academic_year = '2026';

  update public.media_items m
  set hidden_until_year_id = y.id,
      added_by = coalesce(m.added_by, (
        select r.family_member_id from public.recommendations r
        where r.media_item_id = m.id and r.year_id = y.id
        order by r.created_at, r.id
        limit 1
      ))
  from public.years y
  where y.academic_year = '2026'
    and exists (select 1 from public.recommendations r
                where r.media_item_id = m.id and r.year_id = y.id)
    and not exists (select 1 from public.recommendations r
                    where r.media_item_id = m.id and r.year_id <> y.id);
  ```
- **An earlier year shows `false`:** release it, changing `2025` to that year:
  ```sql
  update public.years set released_at = coalesce(created_at, now()) where academic_year = '2025';
  ```

Then run the years check again.

The script also closes website access to the old `books` table, if you still have it. The data in it is untouched.

## 4. Deploy the site

Merge the `feature/hidden-picks` branch into `main` and deploy the way you normally do (or ask Claude to help).

**You should see:** open **Years** and tick only **2026** (on a phone, tap **Filters** first). Above the picks it says "Picks for this year are hidden until they're released. Only you can see your own hidden picks." You may need to refresh the page.

## 5. Try it with two family accounts

Use two different browsers (or one normal and one private window), each signed in as a different family member. At least one should be an admin. Use a made-up title so you can delete it afterwards.

1. **Account A:** **Add to Collection**, save a test title. On its page, in the recommendation form, leave the year on 2026. You should see "This pick will stay hidden until you or an admin releases it." Press **Save**.
2. **Account A:** the pick shows a **Hidden** badge and a **Release** button.
3. **Account B:** refresh. The title is not in **Collection**, and the pick is not listed when you open **Years** and tick only **2026**.
4. **Account A:** press **Release**.
5. **Account B:** refresh. Both the title and the pick now appear.
6. **Account A:** press **Hide again**.
7. **Account B:** refresh. Both are gone again.
8. Clean up: **Account A** presses **Release** once more. The admin opens the title and presses **Delete** (top of the page), which removes the title and its test pick.

Then two quick checks of signing in:

- Switch to another browser tab for a few seconds, come back, and open a few pages. They should load normally.
- Sign out, then reload the page. You should still be signed out.

If account B ever sees something that should be hidden, stop and tell Claude what and where.

## 6. Release day

**Anyone can release their own early:** open **Years**, tick only **2026**, then press **Release** beside a pick, or **Release all mine** above the picks. The **Release** button is also on the title's page. **Hide again** undoes it until the whole year is released.

**To reveal everything at once:**

1. An admin opens **Years**, ticks only **2026**, presses **Release all picks** above the picks, then confirms.
2. Everyone else refreshes their page. The site does not update by itself.

Picks added to 2026 after this are visible straight away.

If it was pressed by mistake, an admin can press **Undo release**. Picks people released themselves stay visible, and anything already seen has been seen.

## 7. Check for duplicate titles

If two people secretly added the same title, there are now two copies. After the release, an admin opens **Admin** and looks at **Possible duplicates**.

Two copies are listed only if they are in the same category and either came from the same search result or have the same title and creator (capitals and punctuation don't matter). Copies spelled differently won't appear. To make such a pair appear, open one copy, press **Edit**, make its title and creator match the other, save, then go back to **Admin**.

- **Same title:** choose **Keep this one** on the better copy (the older one is chosen to start with), press **Merge** and confirm. All picks move to the copy you keep. **Merging cannot be undone.**
- **Different things:** press **Not the same**. The pair won't be suggested again.

Titles that are still hidden are never listed.

## Things to remember

- **Next year, release before you add.** Do these in order, before anyone adds titles for the new year:
  1. Release the current year on the site (step 6).
  2. Add the new year: in the Supabase dashboard, **Table Editor** → `years` → insert a row with its `academic_year`. Leave `released_at` empty.
  3. Make it the only active one: set `is_active` to true for the new year and false for all others.

  If you add the new year before releasing the current one, a title added for the new year can show up early. Until the new year is added, new titles are visible to everyone at once.
- **Don't delete a year that hasn't been released.** Titles waiting on it would become visible to everyone, and its picks may be deleted with it.
- **Uploaded cover images are not fully secret.** A cover you upload yourself goes into shared storage, where a technical family member could find it before release. Covers that come from search are not stored there.
- **Admins see no hidden picks on the site,** but anyone with access to the Supabase dashboard can see everything, including in your backups.
- **Deleting a title** also deletes every pick of it, including hidden ones.
- **A title someone adds but doesn't pick** can't be deleted until the year is released (unless an admin added it), and at that point everyone will see it. An admin can delete it then.
