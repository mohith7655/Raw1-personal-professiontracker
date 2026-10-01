import { ENERGY_FACES, MOOD_FACES, SOURCE_MARK, sourceOf, type ChecklistItem, type DayMetrics, type Domain, type EntrySource, type Night, type State } from '../types';
import { clockNow, hoursLabel } from './date';
import { namesIn, namesSaid } from './people';
import { withEnergyFaces } from './energy';
import { sleepFiling } from './sleep';

export type TimelineKind = 'Sleep' | 'Emotion' | 'Meal' | 'Person' | 'Meeting' | 'Task' | 'Idea';

export type TimelineEvent = {
  id: string;
  /**
   * The id in the list this row actually lives in.
   *
   * The same as `id` for everything with a record of its own. Sleep and
   * emotion have none — a night is keyed by its date and a day's moods are a
   * list under one — so `id` for those is a synthetic `sleep-2026-09-07`, and
   * anything that wants to act on the row would have to take that string back
   * apart. This is the key their own list uses, which is the date.
   */
  rowId: string;
  date: string;
  /** HH:MM, or '' for an all-day entry that has no recorded clock time. */
  time: string;
  domain: Domain;
  kind: TimelineKind;
  title: string;
  detail?: string;
  /** An attended meeting or a completed task. */
  closed?: boolean;
  /** Ids from `state.tags`, carried through so a row can wear its labels. */
  tagIds?: string[];
  /** Checkable lines inside this entry, when this kind has a record of its own. */
  checklist?: ChecklistItem[];
  /** The saved place attached to this entry, when location was captured. */
  placeId?: string;
  /**
   * The record this one came out of — see `Task.fromId`.
   *
   * Carried so the day can draw them together. A task that came out of a
   * meeting belongs under that meeting, not four rows below it in clock order
   * with a shared category as the only hint that they are related.
   */
  fromId?: string;
  /**
   * How it left you: the mood and energy faces, in that order.
   *
   * Carried as the glyphs rather than as the two numbers, because every reader
   * of this wants the same pair of faces and a second place that turned 1–5
   * into a face would be a second place to disagree about which face — see
   * `feelFaces`. Empty on every kind that has no scales on it, which is most
   * of them.
   */
  feels?: string[];
  /**
   * A line written by hand about the record — see `Idea.aside` and `Night.aside`.
   *
   * On the row rather than only inside the record, because a note nobody can
   * see without opening something is a note that gets written once and never
   * read again.
   */
  aside?: string;
  /**
   * The routine that raised the question this answers, when one did.
   *
   * Copied off the record rather than resolved to a name here: a routine can
   * be renamed while the day is on screen, and the id is what lets a row still
   * be matched to it. Rows with none are everything captured outside a routine.
   */
  routineId?: string;
  /**
   * Who this row names — see `peopleOn`.
   *
   * A name was the one thing a row could hold and not show. "Web app changes"
   * with "With mohith kumar · Work" underneath said who was there in the third
   * line of a detail people skim past, and scanning a week for the afternoons
   * involving Mohith meant reading every one of them.
   *
   * Derived on every read rather than stored, the same way `mentioned` does
   * it: a name pulled out of a sentence is a guess about that sentence, so
   * rewriting the sentence should change it and deleting the record should
   * take it away. Both happen for free when nothing was written down.
   */
  people?: string[];
  /**
   * Who put the record there — see `EntrySource`.
   *
   * Copied off the record rather than worked out here, because the record is
   * the only thing that knows: by the time a row exists, a sentence typed at
   * the composer and one the extractor pulled out of a paragraph are the same
   * string, and nothing about the words tells them apart.
   *
   * Sleep and mood have none. Neither is a record somebody wrote — a night is
   * hours off a watch or off the sleep sheet, and a day's moods are a set of
   * labels — so there is no authorship to claim, and a row that claimed one
   * would be the app inventing a fact about itself.
   */
  source?: EntrySource;
};

