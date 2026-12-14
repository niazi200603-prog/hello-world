-- HELLO WORLD — Complete Production Database Schema, Age-Safety Guardrails & RLS Policies
-- Apply this entire file once in your Supabase SQL Editor on a fresh project.

create extension if not exists pgcrypto;

-- Enums
do $$ begin
  create type public.proficiency_level as enum ('beginner','elementary','intermediate','upper_intermediate','advanced','native');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.membership_tier as enum ('free','vip');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_status as enum ('open','reviewing','resolved','dismissed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.connection_status as enum ('pending','accepted','declined');
exception when duplicate_object then null; end $$;

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-zA-Z0-9_]{3,24}$'),
  display_name text not null check (char_length(display_name) between 1 and 60),
  bio text not null default '' check (char_length(bio) <= 500),
  country_code char(2),
  birth_date date,
  avatar_path text,
  visibility text not null default 'public' check (visibility in ('public','private')),
  membership public.membership_tier not null default 'free',
  is_admin boolean not null default false,
  is_suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Age-group helper function (computed dynamically from birth_date, never exposing birth_date publicly)
create or replace function public.get_age_group(bdate date)
returns text
language sql
immutable
as $$
  select case
    when bdate is null then 'unverified'
    when age(current_date, bdate) < interval '13 years' then 'underage'
    when age(current_date, bdate) < interval '18 years' then 'minor'
    else 'adult'
  end;
$$;

-- Safe age-cohort compatibility check:
-- Adults (18+) can only interact with Adults; Minors (13-17) can only interact with Minors.
-- Unverified users cannot initiate DMs or calls until birth_date is set.
create or replace function public.can_users_interact(user_a uuid, user_b uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  grp_a text;
  grp_b text;
  susp_a boolean;
  susp_b boolean;
  is_blocked boolean;
begin
  if user_a is null or user_b is null or user_a = user_b then
    return false;
  end if;

  select public.get_age_group(birth_date), is_suspended into grp_a, susp_a
  from public.profiles where id = user_a;

  select public.get_age_group(birth_date), is_suspended into grp_b, susp_b
  from public.profiles where id = user_b;

  if susp_a is true or susp_b is true then
    return false;
  end if;

  -- Check mutual blocking
  select exists(
    select 1 from public.blocked_users
    where (blocker_id = user_a and blocked_id = user_b)
       or (blocker_id = user_b and blocked_id = user_a)
  ) into is_blocked;

  if is_blocked then
    return false;
  end if;

  -- Enforce strict minor/adult separation
  if grp_a = 'adult' and grp_b = 'adult' then
    return true;
  elsif grp_a = 'minor' and grp_b = 'minor' then
    return true;
  else
    return false;
  end if;
end;
$$;

-- 2. Languages & User Languages
create table if not exists public.languages (
  code text primary key,
  name text not null unique
);

create table if not exists public.user_languages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  language_code text not null references public.languages(code),
  proficiency public.proficiency_level not null,
  is_native boolean not null default false,
  learning_goal text,
  created_at timestamptz not null default now(),
  unique(user_id, language_code)
);

-- 3. Interests
create table if not exists public.interests (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

create table if not exists public.user_interests (
  user_id uuid not null references public.profiles(id) on delete cascade,
  interest_id uuid not null references public.interests(id) on delete cascade,
  primary key(user_id, interest_id)
);

-- 4. Connections / Partner Requests & Follows & Blocks
create table if not exists public.partner_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  intro_message text not null default '' check (char_length(intro_message) <= 300),
  status public.connection_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(sender_id, recipient_id),
  check(sender_id <> recipient_id)
);

create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  followed_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(follower_id, followed_id),
  check(follower_id <> followed_id)
);

create table if not exists public.blocked_users (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  primary key(blocker_id, blocked_id),
  check(blocker_id <> blocked_id)
);

-- 5. Messaging & Corrections
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  title text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  muted boolean not null default false,
  primary key(conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  message_type text not null default 'text' check(message_type in ('text','image','video','audio','file','system')),
  body text,
  translated_body text,
  media_path text,
  reply_to uuid references public.messages(id) on delete set null,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  check(body is not null or media_path is not null or deleted_at is not null)
);
create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at desc);

create table if not exists public.message_corrections (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  original_text text not null,
  corrected_text text not null,
  explanation text,
  created_at timestamptz not null default now()
);

