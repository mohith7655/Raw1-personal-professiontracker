import { answeredToday, dueFollowUps, emotionsFor, mealsFor, nightFor, tasksFor } from '../store';
import { PERSONAL_TYPES, type Domain, type EntryType, type MealKind, type State } from '../types';
import { askTimes } from './asks';
import { agoLabel, dayKey, minutesOfDay } from './date';

/**
 * Time-of-day check-in.
 *
 * The app asks rather than waits, and what it asks comes from three places:
 *
 * - **Due follow-ups**, capped — see `MAX_FOLLOW_UP_PROMPTS`.
 * - **This slot's** questions, from `CANDIDATES`, for whatever today is still
 *   missing — a question you already answered is noise.
 * - **Every check-in ends with** the two questions in `ALWAYS`.
 *
 * Slot questions are derived from state, so answering one removes it, and a
 * skip is recorded per day (`state.answered`) rather than re-asked at the next
 * launch. The always-asked pair is deliberately exempt from both.
 *
 * The whole check-in is raised at most once per slot: every question here is
 * one the app can ask again in a few hours, so a dismissal costs nothing and
 * being asked twice in one sitting costs the feature its welcome.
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
  /** The answer carries the emotion grid under its own input. */
  withEmotion?: boolean;
};

/**
 * How many questions one check-in may ask before `ALWAYS` — a budget a due
 * follow-up draws from first.
 *
 * Two, not three, because `ALWAYS` adds two more on top of every check-in and
 * four questions is already the ceiling of what gets answered rather than
 * dismissed. Nothing is dropped by the cap, only deferred: what does not fit
 * is still missing at the next check-in, which is where it gets asked.
 */
export const MAX_SLOT_PROMPTS = 2;

/**
 * How many due follow-ups one check-in may carry.
 *
 * One, because follow-ups accumulate while the app is closed — a few days away
 * and every name filed that week comes due at once, which is the one way this
 * check-in turns into a form. The oldest is asked and the rest keep waiting:
 * they stay due, so the next slot takes the next one, and a backlog drains a
 * question at a time instead of arriving as a page nobody reads.
 *
 * It spends from the same budget as the slot asks below, so a check-in carrying
 * a follow-up asks one fewer question about today rather than one more overall.
 */
export const MAX_FOLLOW_UP_PROMPTS = 1;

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

/** The slot's own name, for a label rather than a sentence. */
export const SLOT_LABEL: Record<Slot, string> = {
  morning: 'Morning',
  midday: 'Midday',
  afternoon: 'Afternoon',
  evening: 'Evening',
  night: 'Night',
};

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

/**
 * Marker for "Not now" — a check-in raised and walked away from.
 *
 * Distinct from the slot marker, and stronger: closing a check-in you answered
 * means "ask me again this evening", while dismissing one means "not today".
 * Reading a dismissal as anything less is what makes an app feel like it is
 * arguing with you.
 */
export const DISMISSED_ID = 'check-in:dismissed';

/** Prompt id for one of the user's own timed questions. */
export const askId = (id: string) => `ask:${id}`;

const SLOTS: Slot[] = ['morning', 'midday', 'afternoon', 'evening', 'night'];

/**
 * Every marker that keeps the check-in down today — what turning it back on
 * has to clear to mean anything before tomorrow.
 */
export const silencingIds = (): string[] => [DISMISSED_ID, ...SLOTS.map(slotSeenId)];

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

// ── asked by the clock ──────────────────────────────────────────────────
// Ordered within each slot: the thing most likely to be forgotten first.

type Candidate = Prompt & { slots: Slot[]; missing: (s: State, date: string) => boolean };

const hasMeal = (s: State, date: string, kind: MealKind) =>
  mealsFor(s, date).some((m) => m.kind === kind);

