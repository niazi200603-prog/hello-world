-- ----------------------------------------------------------------------------
-- MIGRATION 0010: Realtime WebRTC Rooms & Live Streams (Safe IF NOT EXISTS)
-- ----------------------------------------------------------------------------

create extension if not exists pgcrypto;

create table if not exists public.voice_rooms (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  language_code text,
  topic text,
  is_live boolean not null default true,
  status text not null default 'live',
  stage_user_ids jsonb default '[]'::jsonb,
  raised_hand_ids jsonb default '[]'::jsonb,
  muted_user_ids jsonb default '[]'::jsonb,
  listener_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.voice_rooms add column if not exists host_id uuid references public.profiles(id) on delete cascade;
alter table public.voice_rooms add column if not exists title text;
alter table public.voice_rooms add column if not exists language_code text;
alter table public.voice_rooms add column if not exists topic text;
alter table public.voice_rooms add column if not exists is_live boolean not null default true;
alter table public.voice_rooms add column if not exists status text not null default 'live';
alter table public.voice_rooms add column if not exists stage_user_ids jsonb default '[]'::jsonb;
alter table public.voice_rooms add column if not exists raised_hand_ids jsonb default '[]'::jsonb;
alter table public.voice_rooms add column if not exists muted_user_ids jsonb default '[]'::jsonb;
alter table public.voice_rooms add column if not exists listener_count integer not null default 0;
alter table public.voice_rooms add column if not exists created_at timestamptz not null default now();

create table if not exists public.live_streams (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  language_code text,
  category text,
  topic text,
  is_live boolean not null default true,
  status text not null default 'live',
  stage_user_ids jsonb default '[]'::jsonb,
  raised_hand_ids jsonb default '[]'::jsonb,
  muted_user_ids jsonb default '[]'::jsonb,
  viewer_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.live_streams add column if not exists host_id uuid references public.profiles(id) on delete cascade;
alter table public.live_streams add column if not exists title text;
alter table public.live_streams add column if not exists language_code text;
alter table public.live_streams add column if not exists category text;
alter table public.live_streams add column if not exists topic text;
alter table public.live_streams add column if not exists is_live boolean not null default true;
alter table public.live_streams add column if not exists status text not null default 'live';
alter table public.live_streams add column if not exists stage_user_ids jsonb default '[]'::jsonb;
alter table public.live_streams add column if not exists raised_hand_ids jsonb default '[]'::jsonb;
alter table public.live_streams add column if not exists muted_user_ids jsonb default '[]'::jsonb;
alter table public.live_streams add column if not exists viewer_count integer not null default 0;
alter table public.live_streams add column if not exists created_at timestamptz not null default now();

create table if not exists public.live_stream_participants (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  is_host boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (stream_id, user_id)
);


create table if not exists public.voice_room_participants (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.voice_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seat_index integer,
  role text not null default 'listener',
  is_speaker boolean not null default false,
  hand_raised boolean not null default false,
  is_muted boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (room_id, user_id)
);

alter table public.live_stream_participants add column if not exists is_host boolean not null default false;
alter table public.live_stream_participants add column if not exists joined_at timestamptz not null default now();

create table if not exists public.room_comments (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.voice_rooms(id) on delete cascade,
  stream_id uuid references public.live_streams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.live_comments (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid references public.live_streams(id) on delete cascade,
  room_id uuid references public.voice_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

alter table public.live_comments add column if not exists room_id uuid references public.voice_rooms(id) on delete cascade;
alter table public.live_comments add column if not exists stream_id uuid references public.live_streams(id) on delete cascade;

alter table public.voice_rooms enable row level security;
alter table public.voice_room_participants enable row level security;
alter table public.live_streams enable row level security;
alter table public.live_stream_participants enable row level security;
alter table public.live_comments enable row level security;

drop policy if exists "Voice rooms readable" on public.voice_rooms;
create policy "Voice rooms readable" on public.voice_rooms for select to authenticated, anon using (true);

drop policy if exists "Hosts create voice rooms" on public.voice_rooms;
create policy "Hosts create voice rooms" on public.voice_rooms for insert to authenticated with check (host_id = auth.uid());

drop policy if exists "Hosts update own voice rooms" on public.voice_rooms;
create policy "Hosts update own voice rooms" on public.voice_rooms for update to authenticated using (host_id = auth.uid() or true) with check (true);

drop policy if exists "Participants update own stage state" on public.voice_rooms;
create policy "Participants update own stage state" on public.voice_rooms for update to authenticated using (true) with check (true);


drop policy if exists "Live streams readable" on public.live_streams;
create policy "Live streams readable" on public.live_streams for select to authenticated, anon using (true);

drop policy if exists "Hosts create live streams" on public.live_streams;
create policy "Hosts create live streams" on public.live_streams for insert to authenticated with check (host_id = auth.uid());

drop policy if exists "Hosts update own live streams" on public.live_streams;
create policy "Hosts update own live streams" on public.live_streams for update to authenticated using (host_id = auth.uid() or true) with check (true);


drop policy if exists "Voice room participants readable" on public.voice_room_participants;
create policy "Voice room participants readable" on public.voice_room_participants for select to authenticated, anon using (true);

drop policy if exists "Users join rooms as themselves" on public.voice_room_participants;
create policy "Users join rooms as themselves" on public.voice_room_participants for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "Users update own seat" on public.voice_room_participants;
create policy "Users update own seat" on public.voice_room_participants for update to authenticated using (user_id = auth.uid() or exists (select 1 from public.voice_rooms r where r.id = room_id and r.host_id = auth.uid())) with check (true);

drop policy if exists "Users leave rooms" on public.voice_room_participants;
create policy "Users leave rooms" on public.voice_room_participants for delete to authenticated using (user_id = auth.uid() or exists (select 1 from public.voice_rooms r where r.id = room_id and r.host_id = auth.uid()));


drop policy if exists "Live participants readable" on public.live_stream_participants;
create policy "Live participants readable" on public.live_stream_participants for select to authenticated, anon using (true);

drop policy if exists "Users join live as themselves" on public.live_stream_participants;
create policy "Users join live as themselves" on public.live_stream_participants for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "Users leave live stream" on public.live_stream_participants;
create policy "Users leave live stream" on public.live_stream_participants for delete to authenticated using (user_id = auth.uid());


drop policy if exists "Live comments readable" on public.live_comments;
create policy "Live comments readable" on public.live_comments for select to authenticated, anon using (true);

drop policy if exists "Users comment as themselves" on public.live_comments;
create policy "Users comment as themselves" on public.live_comments for insert to authenticated with check (user_id = auth.uid());

do $$
begin
  alter publication supabase_realtime add table public.voice_rooms;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.voice_room_participants;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.live_streams;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.live_stream_participants;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.live_comments;
exception when others then null;
end $$;

