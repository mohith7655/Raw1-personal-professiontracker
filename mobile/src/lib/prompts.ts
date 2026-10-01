import { answeredOn, answeredToday, dueFollowUps, emotionsFor, mealsFor, nightFor, tasksFor } from '../store';
import {
  PERSONAL_TYPES,
  runsOn,
  type Ask,
  type AskResponseFormat,
  type Domain,
  DEFAULT_SLOT_TIMES,
  type DayPart,
  type EntryType,
  type FlowStep,
  type MealKind,
  type State,
} from '../types';
import { SLOTS, SLOT_LABEL, dayParts, partLabel, type Slot } from './slots';
import { askTimes, asksOnBlock, blockLagMinutes, blocksRaising } from './asks';
import { buildTimeline, type TimelineEvent } from './timeline';
import { describe, triggerLive } from './triggers';
import { clockRaised } from './askClock';
import { askTextAt } from './askText';
import { agoLabel, dayKey, fromMinutes, minutesOfDay } from './date';

/**
 * Time-of-day check-in.
 *
 * Every question the app asks is one somebody wrote. There used to be a
 * catalogue of ten of the app's own — a sleep question at morning, a meal
 * question at midday, two that closed every check-in whatever you had already
 * answered — and they are gone: a journal should ask what its owner wants
 * asked, and a question nobody chose is one nobody answers twice.
 *
 * What is left comes from two places:
 *   1. The user's own questions — set for a time or hung off an anchor.
 *   2. Triggers — questions raised by place or arrival.
 *
 * Both are merged here into a single list, sorted by time, so the check-in
 * sheet can show whatever is due without caring where it came from.
 *
 * Questions already answered today are filtered out. A question answered by a
 * timeline log (e.g. logging a meal manually) is omitted as cleanly as one
 * answered inside the check-in — telling the user what they already recorded
 * being asked twice in one sitting costs the feature its welcome.
 */

// The five parts of a day, re-exported so nothing that already reads them from
// here has to care that they moved.
export { SLOTS, SLOT_LABEL, dayParts, partLabel } from './slots';
export type { Slot } from './slots';

export type Prompt = {
  /** Stable within a day, so a skip can be remembered. */
  id: string;
  question: string;
  /** One line under the question, when the ask needs framing. */
  hint?: string;
  /**
   * The day and minute this question was asked for, where it has one.
   *
   * What a late answer is filed at unless the reader says otherwise — see
   * `CheckIn`'s "When was this?". Breakfast answered at three in the afternoon
   * was stamped three in the afternoon, and breakfast answered the next morning
   * landed on the wrong day altogether. Absent where the moment is the asking
   * itself: a trigger raises its question as you arrive.
   */
  due?: { date: string; time: string };
  domain: Domain;
  type: EntryType;
  /** Set on a follow-up: which person it is about. */
  personId?: string;
  /** Set on a meal question: which sitting it is about. */
  mealKind?: MealKind;
  /** The answer carries the emotion grid under its own input. */
  withEmotion?: boolean;
  /** The answer carries the energy scale under its own input. */
  withEnergy?: boolean;
  /** Format of the answer: text/voice, yesno, rating, energy, or choice options. */
  responseFormat?: AskResponseFormat;
  /**
   * Every format the question asks for, the single one above being its first.
   *
   * Carried rather than derived. It was declared here and never filled in, so
   * a question set to be answered two ways — words *and* a scale — reached the
   * check-in as whichever one happened to be first, and the rest of the row of
   * chips the builder calls "CAN SELECT MULTIPLE" did nothing at all.
   */
  responseFormats?: AskResponseFormat[];
  /** Custom options / choices attached to the question. */
  options?: string[];
  /** A glyph per choice, by label — see `Ask.optionEmoji`. */
  optionEmoji?: Record<string, string>;
  /** Whether an answer may carry one of the choices or several. */
  choiceMode?: 'one' | 'many';
  followUpYes?: string;
  followUpNo?: string;
  followUpMap?: Record<string, string>;
  flowMode?: 'simple' | 'flow';
  flowSteps?: FlowStep[];
  /** Labels copied to the answer when it is saved. */
  tagIds?: string[];
  /**
   * The routine that raised it, copied to the answer when it is saved.
   *
   * Separate from `tagIds` even though a routine's own tags already reach the
   * answer through them: those say what the answer is about, and this says
   * which part of the day produced it. Rolling the two together would make a
   * routine indistinguishable from a label someone happened to apply by hand.
   */
  routineId?: string;
};

