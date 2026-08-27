import { answeredOn, answeredToday, dueFollowUps, emotionsFor, mealsFor, nightFor, tasksFor } from '../store';
import {
  PERSONAL_TYPES,
  runsOn,
  type Domain,
  type EntryType,
  type MealKind,
  type State,
} from '../types';
import {
  ALWAYS_ASKED,
  SLOTS,
  builtInById,
  SLOT_QUESTIONS,
  builtInBySlot as builtInSlots,
  type Slot,
  type SlotQuestion,
} from './builtIns';
import { askTimes } from './asks';
import { buildTimeline, type TimelineEvent } from './timeline';
import { describe, triggerLive } from './triggers';
import { agoLabel, dayKey, fromMinutes, minutesOfDay } from './date';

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


// Moved to `builtIns.ts` so `triggers.ts` can read the catalogue too — see the
// note there. Re-exported so nothing that already imports them has to care.
export { ALWAYS_ASKED, SLOTS, SLOT_QUESTIONS, builtInById } from './builtIns';
export type { BuiltIn, Slot, SlotQuestion } from './builtIns';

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
  /** Labels copied to the answer when it is saved. */
  tagIds?: string[];
};

/** The labels that are still valid, deduplicated before an answer is saved. */
function answerTags(state: State, ...sets: (string[] | undefined)[]): string[] {
  const known = new Set(state.tags.map((tag) => tag.id));
  return [...new Set(sets.flatMap((ids) => ids ?? []).filter((id) => known.has(id)))];
}

/** A question's category files its answer alongside its finer labels. */
function askTags(state: State, ask: { categoryId?: string; tagIds?: string[] }): string[] {
  return answerTags(state, ask.categoryId ? [ask.categoryId] : undefined, ask.tagIds);
}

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

/**
 * The slot a clock time falls in — the same bounds `slotOf` reads, against an
 * HH:MM rather than a Date, so a filed entry can be placed on the rail beside
 * the check-in it answers.
 */
