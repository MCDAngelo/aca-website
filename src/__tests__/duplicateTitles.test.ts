import { findDuplicatePairs } from '../utils/duplicateTitles';
import { MediaItem, Recommendation, Year } from '../types';

const item = (id: string, over: Partial<MediaItem> = {}): MediaItem => ({
  id,
  media_type: 'book',
  title: 'The Overstory',
  creator: 'Richard Powers',
  created_at: '2026-01-01T00:00:00Z',
  ...over,
});

const year = (id: string, releasedAt: string | null = null): Year => ({
  id,
  academic_year: '2026',
  is_active: true,
  released_at: releasedAt,
  created_at: '2026-01-01T00:00:00Z',
});

const pick = (itemId: string, releasedAt: string | null = null): Recommendation => ({
  id: `r-${itemId}`,
  media_item_id: itemId,
  family_member_id: 'm1',
  year_id: 'y1',
  is_main_pick: false,
  released_at: releasedAt,
  created_at: '2026-03-01T00:00:00Z',
  year: year('y1'),
});

const ids = (
  items: MediaItem[],
  recs: Recommendation[] = [],
  years: Year[] = [],
  dismissed: { item_a: string; item_b: string }[] = []
) => findDuplicatePairs(items, recs, years, dismissed).map((p) => [p.older.id, p.newer.id]);

const DATE = '2026-12-01T00:00:00Z';

describe('findDuplicatePairs', () => {
  it('flags the same category and external id, even with different titles', () => {
    const items = [
      item('a', { title: 'One', external_id: 'x1' }),
      item('b', { title: 'Two', creator: 'Someone Else', external_id: 'x1' }),
    ];
    expect(ids(items)).toEqual([['a', 'b']]);
  });

  it('flags a matching external id when only one creator is blank', () => {
    const items = [item('a', { external_id: 'x1' }), item('b', { creator: '', external_id: 'x1' })];
    expect(ids(items)).toEqual([['a', 'b']]);
  });

  it('does not treat empty external ids as matching', () => {
    const items = [
      item('a', { title: 'One', external_id: '' }),
      item('b', { title: 'Two', external_id: '' }),
    ];
    expect(ids(items)).toEqual([]);
  });

  it('flags titles and creators that differ only in case and punctuation', () => {
    const items = [
      item('a', { title: 'The Overstory!' }),
      item('b', { title: 'the overstory', creator: 'richard powers.' }),
    ];
    expect(ids(items)).toEqual([['a', 'b']]);
  });

  it.each<[string, Partial<MediaItem>]>([
    ['creators', { creator: 'Someone Else' }],
    ['categories', { media_type: 'film_tv' }],
    ['categories, despite the same external id', { media_type: 'film_tv', external_id: 'x1' }],
    ['creators, one of them blank', { creator: undefined }],
  ])('does not flag different %s', (_name, over) => {
    expect(ids([item('a', { external_id: 'x1' }), item('b', { ...over })])).toEqual([]);
  });

  it('matches on title alone when both creators are blank', () => {
    const items = [item('a', { creator: undefined }), item('b', { creator: '  ' })];
    expect(ids(items)).toEqual([['a', 'b']]);
  });

  it.each(['', '  ', '?!'])('never matches the blank title "%s"', (title) => {
    expect(ids([item('a', { title }), item('b', { title })])).toEqual([]);
  });

  it('lists a pair once when it matches on both grounds', () => {
    const items = [item('a', { external_id: 'x1' }), item('b', { external_id: 'x1' })];
    expect(ids(items)).toEqual([['a', 'b']]);
  });

  describe('hidden titles', () => {
    const items = [item('a'), item('b', { hidden_until_year_id: 'y1' })];

    it('does not flag one, even with a hidden pick on it', () => {
      expect(ids(items, [pick('a', DATE), pick('b')], [year('y1')])).toEqual([]);
    });

    it('treats a title whose year is unknown as hidden', () => {
      expect(ids(items)).toEqual([]);
    });

    it('flags it once it has a released pick', () => {
      expect(ids(items, [pick('b', DATE)], [year('y1')])).toEqual([['a', 'b']]);
    });

    it('flags it once its year is released', () => {
      expect(ids(items, [], [year('y1', DATE)])).toEqual([['a', 'b']]);
    });
  });

  it.each([
    ['a', 'b'],
    ['b', 'a'],
  ])('skips a pair dismissed as %s, %s', (first, second) => {
    const dismissed = [{ item_a: first, item_b: second }];
    expect(ids([item('a'), item('b')], [], [], dismissed)).toEqual([]);
  });

  it('puts the title created first as the older one', () => {
    // Compared as times: these sort the other way round as strings
    const items = [
      item('a', { created_at: '2026-01-01T00:00:00.500Z' }),
      item('b', { created_at: '2026-01-01T00:00:00Z' }),
    ];
    expect(ids(items)).toEqual([['b', 'a']]);
  });

  it('orders copies created at the same time by id, however they arrive', () => {
    expect(ids([item('b'), item('a')])).toEqual([['a', 'b']]);
    expect(ids([item('a'), item('b')])).toEqual([['a', 'b']]);
  });

  it('pairs every copy with every other', () => {
    const items = [
      item('a'),
      item('b', { created_at: '2026-02-01T00:00:00Z' }),
      item('c', { created_at: '2026-03-01T00:00:00Z' }),
    ];
    expect(ids(items)).toEqual([
      ['a', 'b'],
      ['a', 'c'],
      ['b', 'c'],
    ]);
    expect(ids([items[0], items[2]])).toEqual([['a', 'c']]);
  });
});
