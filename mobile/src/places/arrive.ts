import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { runsOn, type State } from '../types';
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
    triggers: {
      id: string;
      label: string;
      on: 'arrive' | 'leave';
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
    // Record arrival timestamp & clear lastLeftAt
    presenceMap[placeId] = { arrivedAt: now.toISOString() };
    await savePresence(presenceMap);
  } else {
    // on === 'leave'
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

  const durationStr = durationMins !== undefined && durationMins > 0
    ? ` (stayed ${formatDuration(durationMins)})`
    : '';

  for (const trigger of entry.triggers) {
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
