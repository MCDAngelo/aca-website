import Papa from 'papaparse';
import { FamilyMember, MediaItem, MediaType, Recommendation, Year } from '../types';

export type ImportCsvRow = Record<string, string | undefined>;
export type ImportRowStatus = 'ready' | 'new_item' | 'already_recommended' | 'error';

export interface PlannedNewItem {
  key: string;
  media_type: MediaType;
  title: string;
  creator?: string;
  external_url?: string;
  kind?: string;
}

export interface CheckedImportRow {
  rowNumber: number;
  status: ImportRowStatus;
  error?: string;
  title?: string;
  member?: FamilyMember;
  year?: Year;
  mediaType?: MediaType;
  existingItem?: MediaItem;
  newItemKey?: string;
  isMainPick: boolean;
  notes?: string;
}

export interface ImportContext {
  currentMemberId: string;
  members: FamilyMember[];
  years: Year[];
  items: MediaItem[];
  existingRecommendations: Pick<Recommendation, 'family_member_id' | 'media_item_id' | 'year_id'>[];
}

export interface ImportCheckResult {
  rows: CheckedImportRow[];
  newItems: PlannedNewItem[];
}

const HEADER_ERROR = 'The file needs a header row with at least a title column.';

const CATEGORY_ALIASES: Record<string, MediaType> = {
  book: 'book',
  film: 'film_tv',
  tv: 'film_tv',
  music: 'music',
  podcast: 'podcast',
  other: 'generic',
};

// Built from a string: tsconfig targets ES5, where TS rejects the /u flag in a literal.
const NON_TEXT = new RegExp('[^\\p{L}\\p{N}\\s]', 'gu');

export function normaliseText(s: string | undefined): string {
  return (s ?? '')
    .normalize('NFC')
    .toLowerCase()
    .trim()
    .replace(NON_TEXT, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseImportCsv(text: string): { rows: ImportCsvRow[]; error?: string } {
  const failure = { rows: [] as ImportCsvRow[], error: HEADER_ERROR };
  try {
    const result = Papa.parse<ImportCsvRow>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.replace(/^﻿/, '').trim().toLowerCase(),
    });
    if (!result.meta.fields || !result.meta.fields.includes('title')) return failure;
    return { rows: result.data };
  } catch {
    return failure;
  }
}

const clean = (v: string | undefined): string | undefined => {
  const t = v?.trim();
  return t ? t : undefined;
};

export function checkImportRows(rows: ImportCsvRow[], ctx: ImportContext): ImportCheckResult {
  const newItems = new Map<string, PlannedNewItem>();
  const seen = new Set<string>();
  for (const r of ctx.existingRecommendations) {
    seen.add(`${r.family_member_id}|${r.media_item_id}|${r.year_id}`);
  }

  const checked = rows.map((raw, index): CheckedImportRow => {
    const rowNumber = index + 1;
    const rawMember = raw.member?.trim() ?? '';
    const rawYear = raw.year?.trim() ?? '';
    const rawCategory = raw.category?.trim() ?? '';
    const rawPick = raw.pick?.trim() ?? '';
    const title = clean(raw.title);
    const creator = clean(raw.creator);
    const notes = clean(raw.notes);
    const base: CheckedImportRow = { rowNumber, status: 'error', title, notes, isMainPick: false };

    const memberKey = rawMember.toLowerCase();
    const member = ctx.members.find(
      (m) => m.name.trim().toLowerCase() === memberKey || m.email?.trim().toLowerCase() === memberKey
    );
    if (!member) return { ...base, error: `Unknown member '${rawMember}'` };
    base.member = member;

    const year = ctx.years.find((y) => y.academic_year.trim() === rawYear);
    if (!year) return { ...base, error: `Unknown year '${rawYear}'` };
    base.year = year;

    // The database refuses these rows, so say why up front
    if (!year.released_at && member.id !== ctx.currentMemberId) {
      return {
        ...base,
        error: `${year.academic_year} hasn't been released yet, so only your own picks can be imported for it`,
      };
    }

    const mediaType = CATEGORY_ALIASES[rawCategory.toLowerCase()];
    if (!mediaType) return { ...base, error: `Unknown category '${rawCategory}'` };
    base.mediaType = mediaType;

    if (!title) return { ...base, error: 'Missing title' };

    const pick = rawPick.toLowerCase();
    if (pick !== '' && pick !== 'main' && pick !== 'mention') {
      return { ...base, error: `Unknown pick '${rawPick}' (use main or mention)` };
    }
    base.isMainPick = pick === 'main';

    const normTitle = normaliseText(title);
    const normCreator = normaliseText(creator);
    const existingItem = ctx.items.find(
      (i) =>
        i.media_type === mediaType &&
        normaliseText(i.title) === normTitle &&
        (!normCreator || normaliseText(i.creator) === normCreator)
    );

    const itemRef = existingItem ? existingItem.id : `${mediaType}|${normTitle}|${normCreator}`;
    const tripleKey = `${member.id}|${itemRef}|${year.id}`;
    const duplicate = seen.has(tripleKey);
    seen.add(tripleKey);

    if (existingItem) {
      return { ...base, status: duplicate ? 'already_recommended' : 'ready', existingItem };
    }

    const key = itemRef;
    if (!newItems.has(key)) {
      const kind = mediaType === 'generic' ? clean(raw.kind) : undefined;
      newItems.set(key, {
        key,
        media_type: mediaType,
        title,
        creator,
        external_url: /^https?:\/\//i.test(clean(raw.link) ?? '') ? clean(raw.link) : undefined,
        ...(kind ? { kind } : {}),
      });
    }
    return { ...base, status: duplicate ? 'already_recommended' : 'new_item', newItemKey: key };
  });

  return { rows: checked, newItems: Array.from(newItems.values()) };
}
