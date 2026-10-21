/**
 * When a doorway becomes a visit.
 *
 * A geofence reports the line, not the stay. Android fires `Enter` when the
 * phone drifts inside a 150-metre circle — walking past the building, parking
 * outside it, a fix that jumped a street — and the travel log took every one
 * of those at face value. A day at the gym read as six entries of two and
 * three minutes each, which is not a record of anything.
 *
 * So an arrival is *pending* until it has lasted. Nothing is written at the
 * door; the visit is opened once the phone has been inside for `SETTLE` and
 * an arrival that ends before then is dropped whole — no visit, no departure,
 * no question asked about a place you drove past.
 *
 * Pure, and deliberately so: this is the half that decides whether to write to
 * somebody's journal and whether to interrupt them, and it has to be
 * answerable without a phone standing in a gym.
 */
import type { Place, PlaceKind, Visit } from '../types';
import { minutesOfDay, weekOf } from './date';
import { kindFromName } from './placeKinds';

/** A journal snapshot must not keep a future geofence visit permanently open. */
export const isOpenVisit = (visit: Visit): boolean => !visit.left && visit.recordedAt === undefined;

/**
 * Minutes inside before an arrival counts as a visit.
 *
 * Long enough that a car park or a walk past the door never lands in the log,
 * short enough that a genuine errand is not missed. The cost of being wrong is
 * asymmetric — a dropped ten-minute stop is a gap, a logged two-minute one is
 * noise in every day it happens on — but ten minutes of noise a day is what
 * made the log unreadable, so this leans late.
 */
export const SETTLE_MINUTES = 7;

/**
 * Minutes before the gym is asked about, measured from the fence.
 *
 * The same moment the visit settles: there is nothing to ask about a building
 * you are still walking past, and asking at the door is how a prompt gets
 * turned off for good.
 */
export const ASK_AFTER_MINUTES = SETTLE_MINUTES;

/**
 * Minutes after which an unanswered gym is asked once more.
 *
 * Half an hour inside a gym is a workout by any reading, and the first ask
 * often goes to a phone in a locker. Asked again rather than assumed: the app
 * records what you say, and "you were there thirty minutes so you trained" is
 * the app deciding.
 */
export const ASK_AGAIN_MINUTES = 30;

/** How many times the question is put in one visit, ever. */
export const MAX_ASKS = 2;

/** Minutes below which a confirmed workout is not worth reviewing afterwards. */
export const MIN_WORKOUT_MINUTES = 10;

/** What the fence task remembers about a place you are at. */
export type Presence = {
  /** When the fence reported you in. Absent once you have left. */
  arrivedAt?: string;
  /** Whether the pending arrival has been promoted to a visit in the journal. */
  logged?: boolean;
  /** The answer to "are you working out here", once there is one. */
  workout?: boolean;
  /** When the workout was confirmed, which is what its minutes are counted from. */
  workoutSince?: string;
  /** How many times the question has been put this visit — see `MAX_ASKS`. */
  asks?: number;
  /** When it was last put, so the second ask is not the first one again. */
  askedAt?: string;
};

/** Minutes between a stamp and a moment, floored at zero. Zero for no stamp. */
export function minutesSince(iso: string | undefined, now: number = Date.now()): number {
  if (!iso) return 0;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 0;
  return Math.max(0, (now - then) / 60_000);
}

/**
 * Whether an arrival has lasted long enough to be worth writing down.
 *
 * The one question the whole of this file exists to answer, and the reason a
 * two-minute drive-by no longer reaches the journal.
 */
export function hasSettled(
  arrivedAt: string | undefined,
  now: number = Date.now(),
  minutes: number = SETTLE_MINUTES,
): boolean {
  if (!arrivedAt) return false;
  return minutesSince(arrivedAt, now) >= minutes;
}

