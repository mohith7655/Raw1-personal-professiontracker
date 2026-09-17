import { armDeadline, armFollowUp } from '../notify';
import { actions } from '../store';
import { clockNow, dayKey, epochAt } from './date';
import { dueAt } from './deadline';
import type { SpokenEntry } from './extract';
import { matchCategory, matchTags, saidNothing } from './intake';
import { namesIn, namesSaid } from './people';
import { SEGMENT_LABEL, type Segment } from './segment';
import type { Dated, Tag } from '../types';

/**
 * A spoken update, reviewed and filed as the several things it was.
 *
 * `lib/segment` works out what is in a paragraph. This is what happens next:
 * the list is shown back, the one thing that is always missing is asked for,
 * and everything goes into the journal in one commit.
 *
 * ── Why the questions almost all disappear here ─────────────────────────
 * Because they have already been answered. The per-kind intake — see
 * `lib/intake` — asks a meeting who it was with, and a task when it is owed,
 * because it was started by somebody saying the word "meeting" and nothing
 * else. A paragraph that already says who it was with and when it is owed has
 * answered both, and asking anyway is the app not listening. So nothing is
 * asked twice: the only question left standing is where to file it, which is
 * the one thing a paragraph never says.
 *
 * The exception is a deadline that was plainly meant and could not be pinned
 * down — "by the end of the week". That is genuinely missing rather than
 * merely unsaid, and an undated task somebody believes they dated is the one
 * failure worth a follow-up question.
 *
 * ── Why the filing is asked once for all of them ────────────────────────
 * Because it came out of one sentence about one thing that happened. A
 * meeting, the two tasks it left and the app it pointed at all belong under
 * the same heading — that shared filing is the only thing in the journal
 * saying they came from the same afternoon, since no record carries the id of
 * the thing that raised it.
 */

export type Sorted = {
  items: Segment[];
  /** The heading, kept apart from the labels exactly as the picker takes them. */
  categoryId?: string;
  tagIds: string[];
  /** Whether the list has been looked at. Nothing is asked until it has. */
  reviewed: boolean;
  /** The day it all files under. Today unless something said otherwise. */
  on?: string;
};

export const sortedOf = (items: Segment[], on?: string): Sorted => ({
  items,
  tagIds: [],
  reviewed: false,
  ...(on ? { on } : {}),
});

