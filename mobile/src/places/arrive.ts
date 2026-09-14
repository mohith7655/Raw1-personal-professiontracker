import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { clampStay, runsOn, type PlaceCrossing, type PlaceKind, type State } from '../types';
import { triggerLive } from '../lib/triggers';
import {
  ASK_AFTER_MINUTES,
  MIN_WORKOUT_MINUTES,
  hasSettled,
  saidMinutes,
  shouldAskWorkout,
  workoutMinutes,
  type Presence,
} from '../lib/visits';

/**
 * What happens when a fence is crossed.
 *
 * The awkward part of geofencing is where this runs. Android may start the app
 * straight into the background task with no screen, no navigation and no
 * journal loaded — and the journal is namespaced per account, so the task
 * cannot even work out which key to read without a session it does not have.
 *
 * So the plan is written out flat whenever the fences are rewritten: place id
 * to the triggers watching it, under one fixed key. The task reads that and
 * nothing else. It is a duplicate of state, which is a cost, but the
 * alternative is a background task that has to authenticate before it can tell
 * you it is time to answer a question.
 */

const PLAN_KEY = 'personal-tracker:fence-plan';

export type FencePlan = Record<
  string,
  {
    placeName: string;
    /**
     * What sort of place it is, when it has been said.
     *
     * Carried because one kind asks a question of its own: a gym wants to know
     * whether you are training, and the task that has to ask cannot open the
     * journal to find out what the place is.
     */
    kind?: PlaceKind;
    /**
     * Minutes the user means to spend here, when they have said — see
     * `Place.stayMinutes`. Independent of the triggers beside it: a place can
     * be timed with nothing watching it, and watched with no timer on it.
     */
    stay?: number;
    triggers: {
      id: string;
      label: string;
      /** Which part of the visit raises it — see `PlaceCrossing`. */
      on: PlaceCrossing;
      after: number;
      /** Days it runs on, 0–6 with Sunday at 0. Absent is every day. */
      days?: number[];
    }[];
  }
>;

/** Flattens the journal's place triggers into what the background task needs. */
export function planOf(state: State): FencePlan {
  const plan: FencePlan = {};
  for (const trigger of state.triggers) {
    // Bound before the test: narrowing a union through `||` does not carry to
    // the property reads below it.
    const when = trigger.when;
    // Its own switch and its routine's — see `triggerLive`.
    if (!triggerLive(state, trigger) || when.kind !== 'place') continue;
    const place = state.places.find((p) => p.id === when.placeId);
    if (!place) continue;
    plan[place.id] ??= { placeName: place.name, triggers: [], ...(place.kind ? { kind: place.kind } : {}) };
    plan[place.id].triggers.push({
      id: trigger.id,
      label: trigger.label,
      ...(trigger.days ? { days: trigger.days } : {}),
      on: when.on,
      after: when.after,
    });
  }
  // A timed place earns its own entry, question or no question. The timer is
  // the user's intention about the visit rather than a thing to be asked, so a
  // place with nothing but a stay on it still has to reach the task — an armed
  // fence whose crossing lands on no plan is a timer that never starts.
  for (const place of state.places) {
    const stay = clampStay(place.stayMinutes);
    if (stay === undefined) continue;
    plan[place.id] ??= { placeName: place.name, triggers: [], ...(place.kind ? { kind: place.kind } : {}) };
    plan[place.id].stay = stay;
  }
  // And a gym earns one on its kind alone. It is the one place that asks a
  // question nobody had to set up — "are you training?" — and a plan it is
  // missing from is a fence whose crossing lands on nothing at all.
  for (const place of state.places) {
    if (place.kind !== 'gym') continue;
    plan[place.id] ??= { placeName: place.name, triggers: [], kind: 'gym' };
  }
  return plan;
}

export async function savePlan(state: State): Promise<void> {
  try {
    await AsyncStorage.setItem(PLAN_KEY, JSON.stringify(planOf(state)));
  } catch {
    /* a plan that failed to write costs the next crossing, not the app */
  }
}

async function readPlan(): Promise<FencePlan> {
  try {
    const raw = await AsyncStorage.getItem(PLAN_KEY);
    return raw ? (JSON.parse(raw) as FencePlan) : {};
  } catch {
    return {};
  }
}

