import { readiness } from './health';
import { emotionsFor } from '../store';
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

/**
 * The eight tags, split by direction.
 *
 * Not a ranking: ANXIETY is not worse than LOW, and JOY is not better than
 * CALM. A day is scored by which way its tags lean and how one-sided that
 * lean is, which is as much as eight words can honestly carry.
 */
const LIFTS = new Set(['JOY', 'CALM', 'FOCUS', 'GRATEFUL']);
const WEIGHS = new Set(['ANXIETY', 'TIRED', 'RESTLESS', 'LOW']);

export type Feeling = {
  /** 0–100, or null when the day says nothing either way. */
  score: number | null;
  /** The emotional half, when tags were recorded. */
  mood: number | null;
  /** The physical half, when health history reaches this day. */
  body: number | null;
  /** One line on what the figure is made of. */
  caption: string;
};

/**
 * A day's tags as a 0–100 lean.
 *
 * 50 is the middle and also the answer for a day tagged both ways — mixed is a
 * real state, not a missing one, and a day that held both JOY and ANXIETY was
 * genuinely both. Tags can be recorded more than once; repeats count, because
 * feeling anxious three times is not the same day as feeling it once.
 */
function moodOf(state: State, date: string): number | null {
  const tags = emotionsFor(state, date);
  if (tags.length === 0) return null;

  let lift = 0;
  let weigh = 0;
  for (const tag of tags) {
    if (LIFTS.has(tag)) lift += 1;
    else if (WEIGHS.has(tag)) weigh += 1;
  }

  const counted = lift + weigh;
  if (counted === 0) return null;
  return Math.round((lift / counted) * 100);
}

export function dayFeeling(state: State, date: string = dayKey()): Feeling {
  const mood = moodOf(state, date);
  const body = readiness(state, date)?.score ?? null;

  if (mood === null && body === null) {
    return { score: null, mood, body, caption: 'Tag how you feel to score the day' };
  }

  // Whichever half is present carries it alone. Halving a score because the
  // other half is missing would read as a bad day rather than a quiet one.
  const halves = [mood, body].filter((half): half is number => half !== null);
  const score = Math.round(halves.reduce((sum, half) => sum + half, 0) / halves.length);

  if (mood === null) return { score, mood, body, caption: 'Body only — tag how you feel' };
  if (body === null) return { score, mood, body, caption: 'Mood only — needs health history' };

  const gap = mood - body;
  const caption =
    Math.abs(gap) < 15
      ? 'Mood and body agree'
      : gap > 0
        ? 'Felt better than your body did'
        : 'Body held up better than the mood';

  return { score, mood, body, caption };
}
