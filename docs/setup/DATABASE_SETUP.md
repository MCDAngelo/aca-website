# Database Setup Guide

> **⚠️ Outdated (2026-10-31).** The scripts below now live in `sql/archive/` (git-ignored) and set up *public* read access. Do not re-run them on the live database: they would undo `sql/2026-10-31-family-only-access.sql`, which is the current source of truth for access rules. See `docs/2026-10-31-relaunch-inventory.md`.

This guide explains how to set up your Supabase database for the ACA Archive application.

## 📁 SQL Files Overview

### `database_setup_complete.sql`
**Initial database setup** - Use this FIRST if starting from scratch:
- Creates all tables (books, family_members, years, recommendations)
- Inserts sample data
- Sets up Row Level Security (RLS)
- Creates policies WITHOUT circular dependencies
- Creates indexes for performance
- Safe to run multiple times (idempotent)
- ⚠️ Note: This creates PUBLIC read access (anyone can view)

### `database_setup_private.sql` ⭐ **RECOMMENDED**
**Private/Family-only setup** - Use this for production:
- Makes ALL content private (authenticated users only)
- Fixes the family member linking issue during Google sign-in
- Only family members who sign in with Google can view content
- Run this INSTEAD OF or AFTER `database_setup_complete.sql`

### `setup_storage.sql`
**Storage bucket setup** - sets up file storage for book covers:
- Creates the `book-covers` bucket
- Sets up storage policies for uploading images
- Run this AFTER running your database setup

## 🚀 Setup Instructions

### Step 1: Main Database Setup