/** The labels that are still valid, deduplicated before an answer is saved. */
function answerTags(state: State, ...sets: (string[] | undefined)[]): string[] {
  const known = new Set(state.tags.map((tag) => tag.id));
  return [...new Set(sets.flatMap((ids) => ids ?? []).filter((id) => known.has(id)))];
}

/**
 * Whether a built-in's routine is standing in the way of it being asked.
 *
 * Three ways it can be, and all three are the routine doing its job: it is
 * switched off, it does not run today, or it has been deleted out from under
 * the question. The last is the interesting one — `removeRoutine` takes the
 * triggers and time slots inside it, but a question is not inside it, and one
 * pointing at a routine that no longer exists should go back to being asked by
 * the clock rather than go quiet forever.
 */
export function routineSilences(state: State, date: string, routineId?: string): boolean {
  if (!routineId) return false;
  const routine = state.routines.find((r) => r.id === routineId);
  if (!routine) return false;
  if (!routine.enabled) return true;
  // `runsOn` reads a Date, and the day being asked about is the one that
  // decides — a Monday routine says nothing about the Sunday being filled in.
  return !runsOn(routine.days, new Date(`${date}T12:00:00`));
}

/** A question's category files its answer alongside its finer labels. */
function askTags(state: State, ask: { categoryId?: string; tagIds?: string[] }): string[] {
  return answerTags(state, ask.categoryId ? [ask.categoryId] : undefined, ask.tagIds);
}

/**
 * A question as the check-in puts it, before anything says what raised it.
 *
 * The clock, a trigger, a block and a day being filled in each ask a question,
 * and each used to spell out this object for itself — four copies of which
 * fields a prompt carries, any one of which could forget a field and ask the
 * same question a different way. They add only what they alone know on top: a
 * hint, a trigger's or a routine's labels, the routine it came out of. The
 * Questions screen's preview reads it too, so what it shows is what is asked.
 *
 * `date` is the day it is being asked on, which with the question's own hour
 * is its `due` — a question the clock does not raise has no hour to give, and
 * the block that does raise it supplies one.
 */
export function promptOf(state: State, ask: Ask, date: string = dayKey()): Prompt {
  return {
    id: askId(ask.id),
    question: askTextAt(state, ask),
    ...(clockRaised(ask)
      ? { due: { date, time: askTimes(state)[ask.id] ?? ask.time } }
      : {}),
    domain: PERSONAL_TYPES.includes(ask.type) ? 'personal' : 'professional',
    type: ask.type,
    withEmotion: ask.withEmotion ?? ask.type === 'meal',
    withEnergy: ask.withEnergy,
    responseFormat: ask.responseFormat,
    responseFormats: ask.responseFormats,
    options: ask.options,
    optionEmoji: ask.optionEmoji,
    choiceMode: ask.choiceMode,
    // Written in the builder, kept by the library, drawn by the check-in — and
    // copied by none of the four, so the check-in never once showed one.
    followUpYes: ask.followUpYes,
    followUpNo: ask.followUpNo,
    followUpMap: ask.followUpMap,
    flowMode: ask.flowMode,
    flowSteps: ask.flowSteps,
    tagIds: askTags(state, ask),
    routineId: ask.routineId,
  };
}

/**
 * How many questions one check-in may ask — a budget a due follow-up draws
 * from first.
 *
 * Two, because four questions is the ceiling of what gets answered rather than
 * dismissed, and a pair of standing ones used to be added on top of every
 * check-in. Those are gone: the app has no questions of its own any more, so
 * this is the whole page rather than the half of it that varied. Nothing is
 * dropped by the cap, only deferred — what does not fit is still missing at the
 * next check-in, which is where it gets asked.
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

/**
 * When each part of the day begins, in minutes, earliest first.
 *
 * Read off the journal rather than fixed here, because these are the reader's
 * hours and not the app's — see `SlotTimes`. Sorted, because they are the
 * user's to set and nothing stops them putting the evening before lunch; the
 * lookup below reads them in order and would answer nonsense otherwise.
 */
export function slotStarts(state?: State): [Slot, number][] {
  return dayParts(state).map((part): [Slot, number] => [
    part.id as Slot,
    minutesOfDay(part.time),
  ]);
}

