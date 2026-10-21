import { useSyncExternalStore } from 'react';
import { DEVICE_ONLY, extraFrom, extraOf, journalOf } from './lib/cloudShape';
import { cloudTable } from './lib/cloudTables';
import { fromMinutes, minutesOfDay } from './lib/date';
import { supabase } from './supabase';
import {
  DEFAULT_BREAKS,
  DEFAULT_GOALS,
  DEFAULT_REMINDERS,
  DEFAULT_SLEEP_SYNC,
  type Ask,
  type DayMetrics,
  type Meal,
  type Meeting,
  type Night,
  type Person,
  type State,
} from './types';

/**
 * The journal, mirrored to Supabase.
 *
 * ── Which copy wins ──────────────────────────────────────────────────────
 *
 * The device is the source of truth and the cloud is its mirror. Writes go
 * local-first, always; the push that follows is a backup, and a failed one
 * costs nothing because the journal on disk is already complete. A pull only
 * ever happens into an *empty* local journal — a fresh install, a new phone, a
 * reinstall after a wipe.
 *
 * That asymmetry is the whole design, and it is chosen rather than settled for.
 * Real merge would need a per-field clock on every record and a rule for every
 * kind of collision; without one, a two-way sync that guessed would eventually
 * resurrect a task you ticked off or silently drop a meal. Refusing to pull
 * over data that already exists means the failure mode is "this phone is
 * behind", which you can see, instead of "something rewrote my journal", which
 * you cannot. The cost is real and worth stating plainly: two phones both
 * holding entries will not converge, and the last one to push is the copy the
 * cloud keeps.
 *
 * ── What is mirrored where ───────────────────────────────────────────────
 *
 * Everything, since 30 Sep. The records the dashboard reads have tables with
 * a column per field; each row's `extra` carries the fields without one, and
 * one `journal_state` row carries every part of the journal without a table —
 * categories and tags, templates, routines, places, rules and the rest. See
 * `lib/cloudShape`.
 *
 * Not mirrored: this phone's own memory — which prompts it has already raised
 * today, and whether it is watching for places. See `DEVICE_ONLY`.
 */

// ── status, for the Account screen ───────────────────────────────────────

export type SyncStatus = {
  /** Null when signed out, in local-only mode, or with no Supabase project. */
  state: 'off' | 'idle' | 'syncing' | 'error';
  /** Epoch of the last successful push, or null before the first one. */
  lastAt: number | null;
  error: string | null;
};

let status: SyncStatus = { state: 'off', lastAt: null, error: null };
const listeners = new Set<() => void>();

function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  for (const l of listeners) l();
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => status,
    () => status,
  );
}

/** Called when the account goes away, so the screen stops claiming a sync. */
export function resetSync() {
  setStatus({ state: 'off', lastAt: null, error: null });
}

// ── shape conversion ─────────────────────────────────────────────────────
//
// Postgres speaks snake_case and `time` columns come back as HH:MM:SS; the
// journal speaks camelCase and HH:MM. Everything crossing the boundary goes
// through these, so no screen ever has to know a column name.

/** `13:00:00` → `13:00`. Postgres always returns seconds; the app never wants them. */
const hhmm = (value: string): string => fromMinutes(minutesOfDay(value));

/** Drops keys whose value is undefined, so a partial read is not a null write. */
function defined<T extends object>(row: T): T {
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined)) as T;
}

const nightRow = (n: Night) => ({
  date: n.date,
  total_hours: n.total,
  deep_hours: n.deep,
  bed_time: n.bed,
  wake_time: n.wake,
  extra: extraOf(n, ['date', 'total', 'deep', 'bed', 'wake']),
});

/**
 * Keeps a value only if the column will accept it.
 *
 * The last line of defence for the mirror. Postgres checks these ranges, and a
 * single impossible field fails the whole row — one 0 bpm resting heart rate
 * took the entire day's measurements down with it, and the backup reported
 * `violates check constraint "day_metrics_resting_hr_check"` instead of
 * saving. Readings are cleaned at the point they are read now, but a journal
 * written before that fix still holds the bad values, and dropping one field
 * is always better than losing the day.
 */