/** How many were found, said the way a person says it. */
export function countLine(items: Segment[]): string {
  if (items.length === 0) return 'nothing I could file';
  const counted = new Map<string, number>();
  for (const item of items) {
    const label = SEGMENT_LABEL[item.type].toLowerCase();
    counted.set(label, (counted.get(label) ?? 0) + 1);
  }
  const parts = [...counted].map(([label, n]) => `${n} ${n === 1 ? label : `${label}s`}`);
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * The tasks still owed a deadline they were promised.
 *
 * Only those — a task nobody mentioned a deadline for is an ordinary undated
 * task and asking about it is exactly the interrogation this replaced.
 */
export const owedDeadlines = (sorted: Sorted): Segment[] =>
  sorted.items.filter((item) => item.type === 'task' && item.dueSaid && item.due === undefined);

/**
 * The filing, when the paragraph itself said where it goes.
 *
 * "File both of these under the category of professional and the tag would be
 * work" is an answer to the last two questions, given before they were asked.
 * Asking anyway is the app not listening — which is the whole complaint this
 * module exists to answer, and it would be a poor joke to fix it for the
 * meeting and the deadline and not for the filing.
 *
 * Read off the original words rather than out of the sorted entries, because
 * the sentence that says where something files is not one of the things being
 * filed. Matched against the vocabulary that exists, never creating: a
 * category somebody names that they have not made is a word this cannot act
 * on, and it asks.
 */
export function filingSaid(
  said: string,
  categories: Tag[],
  tags: Tag[],
): { categoryId?: string; tagIds: string[] } {
  const out: { categoryId?: string; tagIds: string[] } = { tagIds: [] };

  // The words after "category" and after "tag", separately — somebody saying
  // "under Professional, tagged work" has named one of each, and matching the
  // whole sentence against both vocabularies would put Professional in as a
  // tag too if a tag of that name happened to exist.
  const saidCategory = said.match(
    /\bcategor(?:y|ies)\s+(?:of\s+|is\s+|would be\s+|are\s+)?([^.]{1,60}?)(?=[,.]|\band\b|\btags?\b|$)/i,
  )?.[1];
  const saidTags = said.match(
    /\btags?\s+(?:of\s+|is\s+|are\s+|would be\s+|will be\s+)?([^.]{1,80}?)(?=[.]|\bcategor|$)/i,
  )?.[1];

  if (saidCategory) {
    const hit = matchCategory(categories, saidCategory);
    if (hit) out.categoryId = hit.id;
  }
  if (saidTags) {
    out.tagIds = matchTags(tags, saidTags).hit.map((tag) => tag.id);
  }
  return out;
}

/** The filing put onto a batch, where the paragraph gave one. */
export function withFilingSaid(sorted: Sorted, filing: ReturnType<typeof filingSaid>): Sorted {
  let next = sorted;
  if (filing.categoryId) next = withCategory(next, filing.categoryId);
  if (filing.tagIds.length > 0) next = withTags(next, filing.tagIds);
  return next;
}

/** What is being asked for right now, or null when it is ready to file. */
export type Asking =
  /** The list itself, shown back before anything is asked about it. */
  | { of: 'review' }
  /** When one particular task is owed. */
  | { of: 'due'; item: Segment }
  | { of: 'category' }
  | { of: 'tags' }
  | null;

export function asking(sorted: Sorted): Asking {
  if (sorted.items.length === 0) return null;
  if (!sorted.reviewed) return { of: 'review' };
  const owed = owedDeadlines(sorted)[0];
  if (owed) return { of: 'due', item: owed };
  if (!sorted.categoryId) return { of: 'category' };
  if (sorted.tagIds.length === 0) return { of: 'tags' };
  return null;
}

/**
 * Whether what was just said is an update to be sorted or an instruction.
 *
 * Two facts have to agree, and both are about shape rather than content.
 * Length, because a paragraph is somebody telling you about their afternoon
 * and one line is somebody asking for one thing — and a sorter handed "what
 * have I got left today" would cheerfully file it as an idea. And the absence
 * of the words that make a sentence a command, because "tick off the dentist
 * thing and log a glass of water" is long and is still two instructions.
 *
 * Deliberately conservative. Getting this wrong in one direction costs a
 * longer conversation — the acts ask their own questions, as they always did.
 * Getting it wrong in the other files somebody's question as a journal entry.
 */
export function worthSorting(said: string): boolean {
  const words = said.trim();
  if (words.length < MIN_UPDATE_CHARS) return false;
  if (words.split(/\s+/).length < MIN_UPDATE_WORDS) return false;

  const spoken = words.toLowerCase().replace(/[‘’]/g, "'");
  // A question about the journal is never an entry in it.
  if (/^(what|when|how|which|who|where|why|do i|did i|have i|am i|is there|are there)\b/.test(spoken)) {
    return false;
  }
  // The instructions that have acts of their own, and had them before this.
  if (/\b(tick|strike|cross)\b.*\boff\b/.test(spoken)) return false;
  if (/\bask me my\b|\bgo through\b.*\bquestions?\b/.test(spoken)) return false;
  // An instruction about the journal is never an entry in it either, and this
  // one matters more than the rest: "remove all the tasks which are due, every
  // single one is completed" is long, is not a question, and was sorted into
  // an idea called "remove all the tasks which are due" and a task called
  // "every single task is completed, remove all of them". Somebody asking the
  // journal to clear itself out got two more rows in it — which is the worst
  // way to be misunderstood, because the thing they wanted gone grew.
  if (MANAGING.test(spoken)) return false;
  return true;
}

/**
 * Talking about the records rather than about the day.
 *
 * The verb and the noun both have to be there, because each on its own is
 * ordinary speech: "clear the media files with Nikhil" is a task, and "all the
 * tasks from the meeting" is a phrase inside one. Together they are somebody
 * operating the journal, and the journal is not a thing you file.
 */
const MANAGING =
  /\b(remove|delete|clear|clean|wipe|erase|get rid of|mark(?: all)?|complete|finish|close)\b[^.]{0,40}\b(task|tasks|todo|todos|to-dos?|entr(?:y|ies)|item|items|list|everything|them all|all of them)\b/;

/**
 * Long enough to hold more than one fact.
 *
 * Both floors, because they fail differently. A short sentence with many words
 * is chatter; a long one with few is a name and a number. Tuned against the
 * thing this exists for: "I had a meeting with Raman, he asked me to update the
 * UI, deadline is three hours from now" clears both by a distance, and
 * "remind me to call the dentist" clears neither.
 */
const MIN_UPDATE_CHARS = 60;
const MIN_UPDATE_WORDS = 12;

/** The question, in the words it is read out in. */
export function question(sorted: Sorted, ask: Asking): string {
  switch (ask?.of) {
    case 'review':
      return `I got ${countLine(sorted.items)}. Shall I file that?`;
    case 'due':
      return `When is "${ask.item.text}" owed?`;
    case 'category':
      return 'Which category does all this go under?';
    case 'tags':
      return 'And which tags?';
    default:
      return '';
  }
}

/**
 * The same question, asked a second time.
 *
 * A different sentence, because reading the first one back verbatim after
 * somebody has tried to answer it sounds like the app did not hear them —
 * when in fact it heard them and did not recognise the word.
 */
export function nudge(ask: Asking): string {
  switch (ask?.of) {
    case 'due':
      return 'A day, or an hour — or say no deadline.';
    case 'category':
      return 'It needs a category. Say one, or pick one below.';
    case 'tags':
      return 'At least one tag. Say it, or tap one.';
    default:
      return 'Shall I file that?';
  }
}

/**
 * A deadline, out of the one question that asks for one.
 *
 * Undefined for "no deadline" and for anything unreadable alike — the caller
 * tells them apart with `saidNothing`, because a refusal files the task
 * undated and a misheard answer asks again. Narrow on purpose: this is the
 * fallback for the one case the sorter could not pin down, so the answers it
 * has to read are the short ones people give to a direct question.
 *
 * The moment, and whether an hour was part of what was said. "Tomorrow"
 * resolves to six in the evening because something has to be scheduled
 * against it, and saying that back as "Tomorrow · 18:00" would be the app
 * quoting an hour nobody gave it. See `hasHour`.
 */
export function dueSpoken(said: string, now: Date = new Date()): Dated | undefined {
  const words = said.trim().toLowerCase().replace(/[‘’]/g, "'");
  if (!words || saidNothing(words)) return undefined;

  const shift = (days: number) => {
    const at = new Date(now);
    at.setDate(at.getDate() + days);
    return dayKey(at);
  };

  // "In three hours", "in twenty minutes" — measured from now, not from a day.
  //
  // The number is as likely to be a word as a digit: this is the answer to a
  // question that was read out loud, so it arrives through a transcript, and a
  // transcript of somebody saying "three" is "three".
  const ahead = words.match(
    /\bin\s+(?:an?\s+|about\s+|around\s+)?([\d.]+|[a-z]+(?:[ -][a-z]+)?)\s*(minutes?|mins?|hours?|hrs?|days?)\b/,
  );
  if (ahead) {
    const n = countOf(ahead[1]);
    const unit = ahead[2];
    if (n !== undefined) {
      const mins = /^d/.test(unit) ? n * 1440 : /^h/.test(unit) ? n * 60 : n;
      // A stretch measured from now names a moment, hour and all.
      if (mins > 0) return { due: now.getTime() + Math.round(mins) * 60_000, timed: true };
    }
  }
  if (/\bin\s+(?:half an hour|30 minutes)\b|\bhalf an hour\b/.test(words)) {
    return { due: now.getTime() + 30 * 60_000, timed: true };
  }
  if (/\bin\s+an?\s+(hour|day)\b/.test(words)) {
    return { due: now.getTime() + (/day/.test(words) ? 1440 : 60) * 60_000, timed: true };
  }

  const day = /\btomorrow\b/.test(words)
    ? shift(1)
    : /\bnext week\b/.test(words)
      ? shift(7)
      : /\btoday\b|\btonight\b|\bthis evening\b/.test(words)
        ? dayKey(now)
        : words.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1];

  const clock = spokenHour(words);
  if (day && clock) return { due: epochAt(day, clock), timed: true };
  if (day) return { due: dueAt(day), timed: false };
  if (clock) {
    // An hour with no day is today's, unless today's has gone — which is what
    // anybody saying "by six" at half past seven in the evening means.
    const today = epochAt(dayKey(now), clock);
    return { due: today > now.getTime() ? today : today + 86_400_000, timed: true };
  }
  return undefined;
}

