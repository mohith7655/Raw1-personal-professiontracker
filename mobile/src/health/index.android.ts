import {
  aggregateGroupByPeriod,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
  SdkAvailabilityStatus,
  type RecordResult,
  type RecordType,
} from 'react-native-health-connect';
import { dayKey } from '../lib/date';
import type { DayMetrics, Night } from '../types';
import { breaksFor, compact, meanOf, type StepSpan } from './derive';
import { nightsFromSessions } from './map';

/**
 * Reading the watch, through Health Connect.
 *
 * The watch syncs to Samsung Health, Samsung Health writes into Health Connect,
 * and this reads from there — so nothing here talks to Samsung directly, and
 * any other app writing the same records works identically. Health Connect is
 * built into Android 14 and up, and installable from Play below that.
 *
 * Reads are pull-only: Health Connect has nothing to push with, so the app asks
 * when it opens.
 *
 * ── What Samsung measures but this cannot read ──────────────────────────
 * Stress. Samsung's watches score it and Samsung Health displays it, but it is
 * not a Health Connect record type, so it never crosses into any third-party
 * app through this route. Reading it would mean the Samsung Health Data SDK,
 * which is Samsung-native and gated behind a partner agreement. What this does
 * read instead is HRV (RMSSD), which is the measure Samsung's own stress score
 * is computed from, alongside resting heart rate.
 */

export type SleepSyncStatus = 'unsupported' | 'no-provider' | 'needs-permission' | 'ready';

export const SLEEP_SYNC_SUPPORTED = true;

/**
 * Everything worth asking for, in one grant.
 *
 * Health Connect shows a single dialog listing all of these, so asking for the
 * lot once is less intrusive than returning to the user each time a new chart
 * needs a new record. Any of them may be refused individually, and a refusal
 * simply means that field stays absent.
 */
const READ_TYPES = [
  'SleepSession',
  'Steps',
  'Distance',
  'FloorsClimbed',
  'TotalCaloriesBurned',
  'ActiveCaloriesBurned',
  'ExerciseSession',
  'HeartRate',
  'RestingHeartRate',
  'HeartRateVariabilityRmssd',
  'OxygenSaturation',
  'Hydration',
] as const;

type ReadType = (typeof READ_TYPES)[number];

const PERMISSIONS = READ_TYPES.map(
  (recordType) => ({ accessType: 'read', recordType }) as const,
);

/**
 * `initialize` is idempotent but not free; one *successful* result is enough
 * per launch.
 *
 * A failure is deliberately not kept. This used to cache whatever the first
 * call returned, failures included — and the first call happens at launch,
 * inside `syncSleep`, which is the least reliable moment to ask: Health Connect
 * is being woken by the same cold start, and a client that is not up yet
 * answers by throwing. One such throw and every read for the rest of the
 * process was answered from the cache instead of the phone. The dashboard
 * stayed empty, the Account screen's sync button did nothing, foregrounding the
 * app changed nothing, and every permission in Health Connect was green the
 * whole time. Only force-quitting cleared it.
 *
 * So a failure clears the slot on its way out and the next caller tries again —
 * and there is always a next caller, because the app re-reads every time it
 * comes to the foreground.
 */
let ready: Promise<boolean> | null = null;

function start(): Promise<boolean> {
  ready ??= initialize().then(
    (ok) => {
      if (!ok) ready = null;
      return ok;
    },
    () => {
      ready = null;
      return false;
    },
  );
  return ready;
}

async function grantedTypes(): Promise<Set<string>> {
  const granted = await getGrantedPermissions();
  return new Set(
    granted
      .filter((p) => 'recordType' in p && p.accessType === 'read')
      .map((p) => (p as { recordType: string }).recordType),
  );
}

async function hasSleepPermission(): Promise<boolean> {
  return (await grantedTypes()).has('SleepSession');
}

/** Health Connect is installed, current, and initialised. Says nothing about grants. */
async function available(): Promise<boolean> {
  try {
    if ((await getSdkStatus()) !== SdkAvailabilityStatus.SDK_AVAILABLE) return false;
    return await start();
  } catch {
    return false;
  }
}

export async function sleepSyncStatus(): Promise<SleepSyncStatus> {
  try {
    if (!(await available())) return 'no-provider';
    return (await hasSleepPermission()) ? 'ready' : 'needs-permission';
  } catch {
    return 'no-provider';
  }
}

/**
 * Asks for everything, if sleep has not been granted already.
 *
 * Health Connect shows its own dialog, and a refusal comes back as the same
 * `needs-permission` the app started from — there is no separate "denied", and
 * the user can grant it later from Health Connect without the app noticing.
 */