const within = (value: number | undefined, min: number, max: number) =>
  value === undefined || value < min || value > max ? undefined : value;

const metricRow = (m: DayMetrics) =>
  defined({
    date: m.date,
    steps: m.steps,
    distance_m: m.distance === undefined ? undefined : Math.round(m.distance),
    floors: m.floors === undefined ? undefined : Math.round(m.floors),
    active_kcal: m.activeCalories === undefined ? undefined : Math.round(m.activeCalories),
    total_kcal: m.totalCalories === undefined ? undefined : Math.round(m.totalCalories),
    exercise_minutes: m.exerciseMinutes,
    // Ranges below mirror the CHECK constraints in supabase/schema.sql.
    resting_hr: within(m.restingHr, 20, 250),
    avg_hr: within(m.avgHr, 20, 250),
    min_hr: within(m.minHr, 20, 250),
    max_hr: within(m.maxHr, 20, 250),
    hrv_ms: within(m.hrv, 0, 100000),
    spo2: within(m.spo2, 0, 100),
    hydration_ml: m.hydration === undefined ? undefined : Math.round(m.hydration),
    longest_still: m.longestStill,
    breaks: m.breaks ?? [],
    extra: extraOf(m, [
      'date', 'steps', 'distance', 'floors', 'activeCalories', 'totalCalories', 'exerciseMinutes',
      'restingHr', 'avgHr', 'minHr', 'maxHr', 'hrv', 'spo2', 'hydration', 'longestStill', 'breaks',
    ]),
  });

/** Turns a nullable numeric column into an absent field, never a 0. */
const num = (value: unknown): number | undefined =>
  value === null || value === undefined ? undefined : Number(value);

const toMetrics = (r: any): DayMetrics =>
  defined({
    ...(extraFrom(r) as Partial<DayMetrics>),
    date: r.date,
    steps: num(r.steps),
    distance: num(r.distance_m),
    floors: num(r.floors),
    activeCalories: num(r.active_kcal),
    totalCalories: num(r.total_kcal),
    exerciseMinutes: num(r.exercise_minutes),
    restingHr: num(r.resting_hr),
    avgHr: num(r.avg_hr),
    minHr: num(r.min_hr),
    maxHr: num(r.max_hr),
    hrv: num(r.hrv_ms),
    spo2: num(r.spo2),
    hydration: num(r.hydration_ml),
    longestStill: num(r.longest_still),
    breaks: Array.isArray(r.breaks) && r.breaks.length > 0 ? r.breaks : undefined,
  });

// ── push ─────────────────────────────────────────────────────────────────

/**
 * One table's worth of work: upsert everything local, then remove anything
 * remote that is no longer here.
 *
 * The delete pass is what makes this a mirror rather than an append-only log.
 * Without it, a question you removed or a mood you un-tagged would come back on
 * the next reinstall, having been deleted on the phone and never anywhere else.
 */