/**
 * Raises whatever was waiting on this crossing.
 *
 * `after` becomes a delay on the notification rather than a timer held in
 * memory: this process may not survive the next twenty minutes, and a setTimeout
 * in a background task that Android is free to kill is a reminder that silently
 * never arrives. Handing the delay to the notification scheduler means the OS
 * owns it.
 */
/**
 * Crossings the app has not seen yet.
 *
 * The task can run with no UI ever having started, so the journal may not be
 * loaded and writing to it from here could overwrite a copy that was never
 * read. Crossings are queued instead, and drained into the store the next time
 * the app opens — which is the same bargain `savePlan` makes in the other
 * direction.
 */
const CROSSINGS_KEY = 'personal-tracker:crossings';
const PRESENCE_KEY = 'personal-tracker:place-presence';

type PresenceRecord = Presence & {
  lastLeftAt?: string;
  /**
   * The "are you training here?" notification waiting to go off.
   *
   * Armed at the fence with the settle built into its delay, for the reason
   * every other timer here is handed to the OS: this process may well not be
   * alive in seven minutes. Leaving before it fires takes it back — a question
   * about a gym you are no longer in is worse than no question.
   */
  askNoteId?: string;
  /**
   * The stay notification waiting to go off, so leaving can take it back.
   *
   * Kept here rather than looked up by payload when it is needed, because
   * cancelling means naming one scheduled notification and the OS is the only
   * thing holding the queue. Stale after it fires, which costs nothing: a
   * cancel against an id that has already gone off is a no-op.
   */
  stayNoteId?: string;
  /**
   * The stay that timer was armed for, in minutes.
   *
   * Kept beside the id so `resyncStays` can tell a timer that is still right
   * from one the user has since changed their mind about. Without it there is
   * no way to answer that question: the plan says what the stay is now, and
   * the id says only that something is scheduled.
   */
  stayFor?: number;
  /**
   * Notifications armed for "after the time I meant to spend here".
   *
   * A `stay` trigger fires from the same clock the stay note does, so it is
   * scheduled at arrival and has to be taken back on the same three occasions:
   * leaving early, arriving twice, and the stay itself being changed while
   * you are standing there. Ids rather than one id, because several questions
   * may hang off the same hour.
   */
  stayTriggerIds?: string[];
};

type PlacePresenceMap = Record<string, PresenceRecord>;

async function readPresence(): Promise<PlacePresenceMap> {
  try {
    const raw = await AsyncStorage.getItem(PRESENCE_KEY);
    return raw ? (JSON.parse(raw) as PlacePresenceMap) : {};
  } catch {
    return {};
  }
}

async function savePresence(map: PlacePresenceMap): Promise<void> {
  try {
    await AsyncStorage.setItem(PRESENCE_KEY, JSON.stringify(map));
  } catch {
    /* silent fallback */
  }
}

/** How a stretch of minutes is said out loud — shared with the app's own bars. */
const formatDuration = saidMinutes;

/**
 * Arms the moment a stay runs out.
 *
 * Handed to the notification scheduler rather than held as a `setTimeout`, for
 * the same reason a trigger's delay is: this process may not be alive in forty
 * minutes. A timer that lives in a background task Android is free to kill is
 * a timer that silently never goes off, which is the one failure a timer
 * cannot have.
 *
 * Returns the id it was given, so leaving early can take it back. Undefined
 * when the scheduler refused, which costs the timer and nothing else.
 *
 * `inMinutes` is how long to wait and `minutes` is the stay being announced.
 * They differ only for a timer set after you were already somewhere, where the
 * message is still "the hour you meant to spend here" but the wait is what is
 * left of it — see `resyncStays`.
 */
async function armStay(
  placeName: string,
  placeId: string,
  minutes: number,
  inMinutes: number = minutes,
): Promise<string | undefined> {
  try {
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: `Time's up at ${placeName}`,
        body: `That's the ${formatDuration(minutes)} you meant to spend here.`,
        data: { kind: 'stay', placeId },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(1, Math.round(inMinutes * 60)),
        repeats: false,
      },
    });
    return id ?? undefined;
  } catch {
    return undefined;
  }
}

