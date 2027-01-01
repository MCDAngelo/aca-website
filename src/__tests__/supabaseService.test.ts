import { supabase } from '../supabase';
import {
  DuplicateRecommendationError,
  NothingChangedError,
  createRecommendation,
  createRecommendations,
  deleteMediaItem,
  getNotDuplicates,
  getRecommendationsByMediaItem,
  hidePick,
  markNotDuplicates,
  mergeMediaItems,
  releaseMyPicks,
  releasePick,
  releaseYear,
  unreleaseYear,
  updateRecommendation,
} from '../services/supabaseService';

jest.mock('../supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));

const mockQuery = (result: unknown) => {
  const q: any = {};
  ['select', 'eq', 'order', 'insert', 'update', 'delete', 'single', 'is'].forEach((m) => {
    q[m] = jest.fn(() => q);
  });
  q.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  (supabase.from as jest.Mock).mockReturnValue(q);
  return q;
};

describe('recommendation service functions', () => {
  it('getRecommendationsByMediaItem filters by item and sorts newest year first', async () => {
    const q = mockQuery({
      data: [
        { id: 'r1', year: { academic_year: '2024' } },
        { id: 'r2', year: { academic_year: '2026' } },
        { id: 'r3', year: null },
      ],
      error: null,
    });
    const result = await getRecommendationsByMediaItem('m1');
    expect(result.map((r) => r.id)).toEqual(['r2', 'r1', 'r3']);
    expect(q.eq).toHaveBeenCalledWith('media_item_id', 'm1');
  });

  it('createRecommendation maps unique violations to DuplicateRecommendationError', async () => {
    mockQuery({ data: null, error: { code: '23505', message: 'dup' } });
    await expect(createRecommendation({})).rejects.toBeInstanceOf(DuplicateRecommendationError);
  });

  it('createRecommendation rethrows other errors', async () => {
    mockQuery({ data: null, error: { code: '42501', message: 'denied' } });
    const err = await createRecommendation({}).catch((e) => e);
    expect(err).toBeDefined();
    expect(err).not.toBeInstanceOf(DuplicateRecommendationError);
    expect(err.code).toBe('42501');
  });

  it('updateRecommendation maps unique violations', async () => {
    mockQuery({ data: null, error: { code: '23505', message: 'dup' } });
    await expect(updateRecommendation('r1', {})).rejects.toBeInstanceOf(
      DuplicateRecommendationError
    );
  });

  it('createRecommendations inserts all rows in one call', async () => {
    const rows = [{ media_item_id: 'a' }, { media_item_id: 'b' }];
    const q = mockQuery({ data: rows, error: null });
    await createRecommendations(rows);
    expect(q.insert).toHaveBeenCalledTimes(1);
    expect(q.insert).toHaveBeenCalledWith(rows);
  });
});

describe('deleteMediaItem', () => {
  it('deletes the item by id', async () => {
    const q = mockQuery({ data: [{ id: 'i1' }], error: null });
    await deleteMediaItem('i1');
    expect(supabase.from).toHaveBeenCalledWith('media_items');
    expect(q.delete).toHaveBeenCalled();
    expect(q.eq).toHaveBeenCalledWith('id', 'i1');
  });

  it('throws when no row was deleted (e.g. blocked by permissions)', async () => {
    mockQuery({ data: [], error: null });
    await expect(deleteMediaItem('i1')).rejects.toThrow(/not deleted/i);
  });
});

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describe('releasing picks and years', () => {
  it('releasePick stamps released_at on the pick', async () => {
    const q = mockQuery({ data: [{ id: 'r1' }], error: null });
    await releasePick('r1');
    expect(supabase.from).toHaveBeenCalledWith('recommendations');
    expect(q.update).toHaveBeenCalledWith({
      released_at: expect.stringMatching(ISO_TIMESTAMP),
    });
    expect(q.eq).toHaveBeenCalledWith('id', 'r1');
    expect(q.is).toHaveBeenCalledWith('released_at', null);
  });

  it('hidePick clears released_at', async () => {
    const q = mockQuery({ data: [{ id: 'r1' }], error: null });
    await hidePick('r1');
    expect(supabase.from).toHaveBeenCalledWith('recommendations');
    expect(q.update).toHaveBeenCalledWith({ released_at: null });
    expect(q.eq).toHaveBeenCalledWith('id', 'r1');
    expect(q.is).not.toHaveBeenCalled();
  });

  it("releaseMyPicks releases only the member's hidden picks of that year", async () => {
    const q = mockQuery({ data: [{ id: 'r1' }, { id: 'r2' }], error: null });
    await releaseMyPicks('y1', 'm1');
    expect(supabase.from).toHaveBeenCalledWith('recommendations');
    expect(q.update).toHaveBeenCalledWith({
      released_at: expect.stringMatching(ISO_TIMESTAMP),
    });
    expect(q.eq).toHaveBeenCalledWith('year_id', 'y1');
    expect(q.eq).toHaveBeenCalledWith('family_member_id', 'm1');
    expect(q.is).toHaveBeenCalledWith('released_at', null);
  });

  it('releaseYear stamps released_at on the year', async () => {
    const q = mockQuery({ data: [{ id: 'y1' }], error: null });
    await releaseYear('y1');
    expect(supabase.from).toHaveBeenCalledWith('years');
    expect(q.update).toHaveBeenCalledWith({
      released_at: expect.stringMatching(ISO_TIMESTAMP),
    });
    expect(q.eq).toHaveBeenCalledWith('id', 'y1');
    expect(q.is).toHaveBeenCalledWith('released_at', null);
  });

  it('unreleaseYear clears released_at on the year', async () => {
    const q = mockQuery({ data: [{ id: 'y1' }], error: null });
    await unreleaseYear('y1');
    expect(supabase.from).toHaveBeenCalledWith('years');
    expect(q.update).toHaveBeenCalledWith({ released_at: null });
    expect(q.eq).toHaveBeenCalledWith('id', 'y1');
    expect(q.is).not.toHaveBeenCalled();
  });

  const calls: [string, () => Promise<void>][] = [
    ['releasePick', () => releasePick('r1')],
    ['hidePick', () => hidePick('r1')],
    ['releaseMyPicks', () => releaseMyPicks('y1', 'm1')],
    ['releaseYear', () => releaseYear('y1')],
    ['unreleaseYear', () => unreleaseYear('y1')],
  ];

  it('reports an unchanged row as a NothingChangedError', async () => {
    mockQuery({ data: [], error: null });
    await expect(releasePick('r1')).rejects.toBeInstanceOf(NothingChangedError);
  });

  it.each(calls)('%s throws when no row changed', async (_name, call) => {
    mockQuery({ data: [], error: null });
    await expect(call()).rejects.toThrow(
      'Nothing was changed. You may not have permission, or it was already done.'
    );
  });

  it.each(calls)('%s rethrows database errors', async (_name, call) => {
    const error = { code: '42501', message: 'denied' };
    mockQuery({ data: null, error });
    await expect(call()).rejects.toBe(error);
  });
});

describe('duplicate titles', () => {
  it('mergeMediaItems calls the merge function', async () => {
    (supabase.rpc as jest.Mock).mockResolvedValue({ data: null, error: null });
    await mergeMediaItems('a', 'b');
    expect(supabase.rpc).toHaveBeenCalledWith('merge_media_items', {
      p_keep_id: 'a',
      p_drop_id: 'b',
    });
  });

  it('mergeMediaItems rethrows errors', async () => {
    const error = { message: 'These titles cannot be merged' };
    (supabase.rpc as jest.Mock).mockResolvedValue({ data: null, error });
    await expect(mergeMediaItems('a', 'b')).rejects.toBe(error);
  });

  it('getNotDuplicates returns the marked pairs', async () => {
    const pairs = [{ item_a: 'a', item_b: 'b' }];
    mockQuery({ data: pairs, error: null });
    await expect(getNotDuplicates()).resolves.toEqual(pairs);
    expect(supabase.from).toHaveBeenCalledWith('media_item_not_duplicates');
  });

  it('markNotDuplicates stores the smaller id first', async () => {
    const q = mockQuery({ data: null, error: null });
    await markNotDuplicates('b', 'a');
    expect(supabase.from).toHaveBeenCalledWith('media_item_not_duplicates');
    expect(q.insert).toHaveBeenCalledWith({ item_a: 'a', item_b: 'b' });
  });

  it('markNotDuplicates accepts a pair that is already marked', async () => {
    mockQuery({ data: null, error: { code: '23505', message: 'dup' } });
    await expect(markNotDuplicates('a', 'b')).resolves.toBeUndefined();
  });

  it('markNotDuplicates rethrows other errors', async () => {
    const error = { code: '42501', message: 'denied' };
    mockQuery({ data: null, error });
    await expect(markNotDuplicates('a', 'b')).rejects.toBe(error);
  });
});
