import { clockNow, dayKey, epochAt } from './date';
import { dueAt } from './deadline';
import { uuid } from './uuid';
import type { Dated } from '../types';

/**
 * One spoken paragraph, sorted into the records it holds.
 *
 * The assistant used to answer a whole update with a single act. Somebody said
 * "I had a meeting with Raman, he asked me to update the UI and the idea
 * section, the deadline is three hours from now, and the reference is the IR
 * time queue app" — four facts — and the journal got one task with none of
 * them attached, followed by a run of questions asking for things that had
 * already been said out loud.
 *
 * So the whole thing is read first and sorted. What is asked afterwards is
 * only what is genuinely missing, which once this has done its job is usually
 * nothing but where to file it.
 *
 * ── Why the model never touches the clock ───────────────────────────────
 * "Three hours from now" is a sum. A model doing sums against a clock it was
 * told about in a prompt is a model that will eventually file a deadline for
 * yesterday, and a deadline in the past is worse than none: it fires
 * immediately, or it never fires at all. So the model returns what was *said*
 * — a number of minutes, an hour, a day — and every one of them becomes a
 * moment here, against the device's own clock. Same rule the rest of the app
 * follows: the model reads, the app decides.
 *
 * ── Why everything is re-derived ────────────────────────────────────────
 * Same reason `lib/extract` re-derives its own: a malformed reply should cost
 * entries, never the journal. Nothing below trusts a field it was handed — a
 * type it does not know becomes an idea, a deadline it cannot make sense of
 * becomes a question, and an entry with no words in it is dropped.
 */

/**
 * What one part of a spoken update can be.
 *
 * `reference` is the one that is not an `EntryType`. A thing to go and look at
 * — an app, a document, somebody's work — is not a thing to do and not a
 * thought of your own, and collapsing it into either loses the distinction at
 * the moment it is most obvious. It has no record of its own in the journal:
 * it files as an idea, which is the journal's catch-all, keeping the words
 * that say what to consult. Naming it here is what lets the sheet show it as
 * what it is, and what stops it being mistaken for a task you owe.
 */
export type SegmentKind = 'meeting' | 'task' | 'idea' | 'reference' | 'person' | 'meal';

export const SEGMENT_KINDS: SegmentKind[] = [
  'meeting',
  'task',
  'idea',
  'reference',
  'person',
  'meal',
];

export const SEGMENT_LABEL: Record<SegmentKind, string> = {
  meeting: 'Meeting',
  task: 'Task',
  idea: 'Idea',
  reference: 'Reference',
  person: 'Person',
  meal: 'Meal',
};

/**
 * `Dated` rather than a `due` of its own, so a task pulled out of a paragraph
 * can carry everything a task typed at the sheet carries.
 *
 * It used to hold a bare `due` number, which was all the model could resolve
 * and all the four chips in the assistant could ask for. But the review is the
 * one moment somebody is looking straight at the task and thinking about when
 * it is owed — the moment to say "half an hour before" and "every weekday" —
 * and a row that could only hold a date had nowhere to put either. The review
 * now opens the same `DueSheet` the composer does, which hands back exactly
 * this shape.
 *
 * `remindId` and `earlyId` ride along unused: nothing here has been scheduled
 * yet, because nothing here has been written yet. They are filled in on the
 * way out — see `fileSorted`.
 */
export type Segment = Dated & {
  /** For the list's key and for aiming an edit at one row. Never stored. */
  id: string;
  type: SegmentKind;
  text: string;
  /** Meeting only, when it was said. */
  with?: string;
  setting?: 'work' | 'personal';
  /**
   * A deadline was plainly meant and could not be pinned down — "soon", "by
   * the end of the week". The one thing worth asking a follow-up about, because
   * the alternative is an undated task somebody believes they dated.
   *
   * Never set alongside `due`: a deadline that resolved is not a deadline
   * still missing.
   */
  dueSaid?: boolean;
};

/**
 * Below this an entry is a passing remark rather than a record.
 *
 * The same floor `lib/extract` uses, and for the same reason: everything sorted
 * is shown back before anything is written, so a wrong entry costs a tap rather
 * than a bad row in the journal.
 */
const MIN_CONFIDENCE = 0.5;

/** One paragraph is an update, not a diary. */
const MAX_ENTRIES = 10;

/** Long enough to be a record, short enough to read back in a list. */
const MAX_TEXT = 280;

const isKind = (value: unknown): value is SegmentKind =>
  typeof value === 'string' && (SEGMENT_KINDS as string[]).includes(value);

