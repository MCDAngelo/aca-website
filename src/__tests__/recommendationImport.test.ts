import {
  parseImportCsv,
  checkImportRows,
  normaliseText,
  ImportContext,
} from '../utils/recommendationImport';
import { FamilyMember, MediaItem, Year } from '../types';

const maria = {
  id: 'm1',
  name: 'Maria',
  email: 'maria@example.com',
  is_admin: false,
  created_at: '',
} as FamilyMember;
const year = {
  id: 'y1',
  academic_year: '2024',
  is_active: true,
  released_at: '2024-12-01T00:00:00Z',
  created_at: '',
} as Year;
const dune = {
  id: 'i1',
  media_type: 'book',
  title: 'Dune',
  creator: 'Frank Herbert',
  created_at: '',
} as MediaItem;

const ctx = (over: Partial<ImportContext> = {}): ImportContext => ({
  currentMemberId: 'admin',
  members: [maria],
  years: [year],
  items: [dune],
  existingRecommendations: [],
  ...over,
});

const row = (over: Record<string, string | undefined> = {}) => ({
  member: 'Maria',
  year: '2024',
  category: 'book',
  title: 'Dune',
  creator: 'Frank Herbert',
  ...over,
});

describe('normaliseText', () => {
  it('lowercases, strips punctuation and collapses whitespace', () => {
    expect(normaliseText("  The  Hobbit!  ")).toBe('the hobbit');
    expect(normaliseText(undefined)).toBe('');
  });

  it('treats decomposed and composed accents as equal', () => {
    expect(normaliseText('Ame\u0301lie')).toBe(normaliseText('Am\u00e9lie'));
  });
});

describe('parseImportCsv', () => {
  it('parses quoted notes containing commas', () => {
    const r = parseImportCsv('member,title,notes\nMaria,Dune,"Great, long, read"\n');
    expect(r.error).toBeUndefined();
    expect(r.rows[0].notes).toBe('Great, long, read');
  });
  it('recognises mixed-case headers', () => {
    const r = parseImportCsv('Member,YEAR,Title\nMaria,2024,Dune\n');
    expect(r.rows[0]).toEqual({ member: 'Maria', year: '2024', title: 'Dune' });
  });
  it('recognises a BOM-prefixed header', () => {
    const r = parseImportCsv('﻿member,title\nMaria,Dune\n');
    expect(r.error).toBeUndefined();
    expect(r.rows[0].member).toBe('Maria');
  });
  it('errors when the title column is missing', () => {
    const r = parseImportCsv('member,year\nMaria,2024\n');
    expect(r).toEqual({
      rows: [],
      error: 'The file needs a header row with at least a title column.',
    });
  });
});

describe('checkImportRows lookups', () => {
  it('matches members by name or email, case and space insensitive', () => {
    const r = checkImportRows(
      [row({ member: '  maria ' }), row({ member: 'MARIA@example.com', title: 'Other' })],
      ctx()
    );
    expect(r.rows[0].member).toBe(maria);
    expect(r.rows[1].member).toBe(maria);
  });
  it('gives exact error messages', () => {
    const e = (o: Record<string, string>) => checkImportRows([row(o)], ctx()).rows[0];
    expect(e({ member: 'Bob' })).toMatchObject({ status: 'error', error: "Unknown member 'Bob'" });
    expect(e({ year: '1999' }).error).toBe("Unknown year '1999'");
    expect(e({ category: 'game' }).error).toBe("Unknown category 'game'");
    expect(e({ title: ' ' }).error).toBe('Missing title');
    expect(e({ pick: 'best' }).error).toBe("Unknown pick 'best' (use main or mention)");
  });
  it('maps film and tv to film_tv', () => {
    const r = checkImportRows(
      [row({ category: 'film', title: 'A' }), row({ category: 'TV', title: 'B' })],
      ctx()
    );
    expect(r.rows.map((x) => x.mediaType)).toEqual(['film_tv', 'film_tv']);
  });
  it('parses pick', () => {
    const r = checkImportRows([row({ pick: 'Main' }), row({ title: 'X', pick: '' })], ctx());
    expect(r.rows[0].isMainPick).toBe(true);
    expect(r.rows[1].isMainPick).toBe(false);
  });
});

