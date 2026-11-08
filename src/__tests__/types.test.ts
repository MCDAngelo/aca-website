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
  expect(isMusicMetadata({ apple_id: '123', music_kind: 'song' })).toBe(true);
});

test('isMusicMetadata returns false for podcast metadata', () => {
  expect(isMusicMetadata({ itunes_id: '123', feed_url: 'http://feed.xml' })).toBe(false);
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