export function slotAtTime(time: string): Slot {
  const hour = Number(time.slice(0, 2));
  if (!Number.isFinite(hour)) return 'night';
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
const ALWAYS: Prompt[] = ALWAYS_ASKED;

// ── asked by the clock ──────────────────────────────────────────────────
// Ordered within each slot: the thing most likely to be forgotten first.

type Candidate = Prompt & { slots: Slot[]; missing: (s: State, date: string) => boolean };

const hasMeal = (s: State, date: string, kind: MealKind) =>
  mealsFor(s, date).some((m) => m.kind === kind);

const MISSING: Record<string, (s: State, date: string) => boolean> = {
  'sleep': (s, date) => !nightFor(s, date),
  'meal:breakfast': (s, date) => !hasMeal(s, date, 'breakfast'),
  'intent': (s, date) => tasksFor(s, date).length === 0,
  'meal:lunch': (s, date) => !hasMeal(s, date, 'lunch'),
  'meal:snack': (s, date) => !hasMeal(s, date, 'snack'),
  'mood-day': (s, date) => emotionsFor(s, date).length === 0,
  'meal:dinner': (s, date) => !hasMeal(s, date, 'dinner'),
  'mood-night': (s, date) => emotionsFor(s, date).length === 0,
  'carry': (s, date) => tasksFor(s, date).length === 0,
};

/**
 * The catalogue, with each question's "still worth asking" test attached.
 *
 * The two halves are kept apart because they have different dependencies:
 * the questions are plain data that anything may read, and the tests need
 * the journal. See `lib/builtIns.ts`.
 */
const CANDIDATES: Candidate[] = SLOT_QUESTIONS.map((q) => ({
  ...q,
  missing: MISSING[q.id] ?? (() => true),
}));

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
  // Read against the day being asked about, not today: a slot reopened from
  // the rail is filling in that day, and today's answers say nothing about it.
  const skipped = new Set(answeredOn(state, date));
  const clock = now.getHours() * 60 + now.getMinutes();

  // Resolved, not stored: a question set for twenty minutes after lunch comes
  // due twenty minutes after lunch, whatever `ask.time` happens to hold.
  const times = askTimes(state);

  const timed: Prompt[] = state.asks
    .filter(
      (ask) =>
        ask.enabled &&
        // Not due today is not the same as not due yet: a Monday question is
        // not waiting on a Thursday, it simply is not this day's business.
        runsOn(ask.days, now) &&
        minutesOfDay(times[ask.id] ?? ask.time) <= clock,
    )
    .map((ask) => ({
      id: askId(ask.id),
      question: ask.question,
      hint: `You asked to be asked at ${times[ask.id] ?? ask.time}.`,
      domain: PERSONAL_TYPES.includes(ask.type) ? ('personal' as Domain) : ('professional' as Domain),
      type: ask.type,
      withEmotion: ask.type === 'meal',
      tagIds: askTags(state, ask),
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

// ── the catalogue ───────────────────────────────────────────────────────

/**
 * Every built-in by slot, with the hour that slot opens.
 *
 * The questions come from `builtIns.ts`; the time comes from `SLOT_START`,
 * which is this file's business — so the two are joined here rather than one
 * of them being duplicated into the other.
 */
export function builtInBySlot(): { slot: Slot; at: string; questions: SlotQuestion[] }[] {
  return builtInSlots().map(({ slot, questions }) => ({
    slot,
    at: fromMinutes(SLOT_START.find(([s]) => s === slot)?.[1] ?? 0),
    questions,
  }));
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
 * - `overdue` — missed, and two or more check-ins have opened since. The point
 *   at which "not yet" stops being a fair description.
 * - `ahead` — later today.
 */
export type CheckPointStatus = 'done' | 'now' | 'missed' | 'overdue' | 'ahead';

export type CheckPoint = {
  key: string;
  label: string;
  /** Minutes past midnight — where the point sits on the day. */
  at: number;
  /** The same moment as HH:MM. The line labels itself with clock times. */
  time: string;
  /**
   * A slot the app keeps, a trigger the user built, or one of their questions
   * standing on its own. The last two are both theirs and both draw as circles;
   * they are distinguished only so a bubble can name a trigger by its label.
   */
  kind: 'slot' | 'trigger' | 'ask';
  /**
   * What this point would actually ask, if you opened it now.
   *
   * Carried on the point rather than looked up when tapped, so the bubble that
   * opens is describing the same moment the mark on the line does. A slot's
   * list shrinks as the day is filled in — a question already answered is not
   * one this point is still going to ask.
   *
   * Each carries the kind its answer files as, so a question can be answered
   * where it is read rather than only inside the check-in — the rail's
   * microphone needs to know which section it is recording into.
   */
  questions: CheckQuestion[];
  /**
   * What was actually filed in this slot's hours, newest last.
   *
   * The rail used to show only what a point would still ask, which made an
   * answered check-in look empty rather than done — the questions were gone
   * and nothing stood where the answers had. These are the same records the
   * day timeline lists, attributed to the point whose hours they fall in.
   */
  entries: CheckPointEntry[];
  status: CheckPointStatus;
};

/** One filed record, as the rail shows it. */
export type CheckPointEntry = { id: string; time: string; title: string; detail?: string };

/** A question a point is still holding, and where its answer goes. */
export type CheckQuestion = { text: string; type: EntryType };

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
export function checkPoints(
  state: State,
  now: Date = new Date(),
  on?: string,
  /**
   * The day's timeline, when the caller already has it. The Timeline screen
   * builds this to draw the day and would otherwise pay for it twice on every
   * render — once for the list, once for the rail.
   */
  timeline?: TimelineEvent[],
): CheckPoint[] {
  const date = on ?? dayKey(now);
  const live = date === dayKey(now);
  const answered = new Set(answeredOn(state, date));
  /**
   * A day that is not today is a day that is over.
   *
   * Read through the live clock, yesterday evening would come back as `ahead`
   * and yesterday afternoon as `now` — the rail describing a day you cannot
   * reach as though you were still standing in it. So a past day runs its
   * clock to the end: nothing on it is coming, and whatever went unanswered
   * stayed that way.
   */
  const current = live ? slotOf(now) : null;
  const clock = live ? now.getHours() * 60 + now.getMinutes() : 24 * 60;

  /**
   * How many check-ins have opened since this point was due.
   *
   * What separates "missed" from "overdue": one slot gone by is a thing you
   * have not got to, two is a thing that is being skipped. Counted in slots
   * rather than minutes so it means the same in the morning, where they are
   * seven hours apart, as in the evening, where they are three.
   */
  const slotsSince = (at: number) =>
    SLOT_START.filter(([, start]) => start > at && start <= clock).length;

  const statusOf = (done: boolean, at: number, isCurrentSlot: boolean): CheckPointStatus => {
    if (done) return 'done';
    // Before the clock test: the night slot opens at 22:00 and runs past
    // midnight, so at 01:00 it is the current slot despite `at` being ahead.
    if (isCurrentSlot) return 'now';
    if (at > clock) return 'ahead';
    return slotsSince(at) >= 2 ? 'overdue' : 'missed';
  };

  /**
   * The day's filed records, per slot.
   *
   * Timeless entries — a mood carries a day but no clock — are left out
   * rather than parked on an arbitrary point: the rail would be claiming an
   * hour the record does not have. They are still listed in the day timeline.
   */
  const filed = new Map<Slot, CheckPointEntry[]>();
  for (const event of timeline ?? buildTimeline(state)) {
    if (event.date !== date || !event.time) continue;
    const slot = slotAtTime(event.time);
    const list = filed.get(slot) ?? [];
    list.push({ id: event.id, time: event.time, title: event.title, detail: event.detail });
    filed.set(slot, list);
  }
  for (const list of filed.values()) list.sort((a, b) => a.time.localeCompare(b.time));

  const slots: CheckPoint[] = SLOT_START.map(([slot, at]) => ({
    key: `slot:${slot}`,
    label: SLOT_LABEL[slot],
    at,
    time: fromMinutes(at),
    kind: 'slot' as const,
    status: statusOf(answered.has(slotSeenId(slot)), at, slot === current),
    questions: slotQuestions(state, slot, date),
    entries: filed.get(slot) ?? [],
  }));

  const times = askTimes(state);

  /**
   * The user's triggers, at the moment each one fires.
   *
   * Only the ones with a clock answer. A place trigger — "twenty minutes after
   * you reach the gym" — has no position on a day rail, because the day does
   * not know whether you will go; it lives in the Triggers list instead, and
   * putting it at some invented o'clock would be the rail claiming to know
   * something it does not.
   */
  const spoken = new Set<string>();
  // Midday of the day being drawn, so the weekday is right whatever the clock
  // says — `on` is already taken by this function's own parameter.
  const dayOf = new Date(`${date}T12:00:00`);

  const triggers: CheckPoint[] = state.triggers
    // Its routine counts too — a rail drawing points for a switched-off
    // routine would be promising check-ins that are never going to arrive.
    .filter((trigger) => triggerLive(state, trigger) && runsOn(trigger.days, dayOf))
    .map((trigger) => ({ trigger, line: describe(state, trigger) }))
    .filter(({ line }) => line.at !== null)
    .map(({ trigger, line }) => {
      const at = minutesOfDay(line.at as string);
      const questions = trigger.askIds
        .map((id) => state.asks.find((a) => a.id === id))
        .filter((a): a is NonNullable<typeof a> => !!a);
      // A question raised by a trigger is not also a mark of its own: it would
      // be the same question twice at the same minute.
      for (const q of questions) spoken.add(q.id);
      return {
        key: `trigger:${trigger.id}`,
        label: trigger.label,
        at,
        time: line.at as string,
        kind: 'trigger' as const,
        status: statusOf(
          questions.length > 0 && questions.every((q) => answered.has(askId(q.id))),
          at,
          false,
        ),
        questions: questions.map((q) => ({ text: q.question, type: q.type })),
        // Left empty on purpose: a record filed near a trigger is already
        // shown against the slot whose hours it falls in, and claiming it here
        // too would list the same entry twice on one day.
        entries: [],
      };
    });

  const asks: CheckPoint[] = state.asks
    .filter((ask) => ask.enabled && runsOn(ask.days, dayOf) && !spoken.has(ask.id))
    .map((ask) => {
      const at = minutesOfDay(times[ask.id] ?? ask.time);
      return {
        key: askId(ask.id),
        label: ask.question,
        at,
        time: fromMinutes(at),
        kind: 'ask' as const,
        status: statusOf(answered.has(askId(ask.id)), at, false),
        questions: [{ text: ask.question, type: ask.type }],
        // As with a trigger: the slot holding this hour already lists it.
        entries: [],
      };
    });

  return [...slots, ...triggers, ...asks].sort((a, b) => a.at - b.at);
}

/**
 * The questions one trigger raises, whatever the clock says.
 *
 * `pendingPrompts` is a function of the time of day, which is right for
 * everything the app schedules for itself and wrong for a fence. Arriving at
 * the gym at nine in the morning is exactly as much a reason to be asked as
 * arriving at six, and the clock time a question happens to carry has nothing
 * to do with why it is being asked this time. So the trigger's set is taken
 * whole and put at the head of the check-in.
 *
 * Answered ones are still dropped: a fence you cross twice in a day should not
 * re-ask what you already wrote the first time.
 */
export function triggerPrompts(
  state: State,
  triggerId: string,
  now: Date = new Date(),
): Prompt[] {
  const trigger = state.triggers.find((t) => t.id === triggerId);
  if (!trigger) return [];

  const skipped = new Set(answeredOn(state, dayKey(now)));

  const raised = trigger.label ? `Raised by ${trigger.label}.` : 'You asked to be asked here.';

  /**
   * The labels the routine this trigger belongs to puts on everything it
   * raises — see `Routine.tagIds`.
   *
   * Read here rather than copied onto the trigger when it joins, so a label
   * added to the routine reaches the triggers already in it, and taking one
   * off takes it off all of them. A trigger in no routine contributes nothing.
   */
  const fromRoutine = trigger.routineId
    ? state.routines.find((r) => r.id === trigger.routineId)?.tagIds
    : undefined;

  return trigger.askIds
    .map((id): Prompt | null => {
      const ask = state.asks.find((a) => a.id === id);
      if (ask) {
        if (!ask.enabled) return null;
        return {
          id: askId(ask.id),
          question: ask.question,
          hint: raised,
          domain: PERSONAL_TYPES.includes(ask.type)
            ? ('personal' as Domain)
            : ('professional' as Domain),
          type: ask.type,
          withEmotion: ask.type === 'meal',
          tagIds: answerTags(state, askTags(state, ask), trigger.tagIds, fromRoutine),
        };
      }

      // One of the app's own, attached to this trigger from the Questions
      // screen. It keeps its own id, so answering it here marks the same
      // question answered as the check-in would have.
      const builtIn = builtInById(id);
      if (!builtIn) return null;
      return {
        ...builtIn,
        hint: builtIn.hint ?? raised,
        tagIds: answerTags(state, trigger.tagIds, fromRoutine),
      };
    })
    .filter((prompt): prompt is Prompt => !!prompt)
    .filter((prompt) => !skipped.has(prompt.id));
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

/**
 * What one slot still has to ask on a given day.
 *
 * The same rule `pendingPrompts` runs, minus the clock: it answers "what would
 * this slot ask", not "what is due right now", which is what lets a point later
 * in the day say what it is holding before it gets there. The two always-asked
 * questions close the list here as they do everywhere else.
 */
export function slotQuestions(state: State, slot: Slot, date: string = dayKey()): CheckQuestion[] {
  const skipped = new Set(answeredOn(state, date));
  const own = CANDIDATES.filter(
    (c) => c.slots.includes(slot) && c.missing(state, date) && !skipped.has(c.id),
  ).map((c) => ({ text: c.question, type: c.type }));
  return [...own, ...ALWAYS.map((p) => ({ text: p.question, type: p.type }))];
}

// ── the week as a strip ─────────────────────────────────────────────────

export type DayCheckIns = {
  /** YYYY-MM-DD. */
  date: string;
  /** One letter for the weekday column. */
  initial: string;
  /** Slots closed that day, out of `SLOTS.length`. */
  done: number;
  total: number;
  isToday: boolean;
  /** Days ahead of today have nothing to report and are drawn as blanks. */
  future: boolean;
};

/**
 * The last week of check-ins, oldest first, ending on today.
 *
 * The day rail above it answers "where am I in today"; this answers "have I
 * been keeping this up", which is the question a journal is actually for and
 * the one a single day can never show. Read from `state.answered`, the same
 * per-day record the check-in writes its slot markers into — so it costs
 * nothing to keep and cannot disagree with the rail.
 */
export function weekCheckIns(
  state: State,
  now: Date = new Date(),
  /**
   * The last day in the strip. Defaults to today, and only moves when the
   * screen has been swiped back past a week — a picker that cannot show the
   * day it is pointing at is worse than one that has slid off today.
   */
  endOn?: string,
): DayCheckIns[] {
  const today = dayKey(now);
  const end = new Date(`${endOn ?? today}T12:00:00`);
  const out: DayCheckIns[] = [];

  for (let back = 6; back >= 0; back--) {
    const at = new Date(end);
    at.setDate(at.getDate() - back);
    const date = dayKey(at);
    const marks = new Set(state.answered[date] ?? []);
    out.push({
      date,
      initial: WEEK_INITIAL[at.getDay()],
      done: SLOTS.filter((slot) => marks.has(slotSeenId(slot))).length,
      total: SLOTS.length,
      isToday: date === today,
      future: false,
    });
  }

  return out;
}

const WEEK_INITIAL = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/**
 * Everything still unanswered on a given day, for filling a day back in.
 *
 * `pendingPrompts` answers "what is due right now" and is bounded by a budget,
 * because it feeds a check-in you are being interrupted by. This is the other
 * situation: you have gone looking for a day you missed, and a cap on how much
 * you may fill in would be the app rationing your own journal back to you. So
 * every slot's questions, no budget, and nothing already answered that day.
 *
 * The always-asked pair is filtered here, unlike today, where being asked twice
 * is the point — yesterday is finished, and a name recorded then is recorded.
 */
/**
 * How many questions that day actually put to you and never got an answer to.
 *
 * Not the same number as `promptsFor`, and deliberately: that one is every
 * question a day could still be filled in with, which for a day you spent away
 * from the app is the whole catalogue. Printed under a column in the week strip
 * it said the same thing under every column — eleven, eleven, eleven — which is
 * a fact about how many questions exist, not about that day.
 *
 * So this counts only what was raised. Today, that is whatever has come due by
 * now. A day that is over is measured by the check-ins that actually opened on
 * it: a question belonging to a slot you never reached was never asked, and
 * counting it as unanswered is the app inventing a debt you were never told
 * about. A day you did not open the app at all owes nothing.
 *
 * The two always-asked questions count once, and only on a day something
 * opened — they are asked at every check-in, so a day with no check-in never
 * asked them either.
 */
export function unansweredOn(state: State, date: string, now: Date = new Date()): number {
  if (date === dayKey(now)) return pendingPrompts(state, now).length;

  const marks = answeredOn(state, date);
  const seen = SLOTS.filter((slot) => marks.includes(slotSeenId(slot)));
  if (seen.length === 0) return 0;

  const skipped = new Set(marks);
  const raised = CANDIDATES.filter(
    (c) =>
      c.slots.some((slot) => seen.includes(slot)) && c.missing(state, date) && !skipped.has(c.id),
  );
  return raised.length + ALWAYS.filter((p) => !skipped.has(p.id)).length;
}

export function promptsFor(state: State, date: string): Prompt[] {
  const skipped = new Set(state.answered[date] ?? []);

  const own: Prompt[] = CANDIDATES.filter((c) => c.missing(state, date))
    .map(({ slots: _slots, missing: _missing, ...prompt }) => prompt)
    .filter((p) => !skipped.has(p.id));

  return [...own, ...ALWAYS.filter((p) => !skipped.has(p.id))];
}