-- 6. Vocabulary Notebook
create table if not exists public.saved_vocabulary (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_message_id uuid references public.messages(id) on delete set null,
  language_code text references public.languages(code),
  term text not null check (char_length(term) between 1 and 200),
  translation text not null default '' check (char_length(translation) <= 300),
  example_sentence text,
  notes text,
  mastery_level smallint not null default 1 check (mastery_level between 1 and 5),
  created_at timestamptz not null default now()
);

-- 7. Social Moments Feed, Likes & Comments
create table if not exists public.moments (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  language_code text references public.languages(code),
  body text not null default '' check(char_length(body) between 1 and 3000),
  visibility text not null default 'public' check(visibility in ('public','followers')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.moment_media (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid not null references public.moments(id) on delete cascade,
  storage_path text not null,
  media_type text not null check(media_type in ('image','video')),
  sort_order smallint not null default 0
);

create table if not exists public.moment_likes (
  moment_id uuid not null references public.moments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(moment_id, user_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid not null references public.moments(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.comments(id) on delete cascade,
  body text not null check(char_length(body) between 1 and 2000),
  is_correction boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists comments_moment_created_idx on public.comments(moment_id, created_at);

-- 8. Notifications, Reports & User Settings
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  kind text not null,
  title text not null default '',
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_recipient_created_idx on public.notifications(recipient_id, created_at desc);

create table if not exists public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_user_id uuid references public.profiles(id) on delete cascade,
  moment_id uuid references public.moments(id) on delete cascade,
  message_id uuid references public.messages(id) on delete cascade,
  reason text not null,
  details text,
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  online_status_visible boolean not null default false,
  read_receipts boolean not null default true,
  allow_messages_from text not null default 'everyone' check(allow_messages_from in ('everyone','followers','nobody')),
  theme text not null default 'dark' check(theme in ('light','dark','system')),
  updated_at timestamptz not null default now()
);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ==============================================================================
alter table public.profiles enable row level security;
alter table public.languages enable row level security;
alter table public.user_languages enable row level security;
alter table public.interests enable row level security;
alter table public.user_interests enable row level security;
alter table public.partner_requests enable row level security;
alter table public.follows enable row level security;
alter table public.blocked_users enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_corrections enable row level security;
alter table public.saved_vocabulary enable row level security;
alter table public.moments enable row level security;
alter table public.moment_media enable row level security;
alter table public.moment_likes enable row level security;
alter table public.comments enable row level security;
alter table public.notifications enable row level security;
alter table public.user_reports enable row level security;
alter table public.user_settings enable row level security;

-- Helper function to check conversation membership safely without recursion
create or replace function public.is_conversation_member(conv_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists(
    select 1 from public.conversation_members
    where conversation_id = conv_id and user_id = auth.uid()
  );
$$;

-- Profiles policies
drop policy if exists "Profiles visible according to visibility" on public.profiles;
create policy "Profiles visible according to visibility" on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or (
      visibility = 'public'
      and is_suspended = false
      and not exists (
        select 1 from public.blocked_users b
        where (b.blocker_id = auth.uid() and b.blocked_id = id)
           or (b.blocker_id = id and b.blocked_id = auth.uid())
      )
    )
  );

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users insert own profile" on public.profiles
  for insert to authenticated
  with check (id = auth.uid());

-- Languages & User Languages
drop policy if exists "Languages readable by signed-in users" on public.languages;
create policy "Languages readable by signed-in users" on public.languages
  for select to authenticated using (true);

drop policy if exists "User languages readable with profile" on public.user_languages;
create policy "User languages readable with profile" on public.user_languages
  for select to authenticated
  using (exists(select 1 from public.profiles p where p.id = user_id and (p.visibility = 'public' or p.id = auth.uid())));

drop policy if exists "Users manage own languages" on public.user_languages;
create policy "Users manage own languages" on public.user_languages
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Interests
drop policy if exists "Interests readable" on public.interests;
create policy "Interests readable" on public.interests
  for select to authenticated using (true);

drop policy if exists "User interests readable" on public.user_interests;
create policy "User interests readable" on public.user_interests
  for select to authenticated using (true);

drop policy if exists "Users manage own interests" on public.user_interests;
create policy "Users manage own interests" on public.user_interests
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Partner Requests (enforces age-group compatibility & blocking rules)
drop policy if exists "Users view own partner requests" on public.partner_requests;
create policy "Users view own partner requests" on public.partner_requests
  for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid());

drop policy if exists "Users send age-safe partner requests" on public.partner_requests;
create policy "Users send age-safe partner requests" on public.partner_requests
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.can_users_interact(auth.uid(), recipient_id)
  );

drop policy if exists "Users update own partner requests" on public.partner_requests;
create policy "Users update own partner requests" on public.partner_requests
  for update to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid())
  with check (sender_id = auth.uid() or recipient_id = auth.uid());

-- Follows & Blocked Users
drop policy if exists "Follows readable" on public.follows;
create policy "Follows readable" on public.follows
  for select to authenticated using (true);

drop policy if exists "Users manage own follows" on public.follows;
create policy "Users manage own follows" on public.follows
  for all to authenticated
  using (follower_id = auth.uid())
  with check (follower_id = auth.uid() and public.can_users_interact(auth.uid(), followed_id));

drop policy if exists "Users view own blocks" on public.blocked_users;
create policy "Users view own blocks" on public.blocked_users
  for select to authenticated using (blocker_id = auth.uid());

drop policy if exists "Users manage own blocks" on public.blocked_users;
create policy "Users manage own blocks" on public.blocked_users
  for all to authenticated
  using (blocker_id = auth.uid())
  with check (blocker_id = auth.uid());

-- Conversations & Members
drop policy if exists "Conversation members can view conversations" on public.conversations;
create policy "Conversation members can view conversations" on public.conversations
  for select to authenticated
  using (public.is_conversation_member(id));

drop policy if exists "Users can create conversations" on public.conversations;
create policy "Users can create conversations" on public.conversations
  for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists "Users can view conversation members" on public.conversation_members;
create policy "Users can view conversation members" on public.conversation_members
  for select to authenticated
  using (public.is_conversation_member(conversation_id));

drop policy if exists "Users can add members to conversations" on public.conversation_members;
create policy "Users can add members to conversations" on public.conversation_members
  for insert to authenticated
  with check (
    user_id = auth.uid()
    or (
      exists(select 1 from public.conversations c where c.id = conversation_id and c.created_by = auth.uid())
      and public.can_users_interact(auth.uid(), user_id)
    )
  );

drop policy if exists "Users can update own membership" on public.conversation_members;
create policy "Users can update own membership" on public.conversation_members
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Messages & Corrections
drop policy if exists "Members can read messages" on public.messages;
create policy "Members can read messages" on public.messages
  for select to authenticated
  using (public.is_conversation_member(conversation_id));

drop policy if exists "Members can send messages as themselves" on public.messages;
create policy "Members can send messages as themselves" on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.is_conversation_member(conversation_id)
  );