describe('checkImportRows items', () => {
  it('uses an existing item', () => {
    const r = checkImportRows([row({ title: 'dune!' })], ctx());
    expect(r.rows[0]).toMatchObject({ status: 'ready', existingItem: dune });
    expect(r.newItems).toEqual([]);
  });
  it('plans a new item on creator mismatch', () => {
    const r = checkImportRows([row({ creator: 'Someone Else' })], ctx());
    expect(r.rows[0].status).toBe('new_item');
    expect(r.newItems).toHaveLength(1);
  });
  it('shares one planned item between rows', () => {
    const c = ctx({ members: [maria, { ...maria, id: 'm2', name: 'Sam', email: 's@x.com' }] });
    const r = checkImportRows(
      [
        row({ title: 'New', link: 'http://x' }),
        row({ member: 'Sam', title: 'new', link: 'http://x' }),
      ],
      c
    );
    expect(r.newItems).toHaveLength(1);
    expect(r.newItems[0].external_url).toBe('http://x');
    expect(r.rows[0].newItemKey).toBe(r.rows[1].newItemKey);
    expect(r.rows.map((x) => x.status)).toEqual(['new_item', 'new_item']);
  });
});

describe('checkImportRows duplicates', () => {
  it('flags a duplicate in the database', () => {
    const r = checkImportRows(
      [row()],
      ctx({ existingRecommendations: [{ family_member_id: 'm1', media_item_id: 'i1', year_id: 'y1' }] })
    );
    expect(r.rows[0].status).toBe('already_recommended');
  });
  it('flags a duplicate within the file', () => {
    const r = checkImportRows([row(), row()], ctx());
    expect(r.rows.map((x) => x.status)).toEqual(['ready', 'already_recommended']);
    const n = checkImportRows([row({ title: 'N' }), row({ title: 'N' })], ctx());
    expect(n.rows.map((x) => x.status)).toEqual(['new_item', 'already_recommended']);
  });
});

describe('checkImportRows kind', () => {
  it('keeps kind for other', () => {
    const r = checkImportRows([row({ category: 'other', title: 'Soup', kind: 'Recipe' })], ctx());
    expect(r.newItems[0]).toMatchObject({ media_type: 'generic', kind: 'Recipe' });
  });
  it('drops kind for book', () => {
    const r = checkImportRows([row({ title: 'Z', kind: 'Recipe' })], ctx());
    expect(r.newItems[0].kind).toBeUndefined();
  });
});

describe('import hardening', () => {
  it('matches a decomposed-accent title to an existing NFC item', () => {
    const amelie = { id: 'i2', media_type: 'film_tv', title: 'Am\u00e9lie', created_at: '' } as MediaItem;
    const r = checkImportRows(
      [row({ category: 'film', title: 'Ame\u0301lie', creator: undefined })],
      ctx({ items: [amelie] })
    );
    expect(r.rows[0].status).toBe('ready');
  });

  it('drops non-http(s) links', () => {
    const r = checkImportRows(
      [
        // eslint-disable-next-line no-script-url
        row({ title: 'Bad', link: 'javascript:alert(1)' }),
        row({ title: 'Good', link: 'https://example.com/x' }),
      ],
      ctx()
    );
    const byTitle = Object.fromEntries(r.newItems.map((n) => [n.title, n]));
    expect(byTitle.Bad.external_url).toBeUndefined();
    expect(byTitle.Good.external_url).toBe('https://example.com/x');
  });
});

describe('checkImportRows unreleased years', () => {
  const unreleased = { id: 'y2', academic_year: '2026', is_active: true, created_at: '' } as Year;
  const check = (over: Record<string, string>, currentMemberId: string) =>
    checkImportRows([row({ year: '2026', ...over })], ctx({ years: [unreleased], currentMemberId }))
      .rows[0];

  it("refuses another member's row", () => {
    expect(check({}, 'admin')).toMatchObject({
      status: 'error',
      error: "2026 hasn't been released yet, so only your own picks can be imported for it",
    });
  });

  it("plans no new title for another member's refused row", () => {
    const result = checkImportRows(
      [row({ year: '2026', title: 'Brand New' })],
      ctx({ years: [unreleased], currentMemberId: 'admin' })
    );
    expect(result.rows[0].status).toBe('error');
    expect(result.newItems).toEqual([]);
  });

  it("accepts the admin's own row", () => {
    expect(check({}, 'm1').status).toBe('ready');
    expect(check({ title: 'Brand New' }, 'm1').status).toBe('new_item');
  });
});
