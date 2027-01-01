import { runSearch } from '../services/mediaSearch';
import { searchMusic } from '../services/itunesApi';

jest.mock('../services/itunesApi', () => ({
  ...jest.requireActual('../services/itunesApi'),
  searchMusic: jest.fn(),
}));

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

it('lists every album found before any song', async () => {
  (searchMusic as jest.Mock).mockResolvedValue({
    songs: range(5).map((n) => ({ trackId: n, trackName: `Song ${n}`, artistName: 'A' })),
    albums: range(5).map((n) => ({
      collectionId: 100 + n,
      collectionName: `Album ${n}`,
      artistName: 'A',
    })),
  });

  const results = await runSearch('music', 'abbey road');

  expect(results.map((r) => r.title)).toEqual([
    'Album 1',
    'Album 2',
    'Album 3',
    'Album 4',
    'Album 5',
    'Song 1',
    'Song 2',
    'Song 3',
  ]);
});
