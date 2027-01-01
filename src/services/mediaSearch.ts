import { MediaItem, MediaType } from '../types';
import { searchBooks, convertGoogleBookToBook } from './googleBooksApi';
import { searchTmdb, convertTmdbToMediaItem } from './tmdbApi';
import {
  searchMusic,
  convertItunesSongToMediaItem,
  convertItunesAlbumToMediaItem,
  searchPodcasts,
  convertItunesPodcastToMediaItem,
} from './itunesApi';
import { SEARCH_CONFIG } from '../config/constants';

// Runs the search for the selected category and converts results to form values.
export const runSearch = async (
  mediaType: MediaType,
  term: string
): Promise<Partial<MediaItem>[]> => {
  switch (mediaType) {
    case 'book':
      return (await searchBooks(term))
        .slice(0, SEARCH_CONFIG.MAX_GOOGLE_BOOKS_RESULTS)
        .map(convertGoogleBookToBook);
    case 'film_tv':
      return (await searchTmdb(term)).slice(0, 5).map(convertTmdbToMediaItem);
    case 'music': {
      const { songs, albums } = await searchMusic(term);
      // Albums first: they are the usual pick. The importer takes the first match too.
      return [
        ...albums.slice(0, 5).map(convertItunesAlbumToMediaItem),
        ...songs.slice(0, 3).map(convertItunesSongToMediaItem),
      ];
    }
    case 'podcast':
      return (await searchPodcasts(term)).slice(0, 5).map(convertItunesPodcastToMediaItem);
    default:
      return [];
  }
};
