import { MEAL_KINDS, type Dated, type EntryType, type MealKind } from '../types';
import { clockNow, dayAt, dayKey, epochAt, fromMinutes, shortDate } from './date';
import { normaliseEmotionTags } from './emotion';

/**
 * Turning one spoken paragraph into filed entries.
 *
 * "today I ate a grain bowl, I'm exhausted, and I slept about six hours" is
 * three records in three different places. The model splits it; this module is
 * the part that refuses to trust the split — every field is re-derived or
 * dropped here, so a malformed reply costs entries rather than the journal.
 */

/** An entry the model proposed, resolved to exactly what the store will write. */
export type SpokenEntry = Spoken & {
  /**
   * The id to write it under, when the caller needs to know it in advance.
   *
   * A meeting and the two tasks it left have to be written in one commit, and
   * the tasks have to name the meeting — which means somebody has to know the
   * meeting's id before the commit happens. The caller mints it and hands it
   * in rather than the store minting it and handing it back, because the
   * second half of that is a batch write that has to return a shape. See
   * `fileSorted`.
   */
  id?: string;
  /** The record this one came out of — see `Task.fromId`. */
  fromId?: string;
};

type Spoken =
  | { type: 'sleep'; date: string; text: string; total: number; deep: number }
  | { type: 'emotion'; date: string; text: string; tags: string[] }
  | { type: 'meal'; date: string; time: string; text: string; kind?: MealKind }
  | { type: 'person'; date: string; time: string; text: string }
  /**
   * The two kinds that can be owed by an hour.
   *
   * `Dated` on them rather than a `due` of their own, so a task the assistant
   * sorted out of a paragraph reaches the journal carrying exactly what a task
   * typed at the sheet carries — the hour, whether an hour was chosen at all,
   * the head start, the repeat and how much it matters. Everything else here
   * is a record of something that already happened and has nothing to owe.
   */
  | ({ type: 'idea'; date: string; ts: number; text: string } & Dated)
  | ({ type: 'task'; date: string; ts: number; text: string } & Dated)
  /** `note` is the summary body, when one was kept — see `lib/summary`. */
  | { type: 'meeting'; date: string; time: string; text: string; note?: string };

/**
 * Lower than the 0.7 Smart Tags uses, deliberately.
 *
 * A suppressed Smart Tag costs a chip the user can still pick by hand. A
 * suppressed entry here costs a fact the user said out loud and will never be
 * asked for again — and everything filed is shown back on the way out, so a
 * wrong one is visible rather than silent.
 */
const MIN_CONFIDENCE = 0.6;

/** One paragraph is a day, not a diary. */
const MAX_ENTRIES = 8;

/**
 * A meeting can be a dictated paragraph. Share its limit with summary review so
 * saving either version cannot silently discard words the review showed.
 */
export const MAX_MEETING_TEXT = 4000;

const TYPES: EntryType[] = ['emotion', 'meal', 'sleep', 'person', 'idea', 'task', 'meeting'];

/**
 * When a meal has a sitting but no clock time.
 *
 * Stamping every meal in a day's worth of speech with the moment it was spoken
 * would collapse breakfast, lunch and dinner onto one minute, and the meal log
 * reads in time order.
 */
const MEAL_TIME: Record<MealKind, string> = {
  breakfast: '08:00',
  lunch: '13:00',
  snack: '16:30',
  dinner: '19:30',
};

/**
 * Moves a filed entry onto another day, and onto a given minute if one is said.
 *
 * The splitter dates everything relative to today, because that is what a live
 * recording means. An answer given to a question from a day you are looking
 * back at has to land on that day instead.
 *
 * The minute used to be left alone, on the argument that "I had lunch at one"
 * gave the model a better hour than anything here could. But the answer that
 * comes through here is one the voice sheet showed "When was this?" for, set
 * to a minute on screen — and a record filed at a different minute from the
 * one the screen said is the screen being wrong. Without a `time`, the clock
 * the entry already had is kept, as before.
 */
export function restamp(entry: SpokenEntry, date: string, time?: string): SpokenEntry {
  if (entry.date === date && !time) return entry;
  if (entry.type === 'idea' || entry.type === 'task') {
    // These carry an epoch rather than a clock string, so the day has to be
    // rebuilt around the hour — the one given, or the one it already had.
    const had = new Date(entry.ts);
    const hour =
      time ??
      `${String(had.getHours()).padStart(2, '0')}:${String(had.getMinutes()).padStart(2, '0')}`;
    return { ...entry, date, ts: epochAt(date, hour) };
  }
  // A night and a feeling belong to a day, and have no minute to move.
  if (entry.type === 'sleep' || entry.type === 'emotion') return { ...entry, date };
  return { ...entry, date, ...(time ? { time } : {}) };
}

/**
 * One transcript, filed as the kind the user already picked.
 *
 * The splitter's job is to work out what was said and where it goes. When the
 * kind came from the dial that opened the microphone, the second half of that
 * is already answered — the user said "meeting" before they said a word — and
 * a splitter that files it as an idea instead has overruled them.
 *
 * So this is the floor under that case: whatever was said, filed whole, as the
 * thing that was asked for. It carries no structure the model would have
 * found, which is why it is a fallback rather than the path — but a record in
 * the right section beats a better-shaped one in the wrong section, and beats
 * nothing at all by a good deal more.
 */
