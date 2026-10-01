import type { DaySummary, State } from '../types';
import { clockNow, dayKey, minutesOfDay } from './date';
import type { TimelineEvent } from './timeline';

/**
 * The day, read back as a few lines once it is over.
 *
 * Every other AI call in this app looks at one capture: a sentence is
 * classified, a spoken paragraph is split, one meeting is given a heading. This
 * is the only one that reads the day whole, and that is the whole of why it is
 * worth having — a day is a dozen rows filed hours apart, and the thing nobody
 * can see by scrolling them is what they add up to.
 *
 * It writes nothing the day does not already say. The rules are `summary`'s,
 * for the same reason: a journal that invents a fact is worth less than no
 * journal, and a month later the reader cannot tell the invented half from the
 * recorded one.
 */

/**
 * What "the end of the day" is, and why it is not "nothing left to answer".
 *
 * The obvious reading of a finished day is that its questions have all been
 * dealt with, and `pendingPrompts` is right there to be asked. It cannot be
 * used: the always-asked pair closes every check-in whether or not it has been
 * answered, so that queue is never empty and a day would never once qualify.
 *
 * So a day is done when it is over, which is a fact about the clock rather
 * than about the queue. `reminders.evening` is the hour the reader themselves
 * set as the end of their day — renameable, and set as late as somebody
 * finishing a night shift needs — which makes it the one honest boundary in
 * the journal. A day before today is over whatever hour it is now.
 */
export function dayIsDone(
  state: State,
  date: string,
  events: TimelineEvent[],
  now: Date = new Date(),
): boolean {
  // A day with one thing in it is already its own summary, and a day with
  // nothing in it has nothing to say.
  if (events.length < MIN_ENTRIES) return false;

  const today = dayKey(now);
  // A day that has not happened cannot be summarised, however the picker got
  // there.
  if (date > today) return false;
  if (date < today) return true;

  return minutesOfDay(clockNow(now)) >= minutesOfDay(state.reminders.evening);
}

/** A day with one entry is already its own summary. */
const MIN_ENTRIES = 2;

/**
 * The most of a day worth sending, in rows and in characters.
 *
 * Both, because they fail differently: forty rows of one word is a cheap
 * request and two rows holding a transcript each is not.
 */
const MAX_ENTRIES = 40;
const MAX_CHARS = 3000;

const MAX_HEADLINE = 60;
const MAX_LINES = 4;
const MAX_SUMMARY = 600;

/** Below this the model is guessing at what the day was, and says so. */
const MIN_CONFIDENCE = 0.6;

/**
 * The day as the model reads it: one row per entry, oldest first.
 *
 * Oldest first even though the list on screen runs the other way. This is the
 * day being narrated rather than scanned, and a day told backwards reads as a
 * day where every consequence arrives before its cause.
 *
 * The clock is on each row because when something happened is half of what it
 * means — a meal at 16:40 and a meal at 12:00 are different facts about a day
 * — and an entry with no clock says so rather than being given a plausible one.
 */
export function linesFor(events: TimelineEvent[]): string {
  const oldestFirst = [...events].sort((a, b) => {
    if (!a.time || !b.time) return a.time ? 1 : b.time ? -1 : 0;
    return a.time.localeCompare(b.time);
  });

  const rows: string[] = [];
  let spent = 0;

  for (const event of oldestFirst.slice(0, MAX_ENTRIES)) {
    // The scales come after the words rather than inside them: they left the
    // detail line when the row started drawing them against the clock, and a
    // day whose summary forgot how the night felt would be the timeline's
    // layout deciding what the reader is told — see `feelFaces`.
    const said = [event.title, event.detail, event.feels?.join(' '), event.aside]
      .filter(Boolean)
      .join(' — ');
    const row = `${event.time || 'all day'} · ${event.kind} · ${said}`;
    if (spent + row.length > MAX_CHARS) break;
    rows.push(row);
    spent += row.length;
  }

  return rows.join('\n');
}

/**
 * What the day held when a summary was written.
 *
 * A summary is saved so it is not re-bought every time the day is opened, and
 * the moment it is saved it can go stale: an entry filed at midnight, or a
 * meeting whose note was corrected afterwards, makes the saved lines a summary
 * of a day that no longer exists. Comparing this against the day as it now
 * stands is what notices.
 *
 * The text is in it and not only the ids, because editing a record in place
 * changes what the day says without changing what it contains.
 */
export function signatureOf(events: TimelineEvent[]): string {
  let hash = 0;
  for (const event of events) {
    const text = `${event.id}:${event.title}:${event.detail ?? ''}:${(event.feels ?? []).join('')}:${event.aside ?? ''}`;
    for (let i = 0; i < text.length; i += 1) {
      hash = (Math.imul(31, hash) + text.charCodeAt(i)) | 0;
    }
  }
  return `${events.length}:${(hash >>> 0).toString(36)}`;
}

/** Whether a saved summary still describes the day it was written about. */
export function isStale(summary: DaySummary | undefined, events: TimelineEvent[]): boolean {
  return !!summary && summary.signature !== signatureOf(events);
}

/** What the endpoint replies with, before any of it is believed. */
export type RawDaySummary = {
  show?: boolean;
  headline?: unknown;
  summary?: unknown;
  confidence?: unknown;
};

/**
 * The reply, reduced to what can be shown honestly.
 *
 * Null for a low score, for a reply of the wrong shape, and for one with
 * nothing in it — and null costs nothing, because a day with no summary is a
 * day that reads exactly as it did before this existed. Same rule as
 * `normaliseSummary`: every field is re-derived here rather than trusted,
 * since the one thing worse than no summary is a tidy one that says something
 * the day never did.
 */
export function normaliseDaySummary(
  raw: RawDaySummary | null,
  date: string,
  signature: string,
  at: number = Date.now(),
): DaySummary | null {
  if (!raw || raw.show !== true) return null;
  if (toNumber(raw.confidence) < MIN_CONFIDENCE) return null;

  const headline = clean(raw.headline).replace(/[.,;:]+$/, '').slice(0, MAX_HEADLINE).trim();
  const summary = linesOf(raw.summary);
  // A card with a heading and no day under it is a label, not a summary.
  if (!headline || !summary) return null;

  return { date, headline, summary, at, signature };
}

/** The lines of the summary, trimmed of the shapes the prompt forbids. */
function linesOf(value: unknown): string {
  return clean(value)
    .split('\n')
    .map((line) => line.replace(/^[-•*\d.\s]+/, '').trim())
    .filter(Boolean)
    .slice(0, MAX_LINES)
    .join('\n')
    .slice(0, MAX_SUMMARY)
    .trim();
}

const clean = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const toNumber = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
