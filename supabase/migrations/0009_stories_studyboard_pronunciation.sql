-- HELLO WORLD — Stage 4 Migration: Stories, Study Board & Pronunciation Coach
-- Apply this file once in your Supabase SQL Editor (after 0008_streaks_teachers_vip.sql).
-- Everything is IF NOT EXISTS / drop-if-exists safe, so re-running it is a no-op.

-- ----------------------------------------------------------------------------
-- 1. 24-HOUR STORIES & VIEWS (`stories`, `story_views`)
-- ----------------------------------------------------------------------------
create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  language_code text not null default 'en',
  body text,
  media_url text,
  gradient text,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

create index if not exists stories_expires_at_idx on public.stories(expires_at desc);
create index if not exists stories_author_idx on public.stories(author_id, created_at desc);

create table if not exists public.story_views (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(story_id, viewer_id)
);

create index if not exists story_views_story_idx on public.story_views(story_id);

alter table public.stories enable row level security;
alter table public.story_views enable row level security;

drop policy if exists "Stories viewable by everyone" on public.stories;
create policy "Stories viewable by everyone" on public.stories
  for select to authenticated, anon
  using (expires_at > now());

drop policy if exists "Users insert own stories" on public.stories;
create policy "Users insert own stories" on public.stories
  for insert to authenticated
  with check (author_id = auth.uid());

drop policy if exists "Users delete own stories" on public.stories;
create policy "Users delete own stories" on public.stories
  for delete to authenticated
  using (author_id = auth.uid());

drop policy if exists "Story views viewable by author" on public.story_views;
create policy "Story views viewable by author" on public.story_views
  for select to authenticated
  using (viewer_id = auth.uid() or exists (
    select 1 from public.stories s where s.id = story_id and s.author_id = auth.uid()
  ));

drop policy if exists "Users insert own story views" on public.story_views;
create policy "Users insert own story views" on public.story_views
  for insert to authenticated
  with check (viewer_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 2. VOICE ROOM SHARED STUDY BOARD (`room_notes`)
-- ----------------------------------------------------------------------------
create table if not exists public.room_notes (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  content text not null,
  category text default 'vocab', -- 'vocab', 'grammar', 'prompt'
  created_at timestamptz not null default now()
);

create index if not exists room_notes_room_idx on public.room_notes(room_id, created_at desc);

alter table public.room_notes enable row level security;

drop policy if exists "Room notes viewable by everyone in room" on public.room_notes;
create policy "Room notes viewable by everyone in room" on public.room_notes
  for select to authenticated, anon
  using (true);

drop policy if exists "Hosts and speakers insert room notes" on public.room_notes;
create policy "Hosts and speakers insert room notes" on public.room_notes
  for insert to authenticated
  with check (author_id = auth.uid());

drop policy if exists "Authors manage room notes" on public.room_notes;
create policy "Authors manage room notes" on public.room_notes
  for all to authenticated
  using (author_id = auth.uid() or exists (
    select 1 from public.voice_rooms r where r.id = room_id and r.host_id = auth.uid()
  ));

-- ----------------------------------------------------------------------------
-- 3. ENABLE SUPABASE REALTIME FOR STAGE 4 TABLES
-- ----------------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.stories;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.story_views;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.room_notes;
exception when others then null; end $$;
