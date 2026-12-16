-- HELLO WORLD — Stage 2: Groups, Events, Moderation & Super-Admin Dashboard
create extension if not exists pgcrypto;

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  description text check (char_length(description) <= 1000),
  language_code text references public.languages(code),
  category text not null default 'general',
  avatar_url text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','moderator','member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 150),
  description text check (char_length(description) <= 2000),
  language_code text references public.languages(code),
  group_id uuid references public.groups(id) on delete cascade,
  host_id uuid references public.profiles(id) on delete set null,
  starts_at timestamptz not null,
  max_attendees int default 50,
  meeting_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.event_attendees (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'going' check (status in ('going','interested','declined')),
  registered_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.user_reports_v2 (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  details text,
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);


alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.events enable row level security;
alter table public.event_attendees enable row level security;
alter table public.user_reports_v2 enable row level security;

drop policy if exists "Groups readable" on public.groups;
create policy "Groups readable" on public.groups for select to authenticated using (true);
drop policy if exists "Users create groups" on public.groups;
create policy "Users create groups" on public.groups for insert to authenticated with check (created_by = auth.uid());

drop policy if exists "Group members readable" on public.group_members;
create policy "Group members readable" on public.group_members for select to authenticated using (true);
drop policy if exists "Users manage own group membership" on public.group_members;
create policy "Users manage own group membership" on public.group_members for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "Events readable" on public.events;
create policy "Events readable" on public.events for select to authenticated using (true);
drop policy if exists "Users create events" on public.events;
create policy "Users create events" on public.events for insert to authenticated with check (host_id = auth.uid());

drop policy if exists "Event attendees readable" on public.event_attendees;
create policy "Event attendees readable" on public.event_attendees for select to authenticated using (true);
drop policy if exists "Users manage own event attendance" on public.event_attendees;
create policy "Users manage own event attendance" on public.event_attendees for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
