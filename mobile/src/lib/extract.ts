import { MEAL_KINDS, type EntryType, type MealKind } from '../types';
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
export type SpokenEntry =
  | { type: 'sleep'; date: string; text: string; total: number; deep: number }
  | { type: 'emotion'; date: string; text: string; tags: string[] }
  | { type: 'meal'; date: string; time: string; text: string; kind?: MealKind }
  | { type: 'person'; date: string; time: string; text: string }
  | { type: 'idea'; date: string; ts: number; text: string }
  | { type: 'task'; date: string; ts: number; text: string }
  | { type: 'meeting'; date: string; time: string; text: string };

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

  const text = String(item.text ?? '').trim().slice(0, 280);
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
