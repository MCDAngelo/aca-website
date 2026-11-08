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