/** The part of the day a minute falls in — the last one to have started. */
function slotAtMinute(clock: number, state?: State): Slot {
  const starts = slotStarts(state);
  let found: Slot | null = null;
  for (const [slot, at] of starts) {
    if (at <= clock) found = slot;
  }
  // Before the first of them is the night before, still running: the last slot
  // of a day is the one that crosses midnight, which is why 01:00 is night and
  // not morning-that-has-not-started.
  return found ?? starts[starts.length - 1][0];
}

export function slotOf(now: Date = new Date(), state?: State): Slot {
  return slotAtMinute(now.getHours() * 60 + now.getMinutes(), state);
}

/**
 * The slot a clock time falls in — the same hours `slotOf` reads, against an
 * HH:MM rather than a Date, so a filed entry can be placed on the rail beside
 * the check-in it answers.
 */
export function slotAtTime(time: string, state?: State): Slot {
  const at = minutesOfDay(time);
  if (!Number.isFinite(at)) return 'night';
  return slotAtMinute(at, state);
}



/** The line above the question — says why the app is asking now. */
export const SLOT_GREETING: Record<Slot, string> = {
  morning: 'Good morning',
  midday: 'Midday',
  afternoon: 'This afternoon',
  evening: 'This evening',
  night: 'Before bed',
};

/**
 * Marker recorded once a part's check-in has been shown and closed.
 *
 * Keyed on the part's id, which never changes — so renaming "Morning" keeps
 * every morning already filled in, and only deleting the part loses them.
 */
export const slotSeenId = (slot: string) => `slot:${slot}`;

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
 * The prompt a question's point on the rail asks, by id.
 *
 * A point's key is the question's own id, except on a question riding several
 * blocks, which draws a point per block keyed `ask:<id>@<block>` — and a
 * prompt is the question, whichever block raised it. Handed the key as it
 * was, the check-in found nothing to put first and opened on whatever else
 * the hour had queued.
 */
export const pointPromptId = (key: string) => key.split('@')[0];


/**
 * Every marker that keeps the check-in down today — what turning it back on
 * has to clear to mean anything before tomorrow.
 */
export const silencingIds = (): string[] => [DISMISSED_ID, ...SLOTS.map(slotSeenId)];

/**
 * Marker for a question waved past on purpose.
 *
 * Kept apart from the plain "answered" mark because the two mean different
 * things to a question that comes round again. Answering "Did you meet someone
 * today?" is not a reason to stop asking — a second meeting is a second
 * record. Tapping Skip is the opposite: it is the user saying
 * not today, and it was being written to the same list as an answer, where the
 * one reader that had to tell them apart could not. Hence a mark of its own.
 *
 * Filed alongside the plain id rather than instead of it, so everything that
 * only asks "was this dealt with" keeps reading one list and needs no change.
 */
export const skippedId = (promptId: string) => `skip:${promptId}`;

/**
 * Whether a mark in `state.answered` is a question that was actually answered.
 *
 * That list holds three other things — a slot the day reached, a check-in
 * dismissed, and now a skip — so counting it raw credits a day for having had
 * a morning and for the questions it refused.
 */
export function isAnswerMark(mark: string): boolean {
  return !mark.startsWith('skip:') && !silencingIds().includes(mark);
}

/**
 * The questions worth asking right now.
 *
 * Priority, highest first: the user's own questions whose time has come, then
 * the ones a routine's blocks raise, then due follow-ups. They share one budget
 * of `MAX_SLOT_PROMPTS`, so the page is the same length however busy the day is
 * — what does not fit is not dropped, it is still due at the next check-in.
 *
 * It can come back empty, and that is a real answer rather than a fault: every
 * question here is one the user wrote, so a journal with none due at this hour
 * has nothing to ask. Two standing questions used to close every check-in and
 * kept the queue full; without them, a caller that opens a sheet on the
 * strength of this has to check it got something first. The bell learned that
 * the hard way — see `inbox`.
 */
