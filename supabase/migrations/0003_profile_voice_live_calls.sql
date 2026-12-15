-- HELLO WORLD — Profile Extensions, Voice Rooms, Live Streams & 1-on-1 Calls
-- Apply this file once in your Supabase SQL Editor (after 0002_profile_moments_streak.sql).
-- Everything is IF NOT EXISTS / drop-if-exists safe, so re-running it is a no-op.
--
-- Features enabled:
--   * `profiles.birthday` / `show_age` / `show_city` / `show_country` — the
--     HelloTalk-style profile page + Privacy toggles (gender/city/avatar_url
--     already arrived in 0002 and are re-guarded here).
--   * `voice_rooms` + `voice_room_participants` — Presence/WebRTC voice rooms.
--   * `live_streams` + `live_comments` — host-publish live streams.
--   * `call_sessions` — durable log of 1-on-1 voice/video calls.
--
-- NOTE: keep FK names `voice_rooms_host_id_fkey` / `live_streams_host_id_fkey`
-- (Postgres defaults) — the web client addresses them explicitly in selects.

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Extra profiles columns (birthday/show_age were requested by types.ts and
--    lib/profile.ts as the "20261216" schema; show_city/show_country back the
--    Privacy switches without erasing the underlying values).
-- ----------------------------------------------------------------------------
alter table public.profiles add column if not exists gender text;
alter table public.profiles add column if not exists city text;
alter table public.profiles add column if not exists birthday date;
alter table public.profiles add column if not exists show_age boolean not null default true;
alter table public.profiles add column if not exists show_city boolean not null default true;
alter table public.profiles add column if not exists show_country boolean not null default true;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists photo_url text;
alter table public.profiles add column if not exists profile_photo_url text;

-- `birthday` is the profile-page alias of `birth_date`: keep the two in sync
-- either way around so every client reads the same value.
create or replace function public.sync_profile_birthday()
returns trigger
language plpgsql
as $$
begin
  if new.birth_date is not null and (new.birthday is null or new.birthday is distinct from new.birth_date) then
    new.birthday := new.birth_date;
  elsif new.birthday is not null and (new.birth_date is null or new.birth_date is distinct from new.birthday) then
    new.birth_date := new.birthday;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_sync_birthday on public.profiles;
create trigger profiles_sync_birthday
  before insert or update on public.profiles
  for each row execute function public.sync_profile_birthday();

update public.profiles set birthday = birth_date
where birthday is null and birth_date is not null;

