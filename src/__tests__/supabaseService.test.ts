import { supabase } from '../supabase';
import {
  DuplicateRecommendationError,
  createRecommendation,
  createRecommendations,
  deleteMediaItem,
  getRecommendationsByMediaItem,
  updateRecommendation,
} from '../services/supabaseService';

jest.mock('../supabase', () => ({ supabase: { from: jest.fn() } }));

const mockQuery = (result: unknown) => {
  const q: any = {};
  ['select', 'eq', 'order', 'insert', 'update', 'delete', 'single'].forEach((m) => {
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