const words = (value: unknown, max = MAX_TEXT): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/**
 * The model's reply, resolved to exactly what the journal will be offered.
 *
 * `now` is passed rather than read so a test can pin the clock — every
 * deadline below is measured from it.
 */
export function normaliseSegments(raw: unknown, now: Date = new Date()): Segment[] {
  if (!Array.isArray(raw)) return [];
  const out: Segment[] = [];

  for (const item of raw.slice(0, MAX_ENTRIES)) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;

    const text = words(row.text);
    // No words is no record, whatever the model called it.
    if (!text) continue;

    const confidence = Number(row.confidence);
    // An absent confidence is taken at face value rather than as a zero: a
    // model that forgot the field has not told us the entry is doubtful.
    if (Number.isFinite(confidence) && confidence < MIN_CONFIDENCE) continue;

    // A type this does not know is still something they said, so it lands as
    // an idea — the same fallback every other kind-reading in the app takes.
    const type: SegmentKind = isKind(row.type) ? row.type : 'idea';

    const segment: Segment = { id: uuid(), type, text };

    if (type === 'meeting') {
      const withWhom = words(row.with, 120);
      if (withWhom) segment.with = withWhom;
      if (row.setting === 'work' || row.setting === 'personal') segment.setting = row.setting;
    }

    if (type === 'task') {
      const due = momentOf(row, now);
      if (due !== undefined) {
        segment.due = due;
        // Whether an hour was actually said, which is a different fact from
        // the hour the deadline landed on: "by Friday" resolves to six in the
        // evening because something has to be scheduled, and printing that six
        // back would be the app claiming somebody chose it. See `hasHour`.
        segment.timed = timeOf(row.dueTime) !== undefined || Number(row.dueInMinutes) > 0;
      }
      // Only worth asking about when it is actually still missing.
      else if (row.dueSaid === true) segment.dueSaid = true;
    }

    out.push(segment);
  }

  return out;
}

/**
 * When a task is owed, out of the three ways a deadline gets said.
 *
 * In this order, because they are three different degrees of precision and the
 * most precise one wins: an hour beats a day, and a day beats a stretch of
 * time from now. Undefined when none of them was given, or when what was given
 * makes no sense — a deadline the app could not read is a question, never a
 * guess, because a wrong one fires a notification about something that is not
 * due.
 */
function momentOf(row: Record<string, unknown>, now: Date): number | undefined {
  const day = dayOf(row.dueDay, now);
  const time = timeOf(row.dueTime);

  if (day && time) return epochAt(day, time);
  // A day with no hour lands at the end of it — the same rule the composer's
  // own deadline follows. See `dueAt`.
  if (day) return dueAt(day);

  const mins = Number(row.dueInMinutes);
  if (Number.isFinite(mins) && mins > 0 && mins <= MAX_AHEAD_MINUTES) {
    return now.getTime() + Math.round(mins) * 60_000;
  }

  // An hour with no day is today's, unless today's has already gone by — in
  // which case they meant tomorrow, which is what anybody saying "by six" at
  // half past seven in the evening means.
  if (time) {
    const today = epochAt(dayKey(now), time);
    return today > now.getTime() ? today : today + 86_400_000;
  }

  return undefined;
}

/** A year out. Past this it is a misheard number rather than a deadline. */
const MAX_AHEAD_MINUTES = 365 * 24 * 60;

/** The day a deadline was said on, as a key. Forward-looking only. */
function dayOf(raw: unknown, now: Date): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const said = raw.trim().toLowerCase();
  if (!said) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(said)) return said;
  if (said === 'today' || said === 'tonight') return dayKey(now);
  if (said === 'tomorrow') {
    const next = new Date(now);
    next.setDate(next.getDate() + 1);
    return dayKey(next);
  }
  return undefined;
}

/** An hour, as the model was asked to give it: 24-hour, HH:MM. */
function timeOf(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const hit = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!hit) return undefined;
  const hours = Number(hit[1]);
  const mins = Number(hit[2]);
  if (hours > 23 || mins > 59) return undefined;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/** What the sorter is told about the moment it is sorting for. */
export const clockFor = (now: Date = new Date()) => ({
  now: clockNow(now),
  today: dayKey(now),
});

// ── sorting it without a model ────────────────────────────────────────

