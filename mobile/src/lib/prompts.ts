import { answeredToday, dueFollowUps, emotionsFor, mealsFor, nightFor, tasksFor } from '../store';
import type { Domain, EntryType, MealKind, State } from '../types';
import { agoLabel, dayKey } from './date';

/**
 * Time-of-day check-in.
 *
 * The app asks rather than waits, and what it asks comes from two places:
 *
 * - **Every open**, without exception, the two questions in `ALWAYS`.
 * - **This slot's** questions, from `CANDIDATES`, for whatever today is still
 *   missing — a question you already answered is noise.
 *
 * Slot questions are derived from state, so answering one removes it, and a
 * skip is recorded per day (`state.answered`) rather than re-asked at the next
 * launch. The always-asked pair is deliberately exempt from both.
 */

export type Slot = 'morning' | 'midday' | 'afternoon' | 'evening' | 'night';

export type Prompt = {
  /** Stable within a day, so a skip can be remembered. */
  id: string;
  question: string;
  /** One line under the question, when the ask needs framing. */
  hint?: string;
  domain: Domain;
  type: EntryType;
  /** Set on a follow-up: which person it is about. */
  personId?: string;
  /** Set on a meal question: which sitting it is about. */
  mealKind?: MealKind;
  /** The answer screen carries the emotion grid under its own input. */
  withEmotion?: boolean;
};

/**
 * How many of the time-of-day questions one check-in may ask.
 *
 * Two, not three, because `ALWAYS` adds two more on top of every check-in and
 * four questions is already the ceiling of what gets answered rather than
 * dismissed.
 */
export const MAX_SLOT_PROMPTS = 2;

const SLOT_BOUNDS: [Slot, number, number][] = [
  ['morning', 4, 11],
  ['midday', 11, 16],
  ['afternoon', 16, 19],
  ['evening', 19, 22],
];

export function slotOf(now: Date = new Date()): Slot {
  const hour = now.getHours();
  const found = SLOT_BOUNDS.find(([, from, to]) => hour >= from && hour < to);
  return found ? found[0] : 'night';
}

/** The line above the question — says why the app is asking now. */
export const SLOT_GREETING: Record<Slot, string> = {
  morning: 'Good morning',
  midday: 'Midday',
  afternoon: 'This afternoon',
  evening: 'This evening',
  night: 'Before bed',
};

/** Marker recorded once a slot's check-in has been shown and closed. */
export const slotSeenId = (slot: Slot) => `slot:${slot}`;

// ── asked every time ────────────────────────────────────────────────────

/**
 * The two questions every check-in ends with, in every slot, answered or not.
 *
 * These are the records that are simply lost if they are not caught the day
 * they happen: a name nobody wrote down is gone by evening, and an idea that
 * was not filed was never had. Both can also happen more than once a day,
 * which is why "already answered" is not a reason to stop asking — unlike a
 * meal or a night's sleep, a second one is a second record, not a correction.
 */
const ALWAYS: Prompt[] = [
  {
    id: 'met',
    question: 'Did you meet someone?',
    hint: 'A name and where. The app takes it from there and asks about the follow-up.',
    domain: 'personal',
    type: 'person',
  },
  {
    id: 'idea',
    question: 'Any idea worth keeping?',
    hint: 'A half-formed thought counts.',
    domain: 'professional',
    type: 'idea',
  },
];

// ── asked by the clock ──────────────────────────────────────────────────
// Ordered within each slot: the thing most likely to be forgotten first.

type Candidate = Prompt & { slots: Slot[]; missing: (s: State, date: string) => boolean };

const hasMeal = (s: State, date: string, kind: MealKind) =>
  mealsFor(s, date).some((m) => m.kind === kind);