export async function connectSleepSync(): Promise<SleepSyncStatus> {
  try {
    if ((await getSdkStatus()) !== SdkAvailabilityStatus.SDK_AVAILABLE) return 'no-provider';
  } catch {
    return 'no-provider';
  }
  if (!(await start())) return 'no-provider';

  // Ask whenever anything is missing, not only when sleep is.
  //
  // This used to return early the moment sleep was granted, which quietly
  // stranded every other measure. An earlier build shipped a manifest carrying
  // only READ_SLEEP, so that is the one permission those installs were ever
  // able to obtain — and from then on the app saw "ready", never asked again,
  // and steps, heart rate and the rest stayed empty forever. The screen said
  // the watch was connected, because for sleep it was.
  const granted = await grantedTypes().catch(() => new Set<string>());
  if (READ_TYPES.some((recordType) => !granted.has(recordType))) {
    try {
      await requestPermission([...PERMISSIONS]);
    } catch {
      /* declined; the check below reports what actually stuck */
    }
  }

  return (await hasSleepPermission()) ? 'ready' : 'needs-permission';
}

/**
 * Which of the twelve records this app may actually read.
 *
 * Surfaced so the Account screen can say so. A permission granted long ago and
 * a permission never asked for look identical from the dashboard — both are
 * simply an empty chart — and that ambiguity is what let steps sit at zero
 * without anyone being able to tell why.
 */
export async function healthGrants(): Promise<{ granted: string[]; missing: string[] }> {
  try {
    if ((await getSdkStatus()) !== SdkAvailabilityStatus.SDK_AVAILABLE || !(await start())) {
      return { granted: [], missing: [...READ_TYPES] };
    }
    const have = await grantedTypes();
    return {
      granted: READ_TYPES.filter((t) => have.has(t)),
      missing: READ_TYPES.filter((t) => !have.has(t)),
    };
  } catch {
    return { granted: [], missing: [...READ_TYPES] };
  }
}

/**
 * The stretch to read: local midnight `days` ago, up to now.
 *
 * Midnight is the whole of what makes today's numbers today's, and it is not a
 * tidiness point. `aggregateGroupByPeriod` slices the range into one-day
 * periods measured *from the start time* and stamps each bucket with the
 * moment it began — so a window opened at 11:04 produced buckets running 11:04
 * to 11:04, and the one holding this morning's steps was stamped with
 * yesterday's date. Every aggregate measure was a day out, and the final
 * bucket ended exactly where the window did, so today never got a bucket at
 * all: steps, distance, floors, calories, exercise and heart rate all read as
 * zero until midnight rolled the day over and yesterday's label caught up.
 * From the outside that is a watch that syncs a day late, which is what it
 * looked like — the header said "Synced just now" over a day of zeroes, and
 * the readiness score was computed against them.
 *
 * The measures read from raw records were never affected, because those are
 * keyed by each record's own timestamp — see `dailyMean` and `nightsFromSessions`.
 * That is why blood oxygen and last night's sleep sat on the screen, correct
 * and current, beside six empty ones.
 *
 * `setDate` rather than subtracting milliseconds, so `days` counts calendar
 * days across a daylight-saving change rather than fixed 24-hour blocks — the
 * same reason the start has to be midnight at all.
 */
function windowOf(days: number) {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - days);
  start.setHours(0, 0, 0, 0);
  return {
    timeRangeFilter: {
      operator: 'between',
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    },
  } as const;
}

/**
 * Records per request, and the most requests one read will make.
 *
 * 1000 is the library's own default and is certain to be accepted; the bound on
 * pages is only there so a provider that keeps handing back a token cannot spin
 * this forever. Forty pages is forty thousand records, which no fortnight of a
 * wrist watch comes close to.
 */
const PAGE_SIZE = 1000;
const MAX_PAGES = 40;

/**
 * Every record in the window, rather than only the first page of them.
 *
 * `readRecords` returns at most `pageSize` records and a token for the rest.
 * Nothing here followed that token, so every raw read stopped dead at a
 * thousand — and Samsung Health writes a Steps record every few minutes, so a
 * fortnight runs well past that. Worse, the library asks for ascending order by
 * default, so the thousand that arrived were the *oldest* in the window and
 * everything the truncation dropped was the most recent: the days the dashboard
 * actually shows were the days most reliably missing.
 *
 * Aggregates were never affected — those are computed on Health Connect's side
 * and come back one row per day — which is why steps totals looked right while
 * the measures derived from raw records did not.
 */
