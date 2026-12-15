-- HELLO WORLD — Room Gifts, Presence Logs, Live Participants & PiP Calls
-- Apply once in Supabase SQL Editor (after 0004). Idempotent / re-runnable.
-- * room_gifts: Rose/Coffee/Mic/Crown/Rocket gifts (live + voice rooms).
-- * room_presence_logs: cumulative join/leave counter; the *_participants
--   tables hold ONLY currently-present users.
-- * live_stream_participants: present live viewers/guests.
-- * Voice seats widened 0-5 -> 0-7 (HelloTalk 8-seat stage).
-- * call_sessions: `accepted` status, nullable conversation (global
--   CallManager), durable SDP/ICE signaling columns.

create extension if not exists pgcrypto;

create table if not exists public.live_stream_participants (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  is_host boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (stream_id, user_id)
);
create index if not exists live_stream_participants_stream_idx
  on public.live_stream_participants(stream_id);

do $$ begin
  alter table public.voice_room_participants drop constraint if exists voice_room_participants_seat_index_check;
exception when others then null; end $$;
do $$ begin
  alter table public.voice_room_participants add constraint voice_room_participants_seat_index_check
    check (seat_index is null or (seat_index between 0 and 7));
exception when others then null; end $$;

create table if not exists public.room_gifts (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  room_type text not null check (room_type in ('live', 'voice')),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  gift_name text not null check (char_length(gift_name) between 1 and 40),
  coins int not null check (coins >= 0),
  created_at timestamptz not null default now()
);
create index if not exists room_gifts_room_created_idx
  on public.room_gifts(room_type, room_id, created_at desc);
create index if not exists room_gifts_sender_coins_idx
  on public.room_gifts(room_id, sender_id);

create table if not exists public.room_presence_logs (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  room_type text not null check (room_type in ('live', 'voice')),
  user_id uuid references public.profiles(id) on delete cascade,
  event text not null check (event in ('joined', 'left')),
  created_at timestamptz not null default now()
);
create index if not exists room_presence_logs_room_idx
  on public.room_presence_logs(room_type, room_id, created_at desc);
do $$ begin
  alter table public.call_sessions drop constraint if exists call_sessions_status_check;
exception when others then null; end $$;
do $$ begin
  alter table public.call_sessions add constraint call_sessions_status_check
    check (status in ('ringing', 'accepted', 'active', 'declined', 'ended', 'missed'));
exception when others then null; end $$;

alter table public.call_sessions alter column conversation_id drop not null;
alter table public.call_sessions add column if not exists sdp_offer text;
alter table public.call_sessions add column if not exists sdp_answer text;
alter table public.call_sessions add column if not exists ice_candidates jsonb not null default '[]'::jsonb;
alter table public.call_sessions add column if not exists signaling_data jsonb;

alter table public.live_stream_participants enable row level security;
alter table public.room_gifts enable row level security;
alter table public.room_presence_logs enable row level security;

drop policy if exists "Live participants readable" on public.live_stream_participants;
create policy "Live participants readable" on public.live_stream_participants
  for select to authenticated using (true);

drop policy if exists "Users join live as themselves" on public.live_stream_participants;
create policy "Users join live as themselves" on public.live_stream_participants
  for insert to authenticated
  with check (
    user_id = auth.uid()
    or exists (select 1 from public.live_streams s where s.id = stream_id and s.host_id = auth.uid())
  );

drop policy if exists "Users leave live stream" on public.live_stream_participants;
create policy "Users leave live stream" on public.live_stream_participants
  for delete to authenticated
  using (
    user_id = auth.uid()
    or exists (select 1 from public.live_streams s where s.id = stream_id and s.host_id = auth.uid())
  );

drop policy if exists "Room gifts readable" on public.room_gifts;
create policy "Room gifts readable" on public.room_gifts
  for select to authenticated using (true);

drop policy if exists "Users send gifts as themselves" on public.room_gifts;
create policy "Users send gifts as themselves" on public.room_gifts
  for insert to authenticated
  with check (sender_id = auth.uid());

drop policy if exists "Presence logs readable" on public.room_presence_logs;
create policy "Presence logs readable" on public.room_presence_logs
  for select to authenticated using (true);

drop policy if exists "Users log own presence" on public.room_presence_logs;
create policy "Users log own presence" on public.room_presence_logs
  for insert to authenticated
  with check (user_id is null or user_id = auth.uid());

do $$ begin alter publication supabase_realtime add table public.live_stream_participants; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.room_gifts; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.room_presence_logs; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.call_sessions; exception when others then null; end $$;

