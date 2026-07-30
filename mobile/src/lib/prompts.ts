import { answeredToday, dueFollowUps, emotionsFor, ideasFor, mealsFor, nightFor, tasksFor } from '../store';
import type { Domain, EntryType, State } from '../types';
import { agoLabel, dayKey } from './date';

/**
 * Time-of-day check-in.
 *
 * The app asks rather than waits. What it asks depends on the hour it was
 * opened and on what today's journal is still missing — the same two questions
 * every launch would be a form, and a question you already answered is noise.
 *
 * Every prompt is derived from state, so answering one removes it. Skipping is
 * recorded per day (`state.answered`), so a skip is not re-asked until tomorrow.
 */

export type Slot = 'morning' | 'midday' | 'evening' | 'night';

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
};

/** How many questions a single check-in is allowed to ask. */
export const MAX_PROMPTS = 3;

const SLOT_BOUNDS: [Slot, number, number][] = [
  ['morning', 4, 11],
  ['midday', 11, 16],
  ['evening', 16, 21],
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
  evening: 'This evening',
  night: 'Before bed',
};

/** Marker recorded once a slot's check-in has been shown and closed. */
export const slotSeenId = (slot: Slot) => `slot:${slot}`;

// ── the question set ────────────────────────────────────────────────────
// Ordered within each slot: the thing most likely to be forgotten first.

type Candidate = Prompt & { slots: Slot[]; missing: (s: State, date: string) => boolean };

const CANDIDATES: Candidate[] = [
  {
    id: 'sleep',
    slots: ['morning'],
    question: 'How did you sleep?',
    hint: 'Hours, and how much of it was deep.',
    domain: 'personal',
    type: 'sleep',
    missing: (s, date) => !nightFor(s, date),
  },
  {
    id: 'mood-morning',
    slots: ['morning'],
    question: 'How are you arriving today?',
    domain: 'personal',
    type: 'emotion',
    missing: (s, date) => emotionsFor(s, date).length === 0,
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
    id: 'meal-midday',
    slots: ['midday'],
    question: 'What have you eaten so far?',
    domain: 'personal',
    type: 'meal',
    missing: (s, date) => mealsFor(s, date).length === 0,
  },
  {
    id: 'mood-midday',
    slots: ['midday'],
    question: 'How is the day sitting?',
    domain: 'personal',
    type: 'emotion',
    missing: (s, date) => emotionsFor(s, date).length === 0,
  },
  {
    id: 'idea-evening',
    slots: ['evening'],
    question: 'Anything worth keeping from today?',
    hint: 'A half-formed thought counts.',
    domain: 'professional',
    type: 'idea',
    missing: (s, date) => ideasFor(s, date).length === 0,
  },
  {
    id: 'meal-evening',
    slots: ['evening'],
    question: 'What did you eat today?',
    domain: 'personal',
    type: 'meal',
    missing: (s, date) => mealsFor(s, date).length === 0,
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
 * The questions worth asking right now, at most `MAX_PROMPTS` of them.
 *
 * Due follow-ups lead: they are the only prompt tied to a moment that has
 * already passed, and they expire in usefulness. Everything else is whatever
 * this slot asks for that today is still missing.
 */
export function pendingPrompts(state: State, now: Date = new Date()): Prompt[] {
  const slot = slotOf(now);
  const date = dayKey(now);
  const skipped = new Set(answeredToday(state));

  const followUps: Prompt[] = dueFollowUps(state, now.getTime()).map((person) => ({
    id: `follow-up:${person.id}`,
    question: `Did you follow up with ${person.name}?`,
    hint: `Met ${agoLabel(person.date)} · ${person.note}`,
    domain: 'personal' as Domain,
    type: 'person' as EntryType,
    personId: person.id,
  }));

  const asks: Prompt[] = CANDIDATES.filter(
    (c) => c.slots.includes(slot) && c.missing(state, date),
  ).map(({ slots: _slots, missing: _missing, ...prompt }) => prompt);

  return [...followUps, ...asks].filter((p) => !skipped.has(p.id)).slice(0, MAX_PROMPTS);
}

/**
 * Whether opening the app should raise the check-in unprompted.
 *
 * Once per slot per day: a marker is written when the sheet closes, so a second
 * launch in the same morning goes straight to the dashboard. Follow-ups
 * override it — a nudge that has come due should not wait for the next slot.
 */
export function shouldAutoOpen(state: State, now: Date = new Date()): boolean {
  const prompts = pendingPrompts(state, now);
  if (prompts.length === 0) return false;
  if (prompts.some((p) => p.personId)) return true;
  return !answeredToday(state).includes(slotSeenId(slotOf(now)));
}
