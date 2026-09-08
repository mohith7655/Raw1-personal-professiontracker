import { shortDate } from './date';
import type { SpokenEntry } from './extract';

/**
 * Turning a spoken meeting into something readable a week later.
 *
 * A meeting said out loud arrives as one long paragraph — "had a meeting with
 * Juan and we talked about what's the game plan for September and main gist
 * is…" — and that is what used to be filed, whole, as the meeting's title. It
 * is a faithful record and an unreadable one: the day shows a wall of speech
 * where the other rows show a line, and the two facts you actually want back
 * (what it was about, who was in it) are somewhere in the middle of it.
 *
 * So the model is asked for a heading and a few lines, and this module is the
 * part that refuses to trust the answer. Same rule as `extract`: every field is
 * re-derived or dropped here, because the one thing worse than an unreadable
 * record is a tidy one that says something nobody said. Names get the harshest
 * treatment — see `namesIn`.
 */

/** An accepted summary: what it was about, who was there, what was said. */
export type MeetingSummary = {
  /** The subject, in a few words. Never empty — a summary with no title is null. */
  title: string;
  /** Names the transcript actually contains, in the order it contains them. */
  people: string[];
  /** What was said, one point per line. Empty when the title says it all. */
  summary: string;
};

/** What the endpoint replies with, before any of it is believed. */
export type RawSummary = {
  show?: boolean;
  title?: unknown;
  people?: unknown;
  summary?: unknown;
  confidence?: unknown;
};

/**
 * The same floor the endpoint applies, kept here so the app can decline to ask.
 *
 * "Sync with design at four" is already shorter than any heading of it would
 * be. Summarising it would spend a round trip to replace the speaker's words
 * with the model's, which is the wrong trade at every length — the summary
 * only earns its place once the transcript is too long to read at a glance.
 */
const MIN_CHARS = 180;

/** Below this the model is guessing at what the meeting was, and says so. */
const MIN_CONFIDENCE = 0.6;

const MAX_TITLE = 70;
const MAX_LINES = 4;
const MAX_SUMMARY = 700;
const MAX_PEOPLE = 6;

/**
 * How much of a transcript is filed when the transcript is what you chose.
 *
 * Far past `spokenAs`'s 280, which is a sentence-length cap meant for a note.
 * A meeting kept as spoken is being kept precisely because the words matter,
 * and clipping it mid-sentence at 280 would file a record that stops talking
 * halfway through — while the screen that offered the choice showed all of it.
 */
const MAX_TRANSCRIPT = 4000;

export const worthSummarising = (text: string) => text.trim().length >= MIN_CHARS;

/**
 * The reply, reduced to what the transcript supports.
 *
 * Returns null for anything that cannot be shown honestly — a low score, no
 * title, a reply of the wrong shape. Null means the capture files the way it
 * always did, which is why every failure here is cheap.
 */
export function normaliseSummary(raw: RawSummary | null, transcript: string): MeetingSummary | null {
  if (!raw || raw.show !== true) return null;
  if (toNumber(raw.confidence) < MIN_CONFIDENCE) return null;

  const title = clean(raw.title).replace(/[.,;:]+$/, '').slice(0, MAX_TITLE).trim();
  if (!title) return null;

  return { title, people: namesIn(raw.people, transcript), summary: linesOf(raw.summary) };
}

/**
 * The heading: what it was about, when it was, and who it was with.
 *
 * "September game plan · 3 SEP · with Juan". The date is in it even though the
 * timeline already groups by day, because this line travels — it is the
 * meeting's title everywhere the record is shown, and a heading that only
 * makes sense in one list is not a heading.
 */
export function headingOf(summary: MeetingSummary, date: string): string {
  const parts = [summary.title, shortDate(date)];
  if (summary.people.length > 0) parts.push(`with ${listOf(summary.people)}`);
  return parts.join(' · ');
}

/** "Juan"; "Juan and Ana"; "Juan, Ana and Priya". */
export function listOf(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Which of the two versions is filed. */
export type Version = 'summary' | 'transcript';

/**
 * The meeting as it will be stored, for whichever version was chosen.
 *
 * Built here rather than by the caller so that the screen offering the choice
 * and the record it writes cannot drift apart: what is previewed is this, and
 * what is filed is this.
 */
export function meetingOf(
  version: Version,
  summary: MeetingSummary,
  transcript: string,
  at: { date: string; time: string },
): SpokenEntry {
  const words = transcript.trim().slice(0, MAX_TRANSCRIPT);
  if (version === 'transcript') {
    return { type: 'meeting', date: at.date, time: at.time, text: words };
  }
  return {
    type: 'meeting',
    date: at.date,
    time: at.time,
    text: headingOf(summary, at.date),
    // The transcript is not kept alongside the summary. The choice on the
    // screen is which record you want, and quietly storing both would make the
    // question decorative — and file the wall of speech anyway.
    ...(summary.summary ? { note: summary.summary } : {}),
  };
}

/**
 * The names the model returned that the transcript actually contains.
 *
 * The single most damaging thing this feature can do is add a person to a
 * meeting they were not in — it reads as a fact, it is filed under their name,
 * and nothing on the screen a month later distinguishes it from one that was
 * said. Model names are therefore not accepted, only *confirmed*: the word has
 * to appear in the transcript, or it is dropped.
 *
 * Dropping a real name costs a word in a heading, and the summary and the
 * transcript both still hold it. The trade is not close.
 */
function namesIn(raw: unknown, transcript: string): string[] {
  const said = transcript.toLowerCase();
  const seen = new Set<string>();
  const names: string[] = [];

  for (const item of Array.isArray(raw) ? raw : []) {
    const name = clean(item).replace(/[^\p{L}\p{M}'’\- ]/gu, '').trim();
    if (!name || name.length > 40) continue;

    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    // Word boundaries, so "Juan" is not confirmed by "Juanita" and an initial
    // is not confirmed by every word starting with it.
    if (!new RegExp(`(^|[^\\p{L}])${escapeRe(key)}([^\\p{L}]|$)`, 'u').test(said)) continue;

    seen.add(key);
    names.push(name);
    if (names.length === MAX_PEOPLE) break;
  }
  return names;
}

/**
 * The body, as plain lines.
 *
 * The prompt asks for no bullets and no markdown; this is what happens when it
 * gets them anyway. Stripping the marks rather than the line keeps the point
 * that was made and loses only the model's idea of how to punctuate it.
 */
function linesOf(raw: unknown): string {
  return clean(raw)
    .split('\n')
    .map((line) =>
      line
        .replace(/^\s*(?:[-*•‣▪]|\d+[.)])\s*/, '')
        .replace(/[*_`#]/g, '')
        .trim(),
    )
    .filter(Boolean)
    .slice(0, MAX_LINES)
    .join('\n')
    .slice(0, MAX_SUMMARY)
    .trim();
}

const clean = (raw: unknown) => (typeof raw === 'string' ? raw.replace(/\r/g, '').trim() : '');

/** A name is matched literally — "J.R." is two full stops, not two wildcards. */
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function toNumber(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}