async function readAll<T extends RecordType>(
  recordType: T,
  days: number,
): Promise<RecordResult<T>[]> {
  const window = windowOf(days);
  const out: RecordResult<T>[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await readRecords(recordType, {
      ...window,
      pageSize: PAGE_SIZE,
      ...(pageToken === undefined ? {} : { pageToken }),
    });
    out.push(...result.records);
    // No token means that was the last page. An empty page with a token still
    // ends it, rather than trusting the provider to stop offering one.
    if (!result.pageToken || result.records.length === 0) break;
    pageToken = result.pageToken;
  }

  return out;
}

/**
 * The last `days` of sleep, already shaped as nights.
 *
 * A window rather than only last night: a phone left behind, a watch that
 * synced late, or a stretch away from the app all leave gaps that a re-read
 * fills for free. Sessions are read by when they *started*, so a night that
 * began before the window and ended inside it is still caught.
 */
export async function readRecentNights(days: number): Promise<Night[]> {
  if ((await sleepSyncStatus()) !== 'ready') return [];
  return nightsFromSessions(await readAll('SleepSession', days));
}

/**
 * One aggregate, bucketed by day, as a date -> number map.
 *
 * Every call is individually guarded. A record type the user declined, or one
 * no provider on the phone has ever written, throws rather than returning
 * empty — and one missing measure must not cost the caller the other eleven.
 */
async function daily<T extends 'Steps' | 'Distance' | 'FloorsClimbed' | 'TotalCaloriesBurned' | 'ActiveCaloriesBurned' | 'ExerciseSession' | 'HeartRate' | 'RestingHeartRate' | 'Hydration'>(
  recordType: T,
  days: number,
  pick: (result: Record<string, never>) => number | undefined,
  granted: Set<string>,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!granted.has(recordType)) return out;

  try {
    const groups = await aggregateGroupByPeriod({
      recordType,
      ...windowOf(days),
      timeRangeSlicer: { period: 'DAYS', length: 1 },
    });

    for (const group of groups) {
      const value = pick(group.result as never);
      if (value === undefined || Number.isNaN(value)) continue;
      out.set(dayKey(new Date(group.startTime)), value);
    }
  } catch {
    /* declined, unsupported, or nothing has ever written it */
  }
  return out;
}

/** Raw records averaged per day — for the measures with no aggregate. */
async function dailyMean(
  recordType: 'HeartRateVariabilityRmssd' | 'OxygenSaturation',
  days: number,
  pick: (record: Record<string, never>) => number | undefined,
  granted: Set<string>,
): Promise<Map<string, number>> {
  const out = new Map<string, number[]>();
  if (!granted.has(recordType)) return new Map();

  try {
    for (const record of await readAll(recordType, days)) {
      const at = (record as { time?: string; startTime?: string }).time
        ?? (record as { startTime?: string }).startTime;
      const value = pick(record as never);
      if (!at || value === undefined || Number.isNaN(value)) continue;
      const key = dayKey(new Date(at));
      out.set(key, [...(out.get(key) ?? []), value]);
    }
  } catch {
    /* as above */
  }

  return new Map([...out].map(([date, values]) => [date, meanOf(values) as number]));
}

/**
 * Everything the watch recorded, one entry per day that has anything at all.
 *
 * Each measure is fetched independently and merged at the end, so a day with
 * steps but no HRV is a day with steps — the shape of the result follows what
 * the phone actually holds rather than a fixed schema of nulls.
 */