/**
 * The same job, done on the device.
 *
 * Not a nicety. The model sorter is a network call, and when it cannot be
 * reached the assistant used to fall back to the turn-by-turn conversation —
 * which, handed a paragraph, asks for the first task's name, then its
 * deadline, then the second task's name, then its deadline, and asks several
 * of them twice. That is the exact loop the sorter was built to end, sitting
 * one dropped request away the whole time.
 *
 * So a paragraph is always sorted, and the model is what makes the sorting
 * good rather than what makes it happen. This is cruder in one specific way:
 * it splits on sentences, so it can only find what was said in its own
 * sentence. It does not paraphrase, it does not merge, and it never invents —
 * which means its worst output is a list of the speaker's own sentences filed
 * under the wrong kinds, shown back on a screen where each kind is one tap to
 * change.
 */
export function sortLocally(said: string, now: Date = new Date()): Segment[] {
  const out: Segment[] = [];

  for (const clause of clausesOf(said)) {
    // "And the deadline would be at 5 a.m. today" is not an entry — it is a
    // fact about the entry before it. Attached rather than filed, which is
    // what stops a paragraph turning into a task called "the deadline".
    if (DEADLINE_ONLY.test(clause)) {
      const owed = lastTask(out);
      if (owed) {
        const when = deadlineIn(clause, now);
        if (when) Object.assign(owed, when);
        else owed.dueSaid = true;
      }
      continue;
    }
    // Likewise "file both of these under Professional" — that is the filing,
    // read separately by `filingSaid`, and not a record of its own.
    if (FILING_ONLY.test(clause)) continue;

    const text = tidy(clause);
    if (text.length < MIN_CLAUSE) continue;

    const type = kindOf(clause);
    const item: Segment = { id: uuid(), type, text };

    if (type === 'task') {
      const when = deadlineIn(clause, now);
      if (when) Object.assign(item, when);
      else if (DEADLINE_WORDS.test(clause)) item.dueSaid = true;
    }
    if (type === 'meeting') {
      const withWhom = clause.match(/\bwith (?:the )?([a-z][\w' -]{1,40}?)(?:[,.]|\band\b|$)/i)?.[1];
      if (withWhom) item.with = withWhom.trim();
    }

    out.push(item);
    if (out.length >= MAX_ENTRIES) break;
  }

  return out;
}

/** Short enough to be filler rather than a record. */
const MIN_CLAUSE = 8;

/**
 * One paragraph, cut where a new thing starts being described.
 *
 * Sentence enders first, because that is where somebody actually stops. Then
 * "so my task would be" and its relatives, because a spoken update runs two
 * facts into one sentence far more often than it writes them as two — and the
 * phrases that introduce a second one are few and are the same every time.
 */
function clausesOf(said: string): string[] {
  return (
    said
      // The break goes *before* the phrase rather than through it — a lookahead
      // rather than a replacement — so nothing said is lost on the way in. This
      // was a substitution with a backreference to a group that did not exist,
      // which quietly wrote "$3" into the middle of every sentence it touched
      // and left "and the deadline would be" unrecognisable as a deadline.
      .replace(
        /\s+(?=(?:so|and)\s+(?:my|the|his|her|their)\s+(?:second\s+|other\s+|next\s+)?(?:task|idea|reference|deadline)\s+(?:would\s+be|will\s+be|is|was)\b)/gi,
        '. ',
      )
      .replace(/\s+(?=and\s+(?:the\s+|my\s+)?(?:second|next|other)\s+(?:task|thing|one)\b)/gi, '. ')
      .split(/(?<=[.!?])\s+|\n+/)
      .map((part) => part.trim())
      .filter(Boolean)
  );
}

/** A sentence that only moves a deadline, rather than describing a thing. */
const DEADLINE_ONLY =
  /^(?:and\s+|so\s+)?(?:the\s+)?deadline\s+(?:would\s+be|will\s+be|is|was|should\s+be)\b/i;

/** A sentence that only says where it all files. */
const FILING_ONLY =
  /\b(?:file|put|keep)\b[^.]*\b(?:under|in)\b[^.]*\b(?:category|categories|tag|tags)\b|\bcategory\s+(?:of|would be|is)\b/i;

/** Words that say a deadline was meant, whether or not one can be read. */
const DEADLINE_WORDS = /\bdeadline\b|\bby\b\s|\bdue\b|\basap\b|\bend of (?:the )?(?:day|week)\b/i;

/** The most recent thing in the list that can carry a deadline. */
function lastTask(items: Segment[]): Segment | undefined {
  for (let at = items.length - 1; at >= 0; at -= 1) {
    if (items[at].type === 'task') return items[at];
  }
  return undefined;
}

/** What one clause says a thing is. First match wins, most specific first. */
function kindOf(clause: string): SegmentKind {
  const words = clause.toLowerCase();
  if (/\breference\b|\blook(?:ing)? (?:up|at)\b|\bcheck out\b|\bhave a look\b/.test(words)) {
    return 'reference';
  }
  if (/\btask\b|\bneed to\b|\bhave to\b|\basked me to\b|\bi (?:should|must|will)\b|\bto-?do\b|\bdeadline\b/.test(words)) {
    return 'task';
  }
  if (/\bmeeting\b|\bmet with\b|\bcaught? up\b|\bcall with\b|\bdiscussed\b|\bstand ?-?up\b|\bsync\b/.test(words)) {
    return 'meeting';
  }
  if (/\bmet\b\s+[A-Za-z]/.test(clause) && !/\bmeeting\b/.test(words)) return 'person';
  if (/\bate\b|\bbreakfast\b|\blunch\b|\bdinner\b|\bsnack\b|\bhad a coffee\b/.test(words)) {
    return 'meal';
  }
  return 'idea';
}

/**
 * The speaker's clause, trimmed to the thing rather than the preamble.
 *
 * Their words, never improved — the sentence is the record. Only the openers
 * that carry no information are taken off the front, because "So my task would
 * be working with Nikhil on the media files" reads as a task called "so my
 * task would be" in a list.
 */
function tidy(clause: string): string {
  const text = clause
    .replace(/^(?:and|so|then|basically|also|plus|okay|ok|right|um|uh)\b[,\s]*/i, '')
    .replace(
      /^(?:my|the|his|her|their)\s+(?:second\s+|other\s+|next\s+)?(?:task|idea|reference)\s+(?:would\s+be|will\s+be|is|was)\s+/i,
      '',
    )
    .replace(/^(?:i\s+)?(?:just\s+)?(?:need to|have to|should|must|want to)\s+/i, '')
    .replace(/^(?:he|she|they)\s+asked\s+me\s+to\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[,.]+$/, '');
  if (!text) return '';
  return (text[0].toUpperCase() + text.slice(1)).slice(0, MAX_TEXT);
}

/**
 * A deadline inside one clause. Undefined when there is none.
 *
 * The moment, and whether an hour was part of what was said. Both, because a
 * day with no hour still has to resolve to a moment for anything to be
 * scheduled against it — and the moment it resolves to is six in the evening,
 * which nobody said. See `hasHour`.
 */
function deadlineIn(clause: string, now: Date): { due: number; timed: boolean } | undefined {
  const words = clause.toLowerCase();
  const day = /\btomorrow\b/.test(words)
    ? shifted(now, 1)
    : /\bnext week\b/.test(words)
      ? shifted(now, 7)
      : /\btoday\b|\btonight\b|\bthis evening\b/.test(words)
        ? dayKey(now)
        : undefined;

  const clock = words.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?\s?m\.?\b/);
  let time: string | undefined;
  if (clock) {
    let hours = Number(clock[1]);
    const mins = Number(clock[2] ?? 0);
    if (clock[3] === 'p' && hours < 12) hours += 12;
    if (clock[3] === 'a' && hours === 12) hours = 0;
    if (hours <= 23 && mins <= 59) {
      time = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
    }
  } else {
    const plain = words.match(/\b(?:at|by)\s+(\d{1,2}):(\d{2})\b/);
    if (plain && Number(plain[1]) <= 23 && Number(plain[2]) <= 59) {
      time = `${plain[1].padStart(2, '0')}:${plain[2]}`;
    }
  }

  if (day && time) return { due: epochAt(day, time), timed: true };
  if (day) return { due: dueAt(day), timed: false };
  if (time) {
    // An hour with no day is today's, unless today's has gone by.
    const today = epochAt(dayKey(now), time);
    return { due: today > now.getTime() ? today : today + 86_400_000, timed: true };
  }

  const ahead = words.match(/\b(?:in|within)\s+(\d+)\s*(minutes?|mins?|hours?|hrs?|days?)\b/);
  if (ahead) {
    const n = Number(ahead[1]);
    const mins = /^d/.test(ahead[2]) ? n * 1440 : /^h/.test(ahead[2]) ? n * 60 : n;
    // "In two days" names an hour as much as "at five" does — the moment it
    // names is this time of day, two days out.
    if (mins > 0 && mins <= MAX_AHEAD_MINUTES) {
      return { due: now.getTime() + mins * 60_000, timed: true };
    }
  }
  return undefined;
}

const shifted = (now: Date, days: number): string => {
  const at = new Date(now);
  at.setDate(at.getDate() + days);
  return dayKey(at);
};