export function pendingPrompts(
  state: State,
  now: Date = new Date(),
  focusPromptId?: string,
): Prompt[] {
  const slot = slotOf(now, state);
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
        // Nothing on the clock raises this one — a routine's blocks do, or a
        // fence, or a trigger — and the hour it carries is only a fallback
        // nobody chose. Raising it here would ask it twice: once when the
        // thing that owns it comes round, and once at that fallback hour.
        clockRaised(ask) &&
        // Not due today is not the same as not due yet: a Monday question is
        // not waiting on a Thursday, it simply is not this day's business.
        runsOn(ask.days, now) &&
        minutesOfDay(times[ask.id] ?? ask.time) <= clock,
    )
    .map((ask) => ({
      ...promptOf(state, ask, date),
      hint: `You asked to be asked at ${times[ask.id] ?? ask.time}.`,
    }))
    .filter((p) => !skipped.has(p.id));

  /**
   * Questions raised by a routine's blocks, once their moment has passed.
   *
   * These carry no clock of their own, so the list above skips them — but they
   * are still owed, and the app cannot rely on a notification having been seen
   * to know it. Reading the blocks directly means opening the app at any hour
   * shows what the day has actually asked for, whether or not a nudge arrived.
   *
   * `blockPrompts` already answers per block: whether its routine runs today,
   * whether the lag is up, and what has been answered.
   */
  const fromBlocks: Prompt[] = state.breaks.slots.flatMap((slot) =>
    blockPrompts(state, slot.id, now),
  );

  const allFollowUps: Prompt[] = dueFollowUps(state, now.getTime())
    .filter((person) => !skipped.has(`follow-up:${person.id}`))
    .map((person) => ({
      id: `follow-up:${person.id}`,
      question: `Did you follow up with ${person.name}?`,
      hint: `Met ${agoLabel(person.date)} · ${person.note}`,
      domain: 'personal' as Domain,
      type: 'person' as EntryType,
      personId: person.id,
    }));
  const focusedFollowUp = allFollowUps.find((prompt) => prompt.id === focusPromptId);
  const followUps = focusedFollowUp
    ? [focusedFollowUp]
    : allFollowUps.slice(0, MAX_FOLLOW_UP_PROMPTS);

  // One budget, spent in priority order. Slicing the joined list rather than
  // each part keeps the total fixed however the day is made up. A question can
  // reach this from both lists — its own clock and a block it sits on — and is
  // one question either way.
  const queue = [...timed, ...fromBlocks, ...followUps];
  const seen = new Set<string>();
  const unique = queue.filter((prompt) => !seen.has(prompt.id) && seen.add(prompt.id));
  const focused = unique.find((prompt) => prompt.id === focusPromptId);
  return focused
    ? [focused, ...unique.filter((prompt) => prompt.id !== focusPromptId).slice(0, MAX_SLOT_PROMPTS - 1)]
    : unique.slice(0, MAX_SLOT_PROMPTS);
}