export async function readDayMetrics(days: number): Promise<DayMetrics[]> {
  // Deliberately not `sleepSyncStatus() === 'ready'`, which is a test for the
  // *sleep* grant. Every measure below is guarded by its own entry in
  // `granted`, so gating the lot behind sleep only meant that refusing one
  // record type — or holding an older install's sleep-only manifest — emptied
  // the other eleven along with it.
  if (!(await available())) return [];
  // Guarded like every read below it. A throw here is not "no permissions", it
  // is one call failing — and unguarded it rejected the whole of `readDayMetrics`,
  // so a stumble reading the grant list cost all thirteen measures at once.
  const granted = await grantedTypes().catch(() => new Set<string>());

  const [
    steps,
    distance,
    floors,
    totalCalories,
    activeCalories,
    exerciseSeconds,
    avgHr,
    minHr,
    maxHr,
    restingHr,
    hydration,
    hrv,
    spo2,
    stepSpans,
  ] = await Promise.all([
    daily('Steps', days, (r) => (r as { COUNT_TOTAL?: number }).COUNT_TOTAL, granted),
    daily('Distance', days, (r) => (r as { DISTANCE?: { inMeters: number } }).DISTANCE?.inMeters, granted),
    daily('FloorsClimbed', days, (r) => (r as { FLOORS_CLIMBED_TOTAL?: number }).FLOORS_CLIMBED_TOTAL, granted),
    daily('TotalCaloriesBurned', days, (r) => (r as { ENERGY_TOTAL?: { inKilocalories: number } }).ENERGY_TOTAL?.inKilocalories, granted),
    daily('ActiveCaloriesBurned', days, (r) => (r as { ACTIVE_CALORIES_TOTAL?: { inKilocalories: number } }).ACTIVE_CALORIES_TOTAL?.inKilocalories, granted),
    daily('ExerciseSession', days, (r) => (r as { EXERCISE_DURATION_TOTAL?: { inSeconds: number } }).EXERCISE_DURATION_TOTAL?.inSeconds, granted),
    daily('HeartRate', days, (r) => (r as { BPM_AVG?: number }).BPM_AVG, granted),
    daily('HeartRate', days, (r) => (r as { BPM_MIN?: number }).BPM_MIN, granted),
    daily('HeartRate', days, (r) => (r as { BPM_MAX?: number }).BPM_MAX, granted),
    daily('RestingHeartRate', days, (r) => (r as { BPM_AVG?: number }).BPM_AVG, granted),
    daily('Hydration', days, (r) => (r as { VOLUME_TOTAL?: { inMilliliters: number } }).VOLUME_TOTAL?.inMilliliters, granted),
    dailyMean('HeartRateVariabilityRmssd', days, (r) => (r as { heartRateVariabilityMillis?: number }).heartRateVariabilityMillis, granted),
    dailyMean('OxygenSaturation', days, (r) => (r as { percentage?: number }).percentage, granted),
    readStepSpans(days, granted),
  ]);

  const dates = new Set<string>([
    ...steps.keys(), ...distance.keys(), ...floors.keys(),
    ...totalCalories.keys(), ...activeCalories.keys(), ...exerciseSeconds.keys(),
    ...avgHr.keys(), ...minHr.keys(), ...maxHr.keys(),
    ...restingHr.keys(), ...hydration.keys(),
    ...hrv.keys(), ...spo2.keys(),
  ]);

  const round = (n: number | undefined, places = 0) =>
    n === undefined ? undefined : Number(n.toFixed(places));

  /**
   * Drops readings the body cannot produce.
   *
   * `aggregateGroupByPeriod` returns a group for every day in the window,
   * including days nothing was ever written for, and those come back with the
   * aggregate zeroed rather than absent. A resting heart rate of 0 is not a
   * measurement — it means no one took one — and treating it as data was
   * wrong twice over: the health tab reported "0 bpm" as though the watch had
   * said so, and the cloud mirror tried to write it, where Postgres rejected
   * the whole day's row against `resting_hr between 20 and 250` and the
   * backup failed with it.
   *
   * The bounds match the CHECK constraints in supabase/schema.sql on purpose.
   * The database is where this became visible, and agreeing with it means a
   * value that reaches the sync can always be stored.
   */
  const plausible = (n: number | undefined, min: number, max: number) =>
    n === undefined || n < min || n > max ? undefined : n;

  return [...dates].sort().map((date) => {
    const { breaks, longestStill } = breaksFor(stepSpans, date);
    const seconds = exerciseSeconds.get(date);

    return compact<DayMetrics>({
      date,
      steps: round(steps.get(date)),
      distance: round(distance.get(date)),
      floors: round(floors.get(date)),
      totalCalories: round(totalCalories.get(date)),
      activeCalories: round(activeCalories.get(date)),
      exerciseMinutes: seconds === undefined ? undefined : Math.round(seconds / 60),
      // A heart that is not beating is not a reading this app can take.
      avgHr: plausible(round(avgHr.get(date)), 20, 250),
      minHr: plausible(round(minHr.get(date)), 20, 250),
      maxHr: plausible(round(maxHr.get(date)), 20, 250),
      restingHr: plausible(round(restingHr.get(date)), 20, 250),
      // Zero variability and zero blood oxygen are the same kind of absence.
      hrv: plausible(round(hrv.get(date), 1), 0.1, 1000),
      spo2: plausible(round(spo2.get(date), 1), 1, 100),
      hydration: round(hydration.get(date)),
      longestStill: longestStill || undefined,
      breaks,
    });
  });
}

/** Raw step intervals, which is what a break has to be inferred from. */
async function readStepSpans(days: number, granted: Set<string>): Promise<StepSpan[]> {
  if (!granted.has('Steps')) return [];
  try {
    return (await readAll('Steps', days)) as unknown as StepSpan[];
  } catch {
    return [];
  }
}

export function openHealthSettings(): void {
  openHealthConnectSettings();
}
