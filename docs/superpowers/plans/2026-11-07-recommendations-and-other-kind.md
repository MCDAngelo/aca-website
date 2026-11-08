# Recommendations, "Other" Kind & Form Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let family members record recommendations (main pick or honourable mention) from an item's page, let admins bulk-import them from CSV with automatic item matching, relabel "Special" as "Other" with a free-text kind, and fix two MediaForm data leaks.

**Architecture:** One new SQL script adds `is_main_pick`, a no-duplicates index and own-or-admin write policies. The UI gains a `RecommendationPanel` on the item page and badge/ordering on the year page. The importer is split into pure parts with no I/O (CSV parse and row check, match rule) and two I/O parts (lookups, import runner) that a thin admin page wires together. `runSearch` moves out of `MediaForm` so the form and the importer share it.

**Tech Stack:** React 19 + TypeScript (strict), CRA/Jest + React Testing Library + `@testing-library/user-event` v13, TanStack React Query v5, React Hook Form, Supabase (Postgres RLS), `papaparse` (new).

**Spec:** `docs/superpowers/specs/2026-11-07-recommendations-and-other-kind-design.md`

## Global Constraints

- Work only in the worktree `.worktrees/multi-media-recommendations` (branch `feature/multi-media-recommendations`), except Task 10, which names its own location.
- Commit messages: **no** `Co-Authored-By` or any other attribution trailer (repo owner's rule).
- Run tests non-interactively: `CI=true npm test -- --watchAll=false --testPathPattern=<pattern>`.
- `npx tsc --noEmit` may report errors **only** in the 6 legacy files: `src/components/BookCard.tsx`, `src/components/BookForm.tsx`, `src/pages/AddBookPage.tsx`, `src/pages/BookDetailPage.tsx`, `src/pages/BooksPage.tsx`, `src/pages/EditBookPage.tsx`. Every touched file must also pass `npx eslint <file>`.
- **Test isolation:** importing the real `src/supabase.ts` creates a Supabase client and fails without env vars. In tests, mock `../services/supabaseService`, `../services/storageService`, `../context/AuthContext` and `../utils/errorHandler` **with factory functions** (`jest.mock(path, () => ({ … }))`), never automock. Components under test must not import `react-router-dom`.
- Internal media type stays `'generic'`; only its display label becomes **"Other"**. The kind is stored as `metadata.kind` (trimmed; omitted when empty).
- Recommendation query keys: year `['recommendations', yearId]` (existing); item `['recommendations', 'media_item', mediaItemId]`; years list `['years']`. Every recommendation mutation invalidates the `['recommendations']` prefix.
- Exact copy:
  - Badges: `★ Main pick` / `Honourable mention`
  - Button: `Recommend this`
  - Toast: `Recommendation saved`
  - Duplicate: `You've already recommended this for {academic_year}. Edit your existing one instead.`
  - Delete confirm: `Delete this recommendation?`
  - Kind placeholder: `e.g. Recipe, Substack, Article`
  - Import summary: `Imported {n}, skipped {m} (already recommended), {e} errors`
- Styling uses the `library-*` Tailwind palette. Main-pick badge uses `library-gold`.
- Security: no RLS policy may use `USING (true)`; new helper functions follow the pattern in `sql/2026-10-31-family-only-access.sql` (`SECURITY DEFINER`, `STABLE`, `set search_path = ''`, execute granted to `authenticated` only).

## Review Focus

- **CSV saved from Excel** starts with a UTF-8 byte-order mark, so the first header reads `﻿member`. It must still be recognised. Test in Task 7.
- **No year marked active:** the Recommend form must still preselect a year (the newest one). Test in Task 5.
- **Editing an existing item:** the category picker is hidden and the form must keep the item's values, including its kind. Nothing resets. Test in Tasks 1 and 2.
- **A search API failure during import lookups** (network error, iTunes rate limit) counts as "no match" for that item and the remaining lookups still run. Test in Task 8.
- **A batch insert rejected because one row breaks the no-duplicates index** (a race with a member adding the same recommendation) falls back to row-by-row, so the other rows still import. Test in Task 9.

---

### Task 1: Shared search module + MediaForm reset/replace fixes

**Files:**
- Create: `src/services/mediaSearch.ts`
- Modify: `src/components/MediaForm.tsx` (remove the module-level `runSearch`; category button `onClick`; `fillFromResult`)
- Test: `src/__tests__/MediaForm.test.tsx`

**Interfaces:**
- Produces: `runSearch(mediaType: MediaType, term: string): Promise<Partial<MediaItem>[]>`, exported from `src/services/mediaSearch.ts`. It is the existing function moved verbatim, with the same behaviour. Used by Task 8.
- Produces: in `MediaForm`, a `handleCategoryChange(newType: MediaType)` handler. Task 2 extends it.

- [ ] **Step 1: Write the failing tests** in `src/__tests__/MediaForm.test.tsx`.
  - Mocks:
    - `jest.mock('../services/mediaSearch', () => ({ runSearch: jest.fn() }))`
    - `jest.mock('../services/storageService', () => ({ uploadBookCover: jest.fn() }))`
  - Render `<MediaForm onSubmit={onSubmit} isLoading={false} />` (plus `initialData` where noted).
  - Find inputs by `container.querySelector('input[name="title"]')` (and similarly by name).
  - Search: type into the input with placeholder `Search by title or author...`, then `await screen.findByText(<result title>, {}, { timeout: 2000 })` (debounce is 500 ms, real timers). Submit by clicking `Add to Collection` / `Update`, then `await waitFor(...)`.
  - `switching to a different category clears visible fields and hidden details`:
    - `runSearch` resolves `[{ media_type: 'book', title: 'Dune', creator: 'Frank Herbert', description: 'Spice', metadata: { isbn: '123' }, external_id: 'gb1' }]`.
    - Pick "Dune". Assert the title value is `'Dune'`.
    - Click `Film / TV`. Assert the title and creator values are `''`.
    - Type title `Inception` and submit.
    - Expect `onSubmit` called with `expect.objectContaining({ media_type: 'film_tv', title: 'Inception', creator: '', description: '', metadata: {}, external_id: undefined })`.
  - `clicking the already-selected category keeps the form`: type title `Keep me`, click `Book` (already selected), assert the title value is still `'Keep me'`.
  - `picking a second result replaces the first`:
    - `runSearch` resolves `[{ media_type: 'book', title: 'Alpha', description: 'desc A', metadata: { isbn: '1' }, external_id: 'a' }, { media_type: 'book', title: 'Beta', metadata: { isbn: '2' }, external_id: 'b' }]`.
    - Pick Alpha, search again, pick Beta, submit.
    - Expect `objectContaining({ title: 'Beta', description: '', metadata: { isbn: '2' }, external_id: 'b' })`.
  - `edit mode keeps initial values`:
    - Render with `initialData={{ id: 'x1', media_type: 'music', title: 'Abbey Road', creator: 'The Beatles', metadata: { apple_id: '9', music_kind: 'album' } }}`.
    - Assert no `Category*` label, and the title value is `'Abbey Road'`.
    - Submit; expect `objectContaining({ media_type: 'music', title: 'Abbey Road', metadata: { apple_id: '9', music_kind: 'album' } })`.

- [ ] **Step 2: Run to verify they fail**
  - Run: `CI=true npm test -- --watchAll=false --testPathPattern=MediaForm.test`
  - Expected: FAIL. The `mediaSearch` module is not found, and the reset/replace assertions fail.

- [ ] **Step 3: Move `runSearch` and fix the form**
  - Move `runSearch` (and the imports only it needs) from `MediaForm.tsx` to `src/services/mediaSearch.ts`; `MediaForm` imports it from there.
  - `handleCategoryChange(newType)`:
    - If `newType === mediaType`, return.
    - Otherwise set the type, clear the search term and results, and `reset()` the form to `{ title: '', creator: '', cover_image: '', description: '', release_year: undefined, external_url: '' }` (take `reset` from `useForm`).
    - Set `pendingMetadata` to `{}` and `pendingExternalId` to `''`.
  - `fillFromResult(result)`: `setValue` every field from the result, using `''` when it's missing (`release_year`: `undefined`). Set `pendingMetadata` to `result.metadata ?? {}` and `pendingExternalId` to `result.external_id ?? ''`.

- [ ] **Step 4: Run to verify they pass**
  - Run the Step 2 command. Expected: PASS (4 tests).
  - Then run `npx tsc --noEmit` and `npx eslint src/components/MediaForm.tsx src/services/mediaSearch.ts`. Expected: no new errors.

- [ ] **Step 5: Commit** `fix: reset MediaForm on category change and replace values on result pick`

---

### Task 2: "Other" label and kind

**Files:**
- Modify: `src/types/index.ts`; `src/__tests__/types.test.ts`
- Create: `src/utils/mediaLabels.ts`; Test: `src/__tests__/mediaLabels.test.ts`
- Modify: `src/components/MediaCard.tsx` (use `getMediaBadgeLabel`; drop its local labels map); `src/pages/MediaPage.tsx` (tab label); `src/components/MediaForm.tsx` (category label, Kind field); `src/pages/MediaDetailPage.tsx` (Kind line)
- Test: extend `src/__tests__/MediaForm.test.tsx`

**Interfaces:**
- Consumes: `handleCategoryChange` (Task 1).
- Produces:
  - `interface OtherMetadata { kind?: string }`, added to the `ItemMetadata` union.
  - `isOtherMetadata(m: ItemMetadata | undefined): m is OtherMetadata` (true iff `'kind' in m`).
  - `MEDIA_TYPE_LABELS: Record<MediaType, string>` with `generic: 'Other'`.
  - `getMediaBadgeLabel(item: Pick<MediaItem, 'media_type' | 'metadata'>): string`.
  - All in `src/utils/mediaLabels.ts`, except the type and guard, which go in `types`.

- [ ] **Step 1: Write the failing tests**
  - `types.test.ts`:
    - `isOtherMetadata({ kind: 'Recipe' })` is true.
    - `isOtherMetadata({ music_kind: 'song' })` is false.
    - `isOtherMetadata(undefined)` is false.
  - `mediaLabels.test.ts`:
    - `getMediaBadgeLabel({ media_type: 'generic', metadata: { kind: 'Recipe' } })` returns `'Recipe'`.
    - `{ media_type: 'generic', metadata: {} }` returns `'Other'`.
    - `{ media_type: 'generic', metadata: { kind: '  ' } }` returns `'Other'`.
    - `{ media_type: 'film_tv' }` returns `'Film / TV'`.
  - `MediaForm.test.tsx`:
    - `Other category stores a trimmed kind`: click `Other`, type kind `  Recipe ` in the input with placeholder `e.g. Recipe, Substack, Article`, type title `Focaccia`, submit. Expect `objectContaining({ media_type: 'generic', metadata: { kind: 'Recipe' } })`.
    - `empty kind stores no kind`: expect `metadata: {}`.
    - `edit mode prefills kind`: `initialData={{ id: 'x2', media_type: 'generic', title: 'Focaccia', metadata: { kind: 'Recipe' } }}`. The Kind input's value is `'Recipe'`.
    - `switching away from Other clears kind`: click `Other`, type kind, click `Book`, click `Other` again. The Kind value is `''`.

- [ ] **Step 2: Run to verify they fail**
  - Run: `CI=true npm test -- --watchAll=false --testPathPattern="types.test|mediaLabels.test|MediaForm.test"`
  - Expected: FAIL. The new exports and the Kind input don't exist yet.

- [ ] **Step 3: Implement**
  - Add the type, guard and labels module.
  - `MediaCard` badge text uses `getMediaBadgeLabel(item)`.
  - `MediaPage` tab `Special` becomes `Other`.
  - `MediaForm`:
    - Category list label `Other`.
    - A `kind` form field: default from `initialData.metadata` when `isOtherMetadata`; rendered only when `mediaType === 'generic'`; label `Kind`, placeholder as in Global Constraints.
    - `handleCategoryChange` also resets `kind` to `''`.
    - In `processSubmit`, when `mediaType === 'generic'`, `metadata` is `{ kind: trimmed }` if non-empty, else `{}`; other types keep `pendingMetadata`.
  - `MediaDetailPage`: when `isOtherMetadata(meta) && meta.kind`, show `Kind: {kind}` in the metadata block, styled like the Pages/ISBN lines.

- [ ] **Step 4: Run to verify they pass**
  - Run the Step 2 command. Expected: PASS.
  - Run tsc and eslint on every touched file. Expected: clean.

- [ ] **Step 5: Commit** `feat: rename Special to Other and add a kind label`

---

### Task 3: Recommendation picks SQL

**Files:**
- Create: `sql/2026-11-07-recommendation-picks.sql`
- Test harness: a throwaway local Postgres. **Not committed:** keep its files under `/tmp/aca-sqltest/`.

**Interfaces:**
- Consumes (database objects from earlier scripts):
  - `private.is_admin()`, `private.is_family_member()`
  - policies `recommendations_insert_family`, `recommendations_update_family`, `recommendations_delete_family`
  - All are defined in `sql/2026-10-31-family-only-access.sql` (root checkout, branch `chore/relaunch-tidy-up`).
- Produces:
  - column `recommendations.is_main_pick boolean not null default false`
  - unique index `recommendations_member_item_year_key`
  - function `private.my_family_member_id() returns uuid`
  - policies `recommendations_insert_own_or_admin`, `recommendations_update_own_or_admin`, `recommendations_delete_own_or_admin`

- [ ] **Step 1: Write the script** per spec section 1. It runs inside `begin; … commit;`, is safe to run more than once, and does the following:
  - `add column if not exists`.
  - Duplicate guard: a `DO` block that `RAISE EXCEPTION`s with the duplicate `(family_member_id, media_item_id, year_id)` triples when any appear more than once.
  - `create unique index if not exists`.
  - Helper, using the same pattern as `private.is_admin()`: `select id from public.family_members where user_id = (select auth.uid()) limit 1`.
  - `drop policy if exists` for both the three old and the three new policy names, then create the three new policies with the expression `family_member_id = (select private.my_family_member_id()) or (select private.is_admin())`. Insert uses `WITH CHECK`; update uses `USING` and `WITH CHECK`; delete uses `USING`. All are `to authenticated`.
  - A closing verification `select` from `pg_policies where tablename = 'recommendations'`.

- [ ] **Step 2: Build the harness and run the scripts in order**
  - Start a throwaway cluster:
    ```bash
    initdb -D /tmp/aca-sqltest/data -U postgres
    pg_ctl -D /tmp/aca-sqltest/data -o "-p 54330 -k '' -c listen_addresses=localhost" -l /tmp/aca-sqltest/log.txt start
    ```
    Connect with `psql -h localhost -p 54330 -U postgres`.
  - Create the Supabase stand-ins:
    - roles `anon` and `authenticated`
    - schema `auth`, with `auth.uid()` reading `current_setting('request.jwt.claim.sub', true)` and `auth.jwt()` reading `request.jwt.claims`
    - grants: usage on schemas, and select/insert/update/delete on public tables to both roles
  - Create the tables `books`, `family_members`, `years` and `recommendations` as in the old setup schema (uuid PKs via `gen_random_uuid()`; `recommendations.book_id` NOT NULL with FKs).
  - Seed two members (one admin), one year and one book.
  - Then run, in order:
    1. `sql/2026-10-31-family-only-access.sql`
    2. `sql/database_migration_media_items.sql` (Phase A only; Phase B is commented out)
    3. the new script
    4. the new script again

  Expected: all succeed; the second run is clean.

- [ ] **Step 3: Verify behaviour.** Run each check in its own transaction, using `set local role authenticated` and `set_config('request.jwt.claim.sub', <uid>, true)`:

  | Case | Expected |
  |---|---|
  | Member inserts a recommendation for **themself** | `INSERT 0 1` |
  | Member inserts one for **the other member** | RLS error |
  | Member updates or deletes the other member's recommendation | `UPDATE 0` / `DELETE 0` |
  | Admin inserts, updates and deletes for the other member | 1 row each |
  | Same (member, item, year) inserted twice | Unique violation `23505` |
  | Seed a duplicate as superuser before running the new script on a fresh database | Script aborts with the duplicate triples in the message |

  Record every command and its output in the report. Then stop the cluster: `pg_ctl -D /tmp/aca-sqltest/data stop`.

- [ ] **Step 4: Commit** `feat: add main-pick flag, no-duplicates rule and own-or-admin recommendation policies` (SQL file only).

---

### Task 4: Recommendation types and service functions

**Files:**
- Modify: `src/types/index.ts` (`Recommendation.is_main_pick: boolean`)
- Modify: `src/services/supabaseService.ts`
- Test: `src/__tests__/supabaseService.test.ts`

**Interfaces:**
- Produces:
  - `class DuplicateRecommendationError extends Error`, exported from `supabaseService`.
  - `createRecommendation` and `updateRecommendation` throw `DuplicateRecommendationError` when the Supabase error `code === '23505'`; any other error is rethrown unchanged.
  - `getRecommendationsByMediaItem(mediaItemId: string): Promise<Recommendation[]>`: filters `media_item_id`, uses `RECOMMENDATION_SELECT`, and sorts by `year.academic_year` descending in JavaScript. Rows without a year go last.
  - `createRecommendations(rows: Partial<Recommendation>[]): Promise<Recommendation[]>`: a single `.insert(rows).select(RECOMMENDATION_SELECT)`.

- [ ] **Step 1: Write the failing tests.**
  - Mock `jest.mock('../supabase', () => ({ supabase: { from: jest.fn() } }))`.
  - Write a helper `mockQuery(result)` that returns an object whose `select`, `eq`, `order`, `insert`, `update` and `single` methods each return the object itself, and which is thenable (resolves to `result`).
  - Tests:
    - `getRecommendationsByMediaItem filters by item and sorts newest year first`:
      - Data: `[{ id:'r1', year:{ academic_year:'2023-24' } }, { id:'r2', year:{ academic_year:'2025-26' } }, { id:'r3', year:null }]`.
      - Expect the ids `['r2','r1','r3']`, and `eq` called with `('media_item_id','m1')`.
    - `createRecommendation maps unique violations to DuplicateRecommendationError`: result `{ data:null, error:{ code:'23505', message:'dup' } }`. Expect rejects `toBeInstanceOf(DuplicateRecommendationError)`.
    - `createRecommendation rethrows other errors`: error `{ code:'42501' }`. Rejects, and is not a `DuplicateRecommendationError`.
    - `updateRecommendation maps unique violations`: same as the create case.
    - `createRecommendations inserts all rows in one call`: `insert` called once with the 2-row array.

- [ ] **Step 2: Run to verify they fail**
  - Run: `CI=true npm test -- --watchAll=false --testPathPattern=supabaseService.test`
  - Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces above.

- [ ] **Step 4: Run to verify they pass**
  - Run the Step 2 command. Expected: PASS.
  - Run tsc and eslint. Expected: clean.

- [ ] **Step 5: Commit** `feat: add recommendation service functions and duplicate error`

---

### Task 5: RecommendationPanel on the item page

**Files:**
- Create: `src/components/PickBadge.tsx`; `src/components/RecommendationPanel.tsx`
- Modify: `src/pages/MediaDetailPage.tsx` (render the panel below the description; read `?recommend=1`); `src/pages/AddMediaPage.tsx` (navigate to `/media/${data.id}?recommend=1`)
- Test: `src/__tests__/RecommendationPanel.test.tsx`

**Interfaces:**
- Consumes (Task 4): `getRecommendationsByMediaItem`, `createRecommendation`, `updateRecommendation`, `deleteRecommendation`, `DuplicateRecommendationError`. Also `getYears(): Promise<Year[]>` (existing; newest first).
- Produces:
  - `PickBadge({ isMainPick }: { isMainPick: boolean })`: renders `★ Main pick` (gold) or `Honourable mention`. Used by Task 6.
  - `RecommendationPanel({ mediaItemId, startOpen }: { mediaItemId: string; startOpen?: boolean })`.

**Behaviour** (spec §2):
- **List:** one row per recommendation, showing member name, `academic_year`, `PickBadge` and notes. Edit/Delete appear when `rec.family_member_id === familyMember.id || isAdmin`.
- **Form visibility:** a `Recommend this` button opens the form, and only when `familyMember` exists. `startOpen` opens it initially.
- **Form fields:**
  - Year `<select>` (label `Year`): defaults to the active year, else the first year.
  - Two toggle buttons, `Honourable mention` (default) and `Main pick`.
  - Notes `<textarea>` (label `Notes`).
  - A `Save` button.
- **Create** sends `{ media_item_id, family_member_id: familyMember.id, year_id, is_main_pick, notes: notes.trim() || undefined }`.
- **Edit** pre-fills the form, then calls `updateRecommendation(rec.id, { year_id, is_main_pick, notes })`.
- **Delete** asks `window.confirm('Delete this recommendation?')` first.
- **On success:** `showSuccess('Recommendation saved')`, close the form, and invalidate `['recommendations']`.
- **On `DuplicateRecommendationError`:** show the duplicate copy inline, using the chosen year's `academic_year`.
- **Other errors:** `handleError(error, 'Failed to save recommendation. Please try again.')`.

- [ ] **Step 1: Write the failing tests.**
  - Mocks:
    - `useAuth` returns `{ familyMember: { id:'m1', name:'Maria' }, isAdmin:false }` unless a test overrides it.
    - Services are `jest.fn`s; `getYears` resolves `[{ id:'y2', academic_year:'2025-26', is_active:true }, { id:'y1', academic_year:'2024-25', is_active:false }]`.
    - `errorHandler` is mocked.
  - Wrap renders in `QueryClientProvider` with `new QueryClient({ defaultOptions: { queries: { retry: false } } })`.
  - Tests:
    - `saves a recommendation for the current member in the active year`: no existing recs. Click `Recommend this`, type notes `Great`, click `Save`. `createRecommendation` is called with `{ media_item_id:'i1', family_member_id:'m1', year_id:'y2', is_main_pick:false, notes:'Great' }`, and `showSuccess` with `'Recommendation saved'`.
    - `main pick toggle sets is_main_pick`: clicking `Main pick` makes the call carry `is_main_pick: true`.
    - `preselects the newest year when none is active`: `getYears` returns both years with `is_active:false`. The select value is `'y2'`.
    - `shows the duplicate message`: `createRecommendation` rejects `new DuplicateRecommendationError('dup')`. The text `You've already recommended this for 2025-26. Edit your existing one instead.` appears.
    - `members see Edit only on their own; admins on all`: recs by m1 and m2. As a member, 1 `Edit` button; with `isAdmin:true`, 2.
    - `startOpen shows the form immediately`: the `Save` button is present without clicking.

- [ ] **Step 2: Run to verify they fail**
  - Run: `CI=true npm test -- --watchAll=false --testPathPattern=RecommendationPanel.test`
  - Expected: FAIL.

- [ ] **Step 3: Implement** the components, the panel placement and the `?recommend=1` hand-off. `MediaDetailPage` uses `useSearchParams()`, and passes `startOpen` when `recommend === '1'`.

- [ ] **Step 4: Run to verify they pass**
  - Run the Step 2 command. Expected: PASS.
  - Run tsc and eslint on every touched file. Expected: clean.

- [ ] **Step 5: Commit** `feat: recommend items from their page`

---

### Task 6: Year page ordering, badges and dead button

**Files:**
- Create: `src/utils/recommendationGrouping.ts`; Test: `src/__tests__/recommendationGrouping.test.ts`
- Modify: `src/pages/YearDetailPage.tsx`

**Interfaces:**
- Consumes: `PickBadge` (Task 5); `Recommendation.is_main_pick` (Task 4).
- Produces: `groupRecommendationsByMember(recs: Recommendation[]): { member: FamilyMember; recommendations: Recommendation[] }[]`.
  - Group order follows each member's first appearance in `recs`.
  - Recommendations without a `family_member` are dropped.
  - Within a member: main picks first, then mentions, each group keeping input order.

- [ ] **Step 1: Write the failing tests**
  - Input `[a(m1, mention), b(m2, main), c(m1, main), d(no member), e(m1, mention)]`.
  - Expect groups `[m1, m2]`, with m1's recommendation ids `['c','a','e']` and m2's `['b']`.
  - Expect an empty input to return `[]`.

- [ ] **Step 2: Run to verify they fail**
  - Run: `CI=true npm test -- --watchAll=false --testPathPattern=recommendationGrouping.test`
  - Expected: FAIL.

- [ ] **Step 3: Implement and wire up**
  - `YearDetailPage` replaces its inline `reduce` (and its `any` types) with `groupRecommendationsByMember`.
  - Render `<PickBadge isMainPick={rec.is_main_pick} />` above each card.
  - Change the admin button's `onClick` from `window.location.href = '/admin/recommendations/new?year=…'` to `navigate('/collection')`.

- [ ] **Step 4: Run to verify they pass**
  - Run the Step 2 command. Expected: PASS.
  - Run tsc and eslint on both files. Expected: clean.

- [ ] **Step 5: Commit** `feat: show main picks first with badges on the year page`

---

### Task 7: CSV parsing and row checking

**Files:**
- Modify: `package.json` / `package-lock.json` (`npm install papaparse` and `npm install -D @types/papaparse`)
- Create: `src/utils/recommendationImport.ts`; Test: `src/__tests__/recommendationImport.test.ts`

**Interfaces:**
- Produces (all exported from `src/utils/recommendationImport.ts`):
  ```ts
  export type ImportCsvRow = Record<string, string | undefined>;
  export type ImportRowStatus = 'ready' | 'new_item' | 'already_recommended' | 'error';
  export interface PlannedNewItem { key: string; media_type: MediaType; title: string; creator?: string; external_url?: string; kind?: string; }
  export interface CheckedImportRow {
    rowNumber: number;            // 1-based data row (header excluded)
    status: ImportRowStatus;
    error?: string;
    title?: string;
    member?: FamilyMember; year?: Year; mediaType?: MediaType;
    existingItem?: MediaItem;     // set when status is 'ready' (or 'already_recommended' for an existing item)
    newItemKey?: string;          // set when status is 'new_item'
    isMainPick: boolean;
    notes?: string;
  }
  export interface ImportContext {
    members: FamilyMember[]; years: Year[]; items: MediaItem[];
    existingRecommendations: Pick<Recommendation, 'family_member_id' | 'media_item_id' | 'year_id'>[];
  }
  export interface ImportCheckResult { rows: CheckedImportRow[]; newItems: PlannedNewItem[]; }
  export function normaliseText(s: string | undefined): string;   // lowercase, trim, strip punctuation, collapse whitespace
  export function parseImportCsv(text: string): { rows: ImportCsvRow[]; error?: string };
  export function checkImportRows(rows: ImportCsvRow[], ctx: ImportContext): ImportCheckResult;
  ```
- Rules (spec §4):
  - **Parsing:** headers are lowercased and trimmed, with a leading BOM stripped. A file that won't parse, or has no `title` column, returns `error: 'The file needs a header row with at least a title column.'` and `rows: []`.
  - **Category aliases:** `book`; `film` / `tv` → `film_tv`; `music`; `podcast`; `other` → `generic`.
  - **Pick:** `main` → true; `mention` or blank → false.
  - **Error messages** (first failing check wins, in this order):
    - `Unknown member '{raw}'`
    - `Unknown year '{raw}'`
    - `Unknown category '{raw}'`
    - `Missing title`
    - `Unknown pick '{raw}' (use main or mention)`
  - **Item key:** `${media_type}|${normaliseText(title)}|${normaliseText(creator)}`.
  - **Item matching:** an existing item matches on the same type and normalised title, plus a normalised creator match when the row has a creator.
  - **Duplicates:** a (member, item-or-new-key, year) triple already in `existingRecommendations`, or seen earlier in the file, is `already_recommended`.
  - **New items:** several rows needing the same new item share one `PlannedNewItem`.
  - **Link and kind:** `link` becomes `external_url`; `kind` is kept only for `generic`.

- [ ] **Step 1: Write the failing tests**, one per rule:
  - **Parsing:**
    - Parses quoted notes containing commas.
    - Header `Member,YEAR,Title` is recognised.
    - A BOM-prefixed header is recognised.
    - A missing title column gives the exact error.
  - **Lookups:**
    - Member matches by name or email, case- and space-insensitive (`'  maria '`).
    - Unknown member, year, category and pick give the exact messages.
    - `film` and `tv` both map to `film_tv`.
  - **Items:**
    - An existing item gives `ready` with `existingItem`.
    - A creator mismatch gives `new_item`.
    - Two rows for the same new item give one `newItems` entry.
  - **Duplicates:**
    - A duplicate in the database gives `already_recommended`.
    - A duplicate within the file: the second row is `already_recommended`.
  - **Kind:** `other` with kind `Recipe` gives a `PlannedNewItem` with `kind: 'Recipe'`; `book` with a kind drops it.

- [ ] **Step 2: Run to verify they fail**
  - Run: `CI=true npm test -- --watchAll=false --testPathPattern=recommendationImport.test`
  - Expected: FAIL.

- [ ] **Step 3: Implement** using `Papa.parse(text, { header: true, skipEmptyLines: true, transformHeader })`.

- [ ] **Step 4: Run to verify they pass**
  - Run the Step 2 command. Expected: PASS.
  - Run tsc and eslint. Expected: clean.

- [ ] **Step 5: Commit** `feat: parse and check recommendation import CSVs`

---

### Task 8: Automatic matching for new items

**Files:**
- Create: `src/utils/importMatching.ts`; Test: `src/__tests__/importMatching.test.ts`

**Interfaces:**
- Consumes:
  - `runSearch` (Task 1)
  - `normaliseText`, `PlannedNewItem` (Task 7)
- Produces (all exported from `src/utils/importMatching.ts`):
  ```ts
  export const LOOKUP_DELAY_MS: Record<MediaType, number>; // book 300, film_tv 300, music 3000, podcast 3000, generic 0
  export function isConfidentMatch(row: { title: string; creator?: string }, candidate: Partial<MediaItem>): boolean;
  export function findBestMatch(mediaType: MediaType, title: string, creator?: string): Promise<Partial<MediaItem> | null>;
  export function lookupNewItems(
    items: PlannedNewItem[],
    onProgress: (done: number, total: number) => void,
    sleep?: (ms: number) => Promise<void>,
  ): Promise<Record<string, Partial<MediaItem> | null>>;
  ```
- Rules:
  - **Confident match:** normalised titles are equal and, if the row has a creator, the candidate's normalised creator equals it or contains it.
  - **`findBestMatch`:**
    - Returns `null` for `generic` without searching.
    - Otherwise searches `runSearch(mediaType, \`${title} ${creator ?? ''}\`.trim())` and returns the first confident candidate, or `null`.
    - A rejected search returns `null`.
  - **`lookupNewItems`:**
    - Looks items up one at a time.
    - Calls `onProgress(i, total)` after each one.
    - Sleeps `LOOKUP_DELAY_MS[item.media_type]` between lookups (never after the last).
    - Returns results keyed by `PlannedNewItem.key`.
    - The default `sleep` is a `setTimeout` promise.

- [ ] **Step 1: Write the failing tests.** Mock `../services/mediaSearch` with a factory.
  - `isConfidentMatch`:
    - Title case and punctuation are ignored: `'Piranesi!'` matches `'piranesi'`.
    - Creator contained: `'Clarke'` matches `'Susanna Clarke'`.
    - Creator mismatch is false.
    - A row with no creator matches on title alone.
  - `findBestMatch`:
    - Skips a non-confident first candidate and returns the second.
    - Returns `null` for generic, and `runSearch` is not called.
    - Returns `null` when `runSearch` rejects.
  - `lookupNewItems` (fake `sleep` as a `jest.fn` that resolves):
    - Three items (book, music, podcast) give sleep calls `[300, 3000]`.
    - Progress calls are `(1,3),(2,3),(3,3)`.
    - The second lookup rejecting still gives results for items 1 and 3, with item 2 `null`.

- [ ] **Step 2: Run to verify they fail**
  - Run: `CI=true npm test -- --watchAll=false --testPathPattern=importMatching.test`
  - Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run to verify they pass**
  - Run the Step 2 command. Expected: PASS.
  - Run tsc and eslint. Expected: clean.

- [ ] **Step 5: Commit** `feat: auto-match imported items against search APIs`

---

### Task 9: Import runner, admin import page and route

**Files:**
- Create: `src/services/recommendationImporter.ts`; Test: `src/__tests__/recommendationImporter.test.ts`
- Create: `src/pages/AdminImportPage.tsx`
- Modify: `src/App.tsx` (lazy import; `<Route path="/admin/import" …>` placed **before** `/admin`); `src/pages/AdminPage.tsx` (new `adminItems` entry)

**Interfaces:**
- Consumes:
  - `ImportCheckResult`, `PlannedNewItem`, `parseImportCsv`, `checkImportRows` (Task 7)
  - `lookupNewItems` (Task 8)
  - `createMediaItem`, `createRecommendations`, `createRecommendation`, `getFamilyMembers`, `getYears`, `getMediaItems`, `getRecommendations` (supabaseService)
- Produces:
  ```ts
  export interface ImportSummary { imported: number; skipped: number; errors: { rowNumber: number; message: string }[] }
  export function runImport(
    check: ImportCheckResult,
    matches: Record<string, Partial<MediaItem> | null>,
    useMatch: Record<string, boolean>,
  ): Promise<ImportSummary>;
  export function formatImportSummary(s: ImportSummary): string; // exact copy from Global Constraints
  ```
- `runImport` rules:
  - **New items:** create each planned new item once. If `useMatch[key] !== false && matches[key]`, use the match's fields with `media_type` forced to the planned type and `title` kept from the match. Otherwise create a bare item `{ media_type, title, creator, external_url, metadata: kind ? { kind } : {} }`.
  - **Failed item creation:** marks that item's rows as errors.
  - **Recommendations:** build rows for `ready` and `new_item` rows. Insert them with `createRecommendations` in one call. If that throws, insert each row with `createRecommendation`, and record each failure with `{ rowNumber, message }`. A `DuplicateRecommendationError` counts as skipped.
  - **Counts:** `skipped` = `already_recommended` rows (plus duplicates hit in the fallback). `errors` = `error` rows plus insert failures.

**Admin page** (spec §4):
- **Access:** non-admins see `You need administrator privileges to access this page.`, matching `AdminPage`.
- **Format help:** shows the header line and two example rows from the spec.
- **File input** (`accept=".csv,text/csv"`): reads the text, then calls `parseImportCsv`. A parse error is shown and no preview appears.
- **Preview:** loads the context (members, years, media items, all recommendations), then calls `checkImportRows`, then runs `lookupNewItems` with a progress bar labelled `Looking up details: {done} of {total}`.
- **Preview table:** one row per CSV row, showing row number, member, year, title, a status label and the error message.
  - **Status labels:** `✅ Ready` · `🆕 New item` · `↩︎ Already recommended` · `❌ Error`.
  - **New-item rows:** a matched row shows a thumbnail and `matched '{title}', {creator}, {release_year}` with a checkbox, ticked by default. An unmatched row shows `no match found`.
- **Import button:** disabled until lookups finish. It calls `runImport`, then shows `formatImportSummary`, then invalidates `['recommendations']` and `['media_items']`.

- [ ] **Step 1: Write the failing tests** for `runImport` and `formatImportSummary`, with `../services/supabaseService` mocked by a factory (keep the real `DuplicateRecommendationError` via `jest.requireActual` only if it does not import `../supabase`; otherwise define the class in the mock).
  - `creates each new item once even when two rows need it`.
  - `uses matched details when ticked and a bare item when unticked`.
  - `bare generic items carry the kind`: `metadata: { kind: 'Recipe' }`.
  - `inserts recommendations in one batch`: `createRecommendations` is called once with the `is_main_pick`, `notes`, `year_id` and `family_member_id` values from the rows.
  - `falls back to row-by-row when the batch fails`: the batch rejects, then single inserts go 1 ok, 1 `DuplicateRecommendationError`, 1 generic error. Expect `{ imported: 1, skipped: 1 (+ pre-existing already_recommended), errors: [one entry] }`.
  - `formatImportSummary`: for `{ imported: 42, skipped: 3, errors: [a, b] }`, returns `Imported 42, skipped 3 (already recommended), 2 errors`.

- [ ] **Step 2: Run to verify they fail**
  - Run: `CI=true npm test -- --watchAll=false --testPathPattern=recommendationImporter.test`
  - Expected: FAIL.

- [ ] **Step 3: Implement** `runImport`, the page, the route and the admin link. The `adminItems` entry is `{ title: 'Import Recommendations', count: <omit or 0>, description: 'Upload a CSV of past recommendations', actions: [{ label: 'Import CSV', href: '/admin/import' }] }`, adapted to the existing entry shape.

- [ ] **Step 4: Run to verify they pass**
  - Run the Step 2 command, then the full suite, `CI=true npm test -- --watchAll=false`. Expected: everything passes except the known placeholder `src/App.test.tsx`.
  - Run tsc and eslint on every touched file. Expected: clean.

- [ ] **Step 5: Commit** `feat: admin CSV import for recommendations`

---

### Task 10: Testing-steps doc (root checkout, branch `chore/relaunch-tidy-up`)

**Files:**
- Modify: `docs/2026-11-07-supabase-and-testing-steps.md`

- [ ] **Step 1: Add the new SQL step.** After step 2 ("Create the `media_items` table"), add a step titled "Recommendation picks and permissions". It says to run `sql/2026-11-07-recommendation-picks.sql` from the worktree. Its check is that the closing `select` lists the three `*_own_or_admin` policies. It also explains what to do if the script stops on duplicates: delete one of each listed pair in the Table Editor and re-run.

- [ ] **Step 2: Add smoke-test checks** to step 4's checklist:
  - [ ] Recommend an item from its page (try both Main pick and Honourable mention).
  - [ ] Recommending the same item for the same year shows the "already recommended" message.
  - [ ] Edit and delete your own recommendation. As a non-admin, there are no Edit buttons on others'.
  - [ ] Add a new item: you land on its page with the Recommend form open.
  - [ ] The year page shows main picks first, with badges.
  - [ ] Add an "Other" item with kind "Recipe"; the badge shows "Recipe".
  - [ ] Admin → Import CSV with one book row, one music row and one `other` row: the preview matches, the import summary is correct, and the rows appear on the year page.

- [ ] **Step 3: Commit on `chore/relaunch-tidy-up`** with the message `docs: add recommendation steps to testing checklist`. Before committing, confirm `git -C <repo root> branch --show-current` prints `chore/relaunch-tidy-up`.

---

## After all tasks

1. **Final whole-branch code review**, run by subagent-driven-development on the most capable model, covering every deferred-minor line in the SDD ledger.
2. **Security review** of the branch's changes, using the `security-review` skill (requested by the repo owner). Focus areas:
   - the new RLS policies and the `SECURITY DEFINER` helper
   - the duplicate guard
   - CSV handling, including formula-like cells
   - outbound search requests built from CSV text
   - anything that could let a member write another member's data
3. **Then the existing plan's Task 15** (`docs/plans/2026-02-21-multi-media-recommendations-plan.md`), after the user's smoke test.