const CANDIDATES: Candidate[] = [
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
 * Priority, highest first: the user's own questions whose time has come, then
 * due follow-ups, then whatever this slot would ask. They share one budget of
 * `MAX_SLOT_PROMPTS`, so the page is the same length however busy the day is —
 * what does not fit is not dropped, it is still due at the next check-in.
 * `ALWAYS` closes every check-in, unfiltered — so the queue is never empty, and
 * a day already filled in still gets asked those two.
 */
export function pendingPrompts(state: State, now: Date = new Date()): Prompt[] {
  const slot = slotOf(now);
  const date = dayKey(now);
  const skipped = new Set(answeredToday(state));
  const clock = now.getHours() * 60 + now.getMinutes();

  // Resolved, not stored: a question set for twenty minutes after lunch comes
  // due twenty minutes after lunch, whatever `ask.time` happens to hold.
  const times = askTimes(state);

  const timed: Prompt[] = state.asks
    .filter((ask) => ask.enabled && minutesOfDay(times[ask.id] ?? ask.time) <= clock)
    .map((ask) => ({
      id: askId(ask.id),
      question: ask.question,
      hint: `You asked to be asked at ${times[ask.id] ?? ask.time}.`,
      domain: PERSONAL_TYPES.includes(ask.type) ? ('personal' as Domain) : ('professional' as Domain),
      type: ask.type,
      withEmotion: ask.type === 'meal',
    }))
    .filter((p) => !skipped.has(p.id));

  const followUps: Prompt[] = dueFollowUps(state, now.getTime())
    .filter((person) => !skipped.has(`follow-up:${person.id}`))
    .slice(0, MAX_FOLLOW_UP_PROMPTS)
    .map((person) => ({
      id: `follow-up:${person.id}`,
      question: `Did you follow up with ${person.name}?`,
      hint: `Met ${agoLabel(person.date)} · ${person.note}`,
      domain: 'personal' as Domain,
      type: 'person' as EntryType,
      personId: person.id,
    }));

  const slotAsks: Prompt[] = CANDIDATES.filter(
    (c) => c.slots.includes(slot) && c.missing(state, date),
  )
    .map(({ slots: _slots, missing: _missing, ...prompt }) => prompt)
    .filter((p) => !skipped.has(p.id));

  // One budget, spent in priority order. Slicing the joined list rather than
  // each part keeps the total fixed however the day is made up.
  const budgeted = [...timed, ...followUps, ...slotAsks].slice(0, MAX_SLOT_PROMPTS);

  return [...budgeted, ...ALWAYS];
}

// ── the day as a line ───────────────────────────────────────────────────

/** Each slot's opening minute, night included — it starts where evening ends. */
const SLOT_START: [Slot, number][] = [
  ...SLOT_BOUNDS.map(([slot, from]): [Slot, number] => [slot, from * 60]),
  ['night', SLOT_BOUNDS[SLOT_BOUNDS.length - 1][2] * 60],
];

/**
 * - `done` — this check-in has been through, and closed.
 * - `now` — the slot the clock is in.
 * - `missed` — its hour came and went unanswered. Still askable; nothing here
 *   expires, and the point stays on the line rather than disappearing.
 * - `ahead` — later today.
 */
export type CheckPointStatus = 'done' | 'now' | 'missed' | 'ahead';

export type CheckPoint = {
  key: string;
  label: string;
  /** Minutes past midnight — where the point sits on the day. */
  at: number;
  /** A slot the app keeps, or a question the user set a time for. */
  kind: 'slot' | 'ask';
  status: CheckPointStatus;
};

/**
 * The day's check-ins as points on a line, in clock order.
 *
 * The dashboard used to open with whichever question was next, which put the
 * app's most demanding element first and said nothing about the shape of the
 * day around it. These are the same check-ins seen from above: what has been
 * through, what is open now, and what is still coming. The questions have not
 * moved — the check-in sheet is still where they get answered.
 *
 * The user's own timed questions are points too. They are check-ins the user
 * asked for by name, and a line that showed only the five built-in slots would
 * be describing someone else's day.
 */
export function checkPoints(state: State, now: Date = new Date()): CheckPoint[] {
  const answered = new Set(answeredToday(state));
  const current = slotOf(now);
  const clock = now.getHours() * 60 + now.getMinutes();

  const statusOf = (done: boolean, at: number, isCurrentSlot: boolean): CheckPointStatus => {
    if (done) return 'done';
    // Before the clock test: the night slot opens at 22:00 and runs past
    // midnight, so at 01:00 it is the current slot despite `at` being ahead.
    if (isCurrentSlot) return 'now';
    return at <= clock ? 'missed' : 'ahead';
  };

  const slots: CheckPoint[] = SLOT_START.map(([slot, at]) => ({
    key: `slot:${slot}`,
    label: SLOT_LABEL[slot],
    at,
    kind: 'slot' as const,
    status: statusOf(answered.has(slotSeenId(slot)), at, slot === current),
  }));

  const times = askTimes(state);
  const asks: CheckPoint[] = state.asks
    .filter((ask) => ask.enabled)
    .map((ask) => {
      const at = minutesOfDay(times[ask.id] ?? ask.time);
      return {
        key: askId(ask.id),
        label: ask.question,
        at,
        kind: 'ask' as const,
        status: statusOf(answered.has(askId(ask.id)), at, false),
      };
    });

  return [...slots, ...asks].sort((a, b) => a.at - b.at);
}

/**
 * Whether opening the app should raise the check-in unprompted.
 *
 * Three ways the answer is no, in the order the user asked for them:
 *
 * - **Stop asking** turned the automatic check-in off for good.
 * - **Not now** dismissed one today, which stands for the rest of the day.
 * - This slot's check-in already ran, answered and closed.
 *
 * Nothing overrides any of them — not even a follow-up that has just come due,
 * which has its own notification to carry the urgency. The dashboard's
 * check-in button is the way in whenever the answer here is no.
 */
export function shouldAutoOpen(state: State, now: Date = new Date()): boolean {
  if (!state.autoCheckIn) return false;

  const answered = answeredToday(state);
  if (answered.includes(DISMISSED_ID)) return false;
  if (answered.includes(slotSeenId(slotOf(now)))) return false;

  return pendingPrompts(state, now).length > 0;
}
