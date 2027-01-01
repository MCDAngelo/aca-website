import { searchMusic } from '../services/itunesApi';

// Apple's album search leaves out explicit albums; its song search doesn't.
const album = (collectionId: number, collectionName: string, more = {}) => ({
  collectionId,
  collectionName,
  artistName: 'Charli xcx',
  releaseDate: '2024-06-07T07:00:00Z',
  collectionExplicitness: 'notExplicit',
  ...more,
});
const songOn = (collectionId: number, collectionName: string) => ({
  trackId: collectionId * 10,
  trackName: '360',
  artistName: 'Charli xcx',
  collectionId,
  collectionName,
});

let albumResults: object[];
let songResults: object[];
let lookup: jest.Mock;
const originalFetch = global.fetch;

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  lookup = jest.fn();
  global.fetch = jest.fn(async (url: string) => {
    const { pathname, searchParams } = new URL(url);
    const results =
      pathname === '/lookup'
        ? await lookup(searchParams.get('id'))
        : searchParams.get('entity') === 'album'
        ? albumResults
        : songResults;
    return { ok: true, json: async () => ({ results }) };
  }) as unknown as typeof fetch;
});

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

const names = async (query: string) =>
  (await searchMusic(query)).albums.map((a) => a.collectionName);

it('finds an explicit album through its songs and puts the best match first', async () => {
  const title = 'Brat and it’s completely different but also still brat';
  albumResults = [album(1, 'Wuthering Heights')];
  songResults = [songOn(2, title), songOn(2, title), songOn(1, 'Wuthering Heights')];
  lookup.mockResolvedValue([album(2, title, { collectionExplicitness: 'explicit' })]);

  expect(await names("Brat and it's completely different charli")).toEqual([
    title,
    'Wuthering Heights',
  ]);
  expect(lookup.mock.calls).toEqual([['2']]); // once, and only for the missing album
});

it('puts full albums before singles and the original before the censored version', async () => {
  albumResults = [
    album(1, 'BRAT - Single'),
    album(2, 'BRAT', { collectionExplicitness: 'cleaned', artworkUrl100: 'cleaned' }),
  ];
  songResults = [songOn(3, 'BRAT')];
  lookup.mockResolvedValue([
    album(3, 'BRAT', { collectionExplicitness: 'explicit', artworkUrl100: 'explicit' }),
  ]);

  const { albums } = await searchMusic('brat');
  expect(albums.map((a) => a.collectionName)).toEqual(['BRAT', 'BRAT - Single']);
  expect(albums[0].artworkUrl100).toBe('explicit');
});

it('keeps albums that share a title but not a year', async () => {
  albumResults = [
    album(1, 'Weezer', { releaseDate: '1994-05-10T07:00:00Z' }),
    album(2, 'Weezer', { releaseDate: '2001-05-15T07:00:00Z' }),
  ];
  songResults = [];
  expect(await names('weezer')).toEqual(['Weezer', 'Weezer']);
  expect(lookup).not.toHaveBeenCalled();
});

it('still returns the other results when the lookup fails', async () => {
  albumResults = [album(1, 'Wuthering Heights')];
  songResults = [songOn(2, 'BRAT')];
  lookup.mockRejectedValue(new Error('rate limited'));

  const { albums, songs } = await searchMusic('brat');
  expect(albums).toHaveLength(1);
  expect(songs).toHaveLength(1);
});
