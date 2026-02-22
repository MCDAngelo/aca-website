-- ============================================================
-- Multi-Media Recommendations Migration
-- Run in TWO phases in the Supabase SQL Editor
-- ============================================================

-- ============================================================
-- PHASE A: Safe, additive — run first
-- ============================================================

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

-- 4. RLS policies (mirror existing books policies)
CREATE POLICY "Public can view media_items"
  ON media_items FOR SELECT USING (true);

CREATE POLICY "Authenticated family members can insert media_items"
  ON media_items FOR INSERT
  WITH CHECK (auth.uid() IN (
    SELECT user_id FROM family_members WHERE user_id IS NOT NULL
  ));

CREATE POLICY "Authenticated family members can update media_items"
  ON media_items FOR UPDATE
  USING (auth.uid() IN (
    SELECT user_id FROM family_members WHERE user_id IS NOT NULL
  ));

CREATE POLICY "Admins can delete media_items"
  ON media_items FOR DELETE
  USING (auth.uid() IN (
    SELECT user_id FROM family_members WHERE is_admin = true
  ));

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