/**
 * What the watch measured while you slept, on a line of its own.
 *
 * Resting heart rate, HRV and blood oxygen are all recorded overnight and all
 * attributed to the day the night ended on, which is the day a `Night` is
 * keyed by — so they belong to this row and to no other. The app has read
 * them since sleep sync was built and showed them only on the Health tab, for
 * today, where they answer "how am I now" rather than "what was that night".
 *
 * Absent measures are left off rather than dashed, on the same rule the scales
 * follow: a night the watch did not cover is a shorter row, not a row full of
 * gaps. Nothing measured at all returns nothing, and the row keeps the one
 * line it always had.
 */
export function measuredLine(body: DayMetrics | undefined): string {
  if (!body) return '';
  return [
    body.restingHr !== undefined ? `♥ ${Math.round(body.restingHr)} bpm` : undefined,
    body.hrv !== undefined ? `HRV ${Math.round(body.hrv)}ms` : undefined,
    body.spo2 !== undefined ? `SpO₂ ${Math.round(body.spo2)}%` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * What the night was, on one line.
 *
 * How it left you is not on it. The two scales were the last two phrases here
 * — the faces for mood and energy, after the hours and the deep — and a face
 * at the end of a sentence is a face nobody finds: it sits where a line of
 * prose trails off, at a different indent on every row, and the run of nights
 * it is meant to be compared against is a column the eye cannot follow. They
 * are drawn against the clock instead, under the ring the row is stamped with,
 * where every row keeps them at the same margin — see `feelFaces` and the day
 * timeline's own `eventWhen`.
 *
 * `body` adds a second line under it — see `measuredLine`. Two lines rather
 * than one long one because they are two different kinds of claim: the first
 * is the night as you and the clock describe it, the second is what a sensor
 * recorded, and running them together would make one sentence of both.
 */
export function sleptLine(night: Night, body?: DayMetrics): string {
  const said = [`${night.bed} → ${night.wake}`, `${hoursLabel(night.deep)} deep`].join(' · ');

  const measured = measuredLine(body);
  return measured ? `${said}\n${measured}` : said;
}

/**
 * The two scales as their faces, in the order they are always read.
 *
 * Faces, not "Mood Good · Energy Okay": two of those four words were the app
 * naming its own controls back at the reader, on a line read while scanning a
 * fortnight of them. A face is recognised instead of read — the same reason
 * the scales are answered with faces rather than numbers — and a run of nights
 * compared down a column is exactly the job faces are better at.
 *
 * Unlabelled, and legible without labels, because the two scales do not share
 * a set of glyphs: mood is the faces and energy is the monkeys. That pairing
 * is not invented here — it is what the check-in timeline has always drawn
 * beside the hours for this same night, so a night reads the same on both
 * pages.
 *
 * Absent scales are simply left out. A night measured and never rated has a
 * shorter column, not a column with gaps in it.
 */
export function feelFaces(feel: { mood?: number; energy?: number } | undefined): string[] {
  if (!feel) return [];
  return [
    feel.mood ? MOOD_FACES[feel.mood - 1] : undefined,
    feel.energy ? ENERGY_FACES[feel.energy - 1] : undefined,
  ].filter((face): face is string => !!face);
}

export const KIND_DOMAIN: Record<TimelineKind, Domain> = {
  Sleep: 'personal',
  Emotion: 'personal',
  Meal: 'personal',
  Person: 'personal',
  Meeting: 'professional',
  Task: 'professional',
  Idea: 'professional',
};

/**
 * The two kinds nobody authors.
 *
 * A night is hours — off a watch, or off the sleep sheet — and a day's moods
 * are a set of labels tapped on a grid. Neither is a sentence somebody wrote,
 * so neither has a hand to claim, and a row claiming one would be the app
 * making up a fact about its own data. A night *does* know whether it was
 * typed or imported — see `Night.source` — but that is a claim about a
 * measurement rather than about authorship, and it is not this mark.
 */
const UNAUTHORED = new Set<TimelineKind>(['Sleep', 'Emotion']);

/**
 * Who wrote this row, as the glyph and the sentence that say so.
 *
 * Here rather than in either screen that draws it, because the row has space
 * for the glyph and the sheet has space for the words, and the two must not
 * disagree about which is which. `null` is a row with no author — see
 * `UNAUTHORED` — and is the only case either caller has to handle.
 *
 * A record with no `source` at all predates the field and reads as written by
 * hand, which is what `sourceOf` settles. See `EntrySource` for why that is
 * the right guess rather than an admission of not knowing.
 */
export function sourceMark(event: TimelineEvent): { glyph: string; label: string } | null {
  if (UNAUTHORED.has(event.kind)) return null;
  return SOURCE_MARK[sourceOf(event.source)];
}

/**
 * The answers that mean nothing happened.
 *
 * `CheckIn` offers three of them as a one-tap button — Nothing, Nobody, None —
 * and a yes/no question answered No writes the word straight through. They are
 * worth storing, because the question was asked and got a real answer, and
 * none of them is worth a row on the timeline: a day of five "Nothing"s reads
 * as a full day from the rail and says nothing at all up close.
 */
const NIL_ANSWERS = new Set(['nothing', 'nobody', 'none', 'no']);

/**
 * Whether an answer is nil — the whole of it, not a part of it.
 *
 * "No · but I walked instead" is an answer with something in it, and `CheckIn`
 * joins the parts of a composite answer with " · ", so only a text that is a
 * nil word and nothing else is dropped. Trailing punctuation is ignored so
 * "None." is read the same as the button that writes "None".
 *
 * Blank counts too. A row with no title is not a smaller record than a
 * "Nothing" one, it is a less legible one, and the same rule should get rid
 * of both.
 */
export function isNilAnswer(text: string | undefined): boolean {
  const word = (text ?? '')
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, '');
  return word === '' || NIL_ANSWERS.has(word);
}

/**
 * The opening a meeting's note is written with — see `entriesOf`.
 *
 * "With Priya, Ravi · Work". The app writes this line itself, so reading it
 * back is reading its own format rather than guessing at prose, which is why
 * the names in it need neither a cue word in front of them nor a capital.
 */
const WITH = /^with\s+/i;
const AUTO_MEETING_CONTEXT = /^with\s+.+?\s+·\s+[^.\n]+$/i;

/**
 * The part of a meeting note that belongs under its title.
 *
 * Spoken capture writes its attendee/category context as the first line.
 * Those values now have structured pills on the row, so drawing that generated
 * line again repeats the same name and tag. Hand-written notes and anything
 * after the context line are kept intact.
 */
export function meetingDetail(note: string | undefined, attended: boolean): string | undefined {
  if (!note) return attended ? 'Attended' : undefined;
  const [first, ...rest] = note.split(/\r?\n/);
  if (!AUTO_MEETING_CONTEXT.test(first.trim())) return note;
  const body = rest.join('\n').trim();
  return body || (attended ? 'Attended' : undefined);
}

/**
 * Who a row names.
 *
 * Two readers, because there are two ways a name got into the record. The
 * "With …" line at the head of a meeting's note is the answer to a question
 * that asked who — bare, and as likely to be "mohith kumar" as "Mohith Kumar",
 * because it came off a transcript. Everything else is prose, where a name
 * needs a cue word in front of it to be told apart from a product name.
 *
 * Undefined rather than an empty list where nobody is named, so a row that
 * mentions no one is shaped exactly like every row was before this.
 */
export function peopleOn(title: string, note?: string): string[] | undefined {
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

  if (note && WITH.test(note.trim())) {
    // Only the part before the first separator: the rest of the line is what
    // kind of meeting it was, not who was in it.
    take(namesSaid(note.trim().replace(WITH, '').split('·')[0]));
  }
  take(namesIn(title));
  if (note) take(namesIn(note));

  return out.length ? out : undefined;
}

/**
 * Everything the journal knows, on one spine.
 *
 * The two horizons stay visually separate — each event keeps its domain — but
 * a single chronology is the only way to see a day whole: that the 4pm idea
 * followed a 5.9h night.
 *
 * Nil answers are left out — see `isNilAnswer`. Nothing is lost by it: what a
 * day was asked and what it answered is kept in `state.answered`, not inferred
 * from these rows, so a day answered entirely "Nothing" still counts as
 * answered everywhere that counts them.
 */
export function buildTimeline(state: State): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  /**
   * Where every night is filed — Health, and its Sleep label.
   *
   * The one row on the day with no filing on it, though the store files every
   * night there on the way in and again on every load (see `sleepFiling`): it
   * was simply never handed to the row, so the heading a day is scanned for
   * was missing from the one record the watch writes every morning, and a
   * filter on Health passed the nights by. Read from the rule rather than off
   * each night, which is what the store rewrites them to anyway — and a
   * journal with no Health heading shows none, rather than whatever an older
   * version of the app once filed its nights under.
   */
  const nightFiling = sleepFiling(state.tags);

  for (const night of state.nights) {
    events.push({
      id: `sleep-${night.date}`,
      rowId: night.date,
      date: night.date,
      time: night.wake,
      domain: 'personal',
      kind: 'Sleep',
      title: `${night.total.toFixed(1)}h slept`,
      detail: sleptLine(night, state.metrics[night.date]),
      feels: feelFaces(night.feel),
      aside: night.aside,
      ...(nightFiling.length > 0 ? { tagIds: nightFiling } : {}),
    });
  }

  /**
   * How a day felt, as a row of its own.
   *
   * Two stores feed this, which is a fact about how the app grew rather than
   * about days: `emotions` holds words typed straight into the journal, and a
   * day's `feel` holds the labels the check-in's mood question puts on — the
   * same idea, arrived at from two directions. The check-in's were reaching
   * nothing at all: they set the day score's emotional half and then stopped,
   * so somebody who tagged their morning "restless" found no record of having
   * said so anywhere they could read it back.
   *
   * Merged here, at the one place that turns state into rows, rather than by
   * moving one store into the other — a migration on everybody's journal is a
   * bigger promise than this bug is worth. Unique, because a word can honestly
   * arrive from both.
   */
  const feelWords = (date: string): string[] => {
    const ids = state.feels[date]?.tagIds ?? [];
    return ids
      .map((id) => state.tags.find((tag) => tag.id === id)?.label)
      .filter((label): label is string => !!label);
  };

  const feltOn = new Set([...Object.keys(state.emotions), ...Object.keys(state.feels)]);

  // Emotions carry a day but no clock time, so they head their day's column.
  for (const date of feltOn) {
    const tags = [...new Set([...(state.emotions[date] ?? []), ...feelWords(date)])];
    if (!tags.length) continue;
    events.push({
      id: `mood-${date}`,
      rowId: date,
      date,
      time: '',
      domain: 'personal',
      kind: 'Emotion',
      title: tags.join(' · '),
      detail: tags.length > 1 ? `${tags.length} tags` : undefined,
    });
  }

  for (const meal of state.meals) {
    if (isNilAnswer(meal.text)) continue;
    events.push({
      id: meal.id,
      rowId: meal.id,
      date: meal.date,
      time: meal.time,
      domain: 'personal',
      kind: 'Meal',
      title: meal.text,
      tagIds: meal.tagIds,
      checklist: meal.checklist,
      placeId: meal.placeId,
      routineId: meal.routineId,
      aside: meal.aside,
      source: meal.source,
    });
  }

  for (const person of state.people) {
    // Checked against the name rather than the composed title: the row reads
    // "Met Nobody", which no list of nil answers would ever match.
    if (isNilAnswer(person.name)) continue;
    events.push({
      id: person.id,
      rowId: person.id,
      date: person.date,
      time: person.time,
      domain: 'personal',
      kind: 'Person',
      title: `Met ${person.name}`,
      detail: person.note,
      closed: person.followedUp,
      tagIds: person.tagIds,
      checklist: person.checklist,
      placeId: person.placeId,
      routineId: person.routineId,
      aside: person.aside,
      source: person.source,
    });
  }

  for (const meeting of state.meetings) {
    if (isNilAnswer(meeting.title)) continue;
    events.push({
      id: meeting.id,
      rowId: meeting.id,
      date: meeting.date,
      time: meeting.time,
      domain: 'professional',
      kind: 'Meeting',
      title: meeting.title,
      // What was said outranks the one word saying you turned up: `attended`
      // is already drawn by `closed`, and a summary is the reason the row is
      // worth reading at all.
      detail: meetingDetail(meeting.note, meeting.attended),
      closed: meeting.attended,
      tagIds: meeting.tagIds,
      checklist: meeting.checklist,
      placeId: meeting.placeId,
      routineId: meeting.routineId,
      aside: meeting.aside,
      source: meeting.source,
      people: peopleOn(meeting.title, meeting.note),
    });
  }

  for (const task of state.tasks) {
    if (isNilAnswer(task.text)) continue;
    const when = new Date(task.ts);
    events.push({
      id: task.id,
      rowId: task.id,
      date: dayOf(when),
      time: clockNow(when),
      domain: 'professional',
      kind: 'Task',
      title: task.text,
      ...(task.fromId ? { fromId: task.fromId } : {}),
      detail: task.done ? 'Done' : undefined,
      closed: task.done,
      tagIds: task.tagIds,
      checklist: task.checklist,
      placeId: task.placeId,
      routineId: task.routineId,
      aside: task.aside,
      source: task.source,
      people: peopleOn(task.text),
    });
  }

  for (const idea of state.ideas) {
    if (isNilAnswer(idea.text)) continue;
    const when = new Date(idea.ts);
    events.push({
      id: idea.id,
      rowId: idea.id,
      date: dayOf(when),
      time: clockNow(when),
      domain: 'professional',
      kind: 'Idea',
      title: idea.text,
      tagIds: idea.tagIds,
      checklist: idea.checklist,
      placeId: idea.placeId,
      routineId: idea.routineId,
      aside: idea.aside,
      source: idea.source,
      people: peopleOn(idea.text),
      ...(idea.fromId ? { fromId: idea.fromId } : {}),
    });
  }

  /**
   * Energy answers, read back as the face rather than as a count of stars.
   *
   * Here rather than on each of the six records that can hold an answer: an
   * answer files as whichever kind its question was set to — a meal, a task,
   * an idea — and doing this per kind would mean the same line reading one way
   * under Meals and another under Ideas. What the reader sees is an event, so
   * the event is where it is said. `withEnergyFaces` returns the same string
   * untouched when there are no stars in it, which is almost every row.
   */
  const read = events.map((event) => {
    /**
     * A mood-scale answer is filed as a normal entry as well as on the day.
     * Keep its face beside that entry's timestamp, where night ratings already
     * live, instead of making the reader translate the `Mood: 3/5` in its text.
     * Energy is stored on the day, so pair it with this row only when the row
     * itself is the mood-scale answer.
     */
    const moodAnswer = /^Mood:\s*([1-5])\/5(?:\b|$)/i.exec(event.title);
    const dayFeel = state.feels[event.date];
    const feels = moodAnswer
      ? feelFaces({ mood: Number(moodAnswer[1]), energy: dayFeel?.energy })
      : event.feels;

    return {
      ...event,
      ...(feels?.length ? { feels } : {}),
      title: withEnergyFaces(state, event.title),
      ...(event.detail ? { detail: withEnergyFaces(state, event.detail) } : {}),
    };
  });

  // Newest day first, chronological within the day, all-day entries leading.
  return read.sort((a, b) =>
    a.date === b.date ? a.time.localeCompare(b.time) : b.date.localeCompare(a.date),
  );
}

