import { FamilyMember, MediaType, Recommendation, Year } from '../types';
import {
  Filters,
  NO_FILTERS,
  countPicks,
  filterRecommendations,
  getDefaultYear,
  getEarlyReleases,
  getFilterOptions,
  groupByYear,
  listable,
  readFilters,
  toggleFilter,
  writeFilters,
} from '../utils/recommendationFilters';

const SET = '2027-01-01T00:00:00Z';

const year = (academic_year: string, released_at: string | null): Year => ({
  id: `y${academic_year}`,
  academic_year,
  is_active: false,
  released_at,
  created_at: SET,
});

const years = [year('2026', null), year('2025', SET), year('2024', SET)];

const member = (id: string, name: string): FamilyMember => ({
  id,
  name,
  is_admin: false,
  created_at: SET,
});

const ana = member('m1', 'Ana');
const ben = member('m2', 'Ben');

const rec = (
  id: string,
  pickYear: Year,
  person: FamilyMember,
  media_type: MediaType,
  is_main_pick: boolean,
  released_at: string | null = null
): Recommendation => ({
  id,
  media_item_id: `item-${id}`,
  family_member_id: person.id,
  year_id: pickYear.id,
  is_main_pick,
  released_at,
  created_at: SET,
  media_item: { id: `item-${id}`, media_type, title: `Title ${id}`, created_at: SET },
  family_member: person,
  year: pickYear,
});

const recs = [
  rec('a', years[0], ana, 'music', true, SET),
  rec('b', years[1], ana, 'film_tv', false),
  rec('c', years[1], ben, 'book', true),
  rec('d', years[1], ana, 'book', true),
  rec('e', years[2], ana, 'book', true),
];

const ids = (recs: Recommendation[]) => recs.map((r) => r.id);
const read = (query: string) => readFilters(new URLSearchParams(query), years, recs);

describe('getDefaultYear', () => {
  it('skips an unreleased newest year', () => expect(getDefaultYear(years, recs)).toBe('2025'));
  it('skips a released year with no picks', () =>
    expect(getDefaultYear(years, recs.filter((r) => r.id === 'e'))).toBe('2024'));
  it('is null when nothing is released', () =>
    expect(getDefaultYear([years[0]], recs)).toBeNull());
});

describe('the address', () => {
  it('gives the default year when there is none', () =>
    expect(read('')).toEqual({ years: ['2025'], types: [], people: [] }));
  it('keeps the default year alongside other filters', () =>
    expect(read('type=book')).toEqual({ years: ['2025'], types: ['book'], people: [] }));
  it('reads all as every year', () => expect(read('year=all').years).toEqual([]));
  it('drops unknown values and keeps valid ones', () =>
    expect(read('year=2024&year=1900&type=nope&type=music&who=x&who=m2')).toEqual({
      years: ['2024'], types: ['music'], people: ['m2'],
    }));
  it('drops repeated values', () =>
    expect(read('year=2025&year=2025&type=book&type=book&who=m1&who=m1')).toEqual({
      years: ['2025'], types: ['book'], people: ['m1'],
    }));
  it('gives no limit when every type and person is unknown', () =>
    expect(read('type=nope&who=x')).toEqual({ years: ['2025'], types: [], people: [] }));
  it('gives the default year when every year is unknown', () =>
    expect(read('year=1900').years).toEqual(['2025']));
  it('round-trips', () => {
    const filters: Filters = { years: ['2025', '2024'], types: ['book'], people: ['m1'] };
    expect(writeFilters(filters).toString()).toBe('year=2025&year=2024&type=book&who=m1');
    expect(read(writeFilters(filters).toString())).toEqual(filters);
  });
  it('shows every year after the last one is unticked', () => {
    const next = toggleFilter(read('year=2025'), 'years', '2025');
    expect(writeFilters(next).toString()).toBe('year=all');
  });
});

describe('filterRecommendations', () => {
  it('widens within a group and narrows across groups', () => {
    expect(ids(filterRecommendations(recs, { years: ['2025', '2024'], types: ['book'], people: [] })))
      .toEqual(['c', 'd', 'e']);
    expect(ids(filterRecommendations(recs, { years: ['2025'], types: ['book'], people: ['m1'] })))
      .toEqual(['d']);
  });
  it('returns everything with no filters', () =>
    expect(filterRecommendations(recs, NO_FILTERS)).toHaveLength(5));
});

describe('getFilterOptions', () => {
  const options = getFilterOptions(recs, years, { years: ['2025'], types: ['book'], people: [] });
  it('counts each choice using the other groups only', () => {
    expect(options.years.map((o) => [o.value, o.count, o.selected, o.note])).toEqual([
      ['2026', 0, false, 'not released'], ['2025', 2, true, undefined], ['2024', 1, false, undefined],
    ]);
    expect(options.types.map((o) => [o.label, o.count])).toEqual([
      ['Books', 2], ['Films & TV', 1], ['Music', 0], ['Podcasts', 0], ['Other', 0],
    ]);
    expect(options.people.map((o) => [o.label, o.count])).toEqual([['Ana', 1], ['Ben', 1]]);
  });
  it('keeps a ticked person who has no picks in the ticked year', () => {
    const { people } = getFilterOptions(recs, years, { years: ['2024'], types: [], people: ['m2'] });
    expect(people[1]).toMatchObject({ label: 'Ben', count: 0, selected: true });
  });
});

it('groups by year, then person, with main picks first', () =>
  expect(groupByYear(recs).map((g) => [g.year, ids(g.recommendations)])).toEqual([
    ['2026', ['a']], ['2025', ['d', 'b', 'c']], ['2024', ['e']],
  ]));

describe('getEarlyReleases', () => {
  it('finds a newer unreleased year', () =>
    expect(getEarlyReleases(years, recs, '2025')).toEqual({ year: '2026', count: 1 }));
  it("ignores the viewer's own hidden picks", () => {
    const hidden = recs.map((r) => (r.id === 'a' ? { ...r, released_at: null } : r));
    expect(getEarlyReleases(years, hidden, '2025')).toBeNull();
  });
});

it('orders people by name, whatever order the picks arrive in', () =>
  expect(ids(groupByYear([recs[2], recs[3]])[0].recommendations)).toEqual(['d', 'c']));

it('drops picks without a person or year', () =>
  expect(listable([{ ...recs[0], family_member: undefined }, { ...recs[1], year: undefined }, recs[2]]))
    .toEqual([recs[2]]));
it('counts in words', () => expect([countPicks(1), countPicks(0)]).toEqual(['1 pick', '0 picks']));
