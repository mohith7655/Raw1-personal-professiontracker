import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import type { State } from '../types';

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
    triggers: { id: string; label: string; on: 'arrive' | 'leave'; after: number }[];
  }
>;

/** Flattens the journal's place triggers into what the background task needs. */
export function planOf(state: State): FencePlan {
  const plan: FencePlan = {};
  for (const trigger of state.triggers) {
    // Bound before the test: narrowing a union through `||` does not carry to
    // the property reads below it.
    const when = trigger.when;
    if (!trigger.enabled || when.kind !== 'place') continue;
    const place = state.places.find((p) => p.id === when.placeId);
    if (!place) continue;
    plan[place.id] ??= { placeName: place.name, triggers: [] };
    plan[place.id].triggers.push({
      id: trigger.id,
      label: trigger.label,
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
export async function onArrival(placeId: string, on: 'arrive' | 'leave'): Promise<void> {
  const entry = (await readPlan())[placeId];
  if (!entry) return;

  for (const trigger of entry.triggers) {
    if (trigger.on !== on) continue;
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: trigger.label || entry.placeName,
          body:
            on === 'arrive'
              ? `You're at ${entry.placeName}. Tap to answer.`
              : `You've left ${entry.placeName}. Tap to answer.`,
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