/**
 * The written numbers a spoken deadline uses, and the digits alike.
 *
 * Stops at twelve and then jumps to the round ones, because that is the shape
 * of what people actually say: "in three hours", "in twenty minutes", "in
 * forty-five minutes". Nobody answers this question with thirty-seven.
 */
const WRITTEN: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45,
  'forty-five': 45, fifty: 50, sixty: 60, ninety: 90,
};

/** A count, however it was said. Undefined when it was not one. */
function countOf(said: string): number | undefined {
  const digits = Number(said);
  if (Number.isFinite(digits) && digits > 0) return digits;
  return WRITTEN[said.trim()];
}

/** An hour out of a short answer: "4am", "16:30", "by four". */
function spokenHour(words: string): string | undefined {
  const clock = words.match(/\b(\d{1,2})[:.](\d{2})\s*(am|pm)?\b/);
  const bare = words.match(/\b(\d{1,2})\s*(am|pm)\b/);
  const hit = clock ?? bare;
  if (!hit) return undefined;

  let hours = Number(hit[1]);
  const mins = clock ? Number(hit[2]) : 0;
  const half = (clock ? hit[3] : hit[2]) as string | undefined;
  if (half === 'pm' && hours < 12) hours += 12;
  if (half === 'am' && hours === 12) hours = 0;
  if (hours > 23 || mins > 59) return undefined;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/**
 * Why this cannot be filed yet, in the words it would be said in.
 *
 * Null when it can. The same rule every other door into the journal now
 * follows: a category and at least one label, or it does not go in — see
 * `lib/intake`.
 */
export function blocking(sorted: Sorted): string | null {
  if (sorted.items.length === 0) return 'There is nothing to file.';
  if (!sorted.categoryId) return 'It still needs a category.';
  if (sorted.tagIds.length === 0) return 'It still needs at least one tag.';
  return null;
}

/** Whether what was said at the review was a yes. */
export function agreed(said: string): boolean {
  const spoken = said.trim().toLowerCase().replace(/[‘’]/g, "'");
  return /^(yes|yeah|yep|yup|sure|ok|okay|right|correct|that's it|thats it|go on|do it|file it|please do|sounds good|perfect|good)[.!]*$/.test(
    spoken,
  );
}

/** And whether it was a no — which is not the same as it not being a yes. */
export function refused(said: string): boolean {
  const spoken = said.trim().toLowerCase().replace(/[‘’]/g, "'");
  return /^(no|nope|nah|wrong|not right|that's wrong|thats wrong|cancel|forget it|never ?mind|drop it|start again)[.!]*$/.test(
    spoken,
  );
}

// ── changing what was found ───────────────────────────────────────────

export const reviewed = (sorted: Sorted): Sorted => ({ ...sorted, reviewed: true });

/** One of them taken out, because the sorter heard something that was not there. */
export const without = (sorted: Sorted, id: string): Sorted => ({
  ...sorted,
  items: sorted.items.filter((item) => item.id !== id),
});

/** One of them filed as something else — a task that is really an idea. */
export const asKind = (sorted: Sorted, id: string, type: Segment['type']): Sorted => ({
  ...sorted,
  items: sorted.items.map((item) =>
    item.id === id
      ? // The deadline goes with the task-ness. An idea with a due date is a
        // thing the composer allows, but a *reclassified* one keeping a
        // deadline nobody reconsidered is a reminder about the wrong record.
        type === 'task'
        ? { ...item, type }
        : {
            ...item,
            type,
            due: undefined,
            timed: undefined,
            early: undefined,
            repeat: undefined,
            dueSaid: undefined,
          }
      : item,
  ),
});

/**
 * The deadline settled on for one of them, once it has been asked about.
 *
 * The whole of it, not a date — an hour, a head start and a repeat come back
 * from the same sheet the composer opens, and a row that could only take a
 * number would drop four of the five things somebody just chose. See
 * `DueSheet`.
 *
 * Rebuilt rather than merged, so an empty `Dated` is a deadline *taken off*
 * rather than a no-op: "no deadline" is one of the answers the question has.
 */
export const owedAt = (sorted: Sorted, id: string, owed: Dated): Sorted => ({
  ...sorted,
  items: sorted.items.map((item) => {
    if (item.id !== id) return item;
    const { due, timed, priority, early, repeat, remindId, earlyId, ...rest } = item;
    // `dueSaid` is cleared either way: the question has now been asked, and a
    // question that comes round again after being answered is the loop this
    // whole module replaced.
    return { ...rest, ...owed, dueSaid: undefined };
  }),
});

/**
 * Everybody the paragraph named, for the filing question to offer.
 *
 * "I had a meeting with Mohith about the web app changes" says who was there
 * as plainly as the intake's own question does, and the batch had nowhere to
 * put it: the name went into the meeting's words and into its `with` line, and
 * nothing in the journal could be filtered by it.
 *
 * Offered as labels rather than minted into them, on the same rule the words
 * said at the tags question follow — a name off a transcript is a name that
 * might be misheard. See `peopleNamed` in `lib/intake`, which does the same
 * job for the other way in.
 */
export function peopleNamed(sorted: Sorted): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  const take = (names: string[]) => {
    for (const name of names) {
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
  };

  for (const item of sorted.items) {
    // A meeting's `with` is the answer to "who", bare; its words are prose.
    if (item.with) take(namesSaid(item.with));
    take(namesIn(item.text));
  }
  return out;
}

export function withCategory(sorted: Sorted, categoryId: string | undefined): Sorted {
  if (categoryId === sorted.categoryId) return sorted;
  // A label only means anything under its own heading, so it goes with it.
  return { ...sorted, categoryId, tagIds: [] };
}

export const toggleTag = (sorted: Sorted, tagId: string): Sorted => ({
  ...sorted,
  tagIds: sorted.tagIds.includes(tagId)
    ? sorted.tagIds.filter((id) => id !== tagId)
    : [...sorted.tagIds, tagId],
});

export function withTags(sorted: Sorted, tagIds: string[]): Sorted {
  const next = [...sorted.tagIds];
  for (const id of tagIds) if (!next.includes(id)) next.push(id);
  return { ...sorted, tagIds: next };
}

/** What a spoken "no deadline" amounts to at the one question that asks. */
export const undated = (sorted: Sorted, id: string): Sorted => owedAt(sorted, id, {});

export { saidNothing };

// ── what it becomes ───────────────────────────────────────────────────

/**
 * The records, as the store takes them.
 *
 * Built and returned rather than written, so what a sorted paragraph becomes
 * can be read in a test without a journal to write it into.
 */
export function entriesOf(sorted: Sorted, now: Date = new Date()): SpokenEntry[] {
  const at = stampsFor(sorted, now);
  const parent = parentOf(sorted);
  return sorted.items.map((item, index) => ({
    ...entryOf(item, at, index),
    id: item.id,
    ...(parent && parent !== item.id ? { fromId: parent } : {}),
  }));
}

/**
 * Which of them the rest came out of.
 *
 * The meeting, when there is one — a paragraph about an afternoon is an
 * afternoon that had a meeting in it, and the tasks and references in the same
 * breath are what it left behind. Nothing otherwise: two tasks said together
 * are two tasks, and inventing a parent for them would put one of them under
 * the other on the day for no reason anybody could see.
 *
 * The first, if somehow there are two meetings. That is a paragraph about two
 * afternoons and there is no telling which task belongs to which, so the whole
 * thing keeps the shape it arrived in — one of them, with everything under it.
 */
function parentOf(sorted: Sorted): string | undefined {
  return sorted.items.find((item) => item.type === 'meeting')?.id;
}

/** The one clock every record in a batch is stamped against. */
const stampsFor = (sorted: Sorted, now: Date) => {
  const date = sorted.on ?? dayKey(now);
  const time = clockNow(now);
  return { date, time, ts: epochAt(date, time) };
};

function entryOf(
  item: Segment,
  { date, time, ts }: { date: string; time: string; ts: number },
  index: number,
): SpokenEntry {
  {
    // A minute apart each, so a paragraph said in one breath reads back in the
    // order it was said rather than collapsing onto one stamp.
    const stamp = ts + index * 60_000;

    switch (item.type) {
      case 'meeting': {
        const note = [
          item.with ? `With ${item.with}` : '',
          item.setting === 'work' ? 'Work' : item.setting === 'personal' ? 'Personal' : '',
        ]
          .filter(Boolean)
          .join(' · ');
        return { type: 'meeting', date, time, text: item.text, ...(note ? { note } : {}) };
      }
      case 'task':
        // Carrying whatever the review settled on it: the hour, the head
        // start, the repeat and how much it matters. See `owedAt`.
        return { type: 'task', date, ts: stamp, text: item.text, ...datedOf(item) };
      case 'person':
        return { type: 'person', date, time, text: item.text };
      case 'meal':
        return { type: 'meal', date, time, text: item.text };
      case 'reference':
        // No record of its own in the journal — it files as an idea, with the
        // word kept in front so a list reads back as what it was. See
        // `SegmentKind`.
        return { type: 'idea', date, ts: stamp, text: `Reference · ${item.text}` };
      default:
        return { type: 'idea', date, ts: stamp, text: item.text };
    }
  }
}

/**
 * The deadline fields off one row, and nothing else.
 *
 * `Segment` is a `Dated` with a kind and some words bolted on, so this is what
 * separates the two halves again on the way to the store. Picked out by name
 * rather than by deleting the others, because a field added to `Segment` for
 * the sheet's benefit should not silently become a column of the journal.
 */
const datedOf = (item: Segment): Dated => ({
  ...(item.due !== undefined ? { due: item.due } : {}),
  ...(item.timed !== undefined ? { timed: item.timed } : {}),
  ...(item.priority ? { priority: item.priority } : {}),
  ...(item.early ? { early: item.early } : {}),
  ...(item.repeat ? { repeat: item.repeat } : {}),
});

/**
 * Writes them all, and says what was written. Null when it is not fileable yet.
 *
 * One commit. It used to be two, and the split was about deadlines: the batch
 * write filed *what was said* and had no room for what a thing was owed by, so
 * every dated task went in separately through `addTask` — which was the only
 * way to get an id back and hang a notification off it.
 *
 * `saveSpoken` now carries a deadline like any other field and hands back the
 * records that need arming, so there is nothing left for the second pass to do.
 * Which matters beyond tidiness: the old split wrote each dated task at the
 * *end*, after the batch, so a meeting's tasks were committed in a different
 * order from the one they were said in, and a paragraph with three deadlines
 * in it was four writes to disk and four re-renders.
 */
export function fileSorted(
  sorted: Sorted,
  now: Date = new Date(),
): { receipt: string; dated: number } | null {
  if (blocking(sorted)) return null;
  if (sorted.items.length === 0) return null;

  const at = stampsFor(sorted, now);
  const worn = [...(sorted.categoryId ? [sorted.categoryId] : []), ...sorted.tagIds];
  const parent = parentOf(sorted);

  const { met, owed } = actions.saveSpoken(
    sorted.items.map((item, index) => ({
      ...entryOf(item, at, index),
      // The meeting keeps the id the list already gave it, so the tasks
      // written beside it can name it in the same commit.
      id: item.id,
      ...(parent && parent !== item.id ? { fromId: parent } : {}),
    })),
    worn,
  );

  // A name filed without the nudge that brings it back is a contact list.
  for (const person of met) void armFollowUp(person);
  for (const record of owed) void armDeadline(record);

  return { receipt: countLine(sorted.items), dated: owed.length };
}
