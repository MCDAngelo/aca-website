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
  apple_id?: string;
  music_kind?: 'song' | 'album';
  album?: string; // album name, for songs
}

export interface PodcastMetadata {
  itunes_id?: string;
  feed_url?: string;
}

export interface OtherMetadata {
  kind?: string;
}

export type ItemMetadata =
  | BookMetadata
  | FilmMetadata
  | MusicMetadata
  | PodcastMetadata
  | OtherMetadata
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
  added_by?: string | null; // family member id
  hidden_until_year_id?: string | null; // null: visible to the whole family
  created_at: string;
}

// Type guards
export const isBookMetadata = (m: ItemMetadata | undefined): m is BookMetadata =>
  !!m && ('isbn' in m || 'page_count' in m || 'categories' in m);

export const isFilmMetadata = (m: ItemMetadata | undefined): m is FilmMetadata =>
  !!m && ('tmdb_id' in m || 'tmdb_type' in m);

export const isMusicMetadata = (m: ItemMetadata | undefined): m is MusicMetadata =>
  !!m && ('apple_id' in m || 'music_kind' in m);

export const isPodcastMetadata = (m: ItemMetadata | undefined): m is PodcastMetadata =>
  !!m && ('itunes_id' in m || 'feed_url' in m);

export const isOtherMetadata = (m: ItemMetadata | undefined): m is OtherMetadata =>
  !!m && 'kind' in m;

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
  released_at?: string | null; // set: every pick of the year is visible
  created_at: string;
}

export interface Recommendation {
  id: string;
  media_item_id: string;
  family_member_id: string;
  year_id: string;
  is_main_pick: boolean;
  notes?: string;
  rating?: number;
  released_at?: string | null; // set: visible before its year is released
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
