# Multi-Media Recommendations Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the book-only recommendation system with a generalized media catalog supporting Books, Films/TV, Music, Podcasts, and a catch-all Generic category.

**Architecture:** A single `media_items` table (with a `media_type` enum and `metadata` JSONB) replaces the `books` table. The `recommendations.book_id` FK becomes `media_item_id`. Three new API service files (TMDB, Spotify, iTunes) follow the same pattern as the existing `googleBooksApi.ts`. All book-specific UI components and pages are replaced with media-aware equivalents.

**Tech Stack:** React 19, TypeScript (strict), Tailwind CSS (vintage library palette), Supabase (Postgres + RLS + Storage), TanStack React Query v5, React Hook Form, Zod, TMDB API, Spotify Web API (Client Credentials), iTunes Search API.

**Test commands:**
- Run one test file: `npm test -- --watchAll=false --testPathPattern=<filename>`
- Run all tests: `npm test -- --watchAll=false`
- Type-check only: `npx tsc --noEmit`

---

## Progress

**Branch:** `feature/multi-media-recommendations`
**Worktree:** `.worktrees/multi-media-recommendations`

### Completed

- [x] **Task 1** — `database_migration_media_items.sql` created at project root. Run Phase A in Supabase SQL Editor first; Phase B (destructive) only after Task 15.
- [x] **Task 2** — `src/types/index.ts` replaced: `Book` → `MediaItem` with typed metadata interfaces and type guards. `googleBooksApi.ts` updated: `convertGoogleBookToBook` now returns `Partial<MediaItem>` (maps `author→creator`, `publication_year→release_year`, book fields into `metadata`). All 6 type guard tests pass.
- [x] **Task 3** — `src/services/supabaseService.ts` replaced: book CRUD removed, `media_items` CRUD added, recommendation queries join `media_items`. `AdminPage.tsx` and `HomePage.tsx` updated to use new field names. TypeScript upgraded from 4.9.5 → 5.9.3 (fixes pre-existing Zod v4 type errors).

### Deviations from Original Plan

1. **`googleBooksApi.ts` update added to Task 2** — the plan omitted updating this file; without the fix, Task 8's `MediaForm` would fail TypeScript because `convertGoogleBookToBook` returned `Partial<Book>` (incompatible with `Partial<MediaItem>[]`).
2. **TypeScript upgraded to 5.9.3** — Zod v4 requires TS 5.0+; the project had TS 4.9.5, causing 353 pre-existing errors in `node_modules/zod/v4/`. Fixed as part of Task 3.
3. **`AdminPage.tsx` and `HomePage.tsx` fixed in Task 3** — these non-legacy files had stale `getBooks`, `rec.book`, and `rec.book_id` references; fixed alongside the service layer update.

### Next Steps (resume with `/superpowers:executing-plans`)

- [ ] **Task 4** — Create `src/services/tmdbApi.ts` + tests
- [ ] **Task 5** — Create `src/services/spotifyApi.ts` + tests
- [ ] **Task 6** — Create `src/services/itunesApi.ts` + tests
- [ ] **Task 7** — Create `src/components/MediaCard.tsx`
- [ ] **Task 8** — Create `src/components/MediaForm.tsx`
- [ ] **Task 9** — Create `src/pages/AddMediaPage.tsx` + `EditMediaPage.tsx`
- [ ] **Task 10** — Create `src/pages/MediaPage.tsx` (collection with tabs)
- [ ] **Task 11** — Create `src/pages/MediaDetailPage.tsx`
- [ ] **Task 12** — Update `src/pages/YearDetailPage.tsx` (BookCard → MediaCard)
- [ ] **Task 13** — Update `src/App.tsx` routes
- [ ] **Task 14** — Update `src/components/Navbar.tsx` links + smoke test
- [ ] **Task 15** — Delete legacy book files, run full test + build, run database Phase B

### Required Environment Variables (add to `.env` before Task 14 smoke test)

```
REACT_APP_TMDB_API_KEY=        # https://www.themoviedb.org/settings/api
REACT_APP_SPOTIFY_CLIENT_ID=   # https://developer.spotify.com/dashboard
REACT_APP_SPOTIFY_CLIENT_SECRET=
```

---

## Task 1: Database Migration

**Files:**
- Create: `database_migration_media_items.sql`

### Step 1: Create the migration SQL file

Create `database_migration_media_items.sql` at the project root with the following content. Run it in two phases in the Supabase SQL Editor.

**Phase A (run first — safe, additive):**

```sql
-- 1. Create media_type enum
CREATE TYPE media_type AS ENUM ('book', 'film_tv', 'music', 'podcast', 'generic');

-- 2. Create media_items table
CREATE TABLE media_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  media_type media_type NOT NULL,
  title TEXT NOT NULL,
  creator TEXT,
  cover_image TEXT,
  description TEXT,
  release_year INTEGER,
  external_url TEXT,
  external_id TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Enable RLS
ALTER TABLE media_items ENABLE ROW LEVEL SECURITY;

-- 4. RLS policies (mirror existing books policies)
CREATE POLICY "Public can view media_items"
  ON media_items FOR SELECT USING (true);

CREATE POLICY "Authenticated family members can insert media_items"
  ON media_items FOR INSERT
  WITH CHECK (auth.uid() IN (
    SELECT user_id FROM family_members WHERE user_id IS NOT NULL
  ));

CREATE POLICY "Authenticated family members can update media_items"
  ON media_items FOR UPDATE
  USING (auth.uid() IN (
    SELECT user_id FROM family_members WHERE user_id IS NOT NULL
  ));

CREATE POLICY "Admins can delete media_items"
  ON media_items FOR DELETE
  USING (auth.uid() IN (
    SELECT user_id FROM family_members WHERE is_admin = true
  ));

-- 5. Migrate all existing books into media_items
INSERT INTO media_items (
  id, media_type, title, creator, cover_image, description,
  release_year, external_id, metadata, created_at
)
SELECT
  id,
  'book'::media_type,
  title,
  author,
  cover_image,
  description,
  publication_year,
  google_books_id,
  jsonb_build_object(
    'isbn', isbn,
    'page_count', page_count,
    'categories', categories
  ),
  created_at
FROM books;

-- 6. Add media_item_id column to recommendations
ALTER TABLE recommendations
  ADD COLUMN media_item_id UUID REFERENCES media_items(id) ON DELETE CASCADE;

-- 7. Populate media_item_id from existing book_id values
UPDATE recommendations SET media_item_id = book_id WHERE book_id IS NOT NULL;
```

### Step 2: Verify Phase A in Supabase SQL Editor

Run these verification queries. All must pass before Phase B.

```sql
-- Should match SELECT count(*) FROM books
SELECT count(*) FROM media_items;

-- Should return 0
SELECT count(*) FROM recommendations WHERE media_item_id IS NULL;
```

### Step 3: Run Phase B

Only run Phase B after Phase A verification passes AND after the app is working end-to-end (Task 15).

```sql
-- Phase B: Make media_item_id required, drop old book columns
ALTER TABLE recommendations ALTER COLUMN media_item_id SET NOT NULL;
ALTER TABLE recommendations DROP COLUMN book_id;
DROP TABLE books;
```

### Step 4: Commit the migration file

```bash
git add database_migration_media_items.sql
git commit -m "feat: add SQL migration for media_items table"
```

---

## Task 2: TypeScript Types

**Files:**
- Modify: `src/types/index.ts`
- Create: `src/__tests__/types.test.ts`

### Step 1: Write failing tests

Create `src/__tests__/types.test.ts`:

```typescript
import {
  isBookMetadata,
  isFilmMetadata,
  isMusicMetadata,
  isPodcastMetadata,
} from '../types';

test('isBookMetadata returns true for book metadata', () => {
  expect(isBookMetadata({ isbn: '9780143127741', page_count: 300 })).toBe(true);
});

test('isFilmMetadata returns true for film metadata', () => {
  expect(isFilmMetadata({ tmdb_id: '27205', tmdb_type: 'movie' })).toBe(true);
});

test('isMusicMetadata returns true for music metadata', () => {
  expect(isMusicMetadata({ spotify_id: 'abc', spotify_type: 'track' })).toBe(true);
});

test('isPodcastMetadata returns true for podcast metadata', () => {
  expect(isPodcastMetadata({ itunes_id: '123', feed_url: 'http://feed.xml' })).toBe(true);
});

test('isBookMetadata returns false for film metadata', () => {
  expect(isBookMetadata({ tmdb_id: '123' })).toBe(false);
});

test('isBookMetadata returns false for undefined', () => {
  expect(isBookMetadata(undefined)).toBe(false);
});
```

