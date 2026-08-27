import type { Domain, EntryType, MealKind } from '../types';

/**
 * The questions the app asks on its own, as data.
 *
 * Split out from `prompts.ts` so that anything can read the catalogue without
 * dragging the check-in's machinery along with it. Two callers need exactly
 * that: the Questions screen lists these, and a trigger may now carry one, so
 * `triggers.ts` has to be able to resolve an id it finds on a trigger — and it
 * cannot import `prompts.ts`, which imports it back.
 *
 * What is *not* here is when each one stops being worth asking. That is the
 * check-in's business and it needs the journal to answer it, so the `missing`
 * predicates stay in `prompts.ts` and are attached to these by id.
 */

export type Slot = 'morning' | 'midday' | 'afternoon' | 'evening' | 'night';

/** The five the app keeps, in clock order. */
export const SLOTS: Slot[] = ['morning', 'midday', 'afternoon', 'evening', 'night'];

/** One of the app's own questions. */
export type BuiltIn = {
  id: string;
  question: string;
  /** One line under the question, when the ask needs framing. */
  hint?: string;
  domain: Domain;
  type: EntryType;
  /** Set on a meal question: which sitting it is about. */
  mealKind?: MealKind;
  /** The answer carries the emotion grid under its own input. */
  withEmotion?: boolean;
};

/** A built-in that belongs to particular times of day. */
export type SlotQuestion = BuiltIn & { slots: Slot[] };

/**
 * The two questions every check-in ends with, in every slot, answered or not.
 *
 * These are the records that are simply lost if they are not caught the day
 * they happen: a name nobody wrote down is gone by evening, and an idea that
 * was not filed was never had. Both can also happen more than once a day,
 * which is why "already answered" is not a reason to stop asking — unlike a
 * meal or a night's sleep, a second one is a second record, not a correction.
 */
export const ALWAYS_ASKED: BuiltIn[] = [
  {
    id: 'met',
    // "today", because this one is asked in every slot including the small
    // hours, where which day is being asked about is a real question.
    question: 'Did you meet someone today?',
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

/**
 * Asked by the clock. Ordered within each slot: the thing most likely to be
 * forgotten first.
 */
export const SLOT_QUESTIONS: SlotQuestion[] = [
  {
    id: 'sleep',
    slots: ['morning'],
    // Names the night on purpose. A night is filed under the day it ended, so
    // this is asked in the morning about the sleep that just finished — and
    // "How did you sleep?" left that to be guessed at.
    question: 'How did you sleep last night?',
    hint: 'Hours, how much of it was deep — and how rested it left you.',
    domain: 'personal',
    type: 'sleep',
    withEmotion: true,
  },
  {
    id: 'meal:breakfast',
    slots: ['morning'],
    question: 'What did you have for breakfast?',
    domain: 'personal',
    type: 'meal',
    mealKind: 'breakfast',
    withEmotion: true,
  },
  {
    id: 'intent',
    slots: ['morning'],
    question: 'What has to happen today?',
    hint: 'One task, not the whole list.',
    domain: 'professional',
    type: 'task',
  },
  {
    id: 'meal:lunch',
    slots: ['midday'],
    question: 'What did you have for lunch?',
    domain: 'personal',
    type: 'meal',
    mealKind: 'lunch',
    withEmotion: true,
  },
  {
    id: 'meal:snack',
    slots: ['afternoon'],
    question: 'Anything to snack on?',
    domain: 'personal',
    type: 'meal',
    mealKind: 'snack',
    withEmotion: true,
  },
  {
    id: 'mood-day',
    slots: ['midday', 'afternoon'],
    question: 'How is the day sitting?',
    domain: 'personal',
    type: 'emotion',
  },
  {
    id: 'meal:dinner',
    slots: ['evening', 'night'],
    question: 'What did you have for dinner?',
    domain: 'personal',
    type: 'meal',
    mealKind: 'dinner',
    withEmotion: true,
  },
  {
    id: 'mood-night',
    slots: ['evening', 'night'],
    question: 'How did today land?',
    domain: 'personal',
    type: 'emotion',
  },
  {
    id: 'carry',
    slots: ['night'],
    question: 'Anything to carry into tomorrow?',
    domain: 'professional',
    type: 'task',
  },
];

/** Every built-in, both kinds, in one list. */
export const ALL_BUILT_INS: BuiltIn[] = [...SLOT_QUESTIONS, ...ALWAYS_ASKED];

/**
 * One of the app's own questions by id, or undefined when the id is not one.
 *
 * The test a trigger's `askIds` are read through: an id there is either one of
 * the user's own questions — always a UUID — or one of these.
 */
export const builtInById = (id: string): BuiltIn | undefined =>
  ALL_BUILT_INS.find((q) => q.id === id);

/**
 * Every built-in by slot, whatever today looks like.
 *
 * `slotQuestions` in `prompts.ts` answers "what is this slot still missing on
 * this day", which is right for the check-in and wrong for a list of what the
 * app asks: a day with lunch already filed would show a Midday that does not
 * ask about lunch, and the reader would reasonably conclude it never does.
 *
 * The always-asked pair is not folded into each slot — it would appear five
 * times, reading as ten questions rather than two asked five times over.
 */
export function builtInBySlot(): { slot: Slot; questions: SlotQuestion[] }[] {
  return SLOTS.map((slot) => ({
    slot,
    questions: SLOT_QUESTIONS.filter((q) => q.slots.includes(slot)),
  }));
}
