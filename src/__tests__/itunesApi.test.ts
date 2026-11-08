import {
  upscaleArtwork,
  convertItunesSongToMediaItem,
  convertItunesAlbumToMediaItem,
  convertItunesPodcastToMediaItem,
} from '../services/itunesApi';

test('upscaleArtwork swaps the 100x100 size for 600x600', () => {
  expect(
    upscaleArtwork('https://is1-ssl.mzstatic.com/image/thumb/a/b.jpg/100x100bb.jpg')
  ).toBe('https://is1-ssl.mzstatic.com/image/thumb/a/b.jpg/600x600bb.jpg');
});

test('upscaleArtwork returns undefined for missing artwork', () => {
  expect(upscaleArtwork(undefined)).toBeUndefined();
});

test('convertItunesSongToMediaItem maps song fields correctly', () => {
  const song = {
    trackId: 6781024437,
    trackName: 'Bohemian Rhapsody',
    artistName: 'Queen',
    collectionName: 'A Night At The Opera',
    artworkUrl100: 'https://img.example.com/cover.jpg/100x100bb.jpg',
    releaseDate: '1975-10-31T12:00:00Z',
    trackViewUrl: 'https://music.apple.com/us/album/bohemian-rhapsody/1?i=6781024437',
  };
  const item = convertItunesSongToMediaItem(song);
  expect(item.media_type).toBe('music');
  expect(item.title).toBe('Bohemian Rhapsody');
  expect(item.creator).toBe('Queen');
  expect(item.release_year).toBe(1975);
  expect(item.cover_image).toBe('https://img.example.com/cover.jpg/600x600bb.jpg');
  expect(item.external_url).toBe(song.trackViewUrl);
  expect(item.external_id).toBe('6781024437');
  expect(item.metadata).toEqual({
    apple_id: '6781024437',
    music_kind: 'song',
    album: 'A Night At The Opera',
  });
});

test('convertItunesAlbumToMediaItem maps album fields correctly', () => {
  const album = {
    collectionId: 1474815798,
    collectionName: 'Abbey Road',
    artistName: 'The Beatles',
    artworkUrl100: 'https://img.example.com/album.jpg/100x100bb.jpg',
    releaseDate: '1969-09-26T07:00:00Z',
    collectionViewUrl: 'https://music.apple.com/us/album/abbey-road/1474815798',
  };
  const item = convertItunesAlbumToMediaItem(album);
  expect(item.title).toBe('Abbey Road');
  expect(item.creator).toBe('The Beatles');
  expect(item.release_year).toBe(1969);
  expect(item.external_url).toBe(album.collectionViewUrl);
  expect(item.metadata).toEqual({ apple_id: '1474815798', music_kind: 'album' });
});

test('converters handle missing optional fields', () => {
  const item = convertItunesSongToMediaItem({
    trackId: 1,
    trackName: 'Minimal',
    artistName: 'Someone',
  });
  expect(item.release_year).toBeUndefined();
  expect(item.cover_image).toBeUndefined();
  expect(item.external_url).toBeUndefined();
});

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
  const item = convertItunesPodcastToMediaItem({
    trackId: 123,
    trackName: 'Minimal Podcast',
    artistName: 'Someone',
  });
  expect(item.cover_image).toBeUndefined();
  expect(item.external_url).toBeUndefined();
});
