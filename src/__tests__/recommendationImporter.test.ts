import { runImport, formatImportSummary } from '../services/recommendationImporter';
import {
  createMediaItem,
  createRecommendations,
  createRecommendation,
  DuplicateRecommendationError,
} from '../services/supabaseService';
import { CheckedImportRow, ImportCheckResult } from '../utils/recommendationImport';

jest.mock('../services/supabaseService', () => {
  class DuplicateRecommendationError extends Error {}
  return {
    DuplicateRecommendationError,
    createMediaItem: jest.fn(),
    createRecommendations: jest.fn(),
    createRecommendation: jest.fn(),
  };
});

const mockCreateItem = createMediaItem as jest.Mock;
const mockBatch = createRecommendations as jest.Mock;
const mockSingle = createRecommendation as jest.Mock;

const member = (id: string) => ({ id, name: id } as any);
const year = (id: string) => ({ id, academic_year: id } as any);

function row(n: number, extra: Partial<CheckedImportRow> = {}): CheckedImportRow {
  return {
    rowNumber: n,
    status: 'new_item',
    title: 'T',
    member: member('m' + n),
    year: year('y1'),
    mediaType: 'book',
    newItemKey: 'k1',
    isMainPick: false,
    ...extra,
  };
}

const planned = { key: 'k1', media_type: 'book' as const, title: 'Dune', creator: 'Herbert', external_url: 'http://csv' };

beforeEach(() => {
  jest.resetAllMocks();
  mockCreateItem.mockImplementation(async (i) => ({ id: 'item-' + i.title, ...i }));
  mockBatch.mockImplementation(async (rows) => rows);
});

describe('runImport', () => {
  it('creates each new item once even when two rows need it', async () => {
    const check: ImportCheckResult = { rows: [row(1), row(2)], newItems: [planned] };
    const s = await runImport(check, {}, {});
    expect(mockCreateItem).toHaveBeenCalledTimes(1);
    expect(s.imported).toBe(2);
    const rows = mockBatch.mock.calls[0][0];
    expect(rows.every((r: any) => r.media_item_id === 'item-Dune')).toBe(true);
  });

  it('uses matched details when ticked and a bare item when unticked', async () => {
    const match = { id: 'x', media_type: 'film_tv' as const, title: 'Dune (Matched)', creator: 'Herbert', cover_image: 'c.jpg' };
    const check: ImportCheckResult = { rows: [row(1)], newItems: [planned] };
    await runImport(check, { k1: match }, { k1: true });
    const used = mockCreateItem.mock.calls[0][0];
    expect(used.id).toBeUndefined();
    expect(used.media_type).toBe('book');
    expect(used.title).toBe('Dune (Matched)');
    expect(used.cover_image).toBe('c.jpg');
    expect(used.external_url).toBe('http://csv');

    mockCreateItem.mockClear();
    await runImport(check, { k1: match }, { k1: false });
    expect(mockCreateItem).toHaveBeenCalledWith({
      media_type: 'book',
      title: 'Dune',
      creator: 'Herbert',
      external_url: 'http://csv',
      metadata: {},
    });
  });

  it('bare generic items carry the kind', async () => {
    const p = { key: 'k1', media_type: 'generic' as const, title: 'Soup', kind: 'Recipe' };
    await runImport({ rows: [row(1, { mediaType: 'generic' })], newItems: [p] }, {}, {});
    expect(mockCreateItem.mock.calls[0][0].metadata).toEqual({ kind: 'Recipe' });
  });

  it('inserts recommendations in one batch', async () => {
    const check: ImportCheckResult = {
      rows: [
        row(1, { isMainPick: true, notes: 'great' }),
        row(2, { status: 'ready', newItemKey: undefined, existingItem: { id: 'e1' } as any }),
      ],
      newItems: [planned],
    };
    await runImport(check, {}, {});
    expect(mockBatch).toHaveBeenCalledTimes(1);
    expect(mockBatch).toHaveBeenCalledWith([
      { family_member_id: 'm1', media_item_id: 'item-Dune', year_id: 'y1', is_main_pick: true, notes: 'great' },
      { family_member_id: 'm2', media_item_id: 'e1', year_id: 'y1', is_main_pick: false, notes: undefined },
    ]);
  });

  it('falls back to row-by-row when the batch fails', async () => {
    mockBatch.mockRejectedValue(new Error('23505'));
    mockSingle
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new DuplicateRecommendationError('dup'))
      .mockRejectedValueOnce(new Error('boom'));
    const check: ImportCheckResult = {
      rows: [
        row(1),
        row(2),
        row(3),
        { rowNumber: 4, status: 'already_recommended', isMainPick: false },
        { rowNumber: 5, status: 'error', error: 'Unknown year', isMainPick: false },
      ],
      newItems: [planned],
    };
    const s = await runImport(check, {}, {});
    expect(mockSingle).toHaveBeenCalledTimes(3);
    expect(s.imported).toBe(1);
    expect(s.skipped).toBe(2);
    expect(s.errors).toEqual([
      { rowNumber: 5, message: 'Unknown year' },
      { rowNumber: 3, message: 'boom' },
    ]);
  });

  it('marks rows of a failed item as errors without stopping others', async () => {
    mockCreateItem.mockRejectedValueOnce(new Error('nope'));
    const p2 = { key: 'k2', media_type: 'book' as const, title: 'Emma' };
    const check: ImportCheckResult = {
      rows: [row(1), row(2, { newItemKey: 'k2' })],
      newItems: [planned, p2],
    };
    const s = await runImport(check, {}, {});
    expect(s.imported).toBe(1);
    expect(s.errors).toEqual([{ rowNumber: 1, message: 'nope' }]);
  });
});

describe('runImport with plain-object Supabase errors', () => {
  it('keeps the message when item creation rejects with a plain object', async () => {
    mockCreateItem.mockRejectedValueOnce({ message: 'RLS denied', code: '42501' });
    const s = await runImport({ rows: [row(1)], newItems: [planned] }, {}, {});
    expect(s.errors).toEqual([{ rowNumber: 1, message: 'RLS denied' }]);
  });

  it('keeps the message when a row-by-row insert rejects with a plain object', async () => {
    mockBatch.mockRejectedValue(new Error('batch'));
    mockSingle.mockRejectedValueOnce({ message: 'FK violation', code: '23503' });
    const s = await runImport({ rows: [row(1)], newItems: [planned] }, {}, {});
    expect(s.errors).toEqual([{ rowNumber: 1, message: 'FK violation' }]);
  });
});

describe('formatImportSummary', () => {
  it('formats the summary', () => {
    const e = { rowNumber: 1, message: 'a' };
    expect(formatImportSummary({ imported: 42, skipped: 3, errors: [e, e] })).toBe(
      'Imported 42, skipped 3 (already recommended), 2 errors'
    );
  });
});