// ── the day as a line ───────────────────────────────────────────────────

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
  const current = live ? slotOf(now, state) : null;
  const clock = live ? now.getHours() * 60 + now.getMinutes() : 24 * 60;

  /**
   * How many check-ins have opened since this point was due.
   *
   * What separates "missed" from "overdue": one slot gone by is a thing you
   * have not got to, two is a thing that is being skipped. Counted in slots
   * rather than minutes so it means the same in the morning, where they are
   * seven hours apart, as in the evening, where they are three.
   */
  const starts = slotStarts(state);
  const slotsSince = (at: number) =>
    starts.filter(([, start]) => start > at && start <= clock).length;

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
    const slot = slotAtTime(event.time, state);
    const list = filed.get(slot) ?? [];
    list.push({ id: event.id, time: event.time, title: event.title, detail: event.detail });
    filed.set(slot, list);
  }
  for (const list of filed.values()) list.sort((a, b) => a.time.localeCompare(b.time));

  const slots: CheckPoint[] = starts.map(([slot, at]) => ({
    key: `slot:${slot}`,
    label: partLabel(state, slot),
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
      // The questions are listed here because tapping this point raises them,
      // and each still gets a mark of its own further down. That used to be
      // read as drawing the same thing twice, and it was, while a trigger
      // owned its questions' clocks — they landed on the identical minute. A
      // question keeps the time it was given now, so the two marks are two
      // different moments and the rail has to show both: the hour it nudges
      // you, and the hour this trigger would raise it again.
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
        questions: questions.map((q) => ({ text: askTextAt(state, q), type: q.type })),
        // Left empty on purpose: a record filed near a trigger is already
        // shown against the slot whose hours it falls in, and claiming it here
        // too would list the same entry twice on one day.
        entries: [],
      };
    });

  /**
   * The user's own questions, each at the moment it is actually due.
   *
   * One point per question was only ever right for the ones the clock raises.
   * A question a routine's blocks raise has no hour of its own — `Ask.time`
   * holds `FALLBACK_TIME`, an hour nobody chose — so it was drawn at eight in
   * the evening, on a rail whose whole job is saying when things happen. The
   * form promised "fifteen minutes after each Work block", the notification
   * now arrives then, and the picture said 20:00.
   *
   * So it takes one point per block it rides, at the minute the lag actually
   * lands on — the same `blockLagMinutes` the scheduler and the composer's
   * preview both read, so the three cannot disagree.
   *
   * A question raised by neither the clock nor a block is raised by a trigger
   * or a fence, and both of those have points of their own: drawing it here as
   * well would put a second mark on the rail for one question, at an hour that
   * is once again only a fallback.
   */
  const askPoint = (ask: Ask, at: number, key: string): CheckPoint => ({
    key,
    label: ask.question,
    at,
    time: fromMinutes(at),
    kind: 'ask' as const,
    status: statusOf(answered.has(askId(ask.id)), at, false),
    // Labelled by the name above, and listing what it will actually
    // ask — see `askText`.
    questions: [{ text: askTextAt(state, ask), type: ask.type }],
    // As with a trigger: the slot holding this hour already lists it.
    entries: [],
  });

  const asks: CheckPoint[] = state.asks
    .filter((ask) => ask.enabled && runsOn(ask.days, dayOf))
    .flatMap((ask) => {
      if (clockRaised(ask)) {
        const at = minutesOfDay(times[ask.id] ?? ask.time);
        return [askPoint(ask, at, askId(ask.id))];
      }

      // A block whose routine is off today raises nothing, and a rail drawn
      // for a Saturday should not promise a weekday's questions.
      // Every block that raises it, which on a routine none of whose blocks
      // lists it is all of them — see `blocksRaising`.
      const riding = blocksRaising(state, ask).filter(
        (slot) => !routineSilences(state, date, slot.routineId),
      );

      return riding.map((slot) =>
        askPoint(
          ask,
          blockLagMinutes(slot, ask.blockAfter ?? 0),
          // One question on three blocks is three moments, and the component
          // keys everything it opens by this.
          riding.length > 1 ? `${askId(ask.id)}@${slot.id}` : askId(ask.id),
        ),
      );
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
          ...promptOf(state, ask),
          // Asked as you arrive, so the arrival is the moment: no hour to offer.
          due: undefined,
          hint: raised,
          tagIds: answerTags(state, askTags(state, ask), trigger.tagIds, fromRoutine),
          // The trigger's routine first: a question assigned to one routine
          // but raised by a trigger in another came out of the trigger's, and
          // that is the part of the day the answer actually belongs to.
          routineId: trigger.routineId ?? ask.routineId,
        };
      }

      // An id that is not one of the user's questions is one left behind by a
      // question since deleted. There is nothing else it could name — the
      // app's own catalogue is gone — so there is nothing to ask.
      return null;
    })
    .filter((prompt): prompt is Prompt => !!prompt)
    .filter((prompt) => !skipped.has(prompt.id));
}

/**
 * The questions one block of a routine asks.
 *
 * The same resolution `triggerPrompts` does, against a block instead of a
 * trigger: a block is a moment in a routine, and a moment that can raise
 * questions is what a trigger already is — the only real difference is which
 * row of the journal holds the ids.
 *
 * The routine's own tags reach the answers here too, through the routine that
 * owns the block rather than through a trigger. A block whose routine is off
 * raises nothing: the switch is over everything the routine does, and a nudge
 * that still asked would be the switch not working.
 *
 * A question carrying a lag (`Ask.blockAfter`) is held back until that many
 * minutes past the edge of the block it counts from — the end for an "after"
 * on a block that has one, the start otherwise, see `blockLagMinutes`. Held
 * back rather than dropped: it joins the block's list the moment its lag is up
 * and stays there for the rest of the day, so the one nudge that carries it
 * cannot arrive before it and leave it unasked until tomorrow.
 */
