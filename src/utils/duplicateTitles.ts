import { MediaItem, Recommendation, Year } from '../types';
import { isPickReleased } from './pickRelease';
import { normaliseText } from './recommendationImport';

export interface DuplicatePair {
  older: MediaItem;
  newer: MediaItem;
}

// Pairs of titles that look like the same thing. Titles still hidden from the
// family are left out, so that suggesting a merge never gives one away.
export function findDuplicatePairs(
  items: MediaItem[],
  recs: Recommendation[],
  years: Year[],
  dismissed: { item_a: string; item_b: string }[]
): DuplicatePair[] {
  const releasedYears = new Set(years.filter((y) => y.released_at).map((y) => y.id));
  const pickedItems = new Set(recs.filter(isPickReleased).map((r) => r.media_item_id));
  const skipped = new Set(dismissed.map((d) => `${d.item_a}|${d.item_b}`));

  const candidates = items
    .filter(
      (i) =>
        !i.hidden_until_year_id ||
        releasedYears.has(i.hidden_until_year_id) ||
        pickedItems.has(i.id)
    )
    // Ties go by id, so a refetch in another order can't swap a pair round
    .sort(
      (a, b) =>
        Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id)
    )
    .map((item) => ({
      item,
      title: normaliseText(item.title),
      creator: normaliseText(item.creator),
    }));

  const pairs: DuplicatePair[] = [];
  candidates.forEach((a, index) => {
    for (const b of candidates.slice(index + 1)) {
      if (a.item.media_type !== b.item.media_type) continue;
      const sameExternalId =
        !!a.item.external_id && a.item.external_id === b.item.external_id;
      const sameText = !!a.title && a.title === b.title && a.creator === b.creator;
      if (!sameExternalId && !sameText) continue;
      if (
        skipped.has(`${a.item.id}|${b.item.id}`) ||
        skipped.has(`${b.item.id}|${a.item.id}`)
      ) {
        continue;
      }
      pairs.push({ older: a.item, newer: b.item });
    }
  });
  return pairs;
}