/** Takes back a stay that is no longer going to be spent. */
async function cancelStay(noteId?: string): Promise<void> {
  if (!noteId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(noteId);
  } catch {
    /* already fired, or was never armed — either way there is nothing to undo */
  }
}

/** The same, for the questions hanging off that stay. */
async function cancelStayTriggers(ids?: string[]): Promise<void> {
  for (const id of ids ?? []) await cancelStay(id);
}

/**
 * Arms the questions that wait for the time you meant to spend here.
 *
 * Scheduled at arrival rather than when the stay runs out, for the reason the
 * stay note itself is: nothing in this process is guaranteed to be alive in
 * forty minutes, so the wait belongs to the OS. `after` is added on top of the
 * stay, so "10 minutes after my hour at the gym" is one delay of seventy.
 *
 * `left` is what remains of the stay, which is the whole stay at arrival and
 * less than it when the stay is changed mid-visit — see `resyncStays`.
 *
 * Returns the ids armed, so leaving early can take them back. A trigger whose
 * day this is not is skipped here rather than at the fence: the fence is
 * shared by everything watching the place.
 */
async function armStayTriggers(
  entry: FencePlan[string],
  left: number,
  now: Date,
): Promise<string[]> {
  const stay = entry.stay;
  if (stay === undefined) return [];
  const ids: string[] = [];
  for (const trigger of entry.triggers) {
    if (trigger.on !== 'stay') continue;
    if (!runsOn(trigger.days, now)) continue;
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: trigger.label || entry.placeName,
          body: `That's ${formatDuration(stay)} at ${entry.placeName}. Tap to answer.`,
          // Same `via` as a crossing's: this is scheduled from the fence and
          // must survive the next rewrite of the ordinary schedule.
          data: { kind: 'trigger', triggerId: trigger.id, via: 'place' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: Math.max(1, Math.round((left + trigger.after) * 60)),
          repeats: false,
        },
      });
      if (id) ids.push(id);
    } catch {
      /* one question failing must not cost the others */
    }
  }
  return ids;
}

/**
 * Brings the timers of places you are at right now in line with the plan.
 *
 * Without this, a stay only ever takes effect on the next visit — and the
 * moment someone is most likely to decide they want forty-five minutes at the
 * gym is while they are standing in it. Nothing else would notice: a fence
 * reports crossings, and choosing a number is not one.
 *
 * The clock still runs from when you arrived rather than from when you set it,
 * because the stay is how long you meant to be here in total, not how much
 * longer you fancy staying. A stay already exceeded arms nothing — there is no
 * moment left to announce — and the departure still reports what was spent
 * against it.
 *
 * Called from `syncGeofences`, after the plan is written and for the same
 * reason it is: this is the one place that knows the journal has changed.
 */
export async function resyncStays(): Promise<void> {
  const plan = await readPlan();
  const presence = await readPresence();
  let touched = false;

  for (const [placeId, record] of Object.entries(presence)) {
    // Only somewhere you are. A place you have left has no timer to correct,
    // and the next arrival will arm whatever the plan says by then.
    if (!record.arrivedAt) continue;

    const entry = plan[placeId];
    const wanted = entry?.stay;
    if (wanted === record.stayFor) continue;

    await cancelStay(record.stayNoteId);
    await cancelStayTriggers(record.stayTriggerIds);
    touched = true;

    if (wanted === undefined || !entry) {
      presence[placeId] = { arrivedAt: record.arrivedAt };
      continue;
    }

    const spent = (Date.now() - new Date(record.arrivedAt).getTime()) / 60000;
    const left = wanted - spent;
    const stayNoteId =
      left > 0 ? await armStay(entry.placeName, placeId, wanted, left) : undefined;
    // The questions waiting on the stay move with it, and for the same reason:
    // an hour changed to two while you are sitting there is a decision about
    // this visit, not the next one.
    const stayTriggerIds =
      left > 0 ? await armStayTriggers(entry, left, new Date()) : [];

    presence[placeId] = {
      arrivedAt: record.arrivedAt,
      stayFor: wanted,
      ...(stayNoteId ? { stayNoteId } : {}),
      ...(stayTriggerIds.length ? { stayTriggerIds } : {}),
    };
  }

  if (touched) await savePresence(presence);
}