/**
 * Whether to put the workout question now.
 *
 * Only at a gym, only once you have settled, only while the answer is still
 * unknown, and never more than `MAX_ASKS` times — with `ASK_AGAIN_MINUTES`
 * between the two, so the second ask lands on a workout that is well under way
 * rather than a minute after the first was ignored.
 *
 * A "no" is final for the visit: changing your mind about whether you are at
 * the gym to train is not a thing that happens twice in an hour, and asking
 * again after being told no is how a good prompt becomes a bad one.
 */
export function shouldAskWorkout(
  record: Presence | undefined,
  now: number = Date.now(),
): boolean {
  if (!record?.arrivedAt) return false;
  if (record.workout !== undefined) return false;
  const asks = record.asks ?? 0;
  if (asks >= MAX_ASKS) return false;
  const here = minutesSince(record.arrivedAt, now);
  if (here < ASK_AFTER_MINUTES) return false;
  if (asks === 0) return true;
  // The second one waits out the gap from the visit's start, not from the
  // first ask: "thirty minutes in" is the fact that earns it.
  return here >= ASK_AGAIN_MINUTES && minutesSince(record.askedAt, now) >= 1;
}

/**
 * How long the workout ran, in whole minutes.
 *
 * From the moment it was confirmed rather than from the fence, because the
 * fence is the car park and the confirmation is the floor. A workout confirmed
 * on the way out — the second ask, answered late — still counts the time it
 * was actually claimed for, which is short, and that is the honest number.
 */
export function workoutMinutes(record: Presence | undefined, now: number = Date.now()): number {
  if (!record?.workout) return 0;
  return Math.round(minutesSince(record.workoutSince ?? record.arrivedAt, now));
}

/** How a stretch of minutes is said out loud. */
export function saidMinutes(mins: number): string {
  if (mins < 1) return 'a moment';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'}`;
  const hrs = Math.floor(mins / 60);
  const rest = mins % 60;
  if (rest === 0) return `${hrs} hr${hrs === 1 ? '' : 's'}`;
  return `${hrs} hr${hrs === 1 ? '' : 's'} ${rest} min${rest === 1 ? '' : 's'}`;
}

// ── a week of them ─────────────────────────────────────────────────────

/** One place's week: how often, for how long, and on which days. */
export type PlaceWeek = {
  /** The saved place's id; for a place only Google knew, its name lower-cased. */
  key: string;
  name: string;
  kind: PlaceKind;
  count: number;
  /** Minutes across the visits that have ended. One still open is a visit, not yet a time. */
  minutes: number;
  /** Monday first: whether it was visited on each of the seven days. */
  days: boolean[];
};

/**
 * Where you went in the week a day falls in, most visited first.
 *
 * Both halves of the travel log count — the fences around saved places and
 * whatever a Google Timeline export brought in — so a week at the gym and a
 * Saturday at the beach read as one list. A saved place is grouped by its id,
 * so renaming it does not split its week; one only Google knew has no id of
 * ours and is grouped by its name.
 */
export function weekVisits(visits: Visit[], places: Place[], day: Date = new Date()): PlaceWeek[] {
  const week = weekOf(day);
  const byKey = new Map<string, PlaceWeek>();
  for (const visit of visits) {
    const index = week.indexOf(visit.date);
    if (index < 0) continue;
    const saved = places.find((p) => p.id === visit.placeId);
    const key = placeKey(visit, places);
    if (!key) continue;
    const row = byKey.get(key) ?? {
      key,
      name: saved?.name ?? visit.name,
      kind: saved?.kind ?? kindFromName(visit.name),
      count: 0,
      minutes: 0,
      days: Array(7).fill(false),
    };
    row.count += 1;
    if (visit.left) row.minutes += (minutesOfDay(visit.left) - minutesOfDay(visit.arrived) + 1440) % 1440;
    row.days[index] = true;
    byKey.set(key, row);
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count || b.minutes - a.minutes);
}

/**
 * Which place a visit counts towards: a saved place by its id, so renaming it
 * does not split its week; one only Google knew by its name.
 */
export function placeKey(visit: Visit, places: Place[]): string {
  return places.some((p) => p.id === visit.placeId) ? visit.placeId : visit.name.trim().toLowerCase();
}
