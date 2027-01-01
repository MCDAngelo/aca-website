import { Recommendation } from '../types';
import { isPickReleased, latestReleased, visibleSince } from '../utils/pickRelease';

const rec = (
  id: string,
  created: string,
  released: string | null,
  yearReleased: string | null
): Recommendation => ({
  id,
  media_item_id: 'm1',
  family_member_id: 'f1',
  year_id: 'y1',
  is_main_pick: false,
  created_at: created,
  released_at: released,
  year: {
    id: 'y1',
    academic_year: '2026',
    is_active: true,
    created_at: '2026-01-01',
    released_at: yearReleased,
  },
});

describe('isPickReleased', () => {
  it('is false when neither the pick nor its year is released', () => {
    expect(isPickReleased(rec('a', '2026-05-01', null, null))).toBe(false);
  });

  it('is true when the pick or its year is released', () => {
    expect(isPickReleased(rec('a', '2026-05-01', '2026-12-01', null))).toBe(true);
    expect(isPickReleased(rec('a', '2026-05-01', null, '2027-01-02'))).toBe(true);
  });
});

describe('visibleSince', () => {
  it('is the earlier of the two release dates', () => {
    expect(visibleSince(rec('a', '2026-05-01', '2026-12-01', '2027-01-02'))).toBe('2026-12-01');
    expect(visibleSince(rec('a', '2026-05-01', '2027-01-02', '2026-12-01'))).toBe('2026-12-01');
  });

  it('is never before the pick was written', () => {
    expect(visibleSince(rec('a', '2027-02-01', null, '2027-01-02'))).toBe('2027-02-01');
  });

  it('is null when the pick is hidden', () => {
    expect(visibleSince(rec('a', '2026-05-01', null, null))).toBeNull();
  });

  it('compares moments in time rather than text', () => {
    // 12:00+02:00 is 10:00 UTC, so it is earlier than 11:00 UTC
    const pick = rec('a', '2026-05-01', '2026-12-01T12:00:00+02:00', '2026-12-01T11:00:00Z');
    expect(visibleSince(pick)).toBe('2026-12-01T12:00:00+02:00');
  });
});

describe('latestReleased', () => {
  const recs = [
    rec('olderTie', '2026-05-01', null, '2027-01-02'),
    // written after newerTie, but visible long before it
    rec('earlyRelease', '2026-07-01', '2026-08-01', null),
    rec('hidden', '2027-04-01', null, null),
    rec('newerTie', '2026-06-01', null, '2027-01-02'),
    rec('lateAdd', '2027-03-01', null, '2027-01-02'),
  ];

  it('returns the newest visible first, ties by created_at, hidden left out, up to the limit', () => {
    expect(latestReleased(recs, 2).map((r) => r.id)).toEqual(['lateAdd', 'newerTie']);
    expect(latestReleased(recs, 10).map((r) => r.id)).toEqual([
      'lateAdd',
      'newerTie',
      'olderTie',
      'earlyRelease',
    ]);
  });
});