async function mirror(
  userId: string,
  table: string,
  rows: object[],
  conflict: string,
  keep: { column: string; values: (string | number)[] } | null,
) {
  const db = supabase;
  if (!db) return;

  if (rows.length > 0) {
    const owned = rows.map((row) => ({ ...row, user_id: userId }));
    const { error } = await db.from(cloudTable(table)).upsert(owned, { onConflict: conflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }

  if (!keep) return;

  // `not in ()` is a syntax error in PostgREST, so an empty journal clears the
  // table with a user-scoped delete instead. The explicit owner also protects
  // an in-flight backup if auth changes before its HTTP headers are resolved.
  const query = db.from(cloudTable(table)).delete().eq('user_id', userId);
  const { error } = await (keep.values.length > 0
    ? query.not(keep.column, 'in', `(${keep.values.map(quote).join(',')})`)
    : query.gte('created_at', '1970-01-01'));
  if (error) throw new Error(`${table} cleanup: ${error.message}`);
}

/** PostgREST splits `in` lists on commas, so any value may carry one. */
const quote = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

/**
 * Clears a table and rewrites it. Used only for emotions.
 *
 * Every other table is pruned with `mirror`, which keeps a survivor list of
 * ids. Emotions have no id: a row *is* its (date, tag) pair, so the survivor
 * list would have to be composite, and PostgREST cannot express "not in this
 * set of pairs" in one filter. Pruning on date alone is subtly wrong — untag
 * CALM on a day still carrying FOCUS and the date stays in the keep-list, so
 * CALM survives in the cloud and the next reinstall pulls the mood back.
 *
 * Replacing the lot avoids that, and is affordable because the journal holds
 * two months of at most a handful of tags a day. The window between the delete
 * and the insert is the honest cost: a process killed inside it leaves the
 * cloud short of emotions the device still has, and the next push restores it.
 */
async function replaceAll(userId: string, table: string, rows: object[]) {
  const db = supabase;
  if (!db) return;

  const { error: cleared } = await db.from(cloudTable(table)).delete().eq('user_id', userId).not('date', 'is', null);
  if (cleared) throw new Error(`${table} clear: ${cleared.message}`);

  if (rows.length === 0) return;
  const { error } = await db.from(cloudTable(table)).insert(rows.map((row) => ({ ...row, user_id: userId })));
  if (error) throw new Error(`${table}: ${error.message}`);
}

/**
 * Writes the whole journal up. Safe to call as often as the store changes —
 * `schedulePush` below is what actually keeps that from being every keystroke.
 */
let pushQueue: Promise<void> = Promise.resolve();
let pushEpoch = 0;

/** A backup rewrites whole tables, so two snapshots must never race to finish. */
export function pushState(state: State, expectedUserId?: string): Promise<void> {
  const epoch = pushEpoch;
  const next = pushQueue.then(() =>
    epoch === pushEpoch ? writeCloud(state, expectedUserId, epoch) : undefined,
  );
  pushQueue = next.catch(() => {});
  return next;
}

async function writeCloud(state: State, expectedUserId: string | undefined, epoch: number): Promise<void> {
  const db = supabase;
  if (!db) return;

  const { data, error: authError } = await db.auth.getUser().catch((error: unknown) => ({
    data: { user: null }, error: error instanceof Error ? error : new Error('Could not reach the cloud.'),
  }));
  const userId = data.user?.id;
  if (epoch !== pushEpoch) return;
  if (authError || !userId) {
    setStatus({ state: 'error', error: authError?.message || 'Sign in again to back up your journal.' });
    return;
  }
  if (expectedUserId && userId !== expectedUserId) return;

  const save = mirror.bind(null, userId);
  const rewrite = replaceAll.bind(null, userId);

  setStatus({ state: 'syncing', error: null });

  try {
    const emotionRows = Object.entries(state.emotions).flatMap(([date, tags]) =>
      tags.map((tag) => ({ date, tag })),
    );

    await settle([
      save('nights', state.nights.map(nightRow), 'user_id,date', {
        column: 'date',
        values: state.nights.map((n) => n.date),
      }),

      save(
        'day_metrics',
        Object.values(state.metrics).map(metricRow),
        'user_id,date',
        { column: 'date', values: Object.keys(state.metrics) },
      ),

      save(
        'meals',
        state.meals.map((m: Meal) => ({
          id: m.id,
          date: m.date,
          time: m.time,
          text: m.text,
          // `kind`, filing and the rest have no column of their own.
          extra: extraOf(m, ['id', 'date', 'time', 'text']),
        })),
        'id',
        { column: 'id', values: state.meals.map((m) => m.id) },
      ),

      save(
        'people',
        state.people.map((p: Person) => ({
          id: p.id,
          date: p.date,
          time: p.time,
          name: p.name,
          note: p.note,
          follow_up_at: p.followUpAt === null ? null : new Date(p.followUpAt).toISOString(),
          followed_up: p.followedUp,
          // Not the reminder's id: it names a notification on this phone.
          extra: extraOf(p, ['id', 'date', 'time', 'name', 'note', 'followUpAt', 'followedUp', 'reminderId']),
        })),
        'id',
        { column: 'id', values: state.people.map((p) => p.id) },
      ),

      save(
        'ideas',
        state.ideas.map((i) => ({
          id: i.id,
          text: i.text,
          created_at: new Date(i.ts).toISOString(),
          extra: extraOf(i, ['id', 'text', 'ts']),
        })),
        'id',
        { column: 'id', values: state.ideas.map((i) => i.id) },
      ),

      save(
        'tasks',
        state.tasks.map((t) => ({
          id: t.id,
          text: t.text,
          done: t.done,
          created_at: new Date(t.ts).toISOString(),
          extra: extraOf(t, ['id', 'text', 'done', 'ts']),
        })),
        'id',
        { column: 'id', values: state.tasks.map((t) => t.id) },
      ),

      save(
        'meetings',
        state.meetings.map((m: Meeting) => ({
          id: m.id,
          date: m.date,
          time: m.time,
          title: m.title,
          attended: m.attended,
          extra: extraOf(m, ['id', 'date', 'time', 'title', 'attended']),
        })),
        'id',
        { column: 'id', values: state.meetings.map((m) => m.id) },
      ),

      save(
        'projects',
        state.projects.map((p) => ({
          id: p.id,
          name: p.name,
          progress: p.progress,
          extra: extraOf(p, ['id', 'name', 'progress']),
        })),
        'id',
        { column: 'id', values: state.projects.map((p) => p.id) },
      ),

      save(
        'asks',
        state.asks.map((a: Ask) => ({
          id: a.id,
          time: a.time,
          question: a.question,
          type: a.type,
          enabled: a.enabled,
          // Null, not undefined: this has to clear the column when a question
          // is unlinked, and an absent key would leave the old anchor standing.
          anchor: a.anchor ?? null,
          // What the question is beyond its words and time: its formats,
          // filing, days, routine, place, follow-ups.
          extra: extraOf(a, ['id', 'time', 'question', 'type', 'enabled', 'anchor']),
        })),
        'id',
        { column: 'id', values: state.asks.map((a) => a.id) },
      ),

      // Rewritten whole rather than pruned — see replaceAll.
      rewrite('emotions', emotionRows),

      // Both of these are exactly one row per user: upsert, never delete.
      save(
        'break_schedule',
        [
          {
            user_id: userId,
            enabled: state.breaks.enabled,
            days: state.breaks.days,
            slots: state.breaks.slots,
          },
        ],
        'user_id',
        null,
      ),

      save(
        'settings',
        [
          {
            user_id: userId,
            goals: state.goals,
            reminders: state.reminders,
            hydration: state.hydration,
            sleep_sync: state.sleepSync,
            auto_check_in: state.autoCheckIn,
          },
        ],
        'user_id',
        null,
      ),

      // Every part of the journal without a table, whole — see `journalOf`.
      save('journal_state', [{ user_id: userId, data: journalOf(state) }], 'user_id', null),
    ]);

    if (epoch === pushEpoch) setStatus({ state: 'idle', lastAt: Date.now(), error: null });
  } catch (e) {
    // A failed push is not a failed save: the journal on disk is already
    // complete, and the next change tries again.
    if (epoch === pushEpoch) {
      setStatus({ state: 'error', error: e instanceof Error ? e.message : 'Sync failed' });
    }
  }
}

/**
 * Runs every table's write, and reports what failed instead of stopping at the
 * first one.
 *
 * `Promise.all` is wrong here. Its rejection is the first error, which would
 * mean one table missing — `settings`, on a project whose schema has not been
 * re-run yet — reads exactly like a total sync failure, and hides that the
 * other eleven went up fine. Twelve independent backups should fail
 * independently.
 */
async function settle(work: Promise<unknown>[]): Promise<void> {
  const results = await Promise.allSettled(work);
  const failures = results
    .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));

  if (failures.length === 0) return;
  throw new Error(
    failures.length === 1 ? failures[0] : `${failures.length} of ${work.length}: ${failures[0]}`,
  );
}