### Step 2: Run — verify it fails

```bash
npm test -- --watchAll=false --testPathPattern=types.test
```

Expected: FAIL — `isBookMetadata` is not exported from `../types`

### Step 3: Replace `src/types/index.ts`

```typescript
// ─── Media item types ───────────────────────────────────────────────────────

export type MediaType = 'book' | 'film_tv' | 'music' | 'podcast' | 'generic';

export interface BookMetadata {
  isbn?: string;
  page_count?: number;
  categories?: string[];
}

export interface FilmMetadata {
  tmdb_id?: string;
  tmdb_type?: 'movie' | 'tv';
  runtime?: number;
  genres?: string[];
}

export interface MusicMetadata {
  spotify_id?: string;
  spotify_type?: 'track' | 'album' | 'playlist';
  artists?: string[];
}

export interface PodcastMetadata {
  itunes_id?: string;
  feed_url?: string;
}

export type ItemMetadata =
  | BookMetadata
  | FilmMetadata
  | MusicMetadata
  | PodcastMetadata
  | Record<string, never>;

export interface MediaItem {
  id: string;
  media_type: MediaType;
  title: string;
  creator?: string;
  cover_image?: string;
  description?: string;
  release_year?: number;
  external_url?: string;
  external_id?: string;
  metadata?: ItemMetadata;
  created_at: string;
}

// Type guards
export const isBookMetadata = (m: ItemMetadata | undefined): m is BookMetadata =>
  !!m && ('isbn' in m || 'page_count' in m || 'categories' in m);

export const isFilmMetadata = (m: ItemMetadata | undefined): m is FilmMetadata =>
  !!m && ('tmdb_id' in m || 'tmdb_type' in m);

export const isMusicMetadata = (m: ItemMetadata | undefined): m is MusicMetadata =>
  !!m && ('spotify_id' in m || 'spotify_type' in m);

export const isPodcastMetadata = (m: ItemMetadata | undefined): m is PodcastMetadata =>
  !!m && ('itunes_id' in m || 'feed_url' in m);

// ─── Other types (unchanged) ─────────────────────────────────────────────────

export interface FamilyMember {
  id: string;
  name: string;
  email?: string;
  avatar_url?: string;
  is_admin: boolean;
  created_at: string;
}

export interface Year {
  id: string;
  academic_year: string;
  is_active: boolean;
  created_at: string;
}

export interface Recommendation {
  id: string;
  media_item_id: string;
  family_member_id: string;
  year_id: string;
  notes?: string;
  rating?: number;
  created_at: string;
  updated_at?: string;
  media_item?: MediaItem;
  family_member?: FamilyMember;
  year?: Year;
}

export type UserRole = 'admin' | 'member' | 'viewer';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  family_member_id?: string;
  created_at: string;
  family_member?: FamilyMember;
}
```

### Step 4: Run tests — verify they pass

```bash
npm test -- --watchAll=false --testPathPattern=types.test
```

Expected: PASS (6 tests)

### Step 5: Commit

```bash
git add src/types/index.ts src/__tests__/types.test.ts
git commit -m "feat: replace Book type with MediaItem and typed metadata"
```

---

## Task 3: Update Supabase Service Layer

**Files:**
- Modify: `src/services/supabaseService.ts`

### Step 1: Replace `src/services/supabaseService.ts`

Remove all book-specific functions (`getBooks`, `getBookById`, `createBook`, `updateBook`, `deleteBook`) and add media item equivalents. Update recommendation queries to join `media_items` instead of `books`.

```typescript
import { supabase } from '../supabase';
import { MediaItem, FamilyMember, Year, Recommendation } from '../types';

// ─── Auth ────────────────────────────────────────────────────────────────────

export const signInWithGoogle = async () => {
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google' });
  if (error) throw error;
  return data;
};

export const signOut = async () => {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
};

export const getCurrentUser = async () => {
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) return null;
  const { data: user, error } = await supabase.auth.getUser();
  if (error) throw error;
  return user;
};

// ─── Media Items ─────────────────────────────────────────────────────────────

export const getMediaItems = async (mediaType?: string): Promise<MediaItem[]> => {
  let query = supabase.from('media_items').select('*').order('title');
  if (mediaType) query = query.eq('media_type', mediaType);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
};

export const getMediaItemById = async (id: string): Promise<MediaItem | null> => {
  const { data, error } = await supabase
    .from('media_items')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data;
};

export const createMediaItem = async (item: Partial<MediaItem>): Promise<MediaItem> => {
  const { data, error } = await supabase
    .from('media_items')
    .insert(item)
    .select()
    .single();
  if (error) throw error;
  return data;
};

export const updateMediaItem = async (
  id: string,
  item: Partial<MediaItem>
): Promise<MediaItem> => {
  const { data, error } = await supabase
    .from('media_items')
    .update(item)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
};

export const deleteMediaItem = async (id: string): Promise<void> => {
  const { error } = await supabase.from('media_items').delete().eq('id', id);
  if (error) throw error;
};

// ─── Family Members ───────────────────────────────────────────────────────────

export const getFamilyMembers = async (): Promise<FamilyMember[]> => {
  const { data, error } = await supabase
    .from('family_members')
    .select('*')
    .order('name');
  if (error) throw error;
  return data || [];
};

export const getFamilyMemberById = async (id: string): Promise<FamilyMember | null> => {
  const { data, error } = await supabase
    .from('family_members')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data;
};

// ─── Years ────────────────────────────────────────────────────────────────────

export const getYears = async (): Promise<Year[]> => {
  const { data, error } = await supabase
    .from('years')
    .select('*')
    .order('academic_year', { ascending: false });
  if (error) throw error;
  return data || [];
};

export const getActiveYear = async (): Promise<Year | null> => {
  const { data, error } = await supabase
    .from('years')
    .select('*')
    .eq('is_active', true)
    .single();
  if (error) throw error;
  return data;
};

// ─── Recommendations ─────────────────────────────────────────────────────────

const RECOMMENDATION_SELECT = `
  *,
  media_item:media_items(*),
  family_member:family_members(*),
  year:years(*)
`;

export const getRecommendations = async (): Promise<Recommendation[]> => {
  const { data, error } = await supabase
    .from('recommendations')
    .select(RECOMMENDATION_SELECT)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
};

export const getRecommendationsByYear = async (yearId: string): Promise<Recommendation[]> => {
  const { data, error } = await supabase
    .from('recommendations')
    .select(RECOMMENDATION_SELECT)
    .eq('year_id', yearId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
};

export const createRecommendation = async (
  rec: Partial<Recommendation>
): Promise<Recommendation> => {
  const { data, error } = await supabase
    .from('recommendations')
    .insert(rec)
    .select(RECOMMENDATION_SELECT)
    .single();
  if (error) throw error;
  return data;
};

export const updateRecommendation = async (
  id: string,
  rec: Partial<Recommendation>
): Promise<Recommendation> => {
  const { data, error } = await supabase
    .from('recommendations')
    .update(rec)
    .eq('id', id)
    .select(RECOMMENDATION_SELECT)
    .single();
  if (error) throw error;
  return data;
};

export const deleteRecommendation = async (id: string): Promise<void> => {
  const { error } = await supabase.from('recommendations').delete().eq('id', id);
  if (error) throw error;
};
```

### Step 2: Verify TypeScript compiles

```bash
npx tsc --noEmit
```

Expected: errors only in files that still import the old `Book` type or `book_id` — those will be fixed in later tasks. If there are errors in `supabaseService.ts` itself, fix those first.

### Step 3: Commit

```bash
git add src/services/supabaseService.ts
git commit -m "feat: replace books CRUD with media_items CRUD in supabaseService"
```

---

## Task 4: TMDB API Service

**Files:**
- Create: `src/services/tmdbApi.ts`
- Create: `src/__tests__/tmdbApi.test.ts`

### Step 1: Write failing tests

Create `src/__tests__/tmdbApi.test.ts`:

