# Multi-Media Recommendations Design

**Date**: 2026-02-21
**Status**: Approved

## Overview

Extend the ACA website beyond books to support five media categories: Books, Films/TV, Music, Podcasts, and Generic (catch-all). The "Generic" category handles one-off special recommendations like recipes, with a free-form title, description, image, and optional URL.

## Data Model

Replace the `books` table with a single `media_items` table. The `recommendations.book_id` FK becomes `recommendations.media_item_id`.

### `media_items` table

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `media_type` | enum | `book \| film_tv \| music \| podcast \| generic` |
| `title` | text NOT NULL | |
| `creator` | text | author / director / artist / podcast host |
| `cover_image` | text | URL (from API or Supabase Storage upload) |
| `description` | text | |
| `release_year` | integer | |
| `external_url` | text | Spotify playlist URL, recipe link, etc. |
| `external_id` | text | Google Books ID / TMDB ID / Spotify ID / iTunes ID |
| `metadata` | JSONB | type-specific extras (see below) |
| `created_at` | timestamptz DEFAULT now() | |

### `metadata` JSONB shape per type

- `book` → `{ isbn, page_count, categories }`
- `film_tv` → `{ tmdb_id, tmdb_type: "movie" | "tv", runtime, genres }`
- `music` → `{ spotify_id, spotify_type: "track" | "album" | "playlist", artists }`
- `podcast` → `{ itunes_id, feed_url }`
- `generic` → `{}`

### `recommendations` table change

`book_id UUID REFERENCES books(id)` → `media_item_id UUID REFERENCES media_items(id)`

### Migration

1. Create `media_items` table with enum and all columns
2. Insert existing `books` rows into `media_items` with `media_type = 'book'`, mapping `author` → `creator`, `google_books_id` → `external_id`, book-specific fields into `metadata` JSONB
3. Add `media_item_id` column to `recommendations`, populate from `book_id` via join
4. Drop `book_id` from `recommendations`
5. Drop `books` table
6. Update RLS policies on `media_items` (mirror existing `books` policies)

## API Integrations

Each type gets a dedicated service file under `src/services/`, following the pattern of the existing `googleBooksApi.ts`.

| Category | API | Auth | New env var |
|---|---|---|---|
| Books | Google Books (existing) | API key | — |
| Films/TV | TMDB `/search/multi` | API key | `REACT_APP_TMDB_API_KEY` |
| Music (tracks/albums) | Spotify Search API | Client credentials | `REACT_APP_SPOTIFY_CLIENT_ID`, `REACT_APP_SPOTIFY_CLIENT_SECRET` |
| Music (playlists) | Paste Spotify URL → Spotify API | Same credentials | — |
| Podcasts | iTunes Search API | None | — |
| Generic | Manual entry | — | — |

**Spotify**: Uses the Client Credentials OAuth flow (no user login). The token is fetched once, cached in memory, and refreshed on expiry. Storing the client secret in `.env` is acceptable for this private family app.

**Playlists**: User pastes a Spotify URL. The app extracts the playlist ID and calls the Spotify API to fetch name, description, and cover image.

## UI/UX

### Navigation

"Books" nav link → "Collection". A single page with category filter tabs: `All | Books | Films & TV | Music | Podcasts | Special`.

### Routes

| Old | New |
|---|---|
| `/books` | `/collection` (redirect from `/books`) |
| `/books/new` | `/media/new` |
| `/books/:id` | `/media/:id` |
| `/books/:id/edit` | `/media/:id/edit` |

### Add/Edit Flow

1. User clicks "Add" → shown a category picker
2. After picking category, shown a search bar (or manual form for Generic)
3. Selecting a search result pre-fills the form fields
4. User reviews, optionally edits, and submits

### Form Fields by Type

- **Books**: title, author, year, cover, description (unchanged from today)
- **Films/TV**: title, director/creator, year, cover (TMDB), description, type badge (Movie vs TV Show)
- **Music (track/album)**: title, artist, year, cover (Spotify)
- **Music (playlist)**: Spotify URL → auto-fetches name, cover, description
- **Podcasts**: title, host/network, cover (iTunes), description
- **Generic**: title, creator (optional), description, image upload or URL, external link

### Components to Rename/Replace

| Old | New |
|---|---|
| `BooksPage` | `MediaPage` (with category tabs) |
| `AddBookPage` | `AddMediaPage` |
| `EditBookPage` | `EditMediaPage` |
| `BookDetailPage` | `MediaDetailPage` |
| `BookCard` | `MediaCard` (with media type badge) |
| `BookForm` | `MediaForm` (category-aware, renders appropriate fields) |

### Year Detail Page

Recommendations within a year are grouped by media type — all films together, all books together, etc.

## TypeScript Types

```typescript
export type MediaType = 'book' | 'film_tv' | 'music' | 'podcast' | 'generic';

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
  metadata?: BookMetadata | FilmMetadata | MusicMetadata | PodcastMetadata | Record<string, never>;
  created_at: string;
}

// Discriminated union helpers
export interface BookMetadata { isbn?: string; page_count?: number; categories?: string[]; }
export interface FilmMetadata { tmdb_id?: string; tmdb_type?: 'movie' | 'tv'; runtime?: number; genres?: string[]; }
export interface MusicMetadata { spotify_id?: string; spotify_type?: 'track' | 'album' | 'playlist'; artists?: string[]; }
export interface PodcastMetadata { itunes_id?: string; feed_url?: string; }
```

`Recommendation.book_id` → `Recommendation.media_item_id`, `book?: Book` → `media_item?: MediaItem`.