/** A table the schema has not caught up to yet, rather than a broken sync. */
const MISSING_TABLE = 'PGRST205';

// ── pull ─────────────────────────────────────────────────────────────────

/**
 * The outcome of a pull, with "nothing up there" kept distinct from "could not
 * look".
 *
 * The difference is the whole safety of the mirror. An empty local journal is
 * pushed up as a set of deletes, so if a failed read were reported as an empty
 * account, one launch in a tunnel would clear the cloud copy of everything.
 * `ok: false` is the signal to leave the cloud untouched for the session.
 */
export type PullResult =
  | { ok: true; state: Partial<State> | null } // null = this account has never synced
  | { ok: false };

/** Reads the whole journal down. */
export async function pullState(): Promise<PullResult> {
  const db = supabase;
  if (!db) return { ok: false };

  setStatus({ state: 'syncing', error: null });

  try {
    const [
      nights,
      metrics,
      emotions,
      meals,
      people,
      ideas,
      tasks,
      meetings,
      projects,
      asks,
      breaks,
      settings,
      journal,
    ] = await Promise.all([
      db.from(cloudTable('nights')).select('*').order('date'),
      db.from(cloudTable('day_metrics')).select('*').order('date'),
      db.from(cloudTable('emotions')).select('*'),
      db.from(cloudTable('meals')).select('*'),
      db.from(cloudTable('people')).select('*'),
      db.from(cloudTable('ideas')).select('*').order('created_at', { ascending: false }),
      db.from(cloudTable('tasks')).select('*').order('created_at', { ascending: false }),
      db.from(cloudTable('meetings')).select('*'),
      db.from(cloudTable('projects')).select('*').eq('archived', false),
      db.from(cloudTable('asks')).select('*').order('time'),
      db.from(cloudTable('break_schedule')).select('*').maybeSingle(),
      db.from(cloudTable('settings')).select('*').maybeSingle(),
      db.from(cloudTable('journal_state')).select('*').maybeSingle(),
    ]);

    // A table the project's schema has not caught up to reads as "nothing
    // there", not as a failed pull. Treating it as a failure would leave
    // `mayPush` false and stop the session backing anything up at all —
    // one un-run migration costing every other table its sync.
    for (const r of [nights, metrics, emotions, meals, people, ideas, tasks, meetings, projects, asks, breaks, settings, journal]) {
      if (r.error && r.error.code !== MISSING_TABLE) throw new Error(r.error.message);
    }

    const rows = {
      nights: nights.data ?? [],
      metrics: metrics.data ?? [],
      emotions: emotions.data ?? [],
      meals: meals.data ?? [],
      people: people.data ?? [],
      ideas: ideas.data ?? [],
      tasks: tasks.data ?? [],
      meetings: meetings.data ?? [],
      projects: projects.data ?? [],
      asks: asks.data ?? [],
    };

    const empty =
      Object.values(rows).every((list) => list.length === 0) &&
      !breaks.data &&
      !settings.data &&
      !journal.data;
    if (empty) {
      setStatus({ state: 'idle', error: null });
      return { ok: true, state: null };
    }

    const emotionMap: Record<string, string[]> = {};
    for (const row of rows.emotions) {
      (emotionMap[row.date] ??= []).push(row.tag);
    }

    const pulled: Partial<State> = {
      // First, so a table's own reading of a part wins over the snapshot.
      ...((journal.data?.data ?? {}) as Partial<State>),
      nights: rows.nights.map(
        (r): Night => ({
          ...(extraFrom(r) as Partial<Night>),
          date: r.date,
          total: Number(r.total_hours),
          deep: Number(r.deep_hours),
          bed: hhmm(r.bed_time),
          wake: hhmm(r.wake_time),
          // Its source comes back in `extra`. A row pushed before `extra`
          // existed has none, which reads as typed — the safe read: a later
          // Health Connect import will not overwrite a number someone may
          // well have entered by hand.
        }),
      ),
      metrics: Object.fromEntries(rows.metrics.map((r) => [r.date, toMetrics(r)])),
      emotions: emotionMap,
      meals: rows.meals.map(
        (r): Meal => ({ ...(extraFrom(r) as Partial<Meal>), id: r.id, date: r.date, time: hhmm(r.time), text: r.text }),
      ),
      people: rows.people.map(
        (r): Person => ({
          ...(extraFrom(r) as Partial<Person>),
          id: r.id,
          date: r.date,
          time: hhmm(r.time),
          name: r.name,
          note: r.note,
          followUpAt: r.follow_up_at ? Date.parse(r.follow_up_at) : null,
          followedUp: r.followed_up,
          // The notification this used to belong to lives on a device that may
          // not be this one; `resyncAll` re-arms it after the pull lands.
          reminderId: null,
        }),
      ),
      ideas: rows.ideas.map((r) => ({
        ...extraFrom(r),
        id: r.id,
        ts: Date.parse(r.created_at),
        text: r.text,
      })),
      tasks: rows.tasks.map((r) => ({
        ...extraFrom(r),
        id: r.id,
        ts: Date.parse(r.created_at),
        text: r.text,
        done: r.done,
      })),
      meetings: rows.meetings.map(
        (r): Meeting => ({
          ...(extraFrom(r) as Partial<Meeting>),
          id: r.id,
          date: r.date,
          time: hhmm(r.time),
          title: r.title,
          attended: r.attended,
        }),
      ),
      projects: rows.projects.map((r) => ({
        ...extraFrom(r),
        id: r.id,
        name: r.name,
        progress: r.progress,
      })),
      asks: rows.asks.map(
        (r): Ask => ({
          ...(extraFrom(r) as Partial<Ask>),
          id: r.id,
          time: hhmm(r.time),
          question: r.question,
          type: r.type,
          enabled: r.enabled,
          // A project whose schema predates anchors returns no column at all,
          // which is the same as an unanchored question: the time stands.
          ...(r.anchor ? { anchor: r.anchor } : {}),
        }),
      ),
      breaks: breaks.data
        ? {
            enabled: breaks.data.enabled,
            days: breaks.data.days ?? DEFAULT_BREAKS.days,
            slots: breaks.data.slots ?? [],
          }
        : DEFAULT_BREAKS,
      // Spread over the defaults: a row written by an older build is missing
      // whatever was added since, and a half-filled Goals object would render
      // as NaN across every progress ring on the health tab.
      goals: { ...DEFAULT_GOALS, ...(settings.data?.goals ?? {}) },
      reminders: { ...DEFAULT_REMINDERS, ...(settings.data?.reminders ?? {}) },
      hydration: settings.data?.hydration ?? {},
      sleepSync: { ...DEFAULT_SLEEP_SYNC, ...(settings.data?.sleep_sync ?? {}) },
      autoCheckIn: settings.data?.auto_check_in ?? true,
    };

    setStatus({ state: 'idle', lastAt: Date.now(), error: null });
    return { ok: true, state: pulled };
  } catch (e) {
    setStatus({ state: 'error', error: e instanceof Error ? e.message : 'Sync failed' });
    return { ok: false };
  }
}

