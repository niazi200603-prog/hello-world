-- HELLO WORLD — Moments Polls/Images, Real-Time Notifications & Room Stage State
-- Apply this file once in your Supabase SQL Editor (after 0003_profile_voice_live_calls.sql).
-- Everything is IF NOT EXISTS / drop-if-exists safe, so re-running it is a no-op.
--
-- Features enabled:
--   * `moments.poll_question` / `poll_options` / `image_url` — poll + picture moments.
--   * `moment_poll_votes` — one vote per user per moment, live percentages in the UI.
--   * `notifications` (spec shape: user_id/actor_id/type/reference_id/title/body/is_read)
--     kept in sync with the 0001 columns (recipient_id/kind/read_at/entity_id) so older
--     clients keep working. Triggers notify on moment like/comment, follow, 1-on-1
--     message, call start, and voice-room / live-stream start (to all followers).
--   * `voice_rooms` + `live_streams`: `stage_user_ids`, `raised_hand_ids`, `muted_user_ids`
--     arrays power The Stage / Raise Hand host-approval flow (plus `status` /
--     `is_live` mirror and `topic` on live_streams).
--   * Supabase Storage bucket `moments` for moment pictures (public read).
--   * Realtime enabled on all of the above tables.

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Moments: poll question/options + image_url (image_url arrived in 0002;
--    re-guarded here so the brief's column set is complete on any project age)
-- ----------------------------------------------------------------------------
alter table public.moments add column if not exists poll_question text;
alter table public.moments add column if not exists poll_options jsonb;
alter table public.moments add column if not exists image_url text;

do $$ begin
  alter table public.moments drop constraint if exists moments_poll_options_shape;
  alter table public.moments add constraint moments_poll_options_shape
    check (
      poll_options is null
      or (
        jsonb_typeof(poll_options) = 'array'
        and jsonb_array_length(poll_options) between 2 and 4
      )
    );
exception when others then null; end $$;

-- ----------------------------------------------------------------------------
-- 2. Moment poll votes: one durable vote per user per moment (tap again to
--    change your vote; the UI shows live percentages from these rows)
-- ----------------------------------------------------------------------------
create table if not exists public.moment_poll_votes (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid not null references public.moments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  option_index int not null check (option_index between 0 and 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (moment_id, user_id)
);
create index if not exists moment_poll_votes_moment_idx
  on public.moment_poll_votes(moment_id, option_index);

alter table public.moment_poll_votes enable row level security;

drop policy if exists "Poll votes readable by signed-in users" on public.moment_poll_votes;
create policy "Poll votes readable by signed-in users" on public.moment_poll_votes
  for select to authenticated using (true);

drop policy if exists "Users vote as themselves" on public.moment_poll_votes;
create policy "Users vote as themselves" on public.moment_poll_votes
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users change own vote" on public.moment_poll_votes;
create policy "Users change own vote" on public.moment_poll_votes
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Users retract own vote" on public.moment_poll_votes;
create policy "Users retract own vote" on public.moment_poll_votes
  for delete to authenticated
  using (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 3. Notifications — spec shape kept in sync with the 0001 shape.
--    0001 columns: recipient_id, actor_id, kind, title, entity_id, read_at.
--    Spec columns:    user_id,      actor_id, type, title, body,
--                     reference_id, is_read.
--    `kind`/`type` map onto each other, `entity_id`/`reference_id` too, and a
--    BEFORE trigger mirrors every write both ways so either client works.
-- ----------------------------------------------------------------------------
alter table public.notifications add column if not exists user_id uuid references public.profiles(id) on delete cascade;
alter table public.notifications add column if not exists type text;
alter table public.notifications add column if not exists body text not null default '';
alter table public.notifications add column if not exists reference_id uuid;
alter table public.notifications add column if not exists is_read boolean not null default false;

update public.notifications
set user_id = recipient_id
where user_id is null;

alter table public.notifications alter column user_id set not null;

do $$ begin
  alter table public.notifications drop constraint if exists notifications_type_check;
  alter table public.notifications add constraint notifications_type_check
    check (type is null or type in ('like', 'comment', 'follow', 'voice_room', 'live_stream', 'message', 'call'));
exception when others then null; end $$;

create index if not exists notifications_user_created_idx
  on public.notifications(user_id, created_at desc);
create index if not exists notifications_user_unread_idx
  on public.notifications(user_id, is_read, created_at desc);

create or replace function public.sync_notification_columns()
returns trigger
language plpgsql
as $$
begin
  -- recipient <-> user
  if new.user_id is null and new.recipient_id is not null then
    new.user_id := new.recipient_id;
  elsif new.recipient_id is null and new.user_id is not null then
    new.recipient_id := new.user_id;
  end if;

  -- kind <-> type (spec types win when both are present)
  if new.type is not null and new.type <> '' then
    new.kind := new.type;
  elsif new.kind is not null and new.kind <> '' then
    new.type := new.kind;
  end if;

  -- entity_id <-> reference_id
  if new.reference_id is null and new.entity_id is not null then
    new.reference_id := new.entity_id;
  elsif new.entity_id is null and new.reference_id is not null then
    new.entity_id := new.reference_id;
  end if;

  -- read_at <-> is_read
  if new.is_read is true and new.read_at is null then
    new.read_at := now();
  elsif new.is_read is false and new.read_at is not null then
    new.is_read := true;
  end if;

  return new;
end;
$$;

drop trigger if exists notifications_sync_columns on public.notifications;
create trigger notifications_sync_columns
  before insert or update on public.notifications
  for each row execute function public.sync_notification_columns();

update public.notifications
set is_read = (read_at is not null)
where is_read is distinct from (read_at is not null);

-- Backfill spec `type` values from 0001-era kinds where they map cleanly.
update public.notifications
set type = case
      when kind like 'moment_%' then 'like'
      when kind like '%comment%' then 'comment'
      when kind like '%follow%' then 'follow'
      when kind like '%voice%' then 'voice_room'
      when kind like '%live%' then 'live_stream'
      when kind like '%message%' then 'message'
      when kind like '%call%' then 'call'
      else type
    end
where type is null or type = '';

alter table public.notifications enable row level security;

drop policy if exists "Recipients read own notifications" on public.notifications;
create policy "Recipients read own notifications" on public.notifications
  for select to authenticated using (recipient_id = auth.uid() or user_id = auth.uid());

drop policy if exists "Recipients update own notifications" on public.notifications;
create policy "Recipients update own notifications" on public.notifications
  for update to authenticated
  using (recipient_id = auth.uid() or user_id = auth.uid())
  with check (recipient_id = auth.uid() or user_id = auth.uid());

-- Clients insert notifications directly (fan-out to followers, message/call
-- alerts); the DB triggers below cover like/comment/follow/message/call too.
drop policy if exists "Users create notifications" on public.notifications;
create policy "Users create notifications" on public.notifications
  for insert to authenticated
  with check (actor_id is null or actor_id = auth.uid());

drop policy if exists "Users delete own notifications" on public.notifications;
create policy "Users delete own notifications" on public.notifications
  for delete to authenticated
  using (recipient_id = auth.uid() or user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 4. Notification triggers (SECURITY DEFINER so follower fan-out and
--    cross-user inserts bypass the recipient-only INSERT policy above)
-- ----------------------------------------------------------------------------
create or replace function public.notify_moment_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid;
  v_actor_name text;
begin
  select author_id into v_author from public.moments where id = new.moment_id;
  if v_author is null or v_author = new.user_id then
    return new;
  end if;
  select display_name into v_actor_name from public.profiles where id = new.user_id;
  insert into public.notifications (user_id, recipient_id, actor_id, type, kind, reference_id, entity_id, title, body)
  values (
    v_author, v_author, new.user_id, 'like', 'like', new.moment_id, new.moment_id,
    'New like',
    coalesce(nullif(v_actor_name, ''), 'Someone') || ' liked your moment'
  );
  return new;
end;
$$;

drop trigger if exists on_moment_like_notify on public.moment_likes;
create trigger on_moment_like_notify
  after insert on public.moment_likes
  for each row execute function public.notify_moment_like();

create or replace function public.notify_moment_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid;
  v_actor_name text;
begin
  select author_id into v_author from public.moments where id = new.moment_id;
  if v_author is null or v_author = new.author_id then
    return new;
  end if;
  select display_name into v_actor_name from public.profiles where id = new.author_id;
  insert into public.notifications (user_id, recipient_id, actor_id, type, kind, reference_id, entity_id, title, body)
  values (
    v_author, v_author, new.author_id, 'comment', 'comment', new.moment_id, new.moment_id,
    'New comment',
    coalesce(nullif(v_actor_name, ''), 'Someone') || ' commented on your moment'
  );
  return new;
end;
$$;

drop trigger if exists on_moment_comment_notify on public.comments;
create trigger on_moment_comment_notify
  after insert on public.comments
  for each row execute function public.notify_moment_comment();

create or replace function public.notify_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_name text;
begin
  if new.follower_id = new.followed_id then
    return new;
  end if;
  select display_name into v_actor_name from public.profiles where id = new.follower_id;
  insert into public.notifications (user_id, recipient_id, actor_id, type, kind, reference_id, entity_id, title, body)
  values (
    new.followed_id, new.followed_id, new.follower_id, 'follow', 'follow', new.follower_id, new.follower_id,
    'New follower',
    coalesce(nullif(v_actor_name, ''), 'Someone') || ' started following you'
  );
  return new;
end;
$$;

drop trigger if exists on_follow_notify on public.follows;
create trigger on_follow_notify
  after insert on public.follows
  for each row execute function public.notify_follow();

-- 1-on-1 messages: notify every other member of the conversation (skips
-- system/gift/location/call-log bodies, which are not real chat messages).
create or replace function public.notify_direct_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_name text;
  v_group boolean;
begin
  if new.body is null or left(new.body, 1) = '[' then
    return new;
  end if;
  select coalesce(is_group, false) into v_group from public.conversations where id = new.conversation_id;
  if v_group then
    return new;
  end if;
  select display_name into v_actor_name from public.profiles where id = new.sender_id;
  insert into public.notifications (user_id, recipient_id, actor_id, type, kind, reference_id, entity_id, title, body)
  select
    cm.user_id, cm.user_id, new.sender_id, 'message', 'message',
    new.conversation_id, new.conversation_id,
    'New message',
    coalesce(nullif(v_actor_name, ''), 'Someone') || ' sent you a message'
  from public.conversation_members cm
  where cm.conversation_id = new.conversation_id
    and cm.user_id <> new.sender_id;
  return new;
end;
$$;

drop trigger if exists on_message_notify on public.messages;
create trigger on_message_notify
  after insert on public.messages
  for each row execute function public.notify_direct_message();

-- Calls: notify the callee when a ringing call session is created.
create or replace function public.notify_call_started()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_name text;
begin
  if new.status is distinct from 'ringing' then
    return new;
  end if;
  if new.caller_id = new.callee_id then
    return new;
  end if;
  select display_name into v_actor_name from public.profiles where id = new.caller_id;
  insert into public.notifications (user_id, recipient_id, actor_id, type, kind, reference_id, entity_id, title, body)
  values (
    new.callee_id, new.callee_id, new.caller_id, 'call', 'call', new.conversation_id, new.conversation_id,
    'Incoming call',
    coalesce(nullif(v_actor_name, ''), 'Someone') || ' is calling you'
  );
  return new;
end;
$$;

drop trigger if exists on_call_started_notify on public.call_sessions;
create trigger on_call_started_notify
  after insert on public.call_sessions
  for each row execute function public.notify_call_started();

-- Voice room / live stream started (transition to live) -> notify all followers.
create or replace function public.notify_followers_voice_room()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_host_name text;
begin
  if coalesce(new.is_live, false) is not true and coalesce(new.status, '') <> 'live' then
    return new;
  end if;
  if tg_op = 'UPDATE' and coalesce(old.is_live, false) is true then
    return new;
  end if;
  select display_name into v_host_name from public.profiles where id = new.host_id;
  insert into public.notifications (user_id, recipient_id, actor_id, type, kind, reference_id, entity_id, title, body)
  select
    f.follower_id, f.follower_id, new.host_id, 'voice_room', 'voice_room',
    new.id, new.id,
    'Voice room live',
    coalesce(nullif(v_host_name, ''), 'Someone you follow') || ' started a voice room: ' || new.title
  from public.follows f
  where f.followed_id = new.host_id and f.follower_id <> new.host_id;
  return new;
end;
$$;

drop trigger if exists on_voice_room_live_notify on public.voice_rooms;
create trigger on_voice_room_live_notify
  after insert or update on public.voice_rooms
  for each row execute function public.notify_followers_voice_room();

create or replace function public.notify_followers_live_stream()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_host_name text;
begin
  if coalesce(new.is_live, false) is not true and coalesce(new.status, '') <> 'live' then
    return new;
  end if;
  if tg_op = 'UPDATE' and coalesce(old.is_live, false) is true then
    return new;
  end if;
  select display_name into v_host_name from public.profiles where id = new.host_id;
  insert into public.notifications (user_id, recipient_id, actor_id, type, kind, reference_id, entity_id, title, body)
  select
    f.follower_id, f.follower_id, new.host_id, 'live_stream', 'live_stream',
    new.id, new.id,
    'Live stream started',
    coalesce(nullif(v_host_name, ''), 'Someone you follow') || ' is live: ' || new.title
  from public.follows f
  where f.followed_id = new.host_id and f.follower_id <> new.host_id;
  return new;
end;
$$;

drop trigger if exists on_live_stream_live_notify on public.live_streams;
create trigger on_live_stream_live_notify
  after insert or update on public.live_streams
  for each row execute function public.notify_followers_live_stream();

-- ----------------------------------------------------------------------------
-- 5. Voice rooms & live streams: stage / raised-hand / muted state
--    (`status` mirrors `is_live` so clients may filter on either;
--     `topic` on live_streams backs the "Topic / Title" create field.)
-- ----------------------------------------------------------------------------
alter table public.voice_rooms add column if not exists stage_user_ids uuid[] not null default '{}';
alter table public.voice_rooms add column if not exists raised_hand_ids uuid[] not null default '{}';
alter table public.voice_rooms add column if not exists muted_user_ids uuid[] not null default '{}';
alter table public.voice_rooms add column if not exists status text not null default 'ended'
  check (status in ('live', 'ended'));

alter table public.live_streams add column if not exists stage_user_ids uuid[] not null default '{}';
alter table public.live_streams add column if not exists raised_hand_ids uuid[] not null default '{}';
alter table public.live_streams add column if not exists muted_user_ids uuid[] not null default '{}';
alter table public.live_streams add column if not exists status text not null default 'ended'
  check (status in ('live', 'ended'));
alter table public.live_streams add column if not exists topic text check (topic is null or char_length(topic) <= 120);

update public.voice_rooms set status = case when is_live then 'live' else 'ended' end;
update public.live_streams set status = case when is_live then 'live' else 'ended' end;

-- BEFORE trigger: mirror status<->is_live AND guard stage state — a non-host
-- may only change their OWN entry in stage/raised_hand/muted arrays, and may
-- never touch title/host/language/is_live. The host may change anything.
create or replace function public.sync_room_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_host uuid;
  v_changed uuid[];
begin
  if new.is_live is true then
    new.status := 'live';
  elsif new.status = 'live' and new.is_live is not true then
    new.is_live := true;
  else
    new.status := 'ended';
  end if;
  if new.stage_user_ids is null then new.stage_user_ids := '{}'; end if;
  if new.raised_hand_ids is null then new.raised_hand_ids := '{}'; end if;
  if new.muted_user_ids is null then new.muted_user_ids := '{}'; end if;

  if tg_op = 'UPDATE' and v_uid is not null then
    select host_id into v_host from public.voice_rooms where id = new.id;
    if v_host is null then
      select host_id into v_host from public.live_streams where id = new.id;
    end if;
    if v_host is not null and v_host <> v_uid then
      if new.title is distinct from old.title
         or new.host_id is distinct from old.host_id
         or new.language_code is distinct from old.language_code
         or new.is_live is distinct from old.is_live
         or new.status is distinct from old.status then
        raise exception 'Only the host can change room settings';
      end if;

      select array_agg(d.id) into v_changed from (
        select x as id from unnest(coalesce(old.stage_user_ids, '{}')) x
        except select y from unnest(coalesce(new.stage_user_ids, '{}')) y
        union all
        select y from unnest(coalesce(new.stage_user_ids, '{}')) y
        except select x from unnest(coalesce(old.stage_user_ids, '{}')) x
      ) d;
      if v_changed is not null and exists (select 1 from unnest(v_changed) c where c <> v_uid) then
        raise exception 'Only the host can move others onto the stage';
      end if;

      select array_agg(d.id) into v_changed from (
        select x as id from unnest(coalesce(old.raised_hand_ids, '{}')) x
        except select y from unnest(coalesce(new.raised_hand_ids, '{}')) y
        union all
        select y from unnest(coalesce(new.raised_hand_ids, '{}')) y
        except select x from unnest(coalesce(old.raised_hand_ids, '{}')) x
      ) d;
      if v_changed is not null and exists (select 1 from unnest(v_changed) c where c <> v_uid) then
        raise exception 'Users can only change their own raised hand';
      end if;

      select array_agg(d.id) into v_changed from (
        select x as id from unnest(coalesce(old.muted_user_ids, '{}')) x
        except select y from unnest(coalesce(new.muted_user_ids, '{}')) y
        union all
        select y from unnest(coalesce(new.muted_user_ids, '{}')) y
        except select x from unnest(coalesce(old.muted_user_ids, '{}')) x
      ) d;
      if v_changed is not null and exists (select 1 from unnest(v_changed) c where c <> v_uid) then
        raise exception 'Users can only change their own mute state';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists voice_rooms_sync_status on public.voice_rooms;
create trigger voice_rooms_sync_status
  before insert or update on public.voice_rooms
  for each row execute function public.sync_room_status();

drop trigger if exists live_streams_sync_status on public.live_streams;
create trigger live_streams_sync_status
  before insert or update on public.live_streams
  for each row execute function public.sync_room_status();

-- Stage-state UPDATE access: host policy from 0003 (replaced here with a
-- permissive OR pair) + any signed-in participant for raise/mute/leave-stage
-- writes against their own id (enforced row-by-row by the trigger above).
drop policy if exists "Hosts update own voice rooms" on public.voice_rooms;
drop policy if exists "Participants update own stage state" on public.voice_rooms;
create policy "Hosts update own voice rooms" on public.voice_rooms
  for update to authenticated
  using (host_id = auth.uid())
  with check (host_id = auth.uid());

create policy "Participants update own stage state" on public.voice_rooms
  for update to authenticated
  using (true)
  with check (true);

drop policy if exists "Hosts update own live streams" on public.live_streams;
drop policy if exists "Participants update own stage state" on public.live_streams;
create policy "Hosts update own live streams" on public.live_streams
  for update to authenticated
  using (host_id = auth.uid())
  with check (host_id = auth.uid());

create policy "Participants update own stage state" on public.live_streams
  for update to authenticated
  using (true)
  with check (true);

-- Voice-room chat uses the same table as live comments (room_id = chat room);
-- re-point its FK at voice_rooms so room chat persists durably.
do $$ begin
  alter table public.live_comments drop constraint if exists live_comments_stream_id_fkey;
exception when others then null; end $$;

alter table public.live_comments add column if not exists room_id uuid references public.voice_rooms(id) on delete cascade;
alter table public.live_comments alter column stream_id drop not null;

do $$ begin
  alter table public.live_comments drop constraint if exists live_comments_target_check;
  alter table public.live_comments add constraint live_comments_target_check
    check (stream_id is not null or room_id is not null);
exception when others then null; end $$;

create index if not exists live_comments_room_created_idx
  on public.live_comments(room_id, created_at);

-- ----------------------------------------------------------------------------
-- 6. Moments storage bucket (picture moments upload here; the composer falls
--    back to a base64 data URL in `image_url` when uploads are unavailable)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('moments', 'moments', true)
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
  using (bucket_id = 'moments' and (storage.foldername(name))[1] = auth.uid()::text);

-- ----------------------------------------------------------------------------
-- 7. Realtime for everything the new UI subscribes to
-- ----------------------------------------------------------------------------
do $$ begin alter publication supabase_realtime add table public.moments; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.moment_likes; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.comments; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.moment_poll_votes; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.notifications; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.follows; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.voice_rooms; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.voice_room_participants; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.live_streams; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.live_comments; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.call_sessions; exception when others then null; end $$;






