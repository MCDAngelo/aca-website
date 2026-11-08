# Recommendations, "Other" Kind & Form Fixes — Design

**Date:** 2026-11-07
**Branch:** `feature/multi-media-recommendations` (builds on the multi-media plan, Tasks 1–14)
**Status:** Approved in conversation; awaiting review of this written spec

## Goal

Let family members record recommendations on the website instead of in the Supabase dashboard. Distinguish main picks from honourable mentions. Let admins bulk-import past years from a CSV. Make the catch-all category usable for Substacks, recipes and similar. Fix two data-leak bugs in the add/edit form.

## Decisions (from the conversation)

| Topic | Decision |
|---|---|
| Where recommendations are created | On an item's detail page. Adding a new item lands on its page with the recommend form open. |
| Main pick vs honourable mention | Yes/no flag per recommendation. **No limit** on main picks. |
| Year | Any year; the active year is pre-selected. |
| Who can add/edit/delete | Members only their own; admins anyone's. Enforced in the database. |
| Duplicates | One recommendation per (member, item, year). |
| Bulk upload | Admin-only CSV upload with a preview; missing items are created; errors don't block good rows. |
| Bulk upload item details | Automatic best match against the category's search API; only confident matches fill details; admin can untick a match. |
| Catch-all category | Display name "Special" → **"Other"**, plus an optional free-text **kind** (e.g. "Recipe"). Internal value stays `generic`. |
| Form: switching category | Switching to a *different* category clears the whole form. |
| Form: picking a search result | Fully replaces the previous result's values; fields the result lacks are emptied. |

## 1. Data and permissions

### New SQL file: `sql/2026-11-07-recommendation-picks.sql`

Run in the Supabase SQL Editor **after** `sql/2026-10-31-family-only-access.sql` (on `main`) and after migration Phase A. Safe to run more than once.

1. `ALTER TABLE recommendations ADD COLUMN IF NOT EXISTS is_main_pick boolean NOT NULL DEFAULT false;`
2. **Duplicate guard:** if any (family_member_id, media_item_id, year_id) appears more than once, `RAISE EXCEPTION` listing the duplicates and stop. Never auto-delete.
3. `CREATE UNIQUE INDEX IF NOT EXISTS recommendations_member_item_year_key ON recommendations (family_member_id, media_item_id, year_id);`
4. Helper `private.my_family_member_id()` returns `uuid`. It is `SECURITY DEFINER`, `STABLE`, `search_path = ''`, and returns the `id` of the `family_members` row whose `user_id = auth.uid()`. Grants match the existing helpers: execute to `authenticated` only.
5. Replace the recommendations write policies (`recommendations_insert_family`, `recommendations_update_family`, `recommendations_delete_family`) with:
   - **insert:** `WITH CHECK (family_member_id = (select private.my_family_member_id()) OR (select private.is_admin()))`
   - **update:** the same expression in both `USING` and `WITH CHECK`
   - **delete:** the same expression in `USING`
   - The select policy is unchanged (all family members can read).
6. End with a verification `SELECT` over `pg_policies` for `recommendations`.

The existing `rating` column is left in place and unused.

### Types (`src/types/index.ts`)

- `Recommendation` gains `is_main_pick: boolean`.
- New `OtherMetadata { kind?: string }`, added to the `ItemMetadata` union. New guard `isOtherMetadata` checks for `'kind' in m`. No other metadata type uses a `kind` key; music uses `music_kind`.

### Service layer (`src/services/supabaseService.ts`)

- `getRecommendationsByMediaItem(mediaItemId: string): Promise<Recommendation[]>` uses the existing `RECOMMENDATION_SELECT` and orders by year, newest first.
- `createRecommendations(rows: Partial<Recommendation>[]): Promise<Recommendation[]>` does a bulk insert.
- Existing `createRecommendation`, `updateRecommendation` and `deleteRecommendation` are reused.
- **Duplicate errors:** a unique violation (Postgres code `23505`) on a single create surfaces as a specific, recognisable error so the UI can show the friendly "already recommended" message.

### Query keys

All recommendation queries share the `['recommendations', …]` prefix:
- Existing year queries: `['recommendations', yearId]`.
- New item queries: `['recommendations', 'media_item', mediaItemId]`.

