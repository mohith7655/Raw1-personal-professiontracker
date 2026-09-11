import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { clampStay, runsOn, type PlaceCrossing, type State } from '../types';
import { triggerLive } from '../lib/triggers';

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
    plan[place.id] ??= { placeName: place.name, triggers: [] };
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
    plan[place.id] ??= { placeName: place.name, triggers: [] };
    plan[place.id].stay = stay;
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

type PresenceRecord = {
  arrivedAt?: string;
  lastLeftAt?: string;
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

function formatDuration(mins: number): string {
  if (mins < 1) return 'a moment';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'}`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (remMins === 0) return `${hrs} hr${hrs === 1 ? '' : 's'}`;
  return `${hrs} hr${hrs === 1 ? '' : 's'} ${remMins} min${remMins === 1 ? '' : 's'}`;
}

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
    // Record arrival timestamp & clear lastLeftAt
    presenceMap[placeId] = {
      arrivedAt: now.toISOString(),
      ...(stayNoteId ? { stayNoteId } : {}),
      ...(stayTriggerIds.length ? { stayTriggerIds } : {}),
      ...(entry.stay ? { stayFor: entry.stay } : {}),
    };
    await savePresence(presenceMap);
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
    if (current.arrivedAt) {
      // User was present at the place! Calculate time spent.
      const arrivedTime = new Date(current.arrivedAt).getTime();
      const diffMs = Math.max(0, now.getTime() - arrivedTime);
      durationMins = Math.round(diffMs / 60000);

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
  await queueCrossing({ placeId, on, at: now.toISOString() });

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
