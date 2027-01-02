import { MediaType, Recommendation, Year } from '../types';
import { MEDIA_TYPE_TABS } from './mediaLabels';
import { groupRecommendationsByMember } from './recommendationGrouping';

// Every function other than listable expects listable's result, and `years`
// newest first.

export interface Filters {
  years: string[]; // academic_year labels; [] means no limit
  types: MediaType[];
  people: string[]; // family member ids
}

export type FilterGroup = keyof Filters;

export interface FilterOption {
  value: string;
  label: string;
  note?: string;
  count: number;
  selected: boolean;
}

export type FilterOptions = Record<FilterGroup, FilterOption[]>;

export const NO_FILTERS: Filters = { years: [], types: [], people: [] };

const ALL_YEARS = 'all';

export const countPicks = (n: number): string => `${n} ${n === 1 ? 'pick' : 'picks'}`;

export const listable = (recs: Recommendation[]): Recommendation[] =>
  recs.filter((r) => r.family_member && r.year);

const yearOf = (rec: Recommendation): string => rec.year!.academic_year;

// The newest released year that has picks.
export const getDefaultYear = (years: Year[], recs: Recommendation[]): string | null => {
  const found = years.find(
    (y) => y.released_at && recs.some((r) => yearOf(r) === y.academic_year)
  );
  return found ? found.academic_year : null;
};

export const readFilters = (
  params: URLSearchParams,
  years: Year[],
  recs: Recommendation[]
): Filters => {
  const getUnique = (key: string): string[] => Array.from(new Set(params.getAll(key)));
  const requested = getUnique('year');
  let selectedYears = requested.filter((value) => years.some((y) => y.academic_year === value));
  if (requested.includes(ALL_YEARS)) {
    selectedYears = [];
  } else if (selectedYears.length === 0) {
    const fallback = getDefaultYear(years, recs);
    selectedYears = fallback ? [fallback] : [];
  }

  return {
    years: selectedYears,
    types: getUnique('type')
      .filter((value): value is MediaType => MEDIA_TYPE_TABS.some((tab) => tab.value === value)),
    people: getUnique('who').filter((id) => recs.some((r) => r.family_member!.id === id)),
  };
};

export const writeFilters = (filters: Filters): URLSearchParams => {
  const params = new URLSearchParams();
  const years = filters.years.length > 0 ? filters.years : [ALL_YEARS];
  years.forEach((value) => params.append('year', value));
  filters.types.forEach((value) => params.append('type', value));
  filters.people.forEach((value) => params.append('who', value));
  return params;
};

export const toggleFilter = (filters: Filters, group: FilterGroup, value: string): Filters => {
  const current: string[] = filters[group];
  const next = current.includes(value)
    ? current.filter((v) => v !== value)
    : current.concat(value);
  return { ...filters, [group]: next };
};

const matches = <T>(selected: T[], value: T | undefined): boolean =>
  selected.length === 0 || (value !== undefined && selected.includes(value));

export const filterRecommendations = (
  recs: Recommendation[],
  filters: Filters
): Recommendation[] =>
  recs.filter(
    (r) =>
      matches(filters.years, yearOf(r)) &&
      matches(filters.types, r.media_item?.media_type) &&
      matches(filters.people, r.family_member!.id)
  );

export const getFilterOptions = (
  recs: Recommendation[],
  years: Year[],
  filters: Filters
): FilterOptions => {
  // A choice is counted as if nothing else in its own group were ticked.
  const build = (
    group: FilterGroup,
    valueOf: (rec: Recommendation) => string | undefined,
    choices: { value: string; label: string; note?: string }[]
  ): FilterOption[] => {
    const pool = filterRecommendations(recs, { ...filters, [group]: [] });
    const selected: string[] = filters[group];
    return choices.map((choice) => ({
      ...choice,
      count: pool.filter((r) => valueOf(r) === choice.value).length,
      selected: selected.includes(choice.value),
    }));
  };

  const people = groupRecommendationsByMember(recs)
    .map(({ member }) => ({ value: member.id, label: member.name }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return {
    years: build(
      'years',
      yearOf,
      years.map((y) => ({
        value: y.academic_year,
        label: y.academic_year,
        note: y.released_at ? undefined : 'not released',
      }))
    ),
    types: build('types', (r) => r.media_item?.media_type, MEDIA_TYPE_TABS),
    people: build('people', (r) => r.family_member!.id, people),
  };
};

// Newest year first; within a year, people by name with their main picks first.
export const groupByYear = (
  recs: Recommendation[]
): { year: string; recommendations: Recommendation[] }[] =>
  Array.from(new Set(recs.map(yearOf)))
    .sort()
    .reverse()
    .map((year) => ({
      year,
      recommendations: groupRecommendationsByMember(recs.filter((r) => yearOf(r) === year))
        .sort((a, b) => a.member.name.localeCompare(b.member.name))
        .reduce<Recommendation[]>((all, group) => all.concat(group.recommendations), []),
    }));

// Picks released on their own in an unreleased year newer than the one shown.
export const getEarlyReleases = (
  years: Year[],
  recs: Recommendation[],
  shownYear: string
): { year: string; count: number } | null => {
  for (const { academic_year, released_at } of years) {
    if (released_at || academic_year <= shownYear) continue;
    const count = recs.filter((r) => yearOf(r) === academic_year && r.released_at).length;
    if (count > 0) return { year: academic_year, count };
  }
  return null;
};