drop policy if exists "Members can view message corrections" on public.message_corrections;
create policy "Members can view message corrections" on public.message_corrections
  for select to authenticated
  using (
    exists(
      select 1 from public.messages m
      where m.id = message_id and public.is_conversation_member(m.conversation_id)
    )
  );

drop policy if exists "Members can create message corrections" on public.message_corrections;
create policy "Members can create message corrections" on public.message_corrections
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists(
      select 1 from public.messages m
      where m.id = message_id and public.is_conversation_member(m.conversation_id)
    )
  );

-- Saved Vocabulary
drop policy if exists "Users manage own vocabulary" on public.saved_vocabulary;
create policy "Users manage own vocabulary" on public.saved_vocabulary
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Moments, Likes, Comments
drop policy if exists "Public moments readable" on public.moments;
create policy "Public moments readable" on public.moments
  for select to authenticated
  using (
    deleted_at is null
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = auth.uid() and b.blocked_id = author_id)
         or (b.blocker_id = author_id and b.blocked_id = auth.uid())
    )
    and (
      visibility = 'public'
      or author_id = auth.uid()
      or exists(select 1 from public.follows f where f.follower_id = auth.uid() and f.followed_id = author_id)
    )
  );

drop policy if exists "Users create own moments" on public.moments;
create policy "Users create own moments" on public.moments
  for insert to authenticated
  with check (author_id = auth.uid());

drop policy if exists "Authors update own moments" on public.moments;
create policy "Authors update own moments" on public.moments
  for update to authenticated
  using (author_id = auth.uid())
  with check (author_id = auth.uid());

drop policy if exists "Authors delete own moments" on public.moments;
create policy "Authors delete own moments" on public.moments
  for delete to authenticated
  using (author_id = auth.uid());

drop policy if exists "Moment likes readable" on public.moment_likes;
create policy "Moment likes readable" on public.moment_likes
  for select to authenticated using (true);

drop policy if exists "Users manage own likes" on public.moment_likes;
create policy "Users manage own likes" on public.moment_likes
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Comments readable" on public.comments;
create policy "Comments readable" on public.comments
  for select to authenticated using (deleted_at is null);

drop policy if exists "Users create comments" on public.comments;
create policy "Users create comments" on public.comments
  for insert to authenticated
  with check (author_id = auth.uid());

