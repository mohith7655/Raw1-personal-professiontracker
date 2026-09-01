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