export function spokenAs(
  text: string,
  type: EntryType,
  /**
   * The moment being answered for, when it is not now.
   *
   * A question read off the rail belongs to an hour on a day — the Afternoon
   * check-in of the 25th — and answering it at half past midnight on the 26th
   * should not file it at half past midnight on the 26th. The point supplies
   * both; without one, this is a live capture and now is correct.
   */
  at?: { date: string; time: string },
): SpokenEntry | null {
  const words = text.trim().slice(0, type === 'meeting' ? MAX_MEETING_TEXT : 280);
  if (!words) return null;

  const date = at?.date ?? dayKey();
  const time = at?.time ?? clockNow();

  switch (type) {
    case 'emotion':
      // No tags to normalise, so the sentence itself is read for one.
      return { type, date, text: words, tags: normaliseEmotionTags([], words) };
    case 'meal':
      // No sitting: nothing here says which meal it was, and guessing from the
      // clock would file a late lunch as a dinner.
      return { type, date, time, text: words };
    case 'person':
      return { type, date, time, text: words };
    case 'meeting':
      return { type, date, time, text: words };
    case 'idea':
      return { type, date, ts: epochAt(date, time), text: words };
    case 'task':
      return { type, date, ts: epochAt(date, time), text: words };
    case 'sleep':
      // Hours are the whole record and a sentence does not reliably carry
      // them. Nothing is filed rather than a night of zero.
      return null;
  }
}

export function normaliseExtraction(raw: unknown): SpokenEntry[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: SpokenEntry[] = [];

  for (const item of list.slice(0, MAX_ENTRIES)) {
    const entry = normaliseOne(item);
    if (entry) out.push(entry);
  }
  return out;
}

function normaliseOne(raw: unknown): SpokenEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;

  const type = item.type as EntryType;
  if (!TYPES.includes(type)) return null;
  if (toNumber(item.confidence, 0) < MIN_CONFIDENCE) return null;

  const text = String(item.text ?? '').trim().slice(0, type === 'meeting' ? MAX_MEETING_TEXT : 280);
  const date = dayAt(toNumber(item.dayOffset, 0));

  switch (type) {
    case 'sleep': {
      // The hours are the record; without them there is nothing to draw.
      const total = round1(toNumber(item.total, 0));
      if (!(total > 0) || total > 24) return null;
      const deep = Math.min(round1(Math.max(0, toNumber(item.deep, 0))), total);
      return { type, date, text, total, deep };
    }
    case 'emotion': {
      const tags = normaliseEmotionTags(item.tags, text);
      return tags.length ? { type, date, text: text || tags.join(' '), tags } : null;
    }
    case 'meal': {
      if (!text) return null;
      const kind = MEAL_KINDS.includes(item.kind as MealKind) ? (item.kind as MealKind) : undefined;
      return { type, date, time: resolveTime(item.time, date, kind), text, kind };
    }
    case 'person':
    case 'meeting': {
      if (!text) return null;
      return { type, date, time: resolveTime(item.time, date), text };
    }
    case 'idea':
    case 'task': {
      if (!text) return null;
      return { type, date, ts: epochAt(date, resolveTime(item.time, date)), text };
    }
  }
}

/**
 * The clock time an entry lands on.
 *
 * A time the speaker actually named wins; then the sitting a meal implies;
 * then now, but only for today — stamping a note about last Tuesday with this
 * afternoon's clock would put it out of order on its own day.
 */
function resolveTime(raw: unknown, date: string, kind?: MealKind): string {
  const spoken = String(raw ?? '').match(/^(\d{1,2}):(\d{2})$/);
  if (spoken) {
    const minutes = Number(spoken[1]) * 60 + Number(spoken[2]);
    if (minutes >= 0 && minutes < 1440) return fromMinutes(minutes);
  }
  if (kind) return MEAL_TIME[kind];
  return date === dayKey() ? clockNow() : '12:00';
}

function toNumber(raw: unknown, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** One row of the "here is what was filed" list. */
export type SpokenSummary = { label: string; detail: string; when: string };

export function describe(entry: SpokenEntry): SpokenSummary {
  const when =
    entry.date === dayKey()
      ? 'time' in entry
        ? entry.time
        : 'Today'
      : shortDate(entry.date);

  switch (entry.type) {
    case 'sleep':
      return {
        label: 'Sleep',
        detail: entry.deep > 0 ? `${entry.total}h · ${entry.deep}h deep` : `${entry.total}h`,
        when,
      };
    case 'emotion':
      return { label: 'Emotion', detail: entry.tags.join(' · '), when };
    case 'meal':
      return { label: entry.kind ? capitalise(entry.kind) : 'Meal', detail: entry.text, when };
    case 'person':
      return { label: 'Person', detail: entry.text, when };
    case 'idea':
      return { label: 'Idea', detail: entry.text, when };
    case 'task':
      return { label: 'Task', detail: entry.text, when };
    case 'meeting':
      return { label: 'Meeting', detail: entry.text, when };
  }
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