/**
 * A day's entries, most recent first.
 *
 * The opposite of the order above, and both are wanted. A day is *drawn*
 * forwards — the rail down the side of the timeline, the entries listed under
 * each point of a check-in — because those are pictures of the day as it
 * happened, and a picture of a day that runs upwards is a picture of nothing.
 *
 * A day is *read* backwards. The thing you open the app for is the one you
 * just wrote, and forwards it is at the bottom, under everything the day has
 * already accumulated: the more you record, the further you scroll to find it.
 *
 * Entries with no clock still lead. A mood carries a day rather than a minute,
 * so it is not the oldest thing that happened — it is a fact about the whole
 * day, and treating its blank time as midnight would bury at the end of the
 * list the one row that heads it.
 *
 * Newest day first, as above — the days are already in that order and this
 * must not shuffle them together. Callers pass one day at a time today, which
 * is exactly the input on which a time-only comparison looks correct and stays
 * wrong.
 *
 * Returns a new array. The caller's is usually `buildTimeline`'s own, which
 * several other readers are holding in the order it promised them.
 */
export function newestFirst(events: TimelineEvent[]): TimelineEvent[] {
  return [...events].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    if (!a.time || !b.time) return a.time ? 1 : b.time ? -1 : 0;
    return b.time.localeCompare(a.time);
  });
}

