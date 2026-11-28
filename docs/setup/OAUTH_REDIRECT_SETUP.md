# OAuth Redirect URLs Setup Summary

This document summarizes the OAuth redirect URL configuration for The ACA Archive at `https://the-aca-archive.ca`.

## ✅ What's Been Completed

### 1. Privacy Policy & Terms Pages Created
- ✅ **Privacy Policy:** `/privacy` - Comprehensive privacy policy covering all data collection and usage
- ✅ **Terms of Service:** `/terms` - Complete terms of service for the family app
- ✅ **Footer Links:** Added to site footer for easy access
- ✅ **Google Compliant:** Both pages meet Google's OAuth verification requirements

### 2. Browser Tab & Branding Fixed
- ✅ **Page Title:** Changed from "React App" to "ACA Archive - Family Book Recommendations"
- ✅ **Meta Description:** Updated with proper app description
- ✅ **App Icons:** Replaced default React logos with ACA logo
- ✅ **Manifest:** Updated with proper app name and theme colors

### 3. Documentation Created
- ✅ **GOOGLE_OAUTH_SETUP.md** - Step-by-step guide for Testing Mode setup
- ✅ **VERIFICATION_CHECKLIST.md** - Complete checklist for future verification
- ✅ **This file** - Summary of OAuth redirect configuration

## 🔧 What You Need to Configure

### In Supabase Dashboard

**Location:** [Supabase Dashboard](https://app.supabase.com/) → Your Project → **Authentication** → **URL Configuration**

**Site URL:**
```
https://the-aca-archive.ca
```

**Redirect URLs:**
```
http://localhost:3000/**
https://the-aca-archive.ca/**
https://www.the-aca-archive.ca/**
```

### In Google Cloud Console

**Location:** [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services** → **OAuth consent screen**

#### OAuth Consent Screen Configuration

**App Information:**
- **App name:** `ACA Archive`
- **User support email:** Your email
- **Application home page:** `https://the-aca-archive.ca`
- **Privacy policy link:** `https://the-aca-archive.ca/privacy`
- **Terms of service link:** `https://the-aca-archive.ca/terms`

**Authorized domains:**
```
the-aca-archive.ca
supabase.co
```

**Developer contact information:** Your email

#### OAuth Credentials Configuration

**Location:** [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services** → **Credentials** → Your OAuth 2.0 Client ID

**Authorized JavaScript origins:**
```
http://localhost:3000
https://the-aca-archive.ca
https://www.the-aca-archive.ca
https://[YOUR-SUPABASE-REF].supabase.co
```

**Authorized redirect URIs:**
```
http://localhost:3000
https://the-aca-archive.ca
https://www.the-aca-archive.ca
https://[YOUR-SUPABASE-REF].supabase.co/auth/v1/callback
```

> **Important:** Replace `[YOUR-SUPABASE-REF]` with your actual Supabase project reference ID.
> 
> Find it in your Supabase URL: `https://XXXXX.supabase.co` (use the XXXXX part)

## 📋 Testing Mode Setup (Recommended)

For immediate family access without verification:

1. Set **Publishing status** to "Testing" in Google Cloud Console
2. Add family members' email addresses to **Test users** list
3. Family members can sign in immediately (with a one-time warning screen)
4. Supports up to 100 users - perfect for family use!

**See:** `GOOGLE_OAUTH_SETUP.md` for detailed step-by-step instructions.

## 🎯 Future Verification (Optional)

When you're ready to remove the "unverified app" warning:

1. Verify domain ownership in Google Search Console
2. Ensure all OAuth settings are complete
3. Click "Publish App" in Google Cloud Console
4. Wait 1-3 weeks for Google's review
5. Respond to any verification requests promptly

**See:** `VERIFICATION_CHECKLIST.md` for complete verification guide.

## 🔍 How to Find Your Supabase Project Reference

Your Supabase project reference is in your Supabase URL:

```
https://abcdefghijk.supabase.co
        ^^^^^^^^^^^
        This part!
```

You can find it:
1. In your Supabase Dashboard URL
2. In your `.env` file as `REACT_APP_SUPABASE_URL`
3. In Supabase Dashboard → Settings → API

## ✨ What's Different Now

### Before:
- ❌ Browser tab showed "React App" with React logo
- ❌ No Privacy Policy or Terms pages
- ❌ Not ready for OAuth verification
- ❌ Generic branding

### After:
- ✅ Browser tab shows "ACA Archive - Family Book Recommendations" with ACA logo
- ✅ Complete Privacy Policy at `/privacy`
- ✅ Complete Terms of Service at `/terms`
- ✅ Ready for Google OAuth verification (when you want it)
- ✅ Professional branding throughout
- ✅ Footer links to legal pages
- ✅ Comprehensive documentation

## 🚀 Next Steps

1. **Deploy your updated app** to `https://the-aca-archive.ca`
2. **Follow `GOOGLE_OAUTH_SETUP.md`** to configure Testing Mode
3. **Test the OAuth flow** with a family member
4. **Add all family members** as test users in Google Cloud Console
5. **(Optional)** Submit for verification later using `VERIFICATION_CHECKLIST.md`

## 📞 Quick Reference Links

- **Your Website:** https://the-aca-archive.ca
- **Privacy Policy:** https://the-aca-archive.ca/privacy
- **Terms of Service:** https://the-aca-archive.ca/terms
- **Supabase Dashboard:** https://app.supabase.com/
- **Google Cloud Console:** https://console.cloud.google.com/
- **Google Search Console:** https://search.google.com/search-console

## 🎉 Summary

You're all set! Your app now has:
- ✅ Professional branding in browser tabs
- ✅ Legal pages required for OAuth verification
- ✅ Clear documentation for setup and verification
- ✅ Everything needed for Testing Mode (immediate family access)
- ✅ Everything needed for future verification (when you're ready)

**Recommended:** Start with Testing Mode for immediate family access, then submit for verification later if you want to remove the warning screen.

---

**Created:** December 2025  
**Domain:** https://the-aca-archive.ca

