-- HELLO WORLD — Stage 3 Migration: Streaks, XP, Teacher Marketplace, VIP
create extension if not exists pgcrypto;

alter table public.profiles add column if not exists is_vip boolean not null default false;

create table if not exists public.user_streaks (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  current_streak integer not null default 0,
  longest_streak integer not null default 0,
  total_xp integer not null default 0,
  level integer not null default 1,
  last_active_date date,
  updated_at timestamptz not null default now()
);

create table if not exists public.xp_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null,
  action text not null check (action in ('message', 'moment', 'learn', 'voice')),
  created_at timestamptz not null default now()
);

create index if not exists xp_events_user_created_idx on public.xp_events(user_id, created_at desc);

create table if not exists public.teacher_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  language text not null,
  specialty text not null default 'General Conversation',
  rate numeric(10,2) not null default 15.00,
  rating numeric(3,2) not null default 5.00,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  bio text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lesson_bookings (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  scheduled_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lesson_bookings_teacher_idx on public.lesson_bookings(teacher_id, scheduled_at desc);
create index if not exists lesson_bookings_student_idx on public.lesson_bookings(student_id, scheduled_at desc);

create table if not exists public.teacher_reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.lesson_bookings(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now(),
  unique(booking_id)
);

create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  action text not null default 'generate',
  mode text not null default 'tutor',
  input text,
  timestamp timestamptz not null default now()
);

create index if not exists ai_usage_logs_user_timestamp_idx on public.ai_usage_logs(user_id, timestamp desc);

alter table public.user_streaks enable row level security;
alter table public.xp_events enable row level security;
alter table public.teacher_profiles enable row level security;
alter table public.lesson_bookings enable row level security;
alter table public.teacher_reviews enable row level security;
alter table public.ai_usage_logs enable row level security;

drop policy if exists "Streaks readable by authenticated users" on public.user_streaks;
create policy "Streaks readable by authenticated users" on public.user_streaks
  for select to authenticated using (true);

drop policy if exists "Users manage own streak" on public.user_streaks;
create policy "Users manage own streak" on public.user_streaks
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "XP events readable by authenticated users" on public.xp_events;
create policy "XP events readable by authenticated users" on public.xp_events
  for select to authenticated using (true);

drop policy if exists "Users insert own XP events" on public.xp_events;
create policy "Users insert own XP events" on public.xp_events
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Teacher profiles readable by everyone" on public.teacher_profiles;
create policy "Teacher profiles readable by everyone" on public.teacher_profiles
  for select to authenticated using (true);

drop policy if exists "Teacher profiles insert own" on public.teacher_profiles;
create policy "Teacher profiles insert own" on public.teacher_profiles
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Teacher profiles update own or admins" on public.teacher_profiles;
create policy "Teacher profiles update own or admins" on public.teacher_profiles
  for update to authenticated
  using (user_id = auth.uid() or exists(select 1 from public.profiles where id = auth.uid() and is_admin = true))
  with check (user_id = auth.uid() or exists(select 1 from public.profiles where id = auth.uid() and is_admin = true));

drop policy if exists "Users view own bookings" on public.lesson_bookings;
create policy "Users view own bookings" on public.lesson_bookings
  for select to authenticated
  using (student_id = auth.uid() or teacher_id = auth.uid() or exists(select 1 from public.profiles where id = auth.uid() and is_admin = true));

drop policy if exists "Students create bookings" on public.lesson_bookings;
create policy "Students create bookings" on public.lesson_bookings
  for insert to authenticated
  with check (student_id = auth.uid());

drop policy if exists "Participants update bookings" on public.lesson_bookings;
create policy "Participants update bookings" on public.lesson_bookings
  for update to authenticated
  using (student_id = auth.uid() or teacher_id = auth.uid() or exists(select 1 from public.profiles where id = auth.uid() and is_admin = true))
  with check (student_id = auth.uid() or teacher_id = auth.uid() or exists(select 1 from public.profiles where id = auth.uid() and is_admin = true));

drop policy if exists "Reviews readable by everyone" on public.teacher_reviews;
create policy "Reviews readable by everyone" on public.teacher_reviews
  for select to authenticated using (true);

drop policy if exists "Students create reviews for bookings" on public.teacher_reviews;
create policy "Students create reviews for bookings" on public.teacher_reviews
  for insert to authenticated
  with check (student_id = auth.uid());

drop policy if exists "Users view own AI usage" on public.ai_usage_logs;
create policy "Users view own AI usage" on public.ai_usage_logs
  for select to authenticated using (user_id = auth.uid() or exists(select 1 from public.profiles where id = auth.uid() and is_admin = true));

drop policy if exists "Users insert own AI usage" on public.ai_usage_logs;
create policy "Users insert own AI usage" on public.ai_usage_logs
  for insert to authenticated
  with check (user_id = auth.uid());