/**
 * The gym's own question, and the two answers it takes.
 *
 * ── Why a gym asks anything ──────────────────────────────────────────────
 * A fence can say you were in the building for fifty minutes. It cannot say
 * whether that was a workout, a shower, or waiting for somebody in the lobby,
 * and the difference is the whole of what the entry is worth. Nobody wants to
 * open a journal to log the thing they just did; most people will answer a
 * yes/no on a lock screen. So the app asks, once you have actually settled,
 * and counts from the answer.
 *
 * The buttons are terminal — neither opens the app — for the same reason the
 * "record this place?" pair are: an answer that costs a cold start is an
 * answer that stops being given.
 */
export const WORKOUT_CATEGORY = 'workout-check';

/** Registered once, so the notification can carry its two buttons. */
export async function armWorkoutButtons(): Promise<void> {
  try {
    await Notifications.setNotificationCategoryAsync(WORKOUT_CATEGORY, [
      { identifier: 'yes', buttonTitle: 'Yes', options: { opensAppToForeground: false } },
      { identifier: 'no', buttonTitle: 'No', options: { opensAppToForeground: false } },
    ]);
  } catch {
    /* categories are best-effort; the notification still opens on a tap */
  }
}

/**
 * Puts the question, after the wait that makes it worth putting.
 *
 * `inMinutes` is that wait: the full settle when it is armed at the fence, and
 * nothing at all when `settleVisits` has already done the waiting. Returns the
 * id, so leaving early or answering can take it back.
 */
async function armWorkoutAsk(
  placeId: string,
  placeName: string,
  inMinutes: number,
): Promise<string | undefined> {
  try {
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: `Working out at ${placeName}?`,
        body: 'Say yes and the journal will time it, then ask how it went.',
        categoryIdentifier: WORKOUT_CATEGORY,
        data: { kind: 'workout-ask', placeId, placeName },
      },
      trigger:
        inMinutes > 0
          ? {
              type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
              seconds: Math.max(1, Math.round(inMinutes * 60)),
              repeats: false,
            }
          : null,
    });
    return id ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Workouts that have ended and not yet been asked about.
 *
 * Queued rather than acted on, like a crossing and for the same reason: the
 * departure is often reported to a process with no journal loaded. The app
 * drains this when it opens and raises "how was it" for each one.
 */
const REVIEW_KEY = 'personal-tracker:workout-reviews';

export type WorkoutReview = {
  placeId: string;
  placeName: string;
  /** Whole minutes, counted from the moment the workout was confirmed. */
  minutes: number;
  /** When it ended, so one answered the next morning still files on its own day. */
  at: string;
};

async function queueReview(review: WorkoutReview): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(REVIEW_KEY);
    const queued: WorkoutReview[] = raw ? JSON.parse(raw) : [];
    // Three is already a backlog, and a workout nobody has been asked about in
    // two days is one nobody can rate honestly any more.
    await AsyncStorage.setItem(REVIEW_KEY, JSON.stringify([...queued, review].slice(-3)));
  } catch {
    /* a lost review is an unasked question, not a broken visit */
  }
}

/** What is waiting to be asked about, left on the queue. */
export async function pendingReviews(): Promise<WorkoutReview[]> {
  try {
    const raw = await AsyncStorage.getItem(REVIEW_KEY);
    return raw ? (JSON.parse(raw) as WorkoutReview[]) : [];
  } catch {
    return [];
  }
}

/**
 * Says the workout is over, and that there is a question waiting.
 *
 * Opens the app rather than answering from the tray: "how was it" is a scale
 * and a sentence, which is a screen's worth of answer, where "are you training
 * here" is a yes and a no. The bar in the app raises the same thing for anyone
 * who never looks at the tray — see `pendingReviews`.
 */
async function notifyReview(
  placeName: string,
  placeId: string,
  minutes: number,
): Promise<void> {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `${saidMinutes(minutes)} at ${placeName}`,
        body: 'How was the workout? Tap to say.',
        data: { kind: 'workout-review', placeId },
      },
      trigger: null,
    });
  } catch {
    /* the bar in the app still has it — see `pendingReviews` */
  }
}

