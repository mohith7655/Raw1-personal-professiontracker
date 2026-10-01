import { clampStay, type Place, type PlaceCrossing, type TriggerWhen } from '../types';
import { spanLabel } from './triggers';

/**
 * The place half of a question's "when": which place, which crossing, and how
 * long after it.
 *
 * These lived in `components/TriggerBuilder.tsx` beside three components
 * nothing rendered any more — a trigger builder, its place fields and its
 * kind switch, all replaced on the Questions screen by `PlacePicker` and
 * `CrossingPicker`. The components went; the logic the question form still
 * uses came here, where pure logic lives.
 */

/** A place not chosen yet. */
const NEW_PLACE = 'new';

/** The place half of a trigger, held as one value so it travels as one. */
export type PlaceWhen = {
  /** An id from `state.places`, or `NEW_PLACE` while none is chosen. */
  placeId: string;
  /** Which part of the visit raises it — see `PlaceCrossing`. */
  on: PlaceCrossing;
  /** Minutes to wait after the crossing. Zero asks on arrival. */
  after: number;
  /**
   * How close counts, in metres — `null` until someone has said.
   *
   * Null rather than 150, because those are different statements. A number
   * that was there when the form opened gets saved as though it were chosen,
   * and a fence is the one setting where a wrong guess is invisible: too tight
   * and the crossing is never reported, and nothing on screen ever says so.
   * Picking a saved place fills this in from that place, which is not a
   * default but the fence it already has.
   */
  radius: number | null;
};

export const emptyPlaceWhen = (placeId?: string): PlaceWhen => ({
  placeId: placeId ?? NEW_PLACE,
  on: 'arrive',
  after: 20,
  radius: null,
});

/** Whether a place answer is complete enough to build a fence out of. */
export const placeReady = (places: Place[], when: PlaceWhen): boolean =>
  places.some((p) => p.id === when.placeId);

/** "20m after arriving at Gym" — the same phrasing `describe` gives a saved one. */
export function placeLine(places: Place[], when: PlaceWhen): string | null {
  const place = places.find((p) => p.id === when.placeId);
  if (!place) return null;
  const wait = when.after > 0 ? `${spanLabel(when.after)} after ` : 'On ';
  if (when.on === 'stay') {
    // Off the place's own timer, so the line either names the length or says
    // the one thing wrong with this trigger: there is no length to wait for.
    const stay = clampStay(place.stayMinutes);
    if (stay === undefined) return `Set a time to spend at ${place.name} first`;
    return `${wait === 'On ' ? 'After ' : wait}${spanLabel(stay)} at ${place.name}`;
  }
  return `${wait}${when.on === 'arrive' ? 'arriving at' : 'leaving'} ${place.name}`;
}

/** A name for a trigger the user did not name, read off what it does. */
export function defaultLabel(when: TriggerWhen, placeName: string | undefined): string {
  if (when.kind === 'time') return `At ${when.time}`;
  const place = placeName ?? 'a place';
  if (when.on === 'stay') {
    // Named off the intention rather than the clock: the number lives on the
    // place and would go stale in a label the moment it was changed.
    return when.after && when.after > 0
      ? `${when.after} min after my time at ${place}`
      : `After my time at ${place}`;
  }
  const action = when.on === 'arrive' ? 'Arriving at' : 'Leaving';
  if (when.after && when.after > 0) {
    return `${when.after} min after ${action.toLowerCase()} ${place}`;
  }
  return `${action} ${place}`;
}
