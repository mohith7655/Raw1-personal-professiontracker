import { readiness } from './health';
import { feelFor } from '../store';
import { dayKey } from './date';
import type { State } from '../types';

/**
 * How the day felt — emotionally and physically, in one figure.
 *
 * The day score used to count inputs: five things logged was a hundred, one
 * was twenty. That measured how diligently the journal had been filled in,
 * which is a fact about the user's relationship with the app rather than about
 * their day. A day spent well and written down badly scored the same as a bad
 * day written down thoroughly.
 *
 * Two halves, weighted equally, because neither answers for the other. How you
 * felt is what you tagged. How your body was is what it did, read against your
 * own fortnight rather than anyone's ideal — that is `readiness`, already
 * scored and already explained.
 */

/** A 1–5 answer as a 0–100 reading. 3 is the middle, and lands on 50. */
const scaled = (step: number | undefined): number | null =>
  step === undefined ? null : Math.round(((step - 1) / 4) * 100);

export type Feeling = {
  /** 0–100, or null when the day says nothing either way. */
  score: number | null;
  /** The emotional half, when tags were recorded. */
  mood: number | null;
  /** The physical half, when health history reaches this day. */
  body: number | null;
};

/*
 * There was a `caption` here too — one line saying what the figure was made
 * of, "Mood and body agree" or "Body only — say how you feel" — and an
 * `agree` flag that carried the same fact for the pill it was printed in.
 * Both are gone with the sentence they fed: the two meters under the score
 * show which half is missing and by how much, which is the whole of what the
 * words were saying, in the place the reader is already looking.
 */

export function dayFeeling(state: State, date: string = dayKey()): Feeling {
  const feel = feelFor(state, date);
  const mood = scaled(feel.mood);

  /**
   * The watch first, your own answer second.
   *
   * `readiness` is measured — sleep, steps, resting heart rate against your own
   * fortnight — and a measurement beats a self-report when both exist. But the
   * energy scale is the physical half for everyone who has no health history
   * at all, which used to leave that side permanently blank and the day score
   * running on mood alone.
   */
  const body = readiness(state, date)?.score ?? scaled(feel.energy);

  if (mood === null && body === null) {
    return { score: null, mood, body };
  }

  // Whichever half is present carries it alone. Halving a score because the
  // other half is missing would read as a bad day rather than a quiet one.
  const halves = [mood, body].filter((half): half is number => half !== null);
  const score = Math.round(halves.reduce((sum, half) => sum + half, 0) / halves.length);

  return { score, mood, body };
}