// ── scheduling ───────────────────────────────────────────────────────────

let timer: ReturnType<typeof setTimeout> | null = null;
let pending: { state: State; userId: string } | null = null;
let lastScheduled: { state: State; userId: string } | null = null;

/**
 * Coalesces a burst of writes into one push.
 *
 * Every keystroke in the capture sheet commits to the store, and a push per
 * keystroke would be both pointless and rate-limited. Two seconds after the
 * writing stops, the whole journal goes up once.
 */
export function schedulePush(state: State, userId: string, delay = 2000) {
  if (!supabase) return;
  // A new GPS fix updates the screen and disk, but cannot change the backup.
  const prior = lastScheduled;
  const deviceKeys = new Set<string>(DEVICE_ONLY);
  if (prior?.userId === userId && [...new Set([...Object.keys(state), ...Object.keys(prior.state)])]
    .every((key) => deviceKeys.has(key) || state[key as keyof State] === prior.state[key as keyof State])) return;
  lastScheduled = { state, userId };
  pending = { state, userId };
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    const next = pending;
    pending = null;
    if (next) void pushState(next.state, next.userId);
  }, delay);
}

/** Drops a queued push — for signing out, where the journal is no longer ours. */
export function cancelPush() {
  pushEpoch += 1;
  lastScheduled = null;
  if (timer) clearTimeout(timer);
  timer = null;
  pending = null;
}