Every recommendation mutation invalidates the `['recommendations']` prefix, which refreshes both the year page and the item page.

## 2. Recommending from an item's page

New component `src/components/RecommendationPanel.tsx`, props `{ mediaItemId: string; startOpen?: boolean }`, rendered on `MediaDetailPage` below the description.

- **List:** each recommendation shows the member name, the year (`academic_year`), a **★ Main pick** or **Honourable mention** badge, and notes. Ordered by year, newest first.
- **Edit/Delete** appear on entries where `rec.family_member_id === familyMember.id` or the viewer is admin. Delete asks `window.confirm` first.
- **"Recommend this" form** for logged-in family members:
  - Year dropdown (all years; the active year is pre-selected).
  - Two-button toggle, Honourable mention / Main pick. Default: Honourable mention.
  - Notes textarea (optional).
  - Save.
  - **Create** always uses `family_member_id = familyMember.id`.
  - **Edit** reuses the same form, pre-filled, and keeps the original member.
  - **Success:** toast "Recommendation saved"; form closes; list refreshes.
  - **Duplicate:** "You've already recommended this for {year}. Edit your existing one instead."
- **Opening the form from the Add page:** `AddMediaPage` navigates to `/media/{id}?recommend=1` after saving. `MediaDetailPage` reads the `recommend` search param and passes `startOpen`.
- **Dead admin button:** on `YearDetailPage`, the "add recommendation" button currently points at the non-existent `/admin/recommendations/new`. It changes to navigate to `/collection` (via the router, not `window.location`).

## 3. Year page and "Other" label

### `YearDetailPage`

- Keeps grouping by member.
- **Within each member:** main picks first, then honourable mentions; within each group, the existing order.
- **Badge:** each card shows **★ Main pick** (gold, `library-gold`) or **Honourable mention** (plain), alongside the existing notes.

### "Other" (internal `generic`)

- **Labels:** "Special" becomes "Other" in `MediaCard` labels, the `MediaForm` category list and the `MediaPage` tabs.
- **MediaForm:** when the category is `generic`, show an optional **Kind** text input (placeholder "e.g. Recipe, Substack, Article"). It is stored as `metadata.kind` (trimmed; omitted when empty).
- **MediaCard badge:** for `generic` items with a kind, the badge shows the kind; otherwise "Other".
- **MediaDetailPage:** shows "Kind: {kind}" when present.
- **Collection:** the "Other" tab shows all `generic` items, with no sub-tabs.

## 4. Admin bulk upload

### Page

`src/pages/AdminImportPage.tsx` at `/admin/import`:
- **Access:** admin-only, using the same guard pattern as `AdminPage`; non-admins see an access message.
- **Linked** from `AdminPage`'s item list.
- **Route:** `/admin/import` is added before `/admin` in `App.tsx` and is lazy-loaded like the other pages.
- **Format help:** the page displays the expected header line and two example rows.

### CSV format

Header (column order free, names case-insensitive):

```
member,year,category,title,creator,pick,notes,link,kind
```

| Column | Rule |
|---|---|
| `member` | Matches `family_members.name` or `email`, case-insensitive, trimmed. No match is an error. |
| `year` | Must equal an existing `years.academic_year` (trimmed). No match is an error. |
| `category` | `book` → book; `film` or `tv` → film_tv; `music`; `podcast`; `other` → generic. Case-insensitive. Anything else is an error. |
| `title` | Required; blank is an error. |
| `pick` | `main` → main pick; `mention` or blank → honourable mention; anything else is an error. |
| `creator`, `notes`, `link`, `kind` | Optional. `kind` is only used for `other`. |

Parsing uses `papaparse` (new dependency) with `header: true` and `skipEmptyLines: true`.

### Row checking — `src/utils/recommendationImport.ts` (pure, no I/O)

`checkImportRows(rows, context)` takes `context = { members, years, items, existingRecommendations }`. It returns one result per row: the resolved member, year and media type, plus a status:
- `ready`: an existing item matches.
- `new_item`: no existing item; one will be created.
- `already_recommended`: the same (member, item, year) already exists in the database or earlier in the file.
- `error`: with a human-readable reason.

**Item matching:** same media type, plus normalised title equal, plus (if the row has a creator) normalised creators equal.
- **Normalise:** lowercase, trim, strip punctuation, collapse whitespace.
- Several `new_item` rows describing the same item share one planned new item, so it is created once.