drop policy if exists "Authors delete own comments" on public.comments;
create policy "Authors delete own comments" on public.comments
  for delete to authenticated
  using (author_id = auth.uid());

-- Notifications, Reports, Settings
drop policy if exists "Recipients read own notifications" on public.notifications;
create policy "Recipients read own notifications" on public.notifications
  for select to authenticated using (recipient_id = auth.uid());

drop policy if exists "Recipients update own notifications" on public.notifications;
create policy "Recipients update own notifications" on public.notifications
  for update to authenticated
  using (recipient_id = auth.uid())
  with check (recipient_id = auth.uid());

drop policy if exists "Users create reports" on public.user_reports;
create policy "Users create reports" on public.user_reports
  for insert to authenticated
  with check (reporter_id = auth.uid());

drop policy if exists "Users view own reports or admins view all" on public.user_reports;
create policy "Users view own reports or admins view all" on public.user_reports
  for select to authenticated
  using (
    reporter_id = auth.uid()
    or exists(select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );

drop policy if exists "Admins update reports" on public.user_reports;
create policy "Admins update reports" on public.user_reports
  for update to authenticated
  using (exists(select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true));

drop policy if exists "Users manage own settings" on public.user_settings;
create policy "Users manage own settings" on public.user_settings
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ==============================================================================
-- HELPER RPC: Start or get an existing 1-on-1 conversation safely
-- ==============================================================================
create or replace function public.start_direct_conversation(partner_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_conv uuid;
  new_conv uuid;
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'Not authenticated';
  end if;

  if not public.can_users_interact(caller, partner_id) then
    raise exception 'Interaction is blocked by safety or age-protection rules.';
  end if;

  -- Check if 1-on-1 conversation already exists
  select cm1.conversation_id into existing_conv
  from public.conversation_members cm1
  join public.conversation_members cm2 on cm1.conversation_id = cm2.conversation_id
  join public.conversations c on c.id = cm1.conversation_id
  where c.is_group = false
    and cm1.user_id = caller
    and cm2.user_id = partner_id
  limit 1;

  if existing_conv is not null then
    return existing_conv;
  end if;

  insert into public.conversations (is_group, created_by)
  values (false, caller)
  returning id into new_conv;

  insert into public.conversation_members (conversation_id, user_id)
  values (new_conv, caller), (new_conv, partner_id);

  return new_conv;
end;
$$;

-- ==============================================================================
-- AUTOMATIC PROFILE CREATION ON SIGNUP
-- ==============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  base_name text;
  safe_username text;
  raw_bdate text;
  parsed_bdate date;
begin
  base_name := coalesce(new.raw_user_meta_data->>'username', split_part(coalesce(new.email, 'learner'), '@', 1));
  safe_username := lower(regexp_replace(base_name, '[^a-zA-Z0-9_]', '', 'g'));
  if length(safe_username) < 3 then safe_username := 'learner'; end if;
  safe_username := left(safe_username, 15) || '_' || substr(replace(new.id::text, '-', ''), 1, 8);

  raw_bdate := nullif(new.raw_user_meta_data->>'birth_date', '');
  if raw_bdate is not null then
    begin
      parsed_bdate := raw_bdate::date;
    exception when others then
      parsed_bdate := null;
    end;
  end if;

  insert into public.profiles (id, username, display_name, country_code, birth_date)
  values (
    new.id,
    safe_username,
    coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), 'Language Learner'),
    nullif(upper(new.raw_user_meta_data->>'country_code'), ''),
    parsed_bdate
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- ==============================================================================
-- SEED DATA: LANGUAGES & INTERESTS
-- ==============================================================================
insert into public.languages (code, name) values
('en','English'),('ur','Urdu'),('es','Spanish'),('fr','French'),('de','German'),
('it','Italian'),('pt','Portuguese'),('ru','Russian'),('zh','Chinese'),('ja','Japanese'),
('ko','Korean'),('ar','Arabic'),('tr','Turkish'),('hi','Hindi'),('bn','Bengali'),
('id','Indonesian'),('nl','Dutch'),('fa','Persian'),('ps','Pashto')
on conflict (code) do nothing;

insert into public.interests (name) values
('Travel & Culture'),('Movies & TV'),('Music'),('Books & Literature'),
('Technology & AI'),('Cooking & Food'),('Sports & Fitness'),('Gaming'),
('Business & Startups'),('Science & History'),('Photography'),('Art & Design')
on conflict (name) do nothing;

-- Enable Realtime for messages and notifications
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when others then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when others then null; end $$;
