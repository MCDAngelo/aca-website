import { MediaItem, Recommendation } from '../types';
import { ImportCheckResult, PlannedNewItem } from '../utils/recommendationImport';
import {
  createMediaItem,
  createRecommendation,
  createRecommendations,
  DuplicateRecommendationError,
} from './supabaseService';

export interface ImportSummary {
  imported: number;
  skipped: number;
  errors: { rowNumber: number; message: string }[];
}

const messageOf = (e: unknown): string => {
  if (e instanceof Error) return e.message;
  const m = (e as { message?: unknown } | null | undefined)?.message;
  return typeof m === 'string' && m ? m : 'Unknown error';
};

function buildItem(
  planned: PlannedNewItem,
  match: Partial<MediaItem> | null | undefined,
  useMatch: boolean
): Partial<MediaItem> {
  if (useMatch && match) {
    const { id: _id, ...rest } = match;
    return {
      ...rest,
      media_type: planned.media_type,
      title: match.title ?? planned.title,
      external_url: match.external_url || planned.external_url,
    };
  }
  return {
    media_type: planned.media_type,
    title: planned.title,
    creator: planned.creator,
    external_url: planned.external_url,
    metadata: planned.kind ? { kind: planned.kind } : {},
  };
}

export async function runImport(
  check: ImportCheckResult,
  matches: Record<string, Partial<MediaItem> | null>,
  useMatch: Record<string, boolean>
): Promise<ImportSummary> {
  const errors: ImportSummary['errors'] = [];
  let skipped = 0;
  let imported = 0;

  const createdIds = new Map<string, string>();
  const failedKeys = new Map<string, string>();
  for (const planned of check.newItems) {
    try {
      const item = await createMediaItem(
        buildItem(planned, matches[planned.key], useMatch[planned.key] !== false)
      );
      createdIds.set(planned.key, item.id);
    } catch (e) {
      failedKeys.set(planned.key, messageOf(e));
    }
  }

  const toInsert: { rowNumber: number; rec: Partial<Recommendation> }[] = [];
  for (const row of check.rows) {
    if (row.status === 'already_recommended') {
      skipped++;
    } else if (row.status === 'error') {
      errors.push({ rowNumber: row.rowNumber, message: row.error ?? 'Unknown error' });
    } else {
      const mediaItemId =
        row.status === 'ready'
          ? row.existingItem?.id
          : row.newItemKey
            ? createdIds.get(row.newItemKey)
            : undefined;
      if (!mediaItemId || !row.member || !row.year) {
        const reason = (row.newItemKey && failedKeys.get(row.newItemKey)) || 'Could not create item';
        errors.push({ rowNumber: row.rowNumber, message: reason });
        continue;
      }
      toInsert.push({
        rowNumber: row.rowNumber,
        rec: {
          family_member_id: row.member.id,
          media_item_id: mediaItemId,
          year_id: row.year.id,
          is_main_pick: row.isMainPick,
          notes: row.notes,
        },
      });
    }
  }

  if (toInsert.length > 0) {
    try {
      await createRecommendations(toInsert.map((r) => r.rec));
      imported = toInsert.length;
    } catch {
      for (const { rowNumber, rec } of toInsert) {
        try {
          await createRecommendation(rec);
          imported++;
        } catch (e) {
          if (e instanceof DuplicateRecommendationError) skipped++;
          else errors.push({ rowNumber, message: messageOf(e) });
        }
      }
    }
  }

  return { imported, skipped, errors };
}

export function formatImportSummary(s: ImportSummary): string {
  return `Imported ${s.imported}, skipped ${s.skipped} (already recommended), ${s.errors.length} errors`;
}