### Automatic matching — `src/utils/importMatching.ts`

- **Shared search:** `runSearch` moves from `MediaForm.tsx` to `src/services/mediaSearch.ts`. Both the form and the importer use it, and its behaviour is unchanged.
- **Confidence rule:** `isConfidentMatch(row, candidate)`: normalised titles are equal, and if the row has a creator, the normalised row creator equals the candidate's normalised creator or is contained in it.
- `findBestMatch(mediaType, title, creator)` runs `runSearch` and returns the first confident candidate, or `null`. `generic` is never searched.
- **Preview lookups:** each planned new item is looked up once, sequentially.
  - Delay between lookups: **3 s** for music and podcast (iTunes allows about 20 per minute); **300 ms** for book and film_tv.
  - A progress bar shows "Looking up details: n of m".
  - A matched row shows a thumbnail and "matched '{title}', {creator}, {year}" with a checkbox, ticked by default. Unticking keeps the item bare.
  - Unmatched rows show "no match found".
  - Lookup failures count as no match and never fail the import.

### Import

The **Import** button is enabled once the lookups finish. It saves only the `ready` and `new_item` rows:

1. **Create planned new items** (`createMediaItem`), using the matched details if ticked; otherwise title, creator, link and `metadata.kind` for `other`.
2. **Insert the recommendations** with `createRecommendations`, in one batch.
3. **If the batch fails,** fall back to row-by-row inserts and record per-row failures.

A summary follows: "Imported N, skipped M (already recommended), E errors". The page then invalidates the `['recommendations']` and `['media_items']` queries.

## 5. MediaForm fixes

In `src/components/MediaForm.tsx` (create mode; the category picker is hidden when editing):

- **`handleCategoryChange(newType)`:**
  - If `newType` equals the current type, do nothing.
  - Otherwise set the type, clear search term and results, and reset all form fields to empty: title, creator, cover image, description, external URL and kind cleared, release year `undefined`.
  - Also set `pendingMetadata` to `{}` and `pendingExternalId` to `''`.
- **`fillFromResult(result)`:** sets every form field from the result, using an empty value when the result lacks it. Also `pendingMetadata = result.metadata ?? {}` and `pendingExternalId = result.external_id ?? ''`.

## Error handling

- **Supabase errors:** go through the existing `handleError` toast pattern.
- **RLS denials:** for example, a non-admin editing someone else's recommendation. These show the generic failure toast. The UI hides those buttons anyway.
- **CSV:** a file that fails to parse, or has no `title` column, shows one clear message and no preview.

## Testing

- **Unit (Jest):**
  - `checkImportRows`: every status and error reason, category aliases, case-insensitive member/year/title matching, de-duplication within the file.
  - `isConfidentMatch` and `findBestMatch` (with `runSearch` mocked).
  - `isOtherMetadata`.
- **Component (React Testing Library, services mocked):**
  - MediaForm category reset and replace-on-pick.
  - `RecommendationPanel`: create, the duplicate message, and Edit/Delete visibility for own vs others' vs admin.
- **Database:** run the new SQL against a throwaway local Postgres with Supabase-style roles, the same method as on 2026-10-31. Check:
  - a member can insert/update/delete only their own;
  - an admin can do any;
  - a duplicate is refused;
  - the script re-runs cleanly.
- **Manual:** extend `docs/2026-11-07-supabase-and-testing-steps.md` (on `main`) with: run the new SQL; recommend from an item page; edit/delete own; confirm the duplicate message; upload a small CSV with one music row and one `other` row.

## Order and fit with the existing plan

**Build order:**
1. Form fixes
2. "Other" + kind
3. SQL
4. Types and service
5. RecommendationPanel and Add-page hand-off
6. Year page
7. Row checker
8. Search extraction and matching
9. Import page and route

**Fit with the existing plan:**
- The code can be built now.
- The user's Supabase steps and smoke test then cover the multi-media work and this feature together.
- The original plan's **Task 15** (delete legacy book files, full build, Phase B) runs after that.

## Out of scope

Ratings; per-category limits on main picks; sub-tabs for kinds; per-row manual match picking; importing new years or members; email/notification of new recommendations.
