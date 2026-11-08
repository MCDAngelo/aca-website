import { MediaItem } from '../types';
import { logger } from '../utils/logger';

const SEARCH_URL = 'https://itunes.apple.com/search';

export interface ItunesSong {
  trackId: number;
  trackName: string;
  artistName: string;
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
}

// iTunes returns 100x100 artwork URLs; the same URL serves larger sizes.
export const upscaleArtwork = (url: string | undefined): string | undefined =>
  url ? url.replace('100x100', '600x600') : undefined;

const yearFrom = (date: string | undefined): number | undefined =>
  date ? parseInt(date.substring(0, 4), 10) : undefined;

const searchItunes = async <T>(params: Record<string, string>): Promise<T[]> => {
  const response = await fetch(`${SEARCH_URL}?${new URLSearchParams(params).toString()}`);
  if (!response.ok) throw new Error(`iTunes error: ${response.status}`);
  const data = await response.json();
  return data.results || [];
};

export const searchMusic = async (
  query: string
): Promise<{ songs: ItunesSong[]; albums: ItunesAlbum[] }> => {
  try {
    const [songs, albums] = await Promise.all([
      searchItunes<ItunesSong>({ term: query, media: 'music', entity: 'song', limit: '5' }),
      searchItunes<ItunesAlbum>({ term: query, media: 'music', entity: 'album', limit: '5' }),
    ]);
    return { songs, albums };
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