export function blockPrompts(state: State, slotId: string, now: Date = new Date()): Prompt[] {
  const slot = state.breaks.slots.find((s) => s.id === slotId);
  if (!slot) return [];
  // What it lists, and what its routine is owed without listing — see
  // `asksOnBlock`. Reading `slot.askIds` alone left those never asked.
  const ids = asksOnBlock(state, slot);
  if (ids.length === 0) return [];

  const date = dayKey(now);
  if (routineSilences(state, date, slot.routineId)) return [];

  const skipped = new Set(answeredOn(state, date));
  const raised = `Raised by ${slot.label}.`;

  // A lag is counted from the block's own hours, never from when the nudge was
  // opened: it is a property of the question and the block, and measuring it
  // off the delivery would let a notification read an hour late count as a
  // question asked on the dot. Which of the block's hours it counts from is
  // `blockLagMinutes` — an "after" follows the end of a block that has one.
  const clock = now.getHours() * 60 + now.getMinutes();
  // Whether the block is a stretch or a moment, which is the difference
  // between "10 min in" and "10 min after" below.
  const spans = !!(slot.hasEndTime && slot.endTime);

  const fromRoutine = slot.routineId
    ? state.routines.find((r) => r.id === slot.routineId)?.tagIds
    : undefined;

  return ids
    .map((id): Prompt | null => {
      const ask = state.asks.find((a) => a.id === id);
      if (ask) {
        if (!ask.enabled) return null;
        /**
         * Not yet its moment. Returning nothing costs nothing: the block's own
         * nudge carries it, and until then this simply is not the minute the
         * question was written for.
         *
         * A negative lag is the block anticipated — "ten minutes before lunch"
         * — so it opens *earlier* than the block rather than later, and the
         * same one test serves both: the question appears once the clock has
         * passed its own minute, whichever side of the block that falls.
         *
         * No lag is no exception. It was skipped here, as if "with the block"
         * meant "whenever", so a lunch question sat in a check-in opened at a
         * quarter to nine — four hours before the block it asks about.
         */
        const lag = ask.blockAfter ?? 0;
        if (clock < blockLagMinutes(slot, lag)) return null;
        return {
          ...promptOf(state, ask, date),
          // The block's own minute, lag and all — its clock time is a fallback.
          due: { date, time: fromMinutes(blockLagMinutes(slot, lag)) },
          hint:
            lag > 0
              ? // "In" is only true of a moment stretched out. On a block with
                // an end the question follows the whole of it, and saying "10
                // min in" of something asked after five o'clock is the same
                // mistake the arithmetic used to make, printed.
                `${raised} ${lag} min ${spans ? 'after' : 'in'}.`
              : lag < 0
                ? `${raised} ${-lag} min before.`
                : raised,
          tagIds: answerTags(state, askTags(state, ask), fromRoutine),
          routineId: slot.routineId ?? ask.routineId,
        };
      }

      // An id that is not one of the user's questions is one left behind by a
      // question since deleted. There is nothing else it could name — the
      // app's own catalogue is gone — so there is nothing to ask.
      return null;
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
  if (answered.includes(slotSeenId(slotOf(now, state)))) return false;

  return pendingPrompts(state, now).length > 0;
}

/**
 * What one slot still has to ask on a given day.
 *
 * Nothing, now that the app has no questions of its own: a slot is an hour the
 * check-in opens at, and what it asks is whatever the user set for that time.
 * Those arrive through `checkPoints` with their own clock times rather than
 * through the slot, so this is empty by construction.
 *
 * Kept rather than deleted because the rail asks every point what it is
 * holding, and a slot that has nothing is a real answer to that.
 */
export function slotQuestions(_state: State, _slot: Slot, _date: string = dayKey()): CheckQuestion[] {
  return [];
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

  // Only what the user set for that day, and only what a check-in that day
  // actually opened onto. Nothing is owed by the app itself any more.
  const skipped = new Set(marks);
  return state.asks.filter(
    (ask) =>
      ask.enabled !== false &&
      runsOn(ask.days, new Date(`${date}T12:00:00`)) &&
      !skipped.has(askId(ask.id)) &&
      !routineSilences(state, date, ask.routineId),
  ).length;
}

/** Every question a day would ask, whatever the clock says. */
export function promptsFor(state: State, date: string): Prompt[] {
  const skipped = new Set(state.answered[date] ?? []);

  return state.asks
    .filter((ask) => ask.enabled !== false)
    .filter((ask) => runsOn(ask.days, new Date(`${date}T12:00:00`)))
    .map((ask) => promptOf(state, ask, date))
    .filter((p) => !skipped.has(p.id))
    .filter((p) => !routineSilences(state, date, p.routineId));
}
