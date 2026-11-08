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