/** Drops one once it has been answered, or waved away. */
export async function clearReview(placeId: string, at: string): Promise<void> {
  const kept = (await pendingReviews()).filter(
    (review) => !(review.placeId === placeId && review.at === at),
  );
  try {
    await AsyncStorage.setItem(REVIEW_KEY, JSON.stringify(kept));
  } catch {
    /* silent fallback */
  }
}

/**
 * Opens the pending arrival at one place, unless it is already open.
 *
 * The crossing is stamped with the arrival and not with now, so a visit that
 * settles at eight minutes still says you got there eight minutes ago. Holding
 * it back changes when it is written, never what it says.
 */
async function settleOne(
  placeId: string,
  presence: PlacePresenceMap,
  now: Date,
): Promise<boolean> {
  const record = presence[placeId];
  if (!record?.arrivedAt || record.logged) return false;
  await queueCrossing({ placeId, on: 'arrive', at: record.arrivedAt });
  presence[placeId] = { ...record, logged: true };
  await savePresence(presence);
  return true;
}

/**
 * The answer to "are you training here?", from either place it can be given.
 *
 * The notification's buttons and the bar the app shows on opening are the same
 * answer to the same question, so both land here rather than each keeping
 * their own version of what was said.
 *
 * Yes starts the clock from this moment — see `workoutMinutes` — and settles
 * the visit on the spot: somewhere you have just said you are training is
 * worth recording whether or not it has run its seven minutes. No is
 * remembered for the rest of the visit and takes back the second ask.
 */
export async function answerWorkout(placeId: string, yes: boolean): Promise<void> {
  const presence = await readPresence();
  const record = presence[placeId];
  if (!record?.arrivedAt) return;

  await cancelStay(record.askNoteId);
  const now = new Date();
  presence[placeId] = {
    ...record,
    askNoteId: undefined,
    workout: yes,
    ...(yes ? { workoutSince: now.toISOString() } : {}),
  };
  await savePresence(presence);

  if (yes) await settleOne(placeId, presence, now);
}

/**
 * The incremental check: promote what has lasted, ask what is worth asking.
 *
 * The other half of holding an arrival back. Nothing in a background task can
 * be relied on to run seven minutes after a fence was crossed, so the decision
 * is made lazily instead — by the app while it is open, on a ticker so a phone
 * on the gym bench still opens the visit, and by the departure that closes it.
 *
 * Returns whether anything changed, so the caller can skip work it does not
 * need to do.
 */
export async function settleVisits(now: Date = new Date()): Promise<boolean> {
  const presence = await readPresence();
  const plan = await readPlan();
  let touched = false;

  for (const [placeId, record] of Object.entries(presence)) {
    if (!record.arrivedAt) continue;

    if (hasSettled(record.arrivedAt, now.getTime())) {
      if (await settleOne(placeId, presence, now)) touched = true;
    }

    // And the gym's question, put again on a visit that has run long enough to
    // earn a second attempt — the first often arrives at a phone in a locker.
    // `shouldAskWorkout` owns every part of when, including never.
    const entry = plan[placeId];
    if (entry?.kind !== 'gym') continue;
    if (!shouldAskWorkout(presence[placeId], now.getTime())) continue;
    await cancelStay(presence[placeId].askNoteId);
    const askNoteId = await armWorkoutAsk(placeId, entry.placeName, 0);
    presence[placeId] = {
      ...presence[placeId],
      asks: (presence[placeId].asks ?? 0) + 1,
      askedAt: now.toISOString(),
      ...(askNoteId ? { askNoteId } : {}),
    };
    await savePresence(presence);
    touched = true;
  }

  return touched;
}

/**
 * Whether a gym is waiting on an answer right now, for the bar the app shows.
 *
 * The same question the notification puts, offered again where the user can
 * actually see it: a lock-screen prompt nobody answered is the common case,
 * and opening the app is the other moment they are demonstrably standing here.
 */