**Option A: Starting Fresh**
1. Go to your [Supabase Dashboard](https://app.supabase.com/)
2. Select your project
3. Navigate to **SQL Editor** (in the left sidebar)
4. Click **"New query"**
5. Open `database_setup_complete.sql` in your code editor
6. Copy the entire contents
7. Paste into the Supabase SQL Editor
8. Click **"Run"** (or press `Cmd+Enter` / `Ctrl+Enter`)

**Option B: Make It Private (Recommended)** ⭐
1. After running the complete setup (or if you already have data)
2. In SQL Editor, click **"New query"**
3. Open `database_setup_private.sql` 
4. Copy the entire contents
5. Paste into the Supabase SQL Editor
6. Click **"Run"**
7. Check the results - all should show `✅ PRIVATE (Authenticated Only)`

This ensures ONLY signed-in family members can view your content!

### Step 2: Storage Setup

**Important**: This step sets up the storage bucket for book cover images.

1. Still in the SQL Editor, click **"New query"**
2. Open `setup_storage.sql`
3. Copy the entire contents
4. Paste into the Supabase SQL Editor
5. Click **"Run"**

**What this does**:
- Creates a public `book-covers` bucket for storing book cover images
- Sets up Row Level Security (RLS) policies:
  - **Public read access**: Anyone can view book covers
  - **Authenticated upload**: Only signed-in users can upload covers
  - **Authenticated update/delete**: Only signed-in users can modify covers

**Note**: The storage policies use `auth.role() = 'authenticated'` to check if users are signed in, which works with your Google OAuth setup.

### Step 3: Enable Google OAuth

1. In Supabase Dashboard, go to **Authentication** → **Providers**
2. Find **Google** and enable it
3. Add your Google OAuth credentials (Client ID and Client Secret)
   - See `OAUTH_SETUP.md` for detailed instructions
4. Set the redirect URL to your app URL (e.g., `http://localhost:3000`)

### Step 4: Update Your App

1. Make sure your `.env` file has the correct Supabase credentials:
   ```
   REACT_APP_SUPABASE_URL=your-project-url
   REACT_APP_SUPABASE_ANON_KEY=your-anon-key
   ```
2. Restart your development server:
   ```bash
   npm start
   ```

## ✅ Testing

1. Open your app at `http://localhost:3000`
2. Clear browser cache/localStorage: In console, run:
   ```javascript
   localStorage.clear();
   location.reload();
   ```
3. Click "Sign In" and sign in with Google
4. Use a Google account that matches an email in the `family_members` table
5. You should see "Welcome, [YourName]!" after signing in

## 🔧 Troubleshooting

### "Infinite recursion detected in policy" Error
- This means old policies with circular dependencies are still active
- Solution: Run `database_setup_complete.sql` again - it drops all old policies first

### "No family member found with email" in Console
- Your Google account email doesn't match any email in the database
- Solution: Update a family member's email in Supabase:
  ```sql
  UPDATE family_members 
  SET email = 'your-google-email@gmail.com' 
  WHERE name = 'Your Name';
  ```

### Sign Out Not Working
- Clear localStorage and try again:
  ```javascript
  localStorage.clear();
  location.reload();
  ```

### Storage Upload Errors

**"StorageApiError: new row violates row-level security policy"**
- This means the RLS policies on `storage.objects` are blocking uploads
- **Solution**: Re-run `setup_storage.sql` to create/update the policies
- Make sure you're signed in with Google OAuth before trying to upload

**"Failed to initialize storage buckets"**
- The app tries to create the bucket on startup
- This error can be safely ignored if the bucket already exists
- Check in Supabase Dashboard → **Storage** to verify the `book-covers` bucket exists

**Images not displaying**
- Book cover images now have a fallback placeholder (colored box with first letter)
- If you see a placeholder instead of a cover:
  1. The book doesn't have a `cover_image` URL set, OR
  2. The URL is broken/invalid
- Use the **"Search Google Books for Cover"** button in the edit form to find and select a cover

## 📸 Working with Book Covers

### Adding or Updating a Book Cover

When editing a book, you have two options for adding a cover image:

**Option 1: Search Google Books (Recommended)**
1. Navigate to the book's edit page
2. Click the **"Search Google Books for Cover"** button
3. A modal will appear showing cover options from Google Books
4. Click on the cover you want to use
5. The cover will be automatically set (no upload needed)

**Option 2: Upload Custom Image**
1. Navigate to the book's edit page
2. Click **"Upload Custom Image"**
3. Select an image file from your computer (max 5MB)
4. The image will be uploaded to Supabase Storage

**Note**: If a book doesn't have a cover, a colorful placeholder with the first letter of the title will be displayed.

## 📊 Database Schema

### Tables

**books**
- Book information (title, author, cover image, etc.)
- Anyone can read, authenticated users can write

**family_members**
- Family member profiles
- Links Google auth users to family members via `user_id`
- Anyone can read (needed for app to check memberships)
- Users can only update their own record

**years**
- Academic years (2019, 2020, 2021, etc.)
- Anyone can read, authenticated users can manage

**recommendations**
- Book recommendations by family members for specific years
- Anyone can read, authenticated users can write

## 🔐 Security Model

### With `database_setup_private.sql` (Recommended) ⭐

- **Private Access**: ONLY authenticated users can view ANY content
- **Authenticated write access**: Signed-in family members can add/edit content
- **App-level authorization**: The `AuthContext.tsx` component checks if users are in the `family_members` table
- **Google OAuth gating**: Only Google accounts with emails in the `family_members` table can sign in

**How it works:**
1. User tries to access your site
2. They see a login page (content is hidden)
3. They sign in with Google
4. App checks if their email exists in `family_members` table
5. If yes: they're linked and can access the site
6. If no: they're automatically signed out

This is **truly private** - even the database itself requires authentication.

### With `database_setup_complete.sql`

- **Public read access**: Anyone with your site URL can view books/recommendations
- **Authenticated write access**: Only signed-in users can add/edit content
- This is useful for testing but not recommended for production

### Why This Approach?

This avoids circular dependencies in database policies while keeping everything secure through multiple layers:
1. **Database layer**: Requires authentication (with private setup)
2. **App layer**: Validates email exists in family_members table
3. **OAuth layer**: Only allows Google sign-ins

## 📝 Notes

- The app automatically links Google sign-ins to family members by email
- Only users with emails in the `family_members` table can access the app
- Admin status is stored in the `is_admin` column
- All timestamps use timezone-aware timestamps

