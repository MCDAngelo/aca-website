# Authentication & Family Member Integration Guide

This guide explains how to ensure that when users sign in (Google OAuth or Magic Link), they are properly linked to family member records in your database.

## The Issue

When users sign in with OAuth, the system needs to:
1. Create a user in Supabase Auth
2. Link that user to an existing family member record in your database
3. Ensure they have proper permissions to add and edit books
4. **Only allow authorized family members** (not just anyone with an OAuth account)

## Solution Components

We've made the following changes to fix this issue:

1. **Updated AuthContext**: Links sign-ins to existing family members based on email address
2. **Updated Database Permissions**: Modified security policies to allow any authenticated family member to add/edit books
3. **Multiple Sign-In Methods**: Support for Google OAuth and Magic Link (email-based passwordless authentication)

## How It Works

The system uses **email-based validation** to ensure only authorized users can access the application:

1. When a user signs in (via Google or Magic Link), the system checks their email address
2. It looks for a family member record with a matching email address
3. If found, it links the authenticated user to that family member record
4. If not found, the user is automatically signed out and denied access

This ensures that only family members whose email addresses are in the database can access the application.

## Supported Sign-In Methods

### Google OAuth
Sign in with any Google/Gmail account. Fast and convenient for users with Google accounts.

### Magic Link (Email)
Sign in with any email address (Gmail, Hotmail, Outlook, Yahoo, etc.). The system sends a one-time secure link to the user's email. No password required!

**Benefits of Magic Link:**
- ✅ Works with any email provider (Hotmail, Outlook, Gmail, Yahoo, etc.)
- ✅ No passwords to remember or manage
- ✅ More secure than passwords
- ✅ Easier to set up than OAuth providers
- ✅ Links expire after 1 hour for security

## Steps to Implement

### 1. Ensure Family Members Have Email Addresses in Database

Before users can sign in with Google, make sure their email addresses are in the `family_members` table:

```sql
-- Check existing family members
SELECT name, email FROM family_members;

-- Add or update email addresses as needed
UPDATE family_members 
SET email = 'user@example.com' 
WHERE name = 'User Name';
```

**Important**: The email address in the database must match the OAuth account email exactly.

### 2. Enable Authentication Providers in Supabase

#### Google OAuth Setup
1. Log in to your [Supabase Dashboard](https://app.supabase.io)
2. Select your project
3. Go to **Authentication** → **Providers**
4. Find **Google** and enable it
5. Add your Google OAuth credentials (Client ID and Client Secret)
6. Set the redirect URL to your app URL (e.g., `http://localhost:3000`)

#### Magic Link Setup (Email)
1. In the same **Authentication** → **Providers** section
2. Find **Email** and make sure it's enabled (it's usually enabled by default)
3. Under **Email Templates**, you can customize the magic link email if desired
4. **Important**: Make sure "Enable Email Confirmations" is ON
5. The "Confirm email" template is what users will receive

**Note**: Magic Link authentication works with ANY email provider - no additional setup required!

### 3. Update the AuthContext Component

We've enhanced the `AuthContext.tsx` file to:
- Support both Google OAuth and Magic Link sign-ins
- Look up a family member record by the authenticated user's email address
- Link the authenticated user to the matching family member record
- Automatically sign out unauthorized users who don't have a matching email

### 4. Fix Database Permissions

You need to run the SQL script to update the permissions in your Supabase database:

1. Log in to your [Supabase Dashboard](https://app.supabase.io)
2. Select your project
3. Go to the SQL Editor
4. Copy the contents of the `fix_permissions.sql` file we've created
5. Paste it into the SQL Editor
6. Run the script

This will update the Row Level Security policies to allow any authenticated family member to add/edit books.

## Testing the Fix

1. Make sure your email address is in the `family_members` table
2. Restart your development server: `npm start`
3. Open your application in an incognito/private browser window
4. Try signing in with either method:
   - **Google OAuth**: Click "Sign in with Google" button
   - **Magic Link**: Enter an email and click "Send magic link"
5. You should now be able to:
   - See the "Add Book" link in the navigation
   - Access the Add Book page
   - Add and edit books

### Testing Magic Link Flow

1. Enter an email address that's in the `family_members` table
2. Click "Send magic link"
3. Check that email inbox
4. Click the link in the email (it will redirect to your app)
5. You should be automatically signed in

**Note**: Magic links expire after 1 hour for security.

### Testing Unauthorized Access

To verify security is working:
1. Try signing in with an email that's NOT in the `family_members` table
2. You should be automatically signed out
3. Check the browser console for the message: "This account is not authorized to access this application"

### Testing Both Sign-In Methods

Test that both authentication methods work correctly:
1. Sign in with Google → should work if email is in database
2. Sign out
3. Sign in with Magic Link using the same email → should work and link to the same family member record
4. Both methods should link to the same family member if they use the same email address

## Troubleshooting

If you still encounter issues:

1. **"No family member found with email" error**:
   - Verify the email in the database matches your authenticated email exactly (case-sensitive)
   - Check for typos in the email address
   - Run: `SELECT name, email FROM family_members WHERE email = 'your@email.com';`

2. **Signed out immediately after login**:
   - This means your email isn't in the `family_members` table
   - Add your email to the database or use a different account

3. **Magic link not arriving**:
   - Check spam/junk folder
   - Verify the email address is correct
   - In Supabase, go to **Authentication** → **Email Templates** to check if emails are being sent
   - Check Supabase logs for email sending errors
   - For development, you can use a service like [Ethereal Email](https://ethereal.email/) or check Supabase's "Email Preview" feature

4. **Magic link expired or invalid**:
   - Links expire after 1 hour
   - Request a new magic link
   - Make sure you're clicking the most recent link (not an old one)

5. **Other errors**:
   - Check the browser console for detailed error messages
   - Verify that the SQL script ran successfully in Supabase
   - Confirm that Email authentication is enabled in Supabase

## Understanding the Changes

The core of this fix involves three key components:

1. **Multiple authentication methods**:
   ```typescript
   // Google OAuth
   const signInWithGoogle = async () => {
     await supabase.auth.signInWithOAuth({
       provider: 'google',
       options: { redirectTo: window.location.origin }
     });
   };
   
   // Magic Link (Email)
   const signInWithMagicLink = async (email: string) => {
     await supabase.auth.signInWithOtp({
       email,
       options: { emailRedirectTo: window.location.origin }
     });
   };
   ```

2. **Email-based family member linking**:
   ```typescript
   // When a user signs in with ANY method (Google or Magic Link), we:
   // 1. Check if their email matches a family member
   // 2. Link them if there's a match
   // 3. Sign them out if no match (unauthorized)
   
   if (event === 'SIGNED_IN') {
     await fetchOrCreateFamilyMember(session.user.id, session.user);
   }
   
   // Inside the function:
   const { data: memberByEmail } = await supabase
     .from('family_members')
     .select('*')
     .eq('email', userEmail)
     .maybeSingle();
   
   if (memberByEmail) {
     // Link the accounts
     await supabase
       .from('family_members')
       .update({ user_id: userId })
       .eq('id', memberByEmail.id);
   } else {
     // Unauthorized - sign them out
     await supabase.auth.signOut();
   }
   ```

3. **Updated database permissions**:
   ```sql
   -- Changed from admin-only to any family member:
   CREATE POLICY "Allow family member insert for books"
     ON books FOR INSERT WITH CHECK (
       auth.uid() IN (SELECT user_id FROM family_members)
     );
   ```

These changes ensure that:
- Only family members with registered email addresses can access the application
- Users can sign in with Google OAuth OR use a magic link with any email address (Gmail, Hotmail, Outlook, Yahoo, etc.)
- Once authenticated, family members can add and edit books without requiring admin privileges
- Random users cannot gain unauthorized access
- No passwords needed - magic links are more secure and easier to use 