-- ----------------------------------------------------------------------------
-- 2. Voice rooms + seats (RLS mirrors the app's own presence rules: anyone
--    signed in can browse/join; only the host creates/closes a room and may
--    moderate seats; a participant only ever writes their own seat row).
-- ----------------------------------------------------------------------------
create table if not exists public.voice_rooms (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  language_code text,
  topic text check (topic is null or char_length(topic) <= 80),
  is_live boolean not null default false,
  listener_count int not null default 0 check (listener_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists voice_rooms_live_created_idx
  on public.voice_rooms(is_live, created_at desc);
create index if not exists voice_rooms_host_idx
  on public.voice_rooms(host_id);

create table if not exists public.voice_room_participants (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.voice_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seat_index int check (seat_index is null or (seat_index between 0 and 5)),
  is_speaker boolean not null default false,
  is_muted boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (room_id, user_id)
);
create index if not exists voice_room_participants_room_idx
  on public.voice_room_participants(room_id, seat_index);
create index if not exists voice_room_participants_user_idx
  on public.voice_room_participants(user_id);

-- ----------------------------------------------------------------------------
-- 3. Live streams + comments (host publishes; viewers only comment/counted).
-- ----------------------------------------------------------------------------
create table if not exists public.live_streams (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  language_code text,
  category text check (category is null or char_length(category) <= 60),
  is_live boolean not null default false,
  viewer_count int not null default 0 check (viewer_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists live_streams_live_created_idx
  on public.live_streams(is_live, created_at desc);
create index if not exists live_streams_host_idx
  on public.live_streams(host_id);

create table if not exists public.live_comments (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists live_comments_stream_created_idx
  on public.live_comments(stream_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 4. 1-on-1 call sessions (durable log; WebRTC signaling itself is broadcast).
-- ----------------------------------------------------------------------------
create table if not exists public.call_sessions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  caller_id uuid not null references public.profiles(id) on delete cascade,
  callee_id uuid not null references public.profiles(id) on delete cascade,
  call_type text not null default 'voice' check (call_type in ('voice','video')),
  status text not null default 'ringing'
    check (status in ('ringing','active','ended','declined','missed')),
  started_at timestamptz,
  ended_at timestamptz,
  duration_seconds int check (duration_seconds is null or duration_seconds >= 0),
  created_at timestamptz not null default now(),
  check (caller_id <> callee_id)
);
create index if not exists call_sessions_conversation_created_idx
  on public.call_sessions(conversation_id, created_at desc);
create index if not exists call_sessions_caller_idx on public.call_sessions(caller_id);
create index if not exists call_sessions_callee_idx on public.call_sessions(callee_id);

-- ----------------------------------------------------------------------------
-- 5. Row Level Security
-- ----------------------------------------------------------------------------
alter table public.voice_rooms enable row level security;
alter table public.voice_room_participants enable row level security;
alter table public.live_streams enable row level security;
alter table public.live_comments enable row level security;
alter table public.call_sessions enable row level security;

-- Voice rooms: readable by signed-in users; host-only create/update/delete.
drop policy if exists "Voice rooms readable" on public.voice_rooms;
create policy "Voice rooms readable" on public.voice_rooms
  for select to authenticated using (true);

drop policy if exists "Users create own voice rooms" on public.voice_rooms;
create policy "Users create own voice rooms" on public.voice_rooms
  for insert to authenticated
  with check (host_id = auth.uid());

drop policy if exists "Hosts update own voice rooms" on public.voice_rooms;
create policy "Hosts update own voice rooms" on public.voice_rooms
  for update to authenticated
  using (host_id = auth.uid())
  with check (host_id = auth.uid());

drop policy if exists "Hosts delete own voice rooms" on public.voice_rooms;
create policy "Hosts delete own voice rooms" on public.voice_rooms
  for delete to authenticated
  using (host_id = auth.uid());

-- Participants: readable by signed-in users (seat map); you write only your
-- own seat row, except the room host who may also moderate other seats.
drop policy if exists "Room participants readable" on public.voice_room_participants;
create policy "Room participants readable" on public.voice_room_participants
  for select to authenticated using (true);

drop policy if exists "Users join rooms as themselves" on public.voice_room_participants;
create policy "Users join rooms as themselves" on public.voice_room_participants
  for insert to authenticated
  with check (
    user_id = auth.uid()
    or exists (
      select 1 from public.voice_rooms r
      where r.id = room_id and r.host_id = auth.uid()
    )
  );

drop policy if exists "Users update own seat" on public.voice_room_participants;
create policy "Users update own seat" on public.voice_room_participants
  for update to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.voice_rooms r
      where r.id = room_id and r.host_id = auth.uid()
    )
  )
  with check (
    user_id = auth.uid()
    or exists (
      select 1 from public.voice_rooms r
      where r.id = room_id and r.host_id = auth.uid()
    )
  );

drop policy if exists "Users leave rooms" on public.voice_room_participants;
create policy "Users leave rooms" on public.voice_room_participants
  for delete to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.voice_rooms r
      where r.id = room_id and r.host_id = auth.uid()
    )
  );

-- Live streams: readable by signed-in users; host-only create/update/delete.
drop policy if exists "Live streams readable" on public.live_streams;
create policy "Live streams readable" on public.live_streams
  for select to authenticated using (true);

drop policy if exists "Users create own live streams" on public.live_streams;
create policy "Users create own live streams" on public.live_streams
  for insert to authenticated
  with check (host_id = auth.uid());

drop policy if exists "Hosts update own live streams" on public.live_streams;
create policy "Hosts update own live streams" on public.live_streams
  for update to authenticated
  using (host_id = auth.uid())
  with check (host_id = auth.uid());

drop policy if exists "Hosts delete own live streams" on public.live_streams;
create policy "Hosts delete own live streams" on public.live_streams
  for delete to authenticated
  using (host_id = auth.uid());

-- Live comments: readable by signed-in users; post as yourself; the stream
-- host may also moderate comments on their own stream.
drop policy if exists "Live comments readable" on public.live_comments;
create policy "Live comments readable" on public.live_comments
  for select to authenticated using (true);

drop policy if exists "Users comment as themselves" on public.live_comments;
create policy "Users comment as themselves" on public.live_comments
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users delete own live comments" on public.live_comments;
create policy "Users delete own live comments" on public.live_comments
  for delete to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.live_streams s
      where s.id = stream_id and s.host_id = auth.uid()
    )
  );

-- Call sessions: only the two participants can see or write their session.
drop policy if exists "Call participants view sessions" on public.call_sessions;
create policy "Call participants view sessions" on public.call_sessions
  for select to authenticated
  using (caller_id = auth.uid() or callee_id = auth.uid());

drop policy if exists "Callers start sessions" on public.call_sessions;
create policy "Callers start sessions" on public.call_sessions
  for insert to authenticated
  with check (caller_id = auth.uid());

drop policy if exists "Call participants update sessions" on public.call_sessions;
create policy "Call participants update sessions" on public.call_sessions
  for update to authenticated
  using (caller_id = auth.uid() or callee_id = auth.uid())
  with check (caller_id = auth.uid() or callee_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 6. Realtime (best-effort) so room/stream lists, seats, comments and call
--    sessions refresh live. The clients also subscribe to channels directly.
-- ----------------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.voice_rooms;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.voice_room_participants;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.live_streams;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.live_comments;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.call_sessions;
exception when others then null; end $$;
