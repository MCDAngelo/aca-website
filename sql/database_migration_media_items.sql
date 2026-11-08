-- ============================================================
-- Multi-Media Recommendations Migration
-- Run in TWO phases in the Supabase SQL Editor
-- ============================================================

-- ============================================================
-- PHASE A: Safe, additive — run first
-- ============================================================

-- 0. Prerequisite: the family-only access helpers must exist.
--    Run sql/2026-10-31-family-only-access.sql (on main) first.
DO $$
BEGIN
  IF to_regprocedure('private.is_family_member()') IS NULL THEN
    RAISE EXCEPTION 'Run sql/2026-10-31-family-only-access.sql before this migration';
  END IF;
END $$;

-- 1. Create media_type enum
CREATE TYPE media_type AS ENUM ('book', 'film_tv', 'music', 'podcast', 'generic');

-- 2. Create media_items table
CREATE TABLE media_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  media_type media_type NOT NULL,
  title TEXT NOT NULL,
  creator TEXT,
  cover_image TEXT,
  description TEXT,
  release_year INTEGER,
  external_url TEXT,
  external_id TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Enable RLS
ALTER TABLE media_items ENABLE ROW LEVEL SECURITY;

-- 4. RLS policies — family members only (same rules as books).
--    Never USING (true): the anon key ships in the public site bundle.
CREATE POLICY media_items_select_family ON media_items
  FOR SELECT TO authenticated
  USING ((SELECT private.is_family_member()));

CREATE POLICY media_items_insert_family ON media_items
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_family_member()));

CREATE POLICY media_items_update_family ON media_items
  FOR UPDATE TO authenticated
  USING ((SELECT private.is_family_member()))
  WITH CHECK ((SELECT private.is_family_member()));

CREATE POLICY media_items_delete_admin ON media_items
  FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- 5. Migrate all existing books into media_items
INSERT INTO media_items (
  id, media_type, title, creator, cover_image, description,
  release_year, external_id, metadata, created_at
)
SELECT
  id,
  'book'::media_type,
  title,
  author,
  cover_image,
  description,
  publication_year,
  google_books_id,
  jsonb_build_object(
    'isbn', isbn,
    'page_count', page_count,
    'categories', categories
  ),
  created_at
FROM books;

-- 6. Add media_item_id column to recommendations
ALTER TABLE recommendations
  ADD COLUMN media_item_id UUID REFERENCES media_items(id) ON DELETE CASCADE;

-- book_id was NOT NULL, which blocks saving film/music/podcast
-- recommendations until Phase B drops the column. Relax it now.
ALTER TABLE recommendations ALTER COLUMN book_id DROP NOT NULL;

-- Index the new foreign key (Postgres does not do this automatically)
CREATE INDEX IF NOT EXISTS recommendations_media_item_id_idx
  ON recommendations (media_item_id);

-- 7. Populate media_item_id from existing book_id values
UPDATE recommendations SET media_item_id = book_id WHERE book_id IS NOT NULL;


-- ============================================================
-- PHASE A VERIFICATION — run these before Phase B
-- Both should return the same count; second should return 0
-- ============================================================
-- SELECT count(*) FROM media_items;       -- should match SELECT count(*) FROM books
-- SELECT count(*) FROM recommendations WHERE media_item_id IS NULL;  -- should be 0


-- ============================================================
-- PHASE B: Destructive — IRREVERSIBLE
-- Run ONLY after app works end-to-end (Task 15 complete)
-- ============================================================

-- ALTER TABLE recommendations ALTER COLUMN media_item_id SET NOT NULL;
-- ALTER TABLE recommendations DROP COLUMN book_id;
-- DROP TABLE books;
