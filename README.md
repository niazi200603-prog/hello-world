# HELLO WORLD — Global Language Exchange Platform

**HELLO WORLD** is a full-stack language exchange social web application built with Next.js, TypeScript, and Supabase.

## Included Features
- **Authentication:** Sign up, log in, email confirmation, password reset, and secure logout.
- **Safety & Age-Cohort Isolation:** Automatic separation of Teen (13–17) and Adult (18+) accounts at the PostgreSQL database policy level, one-click user blocking, confidential reporting, and zero public GPS location sharing.
- **Partner Discovery:** Search and filter language partners by native language, target language, country, and proficiency level, plus partner connection requests.
- **Real-Time Messaging & Corrections:** 1-on-1 chat powered by Supabase Realtime, inline sentence corrections with grammar tips, browser text-to-speech pronunciation, and one-click saving of chat phrases to your Vocabulary Notebook.
- **Community Moments Feed:** Publish language posts, like, comment, and reply with highlighted Language Corrections.
- **Vocabulary Notebook & Flashcards:** Save words, rate mastery (1–5), listen to pronunciation, and practise with flashcards.
- **Admin Moderation Queue:** Built-in review dashboard for accounts with `is_admin = true`.

---

## Simple 3-Step Deployment Guide (No Coding Required)

### Step 1: Set Up Your Supabase Database
1. Log in to [Supabase](https://supabase.com) and open your **`hello-world`** project (create one on the Free plan in the Singapore region if you haven't yet).
2. In the left sidebar, click **SQL Editor** → **New query**.
3. Open the file `supabase/migrations/0001_initial_schema.sql` from this folder, copy everything inside it, paste it into the Supabase SQL Editor, and click **Run**.
4. Go to **Project Settings** (gear icon) → **API** and copy two values:
   - **Project URL**
   - **anon / public key** *(Never share or expose your `service_role` key.)*

### Step 2: Publish Your Website (Vercel or Cloudflare Pages)
1. Upload this `hello-world` folder to a free GitHub repository (using GitHub Desktop or uploading via GitHub.com).
2. Sign in to [Vercel](https://vercel.com) (recommended for Next.js, free tier) or Cloudflare Pages and click **Add New Project** → select your GitHub repository.
3. Set the **Root Directory** to `apps/web` (or leave as root, since `vercel.json` is preconfigured).
4. Add these two **Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL` = *(paste your Supabase Project URL)*
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = *(paste your Supabase anon public key)*
5. Click **Deploy**. Your website will be live in ~2 minutes!

### Step 3: Connect Your Live Website URL in Supabase
1. Copy your new live website URL (for example `https://hello-world-app.vercel.app`).
2. In Supabase, go to **Authentication** → **URL Configuration**.
3. Paste your live URL into **Site URL** and add `https://your-site.vercel.app/**` to **Redirect URLs**, then click **Save**.
