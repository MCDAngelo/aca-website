# Quick OAuth Configuration Reference

## 🎯 Your Production Domain
```
https://the-aca-archive.ca
```

## 📝 Copy-Paste Ready URLs

### For Supabase Dashboard
**Authentication → URL Configuration**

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

---

### For Google Cloud Console OAuth Consent Screen
**APIs & Services → OAuth consent screen**

**Application home page:**
```
https://the-aca-archive.ca
```

**Privacy policy link:**
```
https://the-aca-archive.ca/privacy
```

**Terms of service link:**
```
https://the-aca-archive.ca/terms
```

**Authorized domains:**
```
the-aca-archive.ca
supabase.co
```

---

### For Google OAuth Credentials
**APIs & Services → Credentials → OAuth 2.0 Client ID**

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

> ⚠️ **Replace `[YOUR-SUPABASE-REF]`** with your Supabase project ID (e.g., `abcdefg`)

---

## 🔍 Find Your Supabase Reference

Your Supabase URL looks like:
```
https://abcdefg.supabase.co
```

The reference is: `abcdefg`

So your callback URL becomes:
```
https://abcdefg.supabase.co/auth/v1/callback
```

---

## ⚡ Quick Links

- 🔐 [Google Cloud Console](https://console.cloud.google.com/)
- 🗄️ [Supabase Dashboard](https://app.supabase.com/)
- 🔍 [Google Search Console](https://search.google.com/search-console) (for domain verification)

---

## 📚 Full Documentation

- **Setup Guide:** `GOOGLE_OAUTH_SETUP.md`
- **Verification Checklist:** `VERIFICATION_CHECKLIST.md`
- **Complete Summary:** `OAUTH_REDIRECT_SETUP.md`