const CANDIDATES: Candidate[] = [
  {
    id: 'sleep',
    slots: ['morning'],
    question: 'How did you sleep?',
    hint: 'Hours, how much of it was deep — and how rested it left you.',
    domain: 'personal',
    type: 'sleep',
    withEmotion: true,
    missing: (s, date) => !nightFor(s, date),
  },
  {
    id: 'meal:breakfast',
    slots: ['morning'],
    question: 'What did you have for breakfast?',
    domain: 'personal',
    type: 'meal',
    mealKind: 'breakfast',
    withEmotion: true,
    missing: (s, date) => !hasMeal(s, date, 'breakfast'),
  },
  {
    id: 'intent',
    slots: ['morning'],
    question: 'What has to happen today?',
    hint: 'One task, not the whole list.',
    domain: 'professional',
    type: 'task',
    missing: (s, date) => tasksFor(s, date).length === 0,
  },
  {
    id: 'meal:lunch',
    slots: ['midday'],
    question: 'What did you have for lunch?',
    domain: 'personal',
    type: 'meal',
    mealKind: 'lunch',
    withEmotion: true,
    missing: (s, date) => !hasMeal(s, date, 'lunch'),
  },
  {
    id: 'meal:snack',
    slots: ['afternoon'],
    question: 'Anything to snack on?',
    domain: 'personal',
    type: 'meal',
    mealKind: 'snack',
    withEmotion: true,
    missing: (s, date) => !hasMeal(s, date, 'snack'),
  },
  {
    id: 'mood-day',
    slots: ['midday', 'afternoon'],
    question: 'How is the day sitting?',
    domain: 'personal',
    type: 'emotion',
    missing: (s, date) => emotionsFor(s, date).length === 0,
  },
  {
    id: 'meal:dinner',
    slots: ['evening', 'night'],
    question: 'What did you have for dinner?',
    domain: 'personal',
    type: 'meal',
    mealKind: 'dinner',
    withEmotion: true,
    missing: (s, date) => !hasMeal(s, date, 'dinner'),
  },
  {
    id: 'mood-night',
    slots: ['evening', 'night'],
    question: 'How did today land?',
    domain: 'personal',
    type: 'emotion',
    missing: (s, date) => emotionsFor(s, date).length === 0,
  },
  {
    id: 'carry',
    slots: ['night'],
    question: 'Anything to carry into tomorrow?',
    domain: 'professional',
    type: 'task',
    missing: (s, date) => tasksFor(s, date).length === 0,
  },
];

/**
 * The questions worth asking right now.
 *
 * Due follow-ups lead: they are the only prompt tied to a moment that has
 * already passed, and they expire in usefulness. This slot's asks come next,
 * capped. `ALWAYS` closes every check-in, unfiltered — so the queue is never
 * empty, and a day already filled in still gets asked those two.
 */
export function pendingPrompts(state: State, now: Date = new Date()): Prompt[] {
  const slot = slotOf(now);
  const date = dayKey(now);
  const skipped = new Set(answeredToday(state));

  const followUps: Prompt[] = dueFollowUps(state, now.getTime())
    .map((person) => ({
      id: `follow-up:${person.id}`,
      question: `Did you follow up with ${person.name}?`,
      hint: `Met ${agoLabel(person.date)} · ${person.note}`,
      domain: 'personal' as Domain,
      type: 'person' as EntryType,
      personId: person.id,
    }))
    .filter((p) => !skipped.has(p.id));

  const asks: Prompt[] = CANDIDATES.filter(
    (c) => c.slots.includes(slot) && c.missing(state, date),
  )
    .map(({ slots: _slots, missing: _missing, ...prompt }) => prompt)
    .filter((p) => !skipped.has(p.id))
    .slice(0, MAX_SLOT_PROMPTS);

  return [...followUps, ...asks, ...ALWAYS];
}

/**
 * Whether *returning* to the app should raise the check-in unprompted.
 *
 * Launching the app always raises it — that is what "asked on every open"
 * means, and App.tsx forces it. This governs the softer case: coming back from
 * the background, where once per slot per day is the rule and a marker written
 * on close is what enforces it. Follow-ups override even that, since a nudge
 * that has come due should not wait for the next slot.
 */
export function shouldAutoOpen(state: State, now: Date = new Date()): boolean {
  const prompts = pendingPrompts(state, now);
  if (prompts.length === 0) return false;
  if (prompts.some((p) => p.personId)) return true;
  return !answeredToday(state).includes(slotSeenId(slotOf(now)));
}
