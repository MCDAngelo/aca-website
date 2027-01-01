import { Recommendation } from '../types';

// A pick is visible to the whole family once it, or its whole year, is released.
export const isPickReleased = (rec: Recommendation): boolean =>
  !!(rec.released_at || rec.year?.released_at);

// When the family could first see the pick; null while it is hidden.
export const visibleSince = (rec: Recommendation): string | null => {
  // Timestamps are parsed because Postgres and JavaScript format them differently
  const [released] = [rec.released_at, rec.year?.released_at]
    .filter((date): date is string => !!date)
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  if (!released) return null;
  // A pick added after its year was released is visible from when it was written
  return Date.parse(released) < Date.parse(rec.created_at) ? rec.created_at : released;
};

// The picks the family most recently got to see, newest first.
export const latestReleased = (recs: Recommendation[], limit: number): Recommendation[] => {
  const time = (rec: Recommendation) => Date.parse(visibleSince(rec) as string);
  return recs
    .filter(isPickReleased)
    .sort((a, b) => time(b) - time(a) || Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, limit);
};