```typescript
import { convertTmdbToMediaItem, extractTmdbYear } from '../services/tmdbApi';

test('extractTmdbYear parses movie release_date', () => {
  expect(extractTmdbYear('2010-07-16', undefined)).toBe(2010);
});

test('extractTmdbYear parses tv first_air_date', () => {
  expect(extractTmdbYear(undefined, '2013-09-22')).toBe(2013);
});

test('extractTmdbYear returns undefined when both missing', () => {
  expect(extractTmdbYear(undefined, undefined)).toBeUndefined();
});

test('convertTmdbToMediaItem maps a movie correctly', () => {
  const result = {
    id: 27205,
    media_type: 'movie' as const,
    title: 'Inception',
    name: undefined,
    overview: 'A thief who steals via dreams.',
    release_date: '2010-07-16',
    first_air_date: undefined,
    poster_path: '/qmDpIHrmpJINaRKAfWQfftjCdyi.jpg',
  };
  const item = convertTmdbToMediaItem(result);
  expect(item.media_type).toBe('film_tv');
  expect(item.title).toBe('Inception');
  expect(item.release_year).toBe(2010);
  expect(item.cover_image).toContain('qmDpIHrmpJINaRKAfWQfftjCdyi.jpg');
  expect(item.metadata).toMatchObject({ tmdb_type: 'movie', tmdb_id: '27205' });
});

test('convertTmdbToMediaItem maps a TV show correctly', () => {
  const result = {
    id: 1396,
    media_type: 'tv' as const,
    title: undefined,
    name: 'Breaking Bad',
    overview: 'A chemistry teacher turns to crime.',
    release_date: undefined,
    first_air_date: '2008-01-20',
    poster_path: '/ggFHVNu6YYI5L9pCfOacjizRGt.jpg',
  };
  const item = convertTmdbToMediaItem(result);
  expect(item.title).toBe('Breaking Bad');
  expect(item.metadata).toMatchObject({ tmdb_type: 'tv' });
});

test('convertTmdbToMediaItem handles missing poster_path', () => {
  const result = {
    id: 1,
    media_type: 'movie' as const,
    title: 'No Poster',
    name: undefined,
    overview: '',
    release_date: '2020-01-01',
    first_air_date: undefined,
    poster_path: null,
  };
  const item = convertTmdbToMediaItem(result);
  expect(item.cover_image).toBeUndefined();
});
```

### Step 2: Run — verify it fails

```bash
npm test -- --watchAll=false --testPathPattern=tmdbApi.test
```

Expected: FAIL — module not found

### Step 3: Create `src/services/tmdbApi.ts`

```typescript
import { MediaItem } from '../types';
import { logger } from '../utils/logger';

const API_KEY = process.env.REACT_APP_TMDB_API_KEY;
const BASE_URL = 'https://api.themoviedb.org/3';
const IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';

export interface TmdbResult {
  id: number;
  media_type: 'movie' | 'tv' | 'person';
  title?: string;
  name?: string;
  overview?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
}

export const extractTmdbYear = (
  releaseDate: string | undefined,
  firstAirDate: string | undefined
): number | undefined => {
  const dateStr = releaseDate || firstAirDate;
  return dateStr ? parseInt(dateStr.substring(0, 4)) : undefined;
};

export const convertTmdbToMediaItem = (result: TmdbResult): Partial<MediaItem> => ({
  media_type: 'film_tv',
  title: result.title || result.name || 'Unknown',
  description: result.overview,
  release_year: extractTmdbYear(result.release_date, result.first_air_date),
  cover_image: result.poster_path ? `${IMAGE_BASE}${result.poster_path}` : undefined,
  external_id: String(result.id),
  metadata: {
    tmdb_id: String(result.id),
    tmdb_type: result.media_type as 'movie' | 'tv',
  },
});

export const searchTmdb = async (query: string): Promise<TmdbResult[]> => {
  try {
    const url = `${BASE_URL}/search/multi?query=${encodeURIComponent(query)}&api_key=${API_KEY}&include_adult=false`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`TMDB error: ${response.status}`);
    const data = await response.json();
    return (data.results || []).filter((r: TmdbResult) => r.media_type !== 'person');
  } catch (error) {
    logger.error('TMDB search error:', error);
    return [];
  }
};
```

### Step 4: Run tests — verify they pass

```bash
npm test -- --watchAll=false --testPathPattern=tmdbApi.test
```

Expected: PASS (5 tests)

### Step 5: Add env var to `.env.example`

Add this line to `.env.example`:
```
REACT_APP_TMDB_API_KEY=your-tmdb-api-key-here
```

Also add `REACT_APP_TMDB_API_KEY=` (empty) to your local `.env` file. Get a free API key at https://www.themoviedb.org/settings/api

### Step 6: Commit

```bash
git add src/services/tmdbApi.ts src/__tests__/tmdbApi.test.ts .env.example
git commit -m "feat: add TMDB API service for films and TV"
```

---

## Task 5: Spotify API Service

**Files:**
- Create: `src/services/spotifyApi.ts`
- Create: `src/__tests__/spotifyApi.test.ts`

### Step 1: Write failing tests

Create `src/__tests__/spotifyApi.test.ts`:

```typescript
import {
  extractSpotifyPlaylistId,
  convertSpotifyTrackToMediaItem,
  convertSpotifyAlbumToMediaItem,
  convertSpotifyPlaylistToMediaItem,
} from '../services/spotifyApi';

test('extractSpotifyPlaylistId parses standard URL', () => {
  expect(
    extractSpotifyPlaylistId('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')
  ).toBe('37i9dQZF1DXcBWIGoYBM5M');
});

test('extractSpotifyPlaylistId parses URL with query params', () => {
  expect(
    extractSpotifyPlaylistId('https://open.spotify.com/playlist/abc123?si=xyz')
  ).toBe('abc123');
});

test('extractSpotifyPlaylistId returns null for non-playlist URL', () => {
  expect(extractSpotifyPlaylistId('https://open.spotify.com/track/abc')).toBeNull();
});

test('extractSpotifyPlaylistId returns null for invalid input', () => {
  expect(extractSpotifyPlaylistId('not-a-url')).toBeNull();
});

test('convertSpotifyTrackToMediaItem maps track fields correctly', () => {
  const track = {
    id: 'trackABC',
    name: 'Bohemian Rhapsody',
    artists: [{ name: 'Queen' }],
    album: {
      name: 'A Night at the Opera',
      images: [{ url: 'https://img.spotify.com/cover.jpg' }],
      release_date: '1975-11-21',
    },
    external_urls: { spotify: 'https://open.spotify.com/track/trackABC' },
  };
  const item = convertSpotifyTrackToMediaItem(track);
  expect(item.media_type).toBe('music');
  expect(item.title).toBe('Bohemian Rhapsody');
  expect(item.creator).toBe('Queen');
  expect(item.release_year).toBe(1975);
  expect(item.metadata).toMatchObject({ spotify_type: 'track', spotify_id: 'trackABC' });
});

test('convertSpotifyAlbumToMediaItem maps album fields correctly', () => {
  const album = {
    id: 'albumXYZ',
    name: 'Abbey Road',
    artists: [{ name: 'The Beatles' }],
    images: [{ url: 'https://img.spotify.com/album.jpg' }],
    release_date: '1969-09-26',
    external_urls: { spotify: 'https://open.spotify.com/album/albumXYZ' },
  };
  const item = convertSpotifyAlbumToMediaItem(album);
  expect(item.title).toBe('Abbey Road');
  expect(item.metadata).toMatchObject({ spotify_type: 'album' });
});

test('convertSpotifyPlaylistToMediaItem maps playlist fields correctly', () => {
  const playlist = {
    id: 'pl123',
    name: 'My Workout Mix',
    description: 'Gets me pumped',
    images: [{ url: 'https://img.spotify.com/playlist.jpg' }],
    owner: { display_name: 'example-user' },
  };
  const url = 'https://open.spotify.com/playlist/pl123';
  const item = convertSpotifyPlaylistToMediaItem(playlist, url);
  expect(item.title).toBe('My Workout Mix');
  expect(item.external_url).toBe(url);
  expect(item.metadata).toMatchObject({ spotify_type: 'playlist' });
});
```

### Step 2: Run — verify it fails

```bash
npm test -- --watchAll=false --testPathPattern=spotifyApi.test
```

Expected: FAIL — module not found

### Step 3: Create `src/services/spotifyApi.ts`

