-- ════════════════════════════════════════════════════════════════════════
--  Personal Tracker — Supabase schema
--
--  Run this in the Supabase SQL Editor (Dashboard → SQL Editor → New query).
--  Safe to re-run: everything is idempotent.
--
--  Every table is keyed to auth.uid() and locked behind RLS, so the
--  publishable key is safe to ship in the app. The secret key bypasses RLS
--  and must never leave a server environment.
-- ════════════════════════════════════════════════════════════════════════

-- gen_random_uuid() is core Postgres since 13, so no extension is needed.

-- ── updated_at trigger ─────────────────────────────────────────────────
-- search_path is pinned; an unpinned SECURITY DEFINER-adjacent function is
-- flagged by Supabase's database linter.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════
--  PERSONAL HORIZON
-- ════════════════════════════════════════════════════════════════════════

-- One row per user per night. The app logs totals, not cycles; the
-- chronogram derives its shape client-side.
create table if not exists public.nights (
  user_id     uuid        not null references auth.users(id) on delete cascade,
  date        date        not null,
  total_hours numeric(4,2) not null check (total_hours >= 0 and total_hours <= 24),
  deep_hours  numeric(4,2) not null default 0 check (deep_hours >= 0),
  bed_time    time        not null,
  wake_time   time        not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, date),
  constraint deep_within_total check (deep_hours <= total_hours)
);

-- One row per active tag per day. Deleting the row clears the tag, which is
-- exactly what the emotion grid's toggle does.
create table if not exists public.emotions (
  user_id    uuid        not null references auth.users(id) on delete cascade,
  date       date        not null,
  tag        text        not null check (char_length(tag) between 1 and 24),
  created_at timestamptz not null default now(),
  primary key (user_id, date, tag)
);

create table if not exists public.meals (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users(id) on delete cascade,
  date       date        not null default current_date,
  time       time        not null,
  text       text        not null check (char_length(text) between 1 and 500),
  created_at timestamptz not null default now()
);

