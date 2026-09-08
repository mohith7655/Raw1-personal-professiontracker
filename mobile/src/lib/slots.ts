import { minutesOfDay } from './date';
import { DEFAULT_SLOT_TIMES, type DayPart, type State } from '../types';

/**
 * The five parts a day is checked in at.
 *
 * The app's clock structure, and all that is left of what used to be its
 * question catalogue. The app no longer asks anything of its own — every
 * question in the journal is one somebody wrote — but the day is still divided
 * into these five, because that is what a check-in is scheduled against and
 * what the day rail draws.
 *
 * In its own file rather than in `prompts.ts` so that anything can read the
 * shape of a day without dragging the check-in's machinery along with it:
 * `triggers.ts` needs it and cannot import `prompts.ts`, which imports it back.
 */

export type Slot = 'morning' | 'midday' | 'afternoon' | 'evening' | 'night';

/** The five the app keeps, in clock order. */
export const SLOTS: Slot[] = ['morning', 'midday', 'afternoon', 'evening', 'night'];

/** The five the app shipped with, kept as the fallback names. */
export const SLOT_LABEL: Record<Slot, string> = {
  morning: 'Morning',
  midday: 'Midday',
  afternoon: 'Afternoon',
  evening: 'Evening',
  night: 'Night',
};

/**
 * The parts of the day, as the reader has them.
 *
 * The five the app shipped with until somebody edits them, at which point the
 * whole list is written out and this reads that instead. Sorted by clock,
 * because nothing stops a part being retimed past its neighbours and every
 * caller reads them in order.
 *
 * Here rather than in `prompts.ts` for the same reason the slots themselves
 * are: the store needs it to edit the list, and `prompts.ts` reads the store —
 * putting it there would be a cycle between the two.
 */
export function dayParts(state?: State): DayPart[] {
  const parts: DayPart[] =
    state?.dayParts ??
    SLOTS.map((slot) => ({
      id: slot,
      label: SLOT_LABEL[slot],
      time: state?.slotTimes?.[slot] ?? DEFAULT_SLOT_TIMES[slot],
    }));
  return [...parts].sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
}

/** What one part is called, by id — its own name, or the default's. */
export function partLabel(state: State | undefined, id: string): string {
  const part = dayParts(state).find((p) => p.id === id);
  return part?.label ?? SLOT_LABEL[id as Slot] ?? id;
}