```typescript
import { MediaItem } from '../types';
import { logger } from '../utils/logger';

const CLIENT_ID = process.env.REACT_APP_SPOTIFY_CLIENT_ID;
const CLIENT_SECRET = process.env.REACT_APP_SPOTIFY_CLIENT_SECRET;
const BASE_URL = 'https://api.spotify.com/v1';

// Module-level token cache — lives for the lifetime of the browser tab
let cachedToken: { value: string; expiresAt: number } | null = null;

const getAccessToken = async (): Promise<string> => {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value;
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${btoa(`${CLIENT_ID}:${CLIENT_SECRET}`)}`,
    },
    body: 'grant_type=client_credentials',
  });
  if (!response.ok) throw new Error(`Spotify auth error: ${response.status}`);
  const data = await response.json();
  // Cache token with a 60-second buffer before expiry
  cachedToken = {
    value: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  };
  return cachedToken.value;
};

export const searchSpotify = async (
  query: string
): Promise<{ tracks: any[]; albums: any[] }> => {
  try {
    const token = await getAccessToken();
    const url = `${BASE_URL}/search?q=${encodeURIComponent(query)}&type=track,album&limit=5`;
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error(`Spotify search error: ${response.status}`);
    const data = await response.json();
    return { tracks: data.tracks?.items || [], albums: data.albums?.items || [] };
  } catch (error) {
    logger.error('Spotify search error:', error);
    return { tracks: [], albums: [] };
  }
};

export const getSpotifyPlaylist = async (playlistId: string): Promise<any | null> => {
  try {
    const token = await getAccessToken();
    const url = `${BASE_URL}/playlists/${playlistId}?fields=id,name,description,images,owner`;
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error(`Spotify playlist error: ${response.status}`);
    return await response.json();
  } catch (error) {
    logger.error('Spotify playlist error:', error);
    return null;
  }
};

export const extractSpotifyPlaylistId = (url: string): string | null => {
  const match = url.match(/spotify\.com\/playlist\/([a-zA-Z0-9]+)/);
  return match ? match[1] : null;
};

export const convertSpotifyTrackToMediaItem = (track: any): Partial<MediaItem> => ({
  media_type: 'music',
  title: track.name,
  creator: track.artists?.map((a: any) => a.name).join(', '),
  cover_image: track.album?.images?.[0]?.url,
  release_year: track.album?.release_date
    ? parseInt(track.album.release_date.substring(0, 4))
    : undefined,
  external_id: track.id,
  external_url: track.external_urls?.spotify,
  metadata: {
    spotify_id: track.id,
    spotify_type: 'track' as const,
    artists: track.artists?.map((a: any) => a.name),
  },
});

export const convertSpotifyAlbumToMediaItem = (album: any): Partial<MediaItem> => ({
  media_type: 'music',
  title: album.name,
  creator: album.artists?.map((a: any) => a.name).join(', '),
  cover_image: album.images?.[0]?.url,
  release_year: album.release_date
    ? parseInt(album.release_date.substring(0, 4))
    : undefined,
  external_id: album.id,
  external_url: album.external_urls?.spotify,
  metadata: {
    spotify_id: album.id,
    spotify_type: 'album' as const,
    artists: album.artists?.map((a: any) => a.name),
  },
});

export const convertSpotifyPlaylistToMediaItem = (
  playlist: any,
  playlistUrl: string
): Partial<MediaItem> => ({
  media_type: 'music',
  title: playlist.name,
  creator: playlist.owner?.display_name,
  cover_image: playlist.images?.[0]?.url,
  description: playlist.description,
  external_url: playlistUrl,
  external_id: playlist.id,
  metadata: {
    spotify_id: playlist.id,
    spotify_type: 'playlist' as const,
  },
});
```

### Step 4: Run tests — verify they pass

```bash
npm test -- --watchAll=false --testPathPattern=spotifyApi.test
```

Expected: PASS (7 tests)

### Step 5: Add env vars to `.env.example`

```
REACT_APP_SPOTIFY_CLIENT_ID=your-spotify-client-id-here
REACT_APP_SPOTIFY_CLIENT_SECRET=your-spotify-client-secret-here
```

Also add both (empty) to your local `.env`. Get credentials at https://developer.spotify.com/dashboard — create an app, set redirect URI to `http://localhost:3000`.

### Step 6: Commit

```bash
git add src/services/spotifyApi.ts src/__tests__/spotifyApi.test.ts .env.example
git commit -m "feat: add Spotify API service for music"
```

---

## Task 6: iTunes Podcast Search Service

**Files:**
- Create: `src/services/itunesApi.ts`
- Create: `src/__tests__/itunesApi.test.ts`

### Step 1: Write failing tests

Create `src/__tests__/itunesApi.test.ts`:

```typescript
import { convertItunesPodcastToMediaItem } from '../services/itunesApi';

test('convertItunesPodcastToMediaItem maps all fields', () => {
  const podcast = {
    trackId: 794765968,
    trackName: 'My Favorite Murder',
    artistName: 'Karen Kilgariff and Georgia Hardstark',
    artworkUrl600: 'https://artwork.example.com/600x600.jpg',
    feedUrl: 'https://feed.example.com/myfavoritemurder.rss',
    collectionViewUrl: 'https://podcasts.apple.com/us/podcast/id794765968',
  };
  const item = convertItunesPodcastToMediaItem(podcast);
  expect(item.media_type).toBe('podcast');
  expect(item.title).toBe('My Favorite Murder');
  expect(item.creator).toBe('Karen Kilgariff and Georgia Hardstark');
  expect(item.cover_image).toBe('https://artwork.example.com/600x600.jpg');
  expect(item.external_url).toBe('https://podcasts.apple.com/us/podcast/id794765968');
  expect(item.metadata).toMatchObject({
    itunes_id: '794765968',
    feed_url: 'https://feed.example.com/myfavoritemurder.rss',
  });
});

test('convertItunesPodcastToMediaItem handles missing optional fields', () => {
  const podcast = {
    trackId: 123,
    trackName: 'Minimal Podcast',
    artistName: 'Someone',
  };
  const item = convertItunesPodcastToMediaItem(podcast as any);
  expect(item.cover_image).toBeUndefined();
  expect(item.external_url).toBeUndefined();
});
```

### Step 2: Run — verify it fails

```bash
npm test -- --watchAll=false --testPathPattern=itunesApi.test
```

Expected: FAIL — module not found

### Step 3: Create `src/services/itunesApi.ts`

```typescript
import { MediaItem } from '../types';
import { logger } from '../utils/logger';

export interface ItunesPodcast {
  trackId: number;
  trackName: string;
  artistName: string;
  artworkUrl600?: string;
  description?: string;
  feedUrl?: string;
  collectionViewUrl?: string;
}

export const searchPodcasts = async (query: string): Promise<ItunesPodcast[]> => {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=podcast&limit=5`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`iTunes error: ${response.status}`);
    const data = await response.json();
    return data.results || [];
  } catch (error) {
    logger.error('iTunes search error:', error);
    return [];
  }
};

export const convertItunesPodcastToMediaItem = (
  podcast: ItunesPodcast
): Partial<MediaItem> => ({
  media_type: 'podcast',
  title: podcast.trackName,
  creator: podcast.artistName,
  cover_image: podcast.artworkUrl600,
  description: podcast.description,
  external_url: podcast.collectionViewUrl,
  external_id: String(podcast.trackId),
  metadata: {
    itunes_id: String(podcast.trackId),
    feed_url: podcast.feedUrl,
  },
});
```

### Step 4: Run tests — verify they pass

```bash
npm test -- --watchAll=false --testPathPattern=itunesApi.test
```

Expected: PASS (2 tests)

### Step 5: Commit

```bash
git add src/services/itunesApi.ts src/__tests__/itunesApi.test.ts
git commit -m "feat: add iTunes Search API service for podcasts"
```

---

## Task 7: MediaCard Component

**Files:**
- Create: `src/components/MediaCard.tsx`

### Step 1: Create `src/components/MediaCard.tsx`

This replaces `BookCard`. It accepts a `MediaItem` and renders a colored type badge. Keep `BookCard.tsx` in place for now — it will be deleted in Task 15.

```typescript
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { MediaItem, MediaType } from '../types';
import { getPlaceholderColor } from '../utils/placeholderUtils';

interface MediaCardProps {
  item: MediaItem;
  showLink?: boolean;
}

const MEDIA_TYPE_LABELS: Record<MediaType, string> = {
  book: 'Book',
  film_tv: 'Film / TV',
  music: 'Music',
  podcast: 'Podcast',
  generic: 'Special',
};