export async function pendingWorkoutAsk(
  now: Date = new Date(),
): Promise<{ placeId: string; placeName: string; minutes: number } | null> {
  const presence = await readPresence();
  const plan = await readPlan();
  for (const [placeId, record] of Object.entries(presence)) {
    const entry = plan[placeId];
    if (entry?.kind !== 'gym') continue;
    if (!record.arrivedAt || record.workout !== undefined) continue;
    if (!hasSettled(record.arrivedAt, now.getTime())) continue;
    return {
      placeId,
      placeName: entry.placeName,
      minutes: Math.round((now.getTime() - new Date(record.arrivedAt).getTime()) / 60_000),
    };
  }
  return null;
}

type Crossing = { placeId: string; on: 'arrive' | 'leave'; at: string };

async function queueCrossing(crossing: Crossing): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(CROSSINGS_KEY);
    const queued: Crossing[] = raw ? JSON.parse(raw) : [];
    // Capped: a phone left unopened for a month should not accumulate an
    // unbounded list of doorways.
    const next = [...queued, crossing].slice(-200);
    await AsyncStorage.setItem(CROSSINGS_KEY, JSON.stringify(next));
  } catch {
    /* a lost crossing is a gap in the log, not a broken trigger */
  }
}

/** Hands over everything queued and clears it. Called when the app opens. */
export async function drainCrossings(): Promise<Crossing[]> {
  try {
    const raw = await AsyncStorage.getItem(CROSSINGS_KEY);
    if (!raw) return [];
    await AsyncStorage.removeItem(CROSSINGS_KEY);
    return JSON.parse(raw) as Crossing[];
  } catch {
    return [];
  }
}

