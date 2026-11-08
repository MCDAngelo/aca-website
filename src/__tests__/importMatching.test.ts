import {
  isConfidentMatch,
  findBestMatch,
  lookupNewItems,
} from '../utils/importMatching';
import { runSearch } from '../services/mediaSearch';
import { PlannedNewItem } from '../utils/recommendationImport';

jest.mock('../services/mediaSearch', () => ({ runSearch: jest.fn() }));

const mockSearch = runSearch as jest.Mock;

beforeEach(() => {
  mockSearch.mockReset();
});

describe('isConfidentMatch', () => {
  it('ignores case and punctuation in titles', () => {
    expect(isConfidentMatch({ title: 'Piranesi!' }, { title: 'piranesi' })).toBe(true);
  });
  it('accepts a contained creator', () => {
    expect(
      isConfidentMatch(
        { title: 'Piranesi', creator: 'Clarke' },
        { title: 'Piranesi', creator: 'Susanna Clarke' }
      )
    ).toBe(true);
  });
  it('rejects a creator mismatch', () => {
    expect(
      isConfidentMatch(
        { title: 'Piranesi', creator: 'Smith' },
        { title: 'Piranesi', creator: 'Susanna Clarke' }
      )
    ).toBe(false);
  });
  it('rejects a missing candidate creator when the row has one', () => {
    expect(
      isConfidentMatch({ title: 'Piranesi', creator: 'Clarke' }, { title: 'Piranesi' })
    ).toBe(false);
  });
  it('matches on title alone when the row has no creator', () => {
    expect(
      isConfidentMatch({ title: 'Piranesi' }, { title: 'Piranesi', creator: 'Anyone' })
    ).toBe(true);
  });
});

describe('findBestMatch', () => {
  it('skips a non-confident first candidate', async () => {
    mockSearch.mockResolvedValue([
      { title: 'Other Book', creator: 'X' },
      { title: 'Piranesi', creator: 'Susanna Clarke' },
    ]);
    const result = await findBestMatch('book', 'Piranesi', 'Clarke');
    expect(result).toEqual({ title: 'Piranesi', creator: 'Susanna Clarke' });
    expect(mockSearch).toHaveBeenCalledWith('book', 'Piranesi Clarke');
  });
  it('returns null for generic without searching', async () => {
    expect(await findBestMatch('generic', 'Soup')).toBeNull();
    expect(mockSearch).not.toHaveBeenCalled();
  });
  it('returns null when the search rejects', async () => {
    mockSearch.mockRejectedValue(new Error('rate limited'));
    expect(await findBestMatch('music', 'Song', 'Artist')).toBeNull();
  });
});

describe('lookupNewItems', () => {
  const items: PlannedNewItem[] = [
    { key: 'a', media_type: 'book', title: 'A' },
    { key: 'b', media_type: 'music', title: 'B' },
    { key: 'c', media_type: 'podcast', title: 'C' },
  ];

  it('sleeps between lookups and reports progress', async () => {
    mockSearch.mockImplementation(async (_t: string, term: string) => [{ title: term }]);
    const sleep = jest.fn().mockResolvedValue(undefined);
    const onProgress = jest.fn();
    const result = await lookupNewItems(items, onProgress, sleep);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([300, 6000]);
    expect(onProgress.mock.calls).toEqual([[1, 3], [2, 3], [3, 3]]);
    expect(Object.keys(result)).toEqual(['a', 'b', 'c']);
  });

  it('keeps going when one lookup rejects', async () => {
    mockSearch
      .mockResolvedValueOnce([{ title: 'A' }])
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce([{ title: 'C' }]);
    const result = await lookupNewItems(items, jest.fn(), jest.fn().mockResolvedValue(undefined));
    expect(result.a).toEqual({ title: 'A' });
    expect(result.b).toBeNull();
    expect(result.c).toEqual({ title: 'C' });
  });
});