const MEDIA_TYPE_BADGE_CLASSES: Record<MediaType, string> = {
  book: 'bg-library-teal/20 text-library-teal',
  film_tv: 'bg-library-gold/20 text-library-brown',
  music: 'bg-purple-100 text-purple-700',
  podcast: 'bg-orange-100 text-orange-700',
  generic: 'bg-library-cream text-library-saddle border border-library-gold/30',
};

const MediaCard: React.FC<MediaCardProps> = ({ item, showLink = true }) => {
  const [imageError, setImageError] = useState(false);
  const showPlaceholder = !item.cover_image || imageError;

  return (
    <motion.div
      className="vintage-card rounded-lg overflow-hidden transition-all"
      whileHover={{ y: -5 }}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="flex flex-col md:flex-row">
        <div className="w-full md:w-1/3 flex justify-center p-4 bg-library-cream/50">
          {showPlaceholder ? (
            <div
              className={`h-48 w-32 flex items-center justify-center rounded shadow-md ${getPlaceholderColor(item.title)}`}
            >
              <span className="text-white text-6xl font-serif font-bold drop-shadow-lg">
                {item.title.charAt(0).toUpperCase()}
              </span>
            </div>
          ) : (
            <img
              src={item.cover_image}
              alt={`${item.title} cover`}
              className="h-48 object-contain rounded shadow-md"
              onError={() => setImageError(true)}
            />
          )}
        </div>
        <div className="w-full md:w-2/3 p-4">
          <div className="flex items-start justify-between gap-2 mb-2">
            <h3 className="font-serif text-xl text-library-brown">{item.title}</h3>
            <span
              className={`text-xs font-medium px-2 py-1 rounded-full flex-shrink-0 ${MEDIA_TYPE_BADGE_CLASSES[item.media_type]}`}
            >
              {MEDIA_TYPE_LABELS[item.media_type]}
            </span>
          </div>
          {item.creator && <p className="text-library-wood mb-2">By {item.creator}</p>}
          {item.release_year && (
            <p className="text-library-saddle text-sm mb-4">{item.release_year}</p>
          )}
          {item.description && (
            <p className="text-library-wood text-sm mb-4 line-clamp-3 border-l-2 border-library-gold/50 pl-3 italic">
              {item.description}
            </p>
          )}
          {item.external_url && (
            <a
              href={item.external_url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-library-teal text-sm hover:underline block mb-2"
            >
              Open link ↗
            </a>
          )}
          {showLink && (
            <Link
              to={`/media/${item.id}`}
              className="inline-block mt-2 px-4 py-2 bg-library-teal text-library-cream rounded hover:bg-library-saddle transition-all duration-300 vintage-btn"
            >
              View Details
            </Link>
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default MediaCard;
```

### Step 2: Verify compilation

```bash
npx tsc --noEmit 2>&1 | grep "MediaCard"
```

Expected: no errors mentioning MediaCard

### Step 3: Commit

```bash
git add src/components/MediaCard.tsx
git commit -m "feat: add MediaCard component with media type badge"
```

---

## Task 8: MediaForm Component

**Files:**
- Create: `src/components/MediaForm.tsx`

This is the largest component. It has three logical sections: a category picker (hidden when editing), a search bar that calls the appropriate API, and common form fields pre-filled from search results.

### Step 1: Create `src/components/MediaForm.tsx`

```typescript
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { MediaItem, MediaType } from '../types';
import Button from './Button';
import ImageUploader from './ImageUploader';
import { uploadBookCover } from '../services/storageService';
import { searchBooks, convertGoogleBookToBook } from '../services/googleBooksApi';
import { searchTmdb, convertTmdbToMediaItem } from '../services/tmdbApi';
import {
  searchSpotify,
  convertSpotifyTrackToMediaItem,
  convertSpotifyAlbumToMediaItem,
  getSpotifyPlaylist,
  convertSpotifyPlaylistToMediaItem,
  extractSpotifyPlaylistId,
} from '../services/spotifyApi';
import { searchPodcasts, convertItunesPodcastToMediaItem } from '../services/itunesApi';
import { logger } from '../utils/logger';
import { handleError, showWarning } from '../utils/errorHandler';
import { SEARCH_CONFIG } from '../config/constants';

interface MediaFormProps {
  initialData?: Partial<MediaItem>;
  onSubmit: (data: Partial<MediaItem>) => void;
  isLoading: boolean;
}

type FormData = {
  title: string;
  creator: string;
  cover_image: string;
  description: string;
  release_year?: number;
  external_url: string;
};

const MEDIA_TYPES: { value: MediaType; label: string }[] = [
  { value: 'book', label: 'Book' },
  { value: 'film_tv', label: 'Film / TV' },
  { value: 'music', label: 'Music' },
  { value: 'podcast', label: 'Podcast' },
  { value: 'generic', label: 'Special' },
];

const CREATOR_LABEL: Record<MediaType, string> = {
  book: 'Author',
  film_tv: 'Director / Creator',
  music: 'Artist',
  podcast: 'Host / Network',
  generic: 'Creator (optional)',
};

const MediaForm: React.FC<MediaFormProps> = ({
  initialData = {},
  onSubmit,
  isLoading,
}) => {
  const isEditing = !!initialData.id;
  const [mediaType, setMediaType] = useState<MediaType>(
    initialData.media_type || 'book'
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<Partial<MediaItem>[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [pendingMetadata, setPendingMetadata] = useState<any>(
    initialData.metadata || {}
  );
  const [pendingExternalId, setPendingExternalId] = useState(
    initialData.external_id || ''
  );

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<FormData>({
    defaultValues: {
      title: initialData.title || '',
      creator: initialData.creator || '',
      cover_image: initialData.cover_image || '',
      description: initialData.description || '',
      release_year: initialData.release_year,
      external_url: initialData.external_url || '',
    },
  });

  const watchedCoverImage = watch('cover_image');
  const watchedTitle = watch('title');

  React.useEffect(() => {
    setImageError(false);
  }, [watchedCoverImage]);

  const handleSearch = async (term: string) => {
    setSearchTerm(term);
    if (term.length < 3) {
      setSearchResults([]);
      return;
    }
    setIsSearching(true);
    try {
      if (mediaType === 'book') {
        const results = await searchBooks(term);
        setSearchResults(
          results.slice(0, SEARCH_CONFIG.MAX_GOOGLE_BOOKS_RESULTS).map(convertGoogleBookToBook)
        );
      } else if (mediaType === 'film_tv') {
        const results = await searchTmdb(term);
        setSearchResults(results.slice(0, 5).map(convertTmdbToMediaItem));
      } else if (mediaType === 'music') {
        const { tracks, albums } = await searchSpotify(term);
        setSearchResults([
          ...tracks.slice(0, 3).map(convertSpotifyTrackToMediaItem),
          ...albums.slice(0, 3).map(convertSpotifyAlbumToMediaItem),
        ]);
      } else if (mediaType === 'podcast') {
        const results = await searchPodcasts(term);
        setSearchResults(results.slice(0, 5).map(convertItunesPodcastToMediaItem));
      }
    } catch (error) {
      logger.error('Search error:', error);
    } finally {
      setIsSearching(false);
    }
  };

  const fillFromResult = (result: Partial<MediaItem>) => {
    if (result.title) setValue('title', result.title);
    if (result.creator) setValue('creator', result.creator);
    if (result.cover_image) setValue('cover_image', result.cover_image);
    if (result.description) setValue('description', result.description);
    if (result.release_year) setValue('release_year', result.release_year);
    if (result.external_url) setValue('external_url', result.external_url);
    if (result.metadata) setPendingMetadata(result.metadata);
    if (result.external_id) setPendingExternalId(result.external_id);
    setSearchResults([]);
    setSearchTerm('');
  };

  const handlePlaylistUrl = async (url: string) => {
    const playlistId = extractSpotifyPlaylistId(url);
    if (!playlistId) {
      showWarning('Not a valid Spotify playlist URL');
      return;
    }
    setIsSearching(true);
    try {
      const playlist = await getSpotifyPlaylist(playlistId);
      if (playlist) fillFromResult(convertSpotifyPlaylistToMediaItem(playlist, url));
    } catch (error) {
      handleError(error, 'Could not load playlist details');
    } finally {
      setIsSearching(false);
    }
  };

  const handleImageUpload = async (file: File) => {
    const tempId = initialData.id || `temp-${Date.now()}`;
    const imageUrl = await uploadBookCover(file, tempId);
    setValue('cover_image', imageUrl);
    return imageUrl;
  };

  const processSubmit = (data: FormData) => {
    onSubmit({
      ...data,
      media_type: mediaType,
      metadata: pendingMetadata,
      external_id: pendingExternalId || undefined,
      external_url: data.external_url || undefined,
      release_year: data.release_year || undefined,
    });
  };

  return (
    <form onSubmit={handleSubmit(processSubmit)} className="space-y-6">
      {/* Category picker — hidden when editing an existing item */}
      {!isEditing && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Category*
          </label>
          <div className="flex flex-wrap gap-2">
            {MEDIA_TYPES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setMediaType(value);
                  setSearchResults([]);
                  setSearchTerm('');
                }}
                className={`px-4 py-2 rounded-full text-sm font-medium border transition-all ${
                  mediaType === value
                    ? 'bg-library-teal text-library-cream border-library-teal'
                    : 'bg-white text-library-brown border-library-gold/40 hover:border-library-teal'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search bar — hidden for generic */}
      {mediaType !== 'generic' && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Search to auto-fill
          </label>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder={
              mediaType === 'book'
                ? 'Search by title or author...'
                : 'Search by title...'
            }
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
          />
          {isSearching && (
            <p className="mt-1 text-sm text-gray-500">Searching...</p>
          )}
          {searchResults.length > 0 && (
            <div className="mt-2 border rounded-md bg-white shadow-md divide-y">
              {searchResults.map((result, i) => (
                <div
                  key={i}
                  className="flex items-center p-3 hover:bg-library-cream/50 cursor-pointer"
                  onClick={() => fillFromResult(result)}
                >
                  {result.cover_image && (
                    <img
                      src={result.cover_image}
                      alt={result.title}
                      className="w-10 h-14 object-cover mr-3 rounded flex-shrink-0"
                    />
                  )}
                  <div>
                    <p className="font-medium text-library-brown">{result.title}</p>
                    {result.creator && (
                      <p className="text-sm text-library-wood">{result.creator}</p>
                    )}
                    {result.release_year && (
                      <p className="text-xs text-library-saddle">{result.release_year}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Spotify playlist URL — only for music */}
      {mediaType === 'music' && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Or paste a Spotify playlist URL
          </label>
          <input
            type="url"
            placeholder="https://open.spotify.com/playlist/..."
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
            onBlur={(e) => {
              if (e.target.value) handlePlaylistUrl(e.target.value);
            }}
          />
          <p className="mt-1 text-xs text-gray-500">
            Paste URL and click away to auto-fill
          </p>
        </div>
      )}

      {/* Common fields */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Title*
          </label>
          <input
            {...register('title', { required: 'Title is required' })}
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
          />
          {errors.title && (
            <p className="mt-1 text-sm text-red-600">{errors.title.message}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {CREATOR_LABEL[mediaType]}
          </label>
          <input
            {...register('creator')}
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Year
          </label>
          <input
            type="number"
            {...register('release_year', {
              min: { value: 1000, message: 'Year must be after 1000' },
              max: {
                value: new Date().getFullYear() + 1,
                message: 'Year cannot be in the future',
              },
            })}
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
          />
          {errors.release_year && (
            <p className="mt-1 text-sm text-red-600">{errors.release_year.message}</p>
          )}
        </div>

        {/* External URL shown for generic and music */}
        {(mediaType === 'generic' || mediaType === 'music') && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Link (optional)
            </label>
            <input
              type="url"
              {...register('external_url')}
              placeholder="https://..."
              className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
            />
          </div>
        )}

        <div className="md:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Description
          </label>
          <textarea
            {...register('description')}
            rows={4}
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-3">
            Cover Image
          </label>
          <div className="flex flex-col sm:flex-row items-start gap-6">
            <div className="w-32 flex-shrink-0">
              {watchedCoverImage && !imageError ? (
                <img
                  src={watchedCoverImage}
                  alt="Cover preview"
                  className="max-w-full h-auto rounded-md shadow-sm"
                  onError={() => setImageError(true)}
                />
              ) : (
                <div
                  className={`h-48 w-32 flex items-center justify-center rounded ${
                    watchedTitle ? 'bg-library-teal' : 'bg-library-saddle'
                  }`}
                >
                  <span className="text-white text-6xl font-bold">
                    {watchedTitle ? watchedTitle.charAt(0).toUpperCase() : '?'}
                  </span>
                </div>
              )}
            </div>
            <div className="flex-grow">
              <input type="hidden" {...register('cover_image')} />
              <ImageUploader
                onUpload={handleImageUpload}
                existingImageUrl={initialData.cover_image}
                label="Upload Image"
              />
              <p className="mt-2 text-sm text-gray-500">
                Or let the search auto-fill the cover image
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-3 pt-4">
        <Button type="button" variant="outline" onClick={() => window.history.back()}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={isLoading}>
          {isLoading ? 'Saving...' : initialData.id ? 'Update' : 'Add to Collection'}
        </Button>
      </div>
    </form>
  );
};

export default MediaForm;
```

### Step 2: Verify compilation

```bash
npx tsc --noEmit 2>&1 | grep "MediaForm"
```

Expected: no errors

### Step 3: Commit

```bash
git add src/components/MediaForm.tsx
git commit -m "feat: add MediaForm component for all media types"
```

---

## Task 9: AddMediaPage and EditMediaPage

**Files:**
- Create: `src/pages/AddMediaPage.tsx`
- Create: `src/pages/EditMediaPage.tsx`

### Step 1: Create `src/pages/AddMediaPage.tsx`

```typescript
import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createMediaItem } from '../services/supabaseService';
import { MediaItem } from '../types';
import MediaForm from '../components/MediaForm';
import { useAuth } from '../context/AuthContext';
import { handleError, showSuccess } from '../utils/errorHandler';

const AddMediaPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, familyMember, isLoading: authLoading } = useAuth();

  useEffect(() => {
    if (!authLoading && (!user || !familyMember)) navigate('/login');
  }, [user, familyMember, authLoading, navigate]);

  const { mutate, isPending } = useMutation({
    mutationFn: (data: Partial<MediaItem>) => createMediaItem(data),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['media_items'] });
      showSuccess('Added to collection!');
      navigate(`/media/${data.id}`);
    },
    onError: (error) => handleError(error, 'Failed to add. Please try again.'),
  });

  if (authLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-library-teal mx-auto"></div>
      </div>
    );
  }

  if (!user || !familyMember) return null;

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Add to Collection</h1>
      <div className="bg-white rounded-lg shadow-md p-6">
        <MediaForm onSubmit={(data) => mutate(data)} isLoading={isPending} />
      </div>
    </div>
  );
};

export default AddMediaPage;
```

### Step 2: Create `src/pages/EditMediaPage.tsx`

```typescript
import React, { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getMediaItemById, updateMediaItem } from '../services/supabaseService';
import { MediaItem } from '../types';
import MediaForm from '../components/MediaForm';
import { useAuth } from '../context/AuthContext';
import { handleError, showSuccess } from '../utils/errorHandler';

const EditMediaPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, familyMember, isLoading: authLoading } = useAuth();

  useEffect(() => {
    if (!authLoading && (!user || !familyMember)) navigate('/login');
  }, [user, familyMember, authLoading, navigate]);

  const { data: item, isLoading: itemLoading } = useQuery({
    queryKey: ['media_item', id],
    queryFn: () => (id ? getMediaItemById(id) : Promise.resolve(null)),
    enabled: !!id,
  });

  const { mutate, isPending } = useMutation({
    mutationFn: (data: Partial<MediaItem>) => updateMediaItem(id!, data),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['media_items'] });
      queryClient.invalidateQueries({ queryKey: ['media_item', id] });
      showSuccess('Updated successfully!');
      navigate(`/media/${data.id}`);
    },
    onError: (error) => handleError(error, 'Failed to update. Please try again.'),
  });

  if (authLoading || itemLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-library-teal mx-auto"></div>
      </div>
    );
  }

  if (!user || !familyMember) return null;

  if (!item) {
    return (
      <div className="text-center p-12 bg-white rounded-lg shadow">
        <p className="text-xl font-semibold text-gray-700 mb-4">Item not found</p>
        <button
          onClick={() => navigate('/collection')}
          className="px-4 py-2 bg-library-teal text-library-cream rounded"
        >
          Back to Collection
        </button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Edit: {item.title}</h1>
      <div className="bg-white rounded-lg shadow-md p-6">
        <MediaForm
          initialData={item}
          onSubmit={(data) => mutate(data)}
          isLoading={isPending}
        />
      </div>
    </div>
  );
};

export default EditMediaPage;
```

### Step 3: Verify compilation

```bash
npx tsc --noEmit
```

### Step 4: Commit

```bash
git add src/pages/AddMediaPage.tsx src/pages/EditMediaPage.tsx
git commit -m "feat: add AddMediaPage and EditMediaPage"
```

---

## Task 10: MediaPage (Collection with Tabs)

**Files:**
- Create: `src/pages/MediaPage.tsx`

### Step 1: Create `src/pages/MediaPage.tsx`

```typescript
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getMediaItems } from '../services/supabaseService';
import MediaCard from '../components/MediaCard';
import Button from '../components/Button';
import { useAuth } from '../context/AuthContext';
import { MediaType } from '../types';

const TABS: { label: string; value: MediaType | 'all' }[] = [
  { label: 'All', value: 'all' },
  { label: 'Books', value: 'book' },
  { label: 'Films & TV', value: 'film_tv' },
  { label: 'Music', value: 'music' },
  { label: 'Podcasts', value: 'podcast' },
  { label: 'Special', value: 'generic' },
];

const MediaPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, familyMember, isLoading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<MediaType | 'all'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (!authLoading && (!user || !familyMember)) navigate('/login');
  }, [user, familyMember, authLoading, navigate]);

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['media_items'],
    queryFn: getMediaItems,
    enabled: !!user && !!familyMember,
  });

  const filtered = items.filter((item) => {
    const matchesTab = activeTab === 'all' || item.media_type === activeTab;
    if (!matchesTab) return false;
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      item.title.toLowerCase().includes(term) ||
      (item.creator && item.creator.toLowerCase().includes(term)) ||
      (item.description && item.description.toLowerCase().includes(term))
    );
  });

  if (authLoading || !user || !familyMember) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-library-teal"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col md:flex-row justify-between items-center mb-4">
        <h1 className="text-2xl font-bold text-gray-900 mb-4 md:mb-0">Collection</h1>
        <div className="w-full md:w-auto flex flex-col md:flex-row gap-3">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search collection..."
            className="w-full md:w-64 px-4 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
          />
          <Button variant="primary" onClick={() => navigate('/media/new')}>
            Add New
          </Button>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap gap-1 mb-6 border-b border-library-gold/30 pb-2">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            onClick={() => setActiveTab(tab.value)}
            className={`px-4 py-2 text-sm font-medium rounded-t transition-colors ${
              activeTab === tab.value
                ? 'bg-library-teal text-library-cream'
                : 'text-library-wood hover:bg-library-cream'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-library-teal"></div>
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid gap-6">
          {filtered.map((item) => (
            <MediaCard key={item.id} item={item} />
          ))}
        </div>
      ) : (
        <div className="text-center p-12 bg-white rounded-lg shadow">
          <p className="text-xl font-semibold text-gray-700 mb-2">
            {searchTerm ? 'No results match your search' : 'Nothing here yet'}
          </p>
          {!searchTerm && (
            <Button
              variant="primary"
              onClick={() => navigate('/media/new')}
              className="mt-4"
            >
              Add the first item
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

export default MediaPage;
```

### Step 2: Verify compilation

```bash
npx tsc --noEmit
```

### Step 3: Commit

```bash
git add src/pages/MediaPage.tsx
git commit -m "feat: add MediaPage with category tabs replacing BooksPage"
```

---

## Task 11: MediaDetailPage

**Files:**
- Create: `src/pages/MediaDetailPage.tsx`

### Step 1: Create `src/pages/MediaDetailPage.tsx`

```typescript
import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getMediaItemById } from '../services/supabaseService';
import Button from '../components/Button';
import { useAuth } from '../context/AuthContext';
import { getPlaceholderColor } from '../utils/placeholderUtils';
import {
  isBookMetadata,
  isFilmMetadata,
  isMusicMetadata,
  isPodcastMetadata,
} from '../types';

const MediaDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, familyMember } = useAuth();
  const [imageError, setImageError] = useState(false);

  const { data: item, isLoading, error } = useQuery({
    queryKey: ['media_item', id],
    queryFn: () => (id ? getMediaItemById(id) : Promise.resolve(null)),
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-library-teal mx-auto"></div>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="text-center p-12 bg-white rounded-lg shadow">
        <p className="text-xl font-semibold text-gray-700 mb-4">Item not found</p>
        <Button onClick={() => navigate('/collection')}>Back to Collection</Button>
      </div>
    );
  }

  const meta = item.metadata;

  return (
    <div>
      <div className="flex items-center mb-6">
        <button
          onClick={() => navigate('/collection')}
          className="text-library-teal hover:text-library-brown mr-4"
        >
          &larr; Back to Collection
        </button>
        {user && familyMember && (
          <Button
            variant="secondary"
            onClick={() => navigate(`/media/${item.id}/edit`)}
            className="ml-auto"
          >
            Edit
          </Button>
        )}
      </div>

      <div className="bg-white rounded-lg shadow-md overflow-hidden">
        <div className="p-6 md:p-8">
          <div className="flex flex-col md:flex-row">
            <div className="w-full md:w-1/3 flex justify-center mb-6 md:mb-0">
              {!item.cover_image || imageError ? (
                <div
                  className={`h-64 md:h-80 w-48 md:w-56 flex items-center justify-center rounded ${getPlaceholderColor(item.title)}`}
                >
                  <span className="text-white text-8xl font-bold">
                    {item.title.charAt(0).toUpperCase()}
                  </span>
                </div>
              ) : (
                <img
                  src={item.cover_image}
                  alt={`${item.title} cover`}
                  className="h-64 md:h-80 object-contain rounded"
                  onError={() => setImageError(true)}
                />
              )}
            </div>

            <div className="w-full md:w-2/3 md:pl-8">
              <h1 className="text-3xl font-bold text-gray-900 mb-2">{item.title}</h1>
              {item.creator && (
                <p className="text-xl text-gray-700 mb-1">{item.creator}</p>
              )}
              {item.release_year && (
                <p className="text-gray-500 mb-4">{item.release_year}</p>
              )}

              <div className="space-y-2 mb-6">
                {/* Book metadata */}
                {isBookMetadata(meta) && meta.page_count && (
                  <p className="text-sm text-gray-600">
                    <span className="font-semibold">Pages:</span> {meta.page_count}
                  </p>
                )}
                {isBookMetadata(meta) && meta.isbn && (
                  <p className="text-sm text-gray-600">
                    <span className="font-semibold">ISBN:</span> {meta.isbn}
                  </p>
                )}
                {isBookMetadata(meta) &&
                  meta.categories &&
                  meta.categories.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {meta.categories.map((c, i) => (
                        <span
                          key={i}
                          className="px-2 py-1 bg-gray-100 text-gray-800 text-xs rounded-full"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  )}

                {/* Film metadata */}
                {isFilmMetadata(meta) && meta.tmdb_type && (
                  <p className="text-sm text-gray-600">
                    <span className="font-semibold">Type:</span>{' '}
                    {meta.tmdb_type === 'movie' ? 'Movie' : 'TV Show'}
                  </p>
                )}
                {isFilmMetadata(meta) && meta.runtime && (
                  <p className="text-sm text-gray-600">
                    <span className="font-semibold">Runtime:</span> {meta.runtime} min
                  </p>
                )}

                {/* Music metadata */}
                {isMusicMetadata(meta) && meta.spotify_type && (
                  <p className="text-sm text-gray-600">
                    <span className="font-semibold">Type:</span>{' '}
                    {meta.spotify_type === 'track'
                      ? 'Song'
                      : meta.spotify_type === 'album'
                      ? 'Album'
                      : 'Playlist'}
                  </p>
                )}

                {/* Podcast metadata */}
                {isPodcastMetadata(meta) && meta.feed_url && (
                  <a
                    href={meta.feed_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-library-teal hover:underline block"
                  >
                    RSS Feed ↗
                  </a>
                )}
              </div>

              {item.description && (
                <div className="mb-6">
                  <h3 className="text-sm font-semibold text-gray-500 mb-2">
                    Description
                  </h3>
                  <p className="text-gray-700 whitespace-pre-line">{item.description}</p>
                </div>
              )}

              {item.external_url && (
                <a
                  href={item.external_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center text-library-teal hover:text-library-brown"
                >
                  Open link ↗
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MediaDetailPage;
```

### Step 2: Verify compilation

```bash
npx tsc --noEmit
```

### Step 3: Commit

```bash
git add src/pages/MediaDetailPage.tsx
git commit -m "feat: add MediaDetailPage for all media types"
```

---

## Task 12: Update YearDetailPage

**Files:**
- Modify: `src/pages/YearDetailPage.tsx`

### Step 1: Update the import and the render

Make three changes in `src/pages/YearDetailPage.tsx`:

1. Change the import at the top:
```typescript
// Remove:
import BookCard from '../components/BookCard';
// Add:
import MediaCard from '../components/MediaCard';
```

2. In the JSX, find this line:
```typescript
{rec.book && <BookCard book={rec.book} />}
```
Replace with:
```typescript
{rec.media_item && <MediaCard item={rec.media_item} />}
```

3. The `recommendationsByMember` grouping logic can stay as-is — it groups by member, not by media type. (Grouping by type within member sections is a future enhancement; keeping it simple here.)

### Step 2: Verify no stale book references remain

```bash
grep -n "BookCard\|rec\.book\b" src/pages/YearDetailPage.tsx
```

Expected: no output

### Step 3: Verify compilation

```bash
npx tsc --noEmit
```

### Step 4: Commit

```bash
git add src/pages/YearDetailPage.tsx
git commit -m "feat: update YearDetailPage to use MediaCard"
```

---

## Task 13: Update App.tsx Routes

**Files:**
- Modify: `src/App.tsx`

### Step 1: Add new lazy imports

Find the block of lazy imports in `src/App.tsx` and add:

```typescript
const MediaPage = React.lazy(() => import('./pages/MediaPage'));
const AddMediaPage = React.lazy(() => import('./pages/AddMediaPage'));
const EditMediaPage = React.lazy(() => import('./pages/EditMediaPage'));
const MediaDetailPage = React.lazy(() => import('./pages/MediaDetailPage'));
```

### Step 2: Add Navigate import

Update the React Router import:
```typescript
import { BrowserRouter as Router, Routes, Route, Link, Navigate } from 'react-router-dom';
```

### Step 3: Replace book routes with media routes

Find the book routes block in `<Routes>`:
```typescript
<Route path="/books" element={<BooksPage />} />
<Route path="/books/new" element={<AddBookPage />} />
<Route path="/books/edit/:id" element={<EditBookPage />} />
<Route path="/books/:id" element={<BookDetailPage />} />
```

Replace with:
```typescript
{/* Collection routes */}
<Route path="/collection" element={<MediaPage />} />
<Route path="/media/new" element={<AddMediaPage />} />
<Route path="/media/:id/edit" element={<EditMediaPage />} />
<Route path="/media/:id" element={<MediaDetailPage />} />

{/* Backward-compatibility redirects for old book URLs */}
<Route path="/books" element={<Navigate to="/collection" replace />} />
<Route path="/books/new" element={<Navigate to="/media/new" replace />} />
```

### Step 4: Remove stale lazy imports

Delete these lines (the old pages will be deleted in Task 15):
```typescript
const BooksPage = React.lazy(() => import('./pages/BooksPage'));
const BookDetailPage = React.lazy(() => import('./pages/BookDetailPage'));
const AddBookPage = React.lazy(() => import('./pages/AddBookPage'));
const EditBookPage = React.lazy(() => import('./pages/EditBookPage'));
```

### Step 5: Verify compilation

```bash
npx tsc --noEmit
```

### Step 6: Commit

```bash
git add src/App.tsx
git commit -m "feat: add /collection and /media/* routes, redirect old /books URLs"
```

---

## Task 14: Update Navbar

**Files:**
- Modify: `src/components/Navbar.tsx`

### Step 1: Update nav links

Find this block in `Navbar.tsx`:
```typescript
navLinks.push({ to: '/books', label: 'Books' });
navLinks.push({ to: '/books/new', label: 'Add Book' });
```

Replace with:
```typescript
navLinks.push({ to: '/collection', label: 'Collection' });
navLinks.push({ to: '/media/new', label: 'Add to Collection' });
```

### Step 2: Update the active link highlight

The existing `location.pathname === link.to` check works correctly without changes since the new paths are exact matches.

### Step 3: Start the dev server and smoke-test manually

```bash
npm start
```

Check:
- [ ] Navbar shows "Collection" and "Add to Collection" for authenticated users
- [ ] Clicking "Collection" loads the MediaPage with category tabs
- [ ] Clicking "Add to Collection" loads the category picker form
- [ ] Picking a category and searching returns results
- [ ] Selecting a search result pre-fills the form
- [ ] Submitting saves to Supabase and redirects to `/media/:id`
- [ ] The detail page shows type-specific metadata
- [ ] Editing an item works
- [ ] Old `/books` URL redirects to `/collection`
- [ ] The Years page still shows recommendations with the correct MediaCard

### Step 4: Commit

```bash
git add src/components/Navbar.tsx
git commit -m "feat: update navbar — Books → Collection"
```

---

## Task 15: Clean Up Legacy Files

Only run this task after manual smoke-testing in Task 14 confirms everything works.

**Files to delete:**
- `src/pages/BooksPage.tsx`
- `src/pages/AddBookPage.tsx`
- `src/pages/EditBookPage.tsx`
- `src/pages/BookDetailPage.tsx`
- `src/components/BookCard.tsx`
- `src/components/BookForm.tsx`

### Step 1: Delete legacy files

```bash
git rm src/pages/BooksPage.tsx \
       src/pages/AddBookPage.tsx \
       src/pages/EditBookPage.tsx \
       src/pages/BookDetailPage.tsx \
       src/components/BookCard.tsx \
       src/components/BookForm.tsx
```

### Step 2: Check for any remaining references

```bash
grep -r "BookCard\|BookForm\|BooksPage\|AddBookPage\|EditBookPage\|BookDetailPage\|from '../types'.*Book[^M]" src/ --include="*.ts" --include="*.tsx"
```

Fix any remaining references before continuing.

### Step 3: Run all tests

```bash
npm test -- --watchAll=false
```

Expected: all tests pass

### Step 4: Build production bundle

```bash
npm run build
```

Expected: no TypeScript errors, build succeeds

### Step 5: Run database Phase B (destructive — irreversible)

Only after the production build succeeds, go to Supabase SQL Editor and run:

```sql
ALTER TABLE recommendations ALTER COLUMN media_item_id SET NOT NULL;
ALTER TABLE recommendations DROP COLUMN book_id;
DROP TABLE books;
```

### Step 6: Final commit

```bash
git add -A
git commit -m "feat: remove legacy book-only pages and components"
```

---

## Summary of New Files

| File | Purpose |
|---|---|
| `database_migration_media_items.sql` | DB migration SQL |
| `src/types/index.ts` | Updated types (replaces Book with MediaItem) |
| `src/__tests__/types.test.ts` | Type guard tests |
| `src/services/tmdbApi.ts` | TMDB film/TV search |
| `src/__tests__/tmdbApi.test.ts` | TMDB converter tests |
| `src/services/spotifyApi.ts` | Spotify music search + playlist |
| `src/__tests__/spotifyApi.test.ts` | Spotify converter tests |
| `src/services/itunesApi.ts` | iTunes podcast search |
| `src/__tests__/itunesApi.test.ts` | iTunes converter tests |
| `src/components/MediaCard.tsx` | Replaces BookCard |
| `src/components/MediaForm.tsx` | Replaces BookForm |
| `src/pages/AddMediaPage.tsx` | Replaces AddBookPage |
| `src/pages/EditMediaPage.tsx` | Replaces EditBookPage |
| `src/pages/MediaPage.tsx` | Replaces BooksPage |
| `src/pages/MediaDetailPage.tsx` | Replaces BookDetailPage |

## New Environment Variables

Add to `.env` (and `.env.example`):
```
REACT_APP_TMDB_API_KEY=        # https://www.themoviedb.org/settings/api
REACT_APP_SPOTIFY_CLIENT_ID=   # https://developer.spotify.com/dashboard
REACT_APP_SPOTIFY_CLIENT_SECRET=
```
