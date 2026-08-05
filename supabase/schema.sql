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

-- ── Indexes ────────────────────────────────────────────────────────────
-- Every screen queries "my rows, newest first" or "my rows for today".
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
  foreach t in array array['nights', 'ideas', 'tasks', 'meetings', 'projects'] loop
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
  foreach t in array array['nights','emotions','meals','ideas','tasks','meetings','projects'] loop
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