-- ════════════════════════════════════════════════════════════════════════
--  PROFESSIONAL HORIZON
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.ideas (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users(id) on delete cascade,
  text       text        not null check (char_length(text) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users(id) on delete cascade,
  text       text        not null check (char_length(text) between 1 and 500),
  done       boolean     not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.meetings (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users(id) on delete cascade,
  date       date        not null default current_date,
  time       time        not null,
  title      text        not null check (char_length(title) between 1 and 200),
  attended   boolean     not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users(id) on delete cascade,
  name       text        not null check (char_length(name) between 1 and 200),
  progress   smallint    not null default 0 check (progress between 0 and 100),
  archived   boolean     not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ════════════════════════════════════════════════════════════════════════
--  MEASURED — what the watch recorded, via Health Connect
--
--  One row per user per day. Every column is nullable because Health Connect
--  returns only what some provider actually wrote: a day the watch was off the
--  wrist has steps and nothing else, and a zero would be a claim the data does
--  not support.
--
--  Nothing here is ever entered by hand, so there is no manual value to
--  protect — the sync upserts on (user_id, date) and the newest read wins.
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.day_metrics (
  user_id          uuid        not null references auth.users(id) on delete cascade,
  date             date        not null,
  steps            integer     check (steps >= 0),
  distance_m       integer     check (distance_m >= 0),
  floors           integer     check (floors >= 0),
  active_kcal      integer     check (active_kcal >= 0),
  total_kcal       integer     check (total_kcal >= 0),
  exercise_minutes integer     check (exercise_minutes >= 0),
  resting_hr       smallint    check (resting_hr between 20 and 250),
  avg_hr           smallint    check (avg_hr between 20 and 250),
  min_hr           smallint    check (min_hr between 20 and 250),
  max_hr           smallint    check (max_hr between 20 and 250),
  -- HRV (RMSSD, milliseconds). Samsung's stress score is derived from this and
  -- is not itself readable through Health Connect; this is the nearest measure.
  hrv_ms           numeric(6,2) check (hrv_ms >= 0),
  spo2             numeric(5,2) check (spo2 between 0 and 100),
  hydration_ml     integer     check (hydration_ml >= 0),
  longest_still    integer     check (longest_still >= 0),
  -- Derived, not measured: gaps of 45+ minutes with no steps. Stored as
  -- [{"start":"11:05","end":"12:10","minutes":65}, …].
  breaks           jsonb       not null default '[]'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (user_id, date)
);

-- ════════════════════════════════════════════════════════════════════════
--  PEOPLE, QUESTIONS AND THE BREAK SCHEDULE
--
--  These three exist in the app but had no table. Without them a reinstall
--  loses every follow-up, every question you wrote, and your working week.
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.people (
  id           uuid        primary key default gen_random_uuid(),
  user_id      uuid        not null references auth.users(id) on delete cascade,
  date         date        not null default current_date,
  time         time        not null,
  name         text        not null check (char_length(name) between 1 and 120),
  note         text        not null default '' check (char_length(note) <= 2000),
  -- When to ask whether you followed up; null once it has been answered.
  follow_up_at timestamptz,
  followed_up  boolean     not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.asks (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users(id) on delete cascade,
  time       time        not null,
  question   text        not null check (char_length(question) between 1 and 500),
  -- Matches EntryType in the app: where the answer is filed.
  type       text        not null check (type in
               ('emotion','meal','sleep','person','idea','task','meeting')),
  enabled    boolean     not null default true,
  -- What this question hangs off, when it is timed relative to something else
  -- rather than by the clock: {"kind":"break","ref":"lunch","offset":-30}.
  -- Null is the ordinary case — `time` above is then the real time.
  --
  -- jsonb rather than three columns because nothing here is ever queried
  -- across; the client reads it whole and resolves it whole, and `ref` points
  -- at three different kinds of thing, only one of which is a row anywhere.
  -- `time` stays authoritative as the fallback, so a row is still schedulable
  -- by a reader that knows nothing about anchors.
  anchor     jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per user, not one per break: the schedule is edited and read whole.
create table if not exists public.break_schedule (
  user_id    uuid        primary key references auth.users(id) on delete cascade,
  enabled    boolean     not null default false,
  -- 0 = Sunday, matching Date#getDay, which is what the app counts in.
  days       smallint[]  not null default '{1,2,3,4,5}',
  -- [{"id":"lunch","time":"13:00","minutes":45,"label":"Lunch"}, …]
  slots      jsonb       not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- ════════════════════════════════════════════════════════════════════════
--  SETTINGS — one row per user, holding what the app is set to.
--
--  A bag of jsonb rather than a column each. These are read and written whole,
--  never queried across, and every one of them is a shape the client already
--  owns; spelling them out in DDL would mean a migration every time a default
--  changes, for no gain the app can use.
--
--  `hydration` is the exception worth naming: it is real user data — one entry
--  per tap of the glass button — and not a preference at all. It lives here
--  because it is a date→millilitres map that belongs to nobody else's table,
--  and losing it on a reinstall would quietly erase weeks of logging.
--
--  Deliberately absent: `answered`, the seven-day record of which check-in
--  prompts have been dismissed. That is this device's memory of this morning,
--  not part of the journal, and syncing it would let one phone's skip suppress
--  the question on another.
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.settings (
  user_id       uuid        primary key references auth.users(id) on delete cascade,
  -- { "steps": 10000, "hydrationMl": 2500 }
  goals         jsonb       not null default '{}'::jsonb,
  -- { "enabled": false, "morning": "08:30", "evening": "21:00", "followUpDays": 3 }
  reminders     jsonb       not null default '{}'::jsonb,
  -- { "2026-08-12": 1500, … }
  hydration     jsonb       not null default '{}'::jsonb,
  -- { "enabled": true, "lastAt": 1765432100000 }
  sleep_sync    jsonb       not null default '{}'::jsonb,
  auto_check_in boolean     not null default true,
  updated_at    timestamptz not null default now()
);

-- ════════════════════════════════════════════════════════════════════════
--  JOURNAL STATE — every part of the journal without a table of its own
--
--  Categories and tags, templates, routines, places, triggers, rules, the
--  dial, the parts of the day, visits and trips, day summaries: one jsonb per
--  user, read and written whole, like `settings`. They stayed on the phone
--  until 30 Sep, and a new phone got its entries back without the filing,
--  routines and places they sat in. The app decides what goes in — every part
--  not tabled above and not this device's own memory (lib/cloudShape.ts) — so
--  a part added to the app later is saved without a migration.
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.journal_state (
  user_id    uuid        primary key references auth.users(id) on delete cascade,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ── Indexes ────────────────────────────────────────────────────────────
-- Every screen queries "my rows, newest first" or "my rows for today".
create index if not exists metrics_user_date_idx  on public.day_metrics (user_id, date desc);
create index if not exists people_user_date_idx   on public.people   (user_id, date desc);
-- The follow-up queue: open nudges only, soonest first.
create index if not exists people_followup_idx    on public.people   (user_id, follow_up_at)
  where followed_up = false and follow_up_at is not null;
create index if not exists asks_user_time_idx     on public.asks     (user_id, time);
create index if not exists nights_user_date_idx    on public.nights   (user_id, date desc);
create index if not exists emotions_user_date_idx  on public.emotions (user_id, date desc);
create index if not exists meals_user_date_idx     on public.meals    (user_id, date desc, time);
create index if not exists ideas_user_created_idx  on public.ideas    (user_id, created_at desc);
create index if not exists tasks_user_created_idx  on public.tasks    (user_id, created_at desc);
create index if not exists meetings_user_date_idx  on public.meetings (user_id, date desc, time);
create index if not exists projects_user_idx       on public.projects (user_id) where archived = false;

-- ── updated_at triggers ────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['nights', 'ideas', 'tasks', 'meetings', 'projects', 'day_metrics', 'people', 'asks', 'break_schedule', 'settings', 'journal_state'] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$s', t);
    execute format(
      'create trigger touch_%1$s before update on public.%1$s
         for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ════════════════════════════════════════════════════════════════════════
--  ROW LEVEL SECURITY
--
--  Without these policies RLS denies everything, and with them a user can
--  only ever reach rows carrying their own auth.uid().
-- ════════════════════════════════════════════════════════════════════════

do $$
declare t text;
begin
  foreach t in array array['nights','emotions','meals','ideas','tasks','meetings','projects','day_metrics','people','asks','break_schedule','settings','journal_state'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);

    execute format('drop policy if exists "own rows: select" on public.%I', t);
    execute format($p$create policy "own rows: select" on public.%I
                     for select to authenticated using (user_id = (select auth.uid()))$p$, t);

    execute format('drop policy if exists "own rows: insert" on public.%I', t);
    execute format($p$create policy "own rows: insert" on public.%I
                     for insert to authenticated with check (user_id = (select auth.uid()))$p$, t);

    execute format('drop policy if exists "own rows: update" on public.%I', t);
    execute format($p$create policy "own rows: update" on public.%I
                     for update to authenticated
                     using (user_id = (select auth.uid()))
                     with check (user_id = (select auth.uid()))$p$, t);

    execute format('drop policy if exists "own rows: delete" on public.%I', t);
    execute format($p$create policy "own rows: delete" on public.%I
                     for delete to authenticated using (user_id = (select auth.uid()))$p$, t);
  end loop;
end $$;

-- ── Default user_id ────────────────────────────────────────────────────
-- Lets the client insert without spelling out user_id on every call, while
-- the RLS check above still rejects anything that isn't the caller.
--
-- Note: a bare function call only. Postgres rejects a subquery in DEFAULT
-- ("cannot use subquery in DEFAULT expression"), so the (select auth.uid())
-- form used in the policies above is not valid here.
alter table public.nights   alter column user_id set default auth.uid();
alter table public.emotions alter column user_id set default auth.uid();
alter table public.meals    alter column user_id set default auth.uid();
alter table public.ideas    alter column user_id set default auth.uid();
alter table public.tasks    alter column user_id set default auth.uid();
alter table public.meetings alter column user_id set default auth.uid();
alter table public.projects alter column user_id set default auth.uid();
alter table public.day_metrics    alter column user_id set default auth.uid();
alter table public.people         alter column user_id set default auth.uid();
alter table public.asks           alter column user_id set default auth.uid();
alter table public.break_schedule alter column user_id set default auth.uid();
alter table public.settings       alter column user_id set default auth.uid();
alter table public.journal_state  alter column user_id set default auth.uid();

-- ── columns added after the first release ───────────────────────────────
--
-- `create table if not exists` above leaves an existing table untouched, so a
-- project created before a column existed never gets it from the DDL alone.
-- These run on every apply and are no-ops once the column is there.
alter table public.asks add column if not exists anchor jsonb;

-- Every field of a record that has no column of its own: a question's
-- formats, filing, days, routine and place; an entry's tags, deadline and
-- aside; a night's source and feel. The app puts in whatever its columns do
-- not hold (lib/cloudShape.ts `extraOf`), so a field added later is saved
-- without a migration. Before 30 Sep these stayed on the phone.
do $$
declare t text;
begin
  foreach t in array array['nights','day_metrics','meals','people','ideas','tasks','meetings','projects','asks'] loop
    execute format(
      'alter table public.%I add column if not exists extra jsonb not null default ''{}''::jsonb', t);
  end loop;
end $$;

-- ════════════════════════════════════════════════════════════════════════
--  Derived view — the dashboard's numbers in one round trip.
--
--  security_invoker makes the view respect the caller's RLS rather than the
--  owner's, so the sub-selects are already scoped to the caller's own rows.
--  It deliberately does not read auth.users: the `authenticated` role has no
--  SELECT grant there, and under security_invoker that would fail with
--  "permission denied for table users" at query time.
-- ════════════════════════════════════════════════════════════════════════

create or replace view public.today_summary
with (security_invoker = true) as
select
  auth.uid() as user_id,
  (select n.total_hours from public.nights n
    where n.date = current_date)                            as sleep_hours,
  (select n.deep_hours from public.nights n
    where n.date = current_date)                            as deep_hours,
  (select e.tag from public.emotions e
    where e.date = current_date
    order by e.created_at limit 1)                          as emotion,
  (select count(*) from public.meals m
    where m.date = current_date)                            as meal_count,
  (select count(*) from public.meetings mt
    where mt.date = current_date and not mt.attended)       as meetings_remaining,
  (select coalesce(round(avg(p.progress)), 0) from public.projects p
    where not p.archived)                                   as avg_project_progress;

-- ════════════════════════════════════════════════════════════════════════
--  LIBRARY — what people share with each other
--
--  Everything above is one person's journal, reachable only by its owner.
--  The library is the one place anything is readable by someone else: a
--  question, a template or a routine its author chose to publish, as a copy
--  of its wording and shape, and the words it is filed under. Answers, times
--  and places never reach it — the app builds what it sends without them
--  (see lib/library.ts).
--
--  Readable by every signed-in account, guests included. Written only by its
--  author, and only from a real account: an anonymous guest can browse but
--  not publish, so a throwaway session cannot fill the shelf.
-- ════════════════════════════════════════════════════════════════════════

-- The name an author is shown by, chosen the first time they share.
-- Readable by everyone because it is printed beside what they share.
create table if not exists public.profiles (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  updated_at   timestamptz not null default now()
);

create table if not exists public.library_items (
  id         uuid primary key default gen_random_uuid(),
  -- To profiles rather than straight to auth.users, so a read can bring the
  -- author's name with it in one query.
  author_id  uuid not null default auth.uid() references public.profiles (user_id) on delete cascade,
  kind       text not null check (kind in ('question', 'template', 'routine')),
  -- The id of the thing in its author's journal: sharing it again updates
  -- the one copy rather than adding a second.
  source_id  text not null check (char_length(source_id) between 1 and 80),
  title      text not null check (char_length(btrim(title)) between 1 and 120),
  summary    text check (summary is null or char_length(summary) <= 280),
  -- A question, a template or a routine is a few hundred bytes; 16 KB is room
  -- for the largest and not for a document smuggled in as one.
  payload    jsonb not null check (octet_length(payload::text) <= 16384),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (author_id, kind, source_id)
);

-- The category and tags its author filed it under, as words — a label, an
-- icon and a colour each, never a tag id, which means nothing outside its
-- author's journal. What the Library's filters narrow by, and what a copy is
-- filed under when its words match yours. Added apart from the table so that
-- re-running this file adds it to a shelf made before filing travelled.
alter table public.library_items
  add column if not exists filing jsonb not null default '{}'::jsonb
  check (jsonb_typeof(filing) = 'object' and octet_length(filing::text) <= 4096);

create index if not exists library_items_created_idx on public.library_items (created_at desc);

-- Said outright rather than left to the project's default privileges: RLS
-- below decides which rows, and these decide that signed-in callers may ask.
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.library_items to authenticated;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'library_items'] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$s', t);
    execute format(
      'create trigger touch_%1$s before update on public.%1$s
         for each row execute function public.touch_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- A real account: signed in, and not an anonymous session. `is_anonymous` is
-- missing from tokens minted before anonymous sign-ins existed, hence the
-- coalesce — those were all real accounts.
drop policy if exists "profiles: read" on public.profiles;
create policy "profiles: read" on public.profiles
  for select to authenticated using (true);

drop policy if exists "profiles: write own" on public.profiles;
create policy "profiles: write own" on public.profiles
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  );

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "library: read" on public.library_items;
create policy "library: read" on public.library_items
  for select to authenticated using (true);

drop policy if exists "library: publish own" on public.library_items;
create policy "library: publish own" on public.library_items
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  );

drop policy if exists "library: update own" on public.library_items;
create policy "library: update own" on public.library_items
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (
    author_id = (select auth.uid())
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  );

drop policy if exists "library: withdraw own" on public.library_items;
create policy "library: withdraw own" on public.library_items
  for delete to authenticated using (author_id = (select auth.uid()));

-- The API caches the schema, and a table it has not seen is "not in the
-- schema cache" until it is told to look again.
notify pgrst, 'reload schema';
