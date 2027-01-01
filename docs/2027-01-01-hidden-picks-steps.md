# Hidden picks: going live and release day — 2027-01-01

With this change, each person's 2026 picks stay hidden until they are released. Do steps 1 to 5 in order, ideally in one sitting. Step 6 is for the day you all share.

All SQL goes in the Supabase dashboard: open your project, click **SQL Editor**, start a new query, paste, and click **Run**.

## Before you start

- **Picks disappear as soon as the script runs (step 3).** 2026 picks already entered will be visible only to the person who made them. Nothing is deleted. The current site keeps working, but it has no release buttons until you deploy (step 4).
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
- **A later year (such as 2027) is already there:** it will start out released. Carry on, and right after step 4 open **Years** → that year and press **Undo release**, before anyone adds picks to it.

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
  ) as recommendation_picks;
```

**You should see:** one row with `true` three times. If so, go to step 3.

If anything is `false`, follow [the earlier steps](2026-11-07-supabase-and-testing-steps.md):

- `family_only_access` is false: its step 1.
- `media_items_phase_a` is false: its step 2. **Do not run `sql/database_migration_media_items.sql` if this column says `true`.** It is not safe to run twice. Never run the part below its "PHASE B" line here.
- `recommendation_picks` is false: its step 3.

Then run this check again.

## 3. Run the script

Paste the whole of `sql/2027-01-01-hidden-picks.sql` and click **Run**. If the editor warns that the query has destructive operations, that is expected: confirm. The script replaces access rules and does not delete any of your picks or titles.

**You should see:** a table with these 10 rows.

| tablename | policyname |
|---|---|
| `media_item_not_duplicates` | `media_item_not_duplicates_insert_admin`, `media_item_not_duplicates_select_admin` |
| `media_items` | `media_items_delete_admin`, `media_items_insert_family`, `media_items_select_family`, `media_items_update_family` |
| `recommendations` | `recommendations_delete_own_or_admin`, `recommendations_insert_own_or_admin`, `recommendations_select_family`, `recommendations_update_own_or_admin` |

Check that:

- every `roles` value is `{authenticated}`, and no `qual` is just `true`;
- there are no extra rows, and none for `books`.

If you see something else, or an error, stop and send Claude the output. After an error nothing has changed. The script is safe to run again.

Then check the years:

```sql
select academic_year, released_at is not null as released from public.years order by academic_year;
```

**You should see:** `false` for 2026 and `true` for every earlier year.

The script also closes website access to the old `books` table, if you still have it. The data in it is untouched.

## 4. Deploy the site

Merge the `feature/hidden-picks` branch into `main` and deploy the way you normally do (or ask Claude to help).

**You should see:** open **Years** → **2026**. Under the heading it says "Picks for this year are hidden until they're released. Only you can see your own hidden picks." You may need to refresh the page.

If you noted a later year in step 2a, press **Undo release** on it now.

## 5. Try it with two family accounts

Use two different browsers (or one normal and one private window), each signed in as a different family member. At least one should be an admin. Use a made-up title so you can delete it afterwards.

1. **Account A:** **Add to Collection**, save a test title. On its page, in the recommendation form, leave the year on 2026. You should see "This pick will stay hidden until you or an admin releases it." Press **Save**.
2. **Account A:** the pick shows a **Hidden** badge and a **Release** button.
3. **Account B:** refresh. The title is not in **Collection**, and the pick is not under **Years** → **2026**.
4. **Account A:** press **Release**.
5. **Account B:** refresh. Both the title and the pick now appear.
6. **Account A:** press **Hide again**.
7. **Account B:** refresh. Both are gone again.
8. Clean up: **Account A** presses **Release** once more. The admin opens the title and presses **Delete** (top of the page), which removes the title and its test pick.

If account B ever sees something that should be hidden, stop and tell Claude what and where.

## 6. Release day

**Anyone can release their own early:** **Years** → **2026** → **Release** beside a pick, or **Release all mine** at the top. The **Release** button is also on the title's page. **Hide again** undoes it until the whole year is released.

**To reveal everything at once:**

1. An admin opens **Years** → **2026** and presses **Release all picks**, then confirms.
2. Everyone else refreshes their page. The site does not update by itself.

Picks added to 2026 after this are visible straight away.

If it was pressed by mistake, an admin can press **Undo release**. Picks people released themselves stay visible, and anything already seen has been seen.

## 7. Check for duplicate titles

If two people secretly added the same title, there are now two copies. After the release, an admin opens **Admin** and looks at **Possible duplicates**.

- **Same title:** choose **Keep this one** on the better copy (the older one is chosen to start with), press **Merge** and confirm. All picks move to the copy you keep. **Merging cannot be undone.**
- **Different things:** press **Not the same**. The pair won't be suggested again.

Titles that are still hidden are never listed.

## Things to remember

- **Next year, release before you add.** Release the current year first, and only then add the next one. Otherwise a title someone adds for the new year is only hidden until the current year is released, and can show up early. Add the new year before anyone starts adding titles for it: while every year is released, new titles are visible at once. Make the new year the only active one.
- **Don't delete a year that hasn't been released.** Titles waiting on it would become visible to everyone, and its picks may be deleted with it.
- **Uploaded cover images are not fully secret.** A cover you upload yourself goes into shared storage, where a technical family member could find it before release. Covers that come from search are not stored there.
- **Admins see no hidden picks on the site,** but anyone with access to the Supabase dashboard can see everything, including in your backups.
- **Deleting a title** also deletes every pick of it, including hidden ones.
