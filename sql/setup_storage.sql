-- Create book covers bucket if it doesn't exist already
INSERT INTO storage.buckets (id, name, public)
VALUES ('book-covers', 'book-covers', true)
ON CONFLICT (id) DO NOTHING;

-- Set up RLS policies for storage buckets

-- For book-covers bucket
-- Allow public read access
CREATE POLICY "Allow public read access for book covers" 
  ON storage.objects FOR SELECT
  USING (bucket_id = 'book-covers');

-- Allow authenticated users to upload book covers
CREATE POLICY "Allow authenticated users to upload book covers" 
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'book-covers' 
    AND auth.role() = 'authenticated'
  );

-- Allow authenticated users to update book covers
CREATE POLICY "Allow authenticated users to update book covers" 
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'book-covers' 
    AND auth.role() = 'authenticated'
  );

-- Allow authenticated users to delete book covers
CREATE POLICY "Allow authenticated users to delete book covers" 
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'book-covers' 
    AND auth.role() = 'authenticated'
  );

-- Update books table to use storage URLs
ALTER TABLE public.books 
  ALTER COLUMN cover_image TYPE TEXT,
  ADD COLUMN cover_image_path TEXT; 