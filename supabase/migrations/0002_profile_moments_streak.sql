-- HELLO WORLD — Persistent Profile, Profile Likes, Daily Streak & Pinned Moments
-- Apply this file once in your Supabase SQL Editor (after 0001_initial_schema.sql).
-- Everything is IF NOT EXISTS / drop-if-exists safe, so re-running it is a no-op.
--
-- Features enabled:
--   * `profile_likes`  — the 👍 Likes pill on /profile/[id].
--   * `daily_activity` — one row per user per day, powers the 🔥 streaks.
--   * `moments.is_pinned` + `image_url` — pinned badge & optional photo moments.
--   * Extra `profiles` columns (gender, city, headline, avatar_url, …) used by
--     the HelloTalk-style profile page with graceful fallbacks in the UI.
--
-- Already present in 0001 (kept here as no-op guards so this file is safe to
-- run on a project where 0001 was edited): follows, moments, moment_likes,
-- comments (read as `moment_comments` in the brief, `comments` in the schema).

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Extra profiles columns (all nullable / defaulted => backward compatible)
-- ----------------------------------------------------------------------------
alter table public.profiles add column if not exists gender text;
alter table public.profiles add column if not exists city text;
alter table public.profiles add column if not exists headline text
  check (headline is null or char_length(headline) <= 140);
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists photo_url text;
alter table public.profiles add column if not exists profile_photo_url text;
alter table public.profiles add column if not exists native_language text;
alter table public.profiles add column if not exists target_language text;
alter table public.profiles add column if not exists learning_language text;
alter table public.profiles add column if not exists proficiency_level smallint
  check (proficiency_level is null or (proficiency_level between 1 and 5));
alter table public.profiles add column if not exists onboarding_completed boolean not null default false;

-- Gender badge values emitted by the clients ("Male", "Female", "male", "female", …).
-- A check constraint would fight the various casings already in use, so the
-- column is intentionally unconstrained text.

-- ----------------------------------------------------------------------------
-- 2. Profile likes (👍 pill) — one like per liker, self-likes allowed like
--    HelloTalk so you can see your own count working immediately.
-- ----------------------------------------------------------------------------
create table if not exists public.profile_likes (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  liker_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, liker_id)
);
create index if not exists profile_likes_profile_created_idx
  on public.profile_likes(profile_id, created_at desc);
create index if not exists profile_likes_liker_idx
  on public.profile_likes(liker_id);

-- ----------------------------------------------------------------------------
-- 3. Daily activity / check-ins (🔥 streak source of truth)
-- ----------------------------------------------------------------------------
create table if not exists public.daily_activity (
  user_id uuid not null references public.profiles(id) on delete cascade,
  activity_date date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, activity_date)
);
create index if not exists daily_activity_user_date_idx
  on public.daily_activity(user_id, activity_date desc);

-- ----------------------------------------------------------------------------
-- 4. Moments extensions: pinned badge + optional photo + edited timestamp
-- ----------------------------------------------------------------------------
alter table public.moments add column if not exists is_pinned boolean not null default false;
alter table public.moments add column if not exists image_url text;
alter table public.moments add column if not exists media_url text;
create index if not exists moments_author_pinned_created_idx
  on public.moments(author_id, is_pinned desc, created_at desc);

-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- 6. Row Level Security for the new tables
-- ----------------------------------------------------------------------------
alter table public.profile_likes enable row level security;
alter table public.daily_activity enable row level security;

-- Profile likes: readable by signed-in users (so counts render), writable only
-- as yourself. Insert is limited by primary-key uniqueness (one like each).
drop policy if exists "Profile likes readable" on public.profile_likes;
create policy "Profile likes readable" on public.profile_likes
  for select to authenticated using (true);

drop policy if exists "Users like profiles as themselves" on public.profile_likes;
create policy "Users like profiles as themselves" on public.profile_likes
  for insert to authenticated
  with check (liker_id = auth.uid());

drop policy if exists "Users unlike as themselves" on public.profile_likes;
create policy "Users unlike as themselves" on public.profile_likes
  for delete to authenticated
  using (liker_id = auth.uid());

-- Daily activity: own rows only (streak math happens client-side on the
-- owner's own dates; other users' streaks are derived from their own
-- profile-page load, which records their check-in when they view it).
drop policy if exists "Users view own activity" on public.daily_activity;
create policy "Users view own activity" on public.daily_activity
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "Users record own activity" on public.daily_activity;
create policy "Users record own activity" on public.daily_activity
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users update own activity" on public.daily_activity;
create policy "Users update own activity" on public.daily_activity
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Note: `follows`, `moments`, `moment_likes` and `comments` policies already
-- exist from 0001_initial_schema.sql and are intentionally left untouched.

-- ----------------------------------------------------------------------------
-- 7. Realtime (optional, best-effort) so like/follow counts update live
-- ----------------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.profile_likes;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.daily_activity;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.follows;
exception when others then null; end $$;

-- 5. No-op guards for tables created by 0001 but named in the brief
-- ----------------------------------------------------------------------------
create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  followed_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index if not exists follows_followed_idx on public.follows(followed_id, created_at desc);
create index if not exists follows_follower_idx on public.follows(follower_id, created_at desc);

-- `moment_comments` is the brief's name for the existing `comments` table.
-- We do NOT duplicate it: the app reads/writes `comments` (and falls back to
-- `moment_comments` only if `comments` is missing). The view below keeps the
-- brief's name queryable and keeps PostgREST's schema cache honest.
create or replace view public.moment_comments as
  select id, moment_id, author_id, parent_id, body, is_correction, created_at, deleted_at
  from public.comments;
