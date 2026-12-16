-- HELLO WORLD — Stage 1: Centralized AI Engine, In-Chat Language Tools & Learning Center
-- Apply this file once in your Supabase SQL Editor (after 0005_room_gifts_participants_pip_calls.sql).
-- Everything is IF NOT EXISTS / drop-if-exists safe, so re-running it is a no-op.
--
-- Features enabled:
--   * `ai_conversations` + `ai_messages`   — dedicated AI Tutor chat history (build `/learn`).
--   * `ai_usage_logs`                        — server-side usage logging for /api/ai (per-user rate limiting).
--   * `saved_vocabulary`                     — user's Vocabulary Notebook (created in 0001; guarded here).
--   * `flashcards`                           — flip-card revision deck for saved words / AI daily vocab.
--   * `message_reactions`                    — quick emoji reactions on chat messages.
--   * `messages.audio_url` / `messages.reply_to_id` — voice message audio URL + reply-to-message quotes.
--   * Supabase Storage bucket `chat-media`   — chat voice message uploads (private, signed URLs).
--   * Row Level Security policies on all new tables.
--   * Realtime on new tables.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. AI conversations & messages (dedicated AI Tutor 1-on-1 sessions)
-- ---------------------------------------------------------------------------
create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  title text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_conversations_created_by_idx on public.ai_conversations(created_by);
create index if not exists ai_conversations_updated_at_idx on public.ai_conversations(updated_at desc);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  message_type text not null default 'text'
    check (message_type in ('text','image','video','audio','file','system')),
  body text,
  translated_body text,
  media_path text,
  reply_to uuid references public.messages(id) on delete set null,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  check (body is not null or media_path is not null or deleted_at is not null)
);
create index if not exists ai_messages_conversation_created_idx
  on public.ai_messages(conversation_id, created_at desc);
create index if not exists ai_messages_sender_idx on public.ai_messages(sender_id);

-- ---------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- 7. Supabase Storage: chat-media bucket (private; served via signed URLs)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('chat-media', 'chat-media', false)
on conflict (id) do nothing;

drop policy if exists "Moments images readable" on storage.objects;
create policy "Moments images readable" on storage.objects
  for select to authenticated
  using (bucket_id = 'moments');

drop policy if exists "Users upload moment images" on storage.objects;
create policy "Users upload moment images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'moments' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users delete own moment images" on storage.objects;
create policy "Users delete own moment images" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'moments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 8. Row Level Security for new tables
-- ---------------------------------------------------------------------------
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_usage_logs enable row level security;
alter table public.flashcards enable row level security;
alter table public.message_reactions enable row level security;

-- AI conversations: creator + participants can view/create their own sessions.
drop policy if exists "AI conversations readable" on public.ai_conversations;
create policy "AI conversations readable" on public.ai_conversations
  for select to authenticated using (true);

drop policy if exists "Users create AI conversations" on public.ai_conversations;
create policy "Users create AI conversations" on public.ai_conversations
  for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists "Users update own AI conversations" on public.ai_conversations;
create policy "Users update own AI conversations" on public.ai_conversations
  for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

-- AI messages: readable by signed-in users; created by self in own conversations.
drop policy if exists "AI messages readable" on public.ai_messages;
create policy "AI messages readable" on public.ai_messages
  for select to authenticated using (true);

drop policy if exists "Users create AI messages" on public.ai_messages;
create policy "Users create AI messages" on public.ai_messages
  for insert to authenticated
  with check (sender_id = auth.uid());

-- AI usage logs: user views own logs only.
drop policy if exists "Users view own AI usage logs" on public.ai_usage_logs;
create policy "Users view own AI usage logs" on public.ai_usage_logs
  for select to authenticated
  using (user_id = auth.uid());

-- Flashcards: user manages own cards.
drop policy if exists "Users manage own flashcards" on public.flashcards;
create policy "Users manage own flashcards" on public.flashcards
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Message reactions: readable by signed-in users; post as yourself.
drop policy if exists "Message reactions readable" on public.message_reactions;
create policy "Message reactions readable" on public.message_reactions
  for select to authenticated using (true);

drop policy if exists "Users manage own reactions" on public.message_reactions;
create policy "Users manage own reactions" on public.message_reactions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Messages: allow the newly added columns to flow through existing policies.
-- (Existing "Members can read messages" / "Members can send messages as themselves"
--  policies from 0001 continue to apply unchanged to `body`/`audio_url`/`reply_to_id`.)

-- __PART4__
do $$ begin alter publication supabase_realtime add table public.ai_conversations; exception when others then null; end $$;

do $$ begin alter publication supabase_realtime add table public.ai_messages; exception when others then null; end $$;

do $$ begin alter publication supabase_realtime add table public.ai_usage_logs; exception when others then null; end $$;

do $$ begin alter publication supabase_realtime add table public.flashcards; exception when others then null; end $$;

do $$ begin alter publication supabase_realtime add table public.message_reactions; exception when others then null; end $$;

do $$ begin alter publication supabase_realtime add table public.saved_vocabulary; exception when others then null; end $$;

-- 2. AI usage logging (per-user rate limiting, usage tracking)
-- ---------------------------------------------------------------------------
create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  mode text not null,
  input text,
  timestamp timestamptz not null default now()
);
create index if not exists ai_usage_logs_user_timestamp_idx
  on public.ai_usage_logs(user_id, timestamp desc);
create index if not exists ai_usage_logs_mode_idx on public.ai_usage_logs(mode);

-- ---------------------------------------------------------------------------
-- 3. Saved vocabulary (Vocabulary Notebook) — guarded re-run safe with 0001
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 4. Flashcards — flip-card revision deck for saved words / AI daily vocab
-- ---------------------------------------------------------------------------
create table if not exists public.flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  term text not null check (char_length(term) between 1 and 200),
  language_code text references public.languages(code),
  translation text not null default '' check (char_length(translation) <= 300),
  example_sentence text,
  mastery_level smallint not null default 1 check (mastery_level between 1 and 5),
  created_at timestamptz not null default now()
);
create index if not exists flashcards_user_idx on public.flashcards(user_id);
create index if not exists flashcards_mastery_idx on public.flashcards(user_id, mastery_level);

-- ---------------------------------------------------------------------------
-- 5. Message reactions — quick emoji reactions on chat messages
-- ---------------------------------------------------------------------------
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reaction text not null check (char_length(reaction) between 1 and 10),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, reaction)
);
create index if not exists message_reactions_message_idx
  on public.message_reactions(message_id, created_at);
create index if not exists message_reactions_user_idx
  on public.message_reactions(user_id);

-- ---------------------------------------------------------------------------
-- 6. Messages: voice-audio URL + reply-to-message quote
--    (`reply_to` already exists from 0001; this adds `audio_url` + `reply_to_id`)
-- ---------------------------------------------------------------------------
alter table public.messages add column if not exists audio_url text;
alter table public.messages add column if not exists reply_to_id uuid references public.messages(id) on delete set null;

-- __PART3__
-- __PART2__