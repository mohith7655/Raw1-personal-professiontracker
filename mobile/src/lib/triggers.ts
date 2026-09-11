import { clampStay, daysLabel, type Place, type State, type Trigger } from '../types';
import { anchorTime } from './asks';
import { fromMinutes, minutesOfDay } from './date';

/**
 * Reading a trigger back as a sentence.
 *
 * The list on the dashboard has to say what each one actually does, and the two
 * kinds say it differently: a time trigger has a moment, a place trigger has a
 * condition and a wait. Kept apart from the screens so both the home page and
 * the editor describe a trigger the same way.
 */

export type TriggerLine = {
  trigger: Trigger;
  /** "13:15" for a time trigger; null when there is no clock answer. */
  at: string | null;
  /** "20m after arriving at Gym", "Every day at 13:15". */
  when: string;
  /** How many questions it raises. Zero is allowed — see `broken`. */
  count: number;
  /**
   * Something it depends on has gone: the place was deleted, or every question
   * it was built around was.
   *
   * Not the same as having no questions. A trigger with an empty `askIds` was
   * built that way on purpose — a nudge at a time or a place, with nothing to
   * answer — and there is nothing wrong with it. A trigger that named three
   * questions and can now find none of them is broken, and says so.
   */
  broken: boolean;
};

const placeOf = (state: State, id: string): Place | undefined =>
  state.places.find((p) => p.id === id);

/** Minutes, as a phrase: "20m", "1h 30m". */
export function spanLabel(minutes: number): string {
  if (minutes <= 0) return 'straight away';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * Whether a trigger is actually going to fire.
 *
 * Two switches, asking different questions. The trigger's own is whether this
 * is a nudge you still want at all; its routine's is whether this part of your
 * life is running today. A trigger in a switched-off routine stays on in its
 * own right and stays quiet — which is what makes turning "Workday" off on a
 * Friday evening a thing you can undo on Monday without remembering which six
 * switches you flipped.
 *
 * A trigger in no routine answers only to itself, so the common case is
 * unchanged.
 */
export function triggerLive(state: State, trigger: Trigger): boolean {
  if (!trigger.enabled) return false;
  if (!trigger.routineId) return true;
  const routine = state.routines.find((r) => r.id === trigger.routineId);
  // A routine deleted out from under a trigger leaves it ungrouped rather than
  // silenced — the same degradation an anchor pointing at a deleted break gets.
  return !routine || routine.enabled;
}

export function describe(state: State, trigger: Trigger): TriggerLine {
  // An id that no longer names one of the user's questions names nothing: the
  // app has no questions of its own for it to be.
  const count = trigger.askIds.filter((id) => state.asks.some((a) => a.id === id)).length;

  if (trigger.when.kind === 'time') {
    const { time, anchor } = trigger.when;
    let at = time;
    if (anchor) {
      // A trigger anchored to a question borrows that question's resolved time,
      // so "ten minutes after work starts" moves when work does.
      const base = anchorTime(state, anchor);
      if (base) {
        at = fromMinutes(Math.max(0, Math.min(1439, minutesOfDay(base) + anchor.offset)));
      }
    }
    return {
      trigger,
      at,
      // The days it actually runs, not the word "Every". `syncTriggers`
      // schedules one weekly notification per day in `trigger.days`, so a
      // trigger set to weekdays fired on five and read as seven — the app
      // describing a schedule it was not keeping.
      when: `${daysLabel(trigger.days)} at ${at}`,
      count,
      broken: trigger.askIds.length > 0 && count === 0,
    };
  }

  const place = placeOf(state, trigger.when.placeId);
  const wait = trigger.when.after > 0 ? `${spanLabel(trigger.when.after)} after ` : 'On ';
  /**
   * A stay reads off the place's own timer, so the phrase names the length
   * rather than the crossing: "after 45m at the gym" is what was set, where
   * "on staying at the gym" is not a thing anyone said.
   *
   * A place with no timer is the one broken case this line has to carry: the
   * trigger is set up, switched on, and can never fire, and the only place
   * that is visible is here.
   */
  const stayed = place && clampStay(place.stayMinutes);
  const phrase =
    trigger.when.on === 'stay'
      ? stayed === undefined
        ? `After your time at ${place?.name} — no time set yet`
        : `${wait === 'On ' ? 'After ' : wait}${spanLabel(stayed)} at ${place?.name}`
      : `${wait}${trigger.when.on === 'arrive' ? 'arriving at' : 'leaving'} ${place?.name}`;
  return {
    trigger,
    at: null,
    when: place ? phrase : 'That place has been deleted',
    count,
    broken:
      !place ||
      (trigger.when.on === 'stay' && stayed === undefined) ||
      (trigger.askIds.length > 0 && count === 0),
  };
}

/**
 * How a place trigger reads when the place is already named beside it.
 *
 * `describe` ends its phrase with the place — "10 min after leaving Club
 * Studio" — which is right on a line that stands alone and wrong beside a chip
 * that has just said Club Studio. Null for a time trigger, which has no
 * crossing to describe.
 */
export function crossingLabel(trigger: Trigger): string | null {
  if (trigger.when.kind !== 'place') return null;
  if (trigger.when.on === 'stay') {
    // The length lives on the place, which this does not have — so it says
    // what the trigger waits for and leaves the number to `describe`.
    return trigger.when.after > 0
      ? `${spanLabel(trigger.when.after)} after your time there`
      : 'after your time there';
  }
  const verb = trigger.when.on === 'arrive' ? 'arriving' : 'leaving';
  return trigger.when.after > 0
    ? `${spanLabel(trigger.when.after)} after ${verb}`
    : `on ${verb}`;
}

/** Every trigger, described, time ones first and in clock order. */
export function triggerLines(state: State): TriggerLine[] {
  return state.triggers
    .map((t) => describe(state, t))
    .sort((a, b) => {
      if (a.at && b.at) return minutesOfDay(a.at) - minutesOfDay(b.at);
      if (a.at) return -1;
      if (b.at) return 1;
      return a.trigger.label.localeCompare(b.trigger.label);
    });
}
