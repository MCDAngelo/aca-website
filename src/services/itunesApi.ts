import { MediaItem } from '../types';
import { logger } from '../utils/logger';

const SEARCH_URL = 'https://itunes.apple.com/search';
const LOOKUP_URL = 'https://itunes.apple.com/lookup';
const MAX_ALBUM_LOOKUPS = 10;

export interface ItunesSong {
  trackId: number;
  trackName: string;
  artistName: string;
  collectionId?: number;
  collectionName?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  trackViewUrl?: string;
}

export interface ItunesAlbum {
  collectionId: number;
  collectionName: string;
  artistName: string;
  artworkUrl100?: string;
  releaseDate?: string;
  collectionViewUrl?: string;
  collectionExplicitness?: 'explicit' | 'cleaned' | 'notExplicit';
}

// iTunes returns 100x100 artwork URLs; the same URL serves larger sizes.
export const upscaleArtwork = (url: string | undefined): string | undefined =>
  url ? url.replace('100x100', '600x600') : undefined;

const yearFrom = (date: string | undefined): number | undefined =>
  date ? parseInt(date.substring(0, 4), 10) : undefined;

const fetchItunes = async <T>(url: string, params: Record<string, string>): Promise<T[]> => {
  const response = await fetch(`${url}?${new URLSearchParams(params).toString()}`);
  if (!response.ok) throw new Error(`iTunes error: ${response.status}`);
  const data = await response.json();
  return data.results || [];
};

const searchItunes = <T>(params: Record<string, string>): Promise<T[]> =>
  fetchItunes<T>(SEARCH_URL, params);

// Built with RegExp() because the TypeScript target rejects a literal with the u flag
const WORD_BREAK = new RegExp('[^\\p{L}\\p{N}]+', 'u');

const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(WORD_BREAK)
    .filter(Boolean);

// How many of the searched words the album's title and artist contain. The
// start of a word counts, because people search while still typing.
const countMatches = (
  query: string,
  album: { collectionName?: string; artistName: string }
): number => {
  const albumWords = wordsOf(`${album.collectionName ?? ''} ${album.artistName}`);
  return wordsOf(query).filter((q) => albumWords.some((w) => w.startsWith(q))).length;
};

// Apple's album search leaves out explicit albums, but its song search doesn't.
// This fetches the albums that only turned up through their songs.
const findAlbumsFromSongs = async (
  query: string,
  songs: ItunesSong[],
  found: ItunesAlbum[]
): Promise<ItunesAlbum[]> => {
  const known = new Set(found.map((a) => a.collectionId));
  const scores = new Map<number, number>();
  songs.forEach((song) => {
    if (!song.collectionId || known.has(song.collectionId)) return;
    const score = countMatches(query, song);
    scores.set(song.collectionId, Math.max(score, scores.get(song.collectionId) ?? 0));
  });
  const ids = Array.from(scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_ALBUM_LOOKUPS)
    .map(([id]) => id);
  if (ids.length === 0) return [];
  try {
    return await fetchItunes<ItunesAlbum>(LOOKUP_URL, { id: ids.join(','), entity: 'album' });
  } catch (error) {
    logger.error('iTunes album lookup error:', error);
    return [];
  }
};

// Best match first, then full albums before singles, then originals before
// censored versions. Repeats of the same album are dropped.
const rankAlbums = (query: string, albums: ItunesAlbum[]): ItunesAlbum[] => {
  const isSingle = (a: ItunesAlbum) => Number(a.collectionName.endsWith(' - Single'));
  const isCleaned = (a: ItunesAlbum) => Number(a.collectionExplicitness === 'cleaned');
  const seen = new Set<string>();
  return [...albums]
    .sort(
      (a, b) =>
        countMatches(query, b) - countMatches(query, a) ||
        isSingle(a) - isSingle(b) ||
        isCleaned(a) - isCleaned(b)
    )
    .filter((a) => {
      const key = [...wordsOf(a.collectionName), '|', a.artistName, yearFrom(a.releaseDate)].join(' ');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

export const searchMusic = async (
  query: string
): Promise<{ songs: ItunesSong[]; albums: ItunesAlbum[] }> => {
  try {
    const [songs, albums] = await Promise.all([
      searchItunes<ItunesSong>({ term: query, media: 'music', entity: 'song', limit: '50' }),
      searchItunes<ItunesAlbum>({ term: query, media: 'music', entity: 'album', limit: '10' }),
    ]);
    const fromSongs = await findAlbumsFromSongs(query, songs, albums);
    return { songs, albums: rankAlbums(query, [...albums, ...fromSongs]) };
  } catch (error) {
    logger.error('iTunes music search error:', error);
    return { songs: [], albums: [] };
  }
};

export const convertItunesSongToMediaItem = (song: ItunesSong): Partial<MediaItem> => ({
  media_type: 'music',
  title: song.trackName,
  creator: song.artistName,
  cover_image: upscaleArtwork(song.artworkUrl100),
  release_year: yearFrom(song.releaseDate),
  external_url: song.trackViewUrl,
  external_id: String(song.trackId),
  metadata: {
    apple_id: String(song.trackId),
    music_kind: 'song',
    album: song.collectionName,
  },
});

export const convertItunesAlbumToMediaItem = (album: ItunesAlbum): Partial<MediaItem> => ({
  media_type: 'music',
  title: album.collectionName,
  creator: album.artistName,
  cover_image: upscaleArtwork(album.artworkUrl100),
  release_year: yearFrom(album.releaseDate),
  external_url: album.collectionViewUrl,
  external_id: String(album.collectionId),
  metadata: {
    apple_id: String(album.collectionId),
    music_kind: 'album',
  },
});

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
    return await searchItunes<ItunesPodcast>({ term: query, media: 'podcast', limit: '5' });
  } catch (error) {
    logger.error('iTunes podcast search error:', error);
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