export async function onArrival(placeId: string, on: 'arrive' | 'leave'): Promise<void> {
  const entry = (await readPlan())[placeId];
  if (!entry) return;

  const now = new Date();
  const presenceMap = await readPresence();
  const current = presenceMap[placeId] ?? {};
  let durationMins: number | undefined;

  if (on === 'arrive') {
    // Any timer still running belongs to a visit this arrival has just
    // contradicted. Android can report the same arrival twice, and two
    // notifications counting the one stay is worse than none.
    await cancelStay(current.stayNoteId);
    await cancelStayTriggers(current.stayTriggerIds);
    const stayNoteId = entry.stay ? await armStay(entry.placeName, placeId, entry.stay) : undefined;
    // The questions that wait out the stay start their wait here too — the
    // fence reports arriving and leaving, and "an hour in" is neither.
    const stayTriggerIds = entry.stay
      ? await armStayTriggers(entry, entry.stay, now)
      : [];
    // The gym's question, armed with the settle built into its delay so it
    // arrives at somebody who is actually inside the building. Taken back by
    // the departure below if they turn out not to be.
    await cancelStay(current.askNoteId);
    const askNoteId =
      entry.kind === 'gym'
        ? await armWorkoutAsk(placeId, entry.placeName, ASK_AFTER_MINUTES)
        : undefined;
    // Pending, not logged. Nothing is written to the journal at the door —
    // `settleVisits` promotes this once it has lasted, and the departure below
    // drops it whole if it has not. See `hasSettled`.
    presenceMap[placeId] = {
      arrivedAt: now.toISOString(),
      ...(askNoteId ? { askNoteId, asks: 1, askedAt: now.toISOString() } : {}),
      ...(stayNoteId ? { stayNoteId } : {}),
      ...(stayTriggerIds.length ? { stayTriggerIds } : {}),
      ...(entry.stay ? { stayFor: entry.stay } : {}),
    };
    await savePresence(presenceMap);
    // An arrival raises nothing else at the door. The triggers below still run
    // on it, because their delay is the user's own answer to "how long before
    // you ask"; the *log* is what waits.
  } else {
    // on === 'leave'.
    //
    // Leaving retires the timer either way. Reached, it has already fired and
    // the id names nothing; unreached, it would otherwise go off in a car park
    // to announce a stay that stopped happening.
    //
    // And the questions waiting on that stay go with it: they were asking
    // about an hour here, and the hour did not happen.
    await cancelStay(current.stayNoteId);
    await cancelStayTriggers(current.stayTriggerIds);
    // And the gym's question, which was about a gym you are no longer in.
    await cancelStay(current.askNoteId);
    if (current.arrivedAt) {
      // User was present at the place! Calculate time spent.
      const arrivedTime = new Date(current.arrivedAt).getTime();
      const diffMs = Math.max(0, now.getTime() - arrivedTime);
      durationMins = Math.round(diffMs / 60000);

      // Too short to have been anywhere.
      //
      // The whole point of holding the arrival back: a fence fires on a phone
      // drifting inside a 150-metre circle, so walking past the gym, parking
      // outside it, or a fix that jumped a street all report an arrival. Those
      // used to land in the travel log as two- and three-minute visits, six a
      // day, and a log like that is not a record of anything.
      //
      // Dropped whole rather than logged and tidied later: nothing was written
      // at the door, so there is nothing to take back. The triggers go with it
      // — a question about leaving somewhere you were never really at is the
      // same noise in a different form.
      if (!hasSettled(current.arrivedAt, now.getTime()) && !current.workout) {
        presenceMap[placeId] = { lastLeftAt: now.toISOString() };
        await savePresence(presenceMap);
        return;
      }

      // A workout that was confirmed and has now ended is worth asking about.
      // Queued rather than asked here, because "how was it" wants the app.
      if (current.workout) {
        const minutes = workoutMinutes(current, now.getTime());
        if (minutes >= MIN_WORKOUT_MINUTES) {
          await queueReview({
            placeId,
            placeName: entry.placeName,
            minutes,
            at: now.toISOString(),
          });
          await notifyReview(entry.placeName, placeId, minutes);
        }
      }

      // The arrival the journal never saw, now that it has earned its place.
      // Stamped with when it happened, so a visit written on the way out still
      // says what time you got there.
      if (!current.logged) {
        await queueCrossing({ placeId, on: 'arrive', at: current.arrivedAt });
      }

      // Record departure and clear active arrival
      presenceMap[placeId] = { lastLeftAt: now.toISOString() };
      await savePresence(presenceMap);
    } else if (current.lastLeftAt) {
      // User ALREADY left this place and has not arrived again.
      // Ignore duplicate/spurious geofence exit events!
      return;
    } else {
      // First exit without a recorded arrival event
      presenceMap[placeId] = { lastLeftAt: now.toISOString() };
      await savePresence(presenceMap);
    }
  }

  // Logged whether or not a trigger cares about this crossing: the travel log
  // is a record of where you were, not of what you were asked.
  //
  // An arrival is the exception, and the reason this file changed: it is held
  // pending until it has lasted `SETTLE_MINUTES`, and queued by whichever of
  // `settleVisits` or the departure above gets there first.
  if (on === 'leave') await queueCrossing({ placeId, on, at: now.toISOString() });

  // The stay is named beside the time spent when there was one, because "45
  // mins" answers a different question from "45 mins of the hour you meant".
  const durationStr = durationMins !== undefined && durationMins > 0
    ? ` (stayed ${formatDuration(durationMins)}${entry.stay ? ` of ${formatDuration(entry.stay)}` : ''})`
    : '';

  for (const trigger of entry.triggers) {
    // A stay is not a crossing: it was armed at arrival against the clock, and
    // matching it here would fire it a second time at the door.
    if (trigger.on === 'stay') continue;
    if (trigger.on !== on) continue;
    // A crossing on a day this trigger does not run is not a crossing it cares
    // about. Checked here rather than when the fence is armed: the fence is
    // shared by every trigger watching the place, and one of them being off
    // today is no reason to stop watching for the others.
    if (!runsOn(trigger.days, now)) continue;
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: trigger.label || entry.placeName,
          body:
            on === 'arrive'
              ? `You're at ${entry.placeName}. Tap to answer.`
              : `You've left ${entry.placeName}${durationStr}. Tap to answer.`,
          // `via` keeps the schedule rewrite from cancelling this while its
          // delay is still running — see `cancelScheduledTriggers` in notify.
          data: { kind: 'trigger', triggerId: trigger.id, via: 'place' },
        },
        trigger:
          trigger.after > 0
            ? {
                type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
                seconds: trigger.after * 60,
                repeats: false,
              }
            : null,
      });
    } catch {
      /* one trigger failing must not cost the others */
    }
  }
}
