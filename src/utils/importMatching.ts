import { MediaItem, MediaType } from '../types';
import { runSearch } from '../services/mediaSearch';
import { logger } from './logger';
import { normaliseText, PlannedNewItem } from './recommendationImport';

export const LOOKUP_DELAY_MS: Record<MediaType, number> = {
  book: 300,
  film_tv: 300,
  music: 9000, // up to three iTunes requests each, about 20 a minute allowed
  podcast: 3000,
  generic: 0,
};

export function isConfidentMatch(
  row: { title: string; creator?: string },
  candidate: Partial<MediaItem>
): boolean {
  if (normaliseText(row.title) !== normaliseText(candidate.title)) return false;
  const rowCreator = normaliseText(row.creator);
  if (!rowCreator) return true;
  const candidateCreator = normaliseText(candidate.creator);
  if (!candidateCreator) return false;
  return candidateCreator === rowCreator || candidateCreator.includes(rowCreator);
}

export async function findBestMatch(
  mediaType: MediaType,
  title: string,
  creator?: string
): Promise<Partial<MediaItem> | null> {
  if (mediaType === 'generic') return null;
  try {
    const results = await runSearch(mediaType, `${title} ${creator ?? ''}`.trim());
    return results.find((c) => isConfidentMatch({ title, creator }, c)) ?? null;
  } catch (error) {
    logger.warn('Import lookup failed; treating as no match', mediaType, title, error);
    return null;
  }
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function lookupNewItems(
  items: PlannedNewItem[],
  onProgress: (done: number, total: number) => void,
  sleep: (ms: number) => Promise<void> = defaultSleep
): Promise<Record<string, Partial<MediaItem> | null>> {
  const results: Record<string, Partial<MediaItem> | null> = {};
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    try {
      results[item.key] = await findBestMatch(item.media_type, item.title, item.creator);
    } catch {
      results[item.key] = null;
    }
    onProgress(i + 1, items.length);
    const delay = LOOKUP_DELAY_MS[item.media_type];
    if (i < items.length - 1 && delay > 0) await sleep(delay);
  }
  return results;
}
