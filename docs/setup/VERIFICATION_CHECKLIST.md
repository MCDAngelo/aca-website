# Google OAuth Verification Checklist

Use this checklist when you're ready to submit your app for Google OAuth verification to remove the "unverified app" warning screen.

## ✅ Before You Submit

### 1. Pages Required (Already Complete! ✓)

- ✅ **Homepage:** `https://the-aca-archive.ca` ✓
- ✅ **Privacy Policy:** `https://the-aca-archive.ca/privacy` ✓
- ✅ **Terms of Service:** `https://the-aca-archive.ca/terms` ✓

### 2. Domain Verification

- [ ] **Verify domain ownership in Google Search Console**
  1. Go to [Google Search Console](https://search.google.com/search-console)
  2. Add property: `https://the-aca-archive.ca`
  3. Complete verification (DNS, HTML file, or HTML tag method)
  4. Verification must be done by a Project Owner or Editor on your GCP project

### 3. Privacy Policy Requirements

Your Privacy Policy page already includes all required elements:

- ✅ Clear description of what data is collected
- ✅ How data is used
- ✅ How data is shared (or not shared)
- ✅ User rights and choices
- ✅ Links to third-party privacy policies (Google, Supabase)
- ✅ Contact information
- ✅ Hosted on your verified domain

### 4. Homepage Requirements

Verify your homepage includes:

- [ ] Clear description of what the app does
- [ ] Privacy Policy link in footer (Already added! ✓)
- [ ] Terms of Service link in footer (Already added! ✓)
- [ ] App branding and name
- [ ] Not just a login page (should have content)

### 5. OAuth Consent Screen Configuration

In [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services** → **OAuth consent screen**, ensure:

- [ ] **App name:** Set to "ACA Archive" or "The ACA Archive"
- [ ] **User support email:** Valid email address
- [ ] **App logo:** (Optional but recommended) Upload ACA logo
- [ ] **Application home page:** `https://the-aca-archive.ca`
- [ ] **Privacy policy link:** `https://the-aca-archive.ca/privacy`
- [ ] **Terms of service link:** `https://the-aca-archive.ca/terms`
- [ ] **Authorized domains:** Includes `the-aca-archive.ca` and `supabase.co`
- [ ] **Developer contact information:** Valid email address

### 6. Scopes

For basic sign-in (what you're using), you only need:

- ✅ `openid`
- ✅ `.../auth/userinfo.email`
- ✅ `.../auth/userinfo.profile`

These are **non-sensitive scopes** and have the fastest verification process.

### 7. Branding Guidelines

Ensure your "Sign in with Google" button follows [Google's branding guidelines](https://developers.google.com/identity/branding-guidelines):

- [ ] Uses official Google branding (text, colors, logo)
- [ ] Clear and not misleading
- [ ] Appropriate size and placement

Check your `LoginPage.tsx` - it should already comply!

### 8. Project Contact Information

In [Google Cloud Console](https://console.cloud.google.com/):

- [ ] Verify project owner/editor contact information is up-to-date
- [ ] Ensure you can receive emails at the registered address
- [ ] Add additional contacts if needed

## 📝 Submission Process

### Step 1: Change Publishing Status

1. Go to **APIs & Services** → **OAuth consent screen**
2. Click **"Publish App"** button
3. This will automatically submit your app for verification

### Step 2: What to Expect

**Timeline:**
- Initial review: 3-7 business days
- You'll receive an email from Google with the status

**Possible Outcomes:**
1. ✅ **Approved** - Your app is verified! No more warning screens.
2. ⚠️ **Needs more info** - Google may ask for clarifications (respond promptly)
3. ❌ **Rejected** - Google will explain why; you can fix issues and resubmit

### Step 3: Monitor Your Email

Google will contact you at:
- Your developer contact email
- Project owner/editor emails

**Important:** Respond promptly to any verification requests (usually within 7 days).

## 📋 Common Verification Questions

Google may ask:

**Q: "What is the purpose of your application?"**
> A: "The ACA Archive is a private family website for tracking annual book recommendations among family members. It uses Google OAuth for secure, email-based authentication to ensure only authorized family members can access the shared book archive."

**Q: "How many users will use this application?"**
> A: "Approximately [X] family members" (be honest about your family size)

**Q: "Why do you need access to user email and profile information?"**
> A: "We use email addresses to authenticate and authorize family members. Email addresses are matched against a pre-approved list of family members in our database. Profile information is used to display user names and pictures for a personalized family experience."

## ⚠️ Common Rejection Reasons (And How to Avoid Them)

1. **"Domain not verified"**
   - **Fix:** Verify ownership in Google Search Console first

2. **"Privacy policy doesn't match requirements"**
   - **Fix:** Ensure it's hosted on your domain and linked from homepage (already done!)

3. **"Homepage doesn't adequately describe the app"**
   - **Fix:** Add a clear description of what the app does on the homepage

4. **"Broken links"**
   - **Fix:** Test all links (Privacy, Terms, homepage) before submitting

5. **"Incomplete OAuth consent screen"**
   - **Fix:** Fill in all required fields in Google Cloud Console

## 🎯 Quick Pre-Submission Checklist

Before clicking "Publish App", verify:

- [ ] Privacy Policy link works: `https://the-aca-archive.ca/privacy` ✓
- [ ] Terms link works: `https://the-aca-archive.ca/terms` ✓
- [ ] Homepage is live: `https://the-aca-archive.ca` ✓
- [ ] Domain is verified in Google Search Console
- [ ] OAuth consent screen is complete
- [ ] "Sign in with Google" button follows branding guidelines
- [ ] App is working correctly in Testing Mode
- [ ] You can receive emails at your registered contact address

## 💡 Pro Tips

1. **Take screenshots** of your app's OAuth flow before submitting
2. **Document your setup** (you've already got great documentation!)
3. **Test thoroughly** in Testing Mode before submitting for verification
4. **Respond quickly** to Google's requests (usually within 7 days)
5. **Be patient** - verification usually takes 1-3 weeks

## 🚀 Alternative: Stay in Testing Mode

**Consider keeping your app in Testing Mode if:**

- ✅ You have fewer than 100 family members (you probably do!)
- ✅ Family members don't mind clicking through one warning screen
- ✅ You want immediate updates without re-verification
- ✅ This is truly a private family app

**Benefits of staying in Testing Mode:**
- No verification waiting time
- No re-verification needed for changes
- Just as secure and functional
- Perfect for family use

## 📞 Need Help?

If verification is rejected:
1. Read Google's feedback carefully
2. Address each point they mention
3. Update your app/settings as needed
4. Resubmit with a note explaining what you fixed

## Resources

- [Google OAuth Verification Requirements](https://support.google.com/cloud/answer/13464321)
- [Google Branding Guidelines](https://developers.google.com/identity/branding-guidelines)
- [Google Search Console](https://search.google.com/search-console)
- [Google Cloud Console](https://console.cloud.google.com/)

---

**Remember:** For a family app with basic OAuth scopes, verification is straightforward! The pages are ready, you just need to verify your domain and submit when you're ready.

**Last Updated:** December 2025