function dayOf(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export type Totals = {
  events: number;
  days: number;
  byKind: Record<TimelineKind, number>;
  sleepHours: number;
  sleepNights: number;
};

export function totalsOf(events: TimelineEvent[], state: State): Totals {
  const byKind: Record<TimelineKind, number> = {
    Sleep: 0,
    Emotion: 0,
    Meal: 0,
    Person: 0,
    Meeting: 0,
    Task: 0,
    Idea: 0,
  };
  const days = new Set<string>();
  let sleepHours = 0;
  let sleepNights = 0;

  for (const e of events) {
    byKind[e.kind]++;
    days.add(e.date);
    if (e.kind === 'Sleep') {
      const night = state.nights.find((n) => n.date === e.date);
      if (night) {
        sleepHours += night.total;
        sleepNights++;
      }
    }
  }

  return { events: events.length, days: days.size, byKind, sleepHours, sleepNights };
}


/**
 * The day's rows, with what came out of a thing drawn under the thing.
 *
 * A meeting leaves you owing two calls, and in clock order those calls land
 * wherever their own stamps put them — four rows down, under a heading that
 * says nothing about the meeting. The reader is left inferring the connection
 * from a shared category, which two unrelated afternoons under Work would
 * share just as well.
 *
 * So a child is lifted out of its place in the day and set directly under its
 * parent, in the order the parent raised them. Everything else keeps the order
 * it had: this moves the few rows that name a parent and nothing else.
 *
 * A child whose parent is not in this list — filed on another day, or deleted
 * since — stays exactly where it was. It is still owed; it has simply lost the
 * note saying where it came from, which is the failure this shape is built to
 * fail with. See `Task.fromId`.
 */
export function nested(events: TimelineEvent[]): (TimelineEvent & { under?: boolean })[] {
  const parents = new Set(events.map((event) => event.id));
  const children = new Map<string, TimelineEvent[]>();

  for (const event of events) {
    if (!event.fromId || !parents.has(event.fromId) || event.fromId === event.id) continue;
    const kin = children.get(event.fromId) ?? [];
    kin.push(event);
    children.set(event.fromId, kin);
  }
  if (children.size === 0) return events;

  const moved = new Set([...children.values()].flat().map((event) => event.id));
  const out: (TimelineEvent & { under?: boolean })[] = [];
  for (const event of events) {
    if (moved.has(event.id)) continue;
    out.push(event);
    for (const child of children.get(event.id) ?? []) out.push({ ...child, under: true });
  }
  return out;
}
