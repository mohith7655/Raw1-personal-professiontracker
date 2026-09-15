import { ENERGY_FACES, MOOD_FACES, type DayMetrics, type Domain, type Night, type State } from '../types';
import { clockNow, hoursLabel } from './date';
import { withEnergyFaces } from './energy';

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
  /**
   * The record this one came out of — see `Task.fromId`.
   *
   * Carried so the day can draw them together. A task that came out of a
   * meeting belongs under that meeting, not four rows below it in clock order
   * with a shared category as the only hint that they are related.
   */
  fromId?: string;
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
 * What the night was, and how it left you, on one line.
 *
 * The hours are the watch's half and the two scales are yours, and the second
 * half was the one nowhere on the timeline — a run of five-hour nights read
 * identically whether they wrecked you or not, which is the whole reason
 * `Night.feel` is asked for. Absent scales are simply left off: a night that
 * was measured and never rated is a shorter line, not a line with gaps in it.
 *
 * `body` adds a second line under it — see `measuredLine`. Two lines rather
 * than one long one because they are two different kinds of claim: the first
 * is the night as you and the clock describe it, the second is what a sensor
 * recorded, and running them together would make one sentence of both.
 */
export function sleptLine(night: Night, body?: DayMetrics): string {
  const mood = night.feel?.mood;
  const energy = night.feel?.energy;
  const said = [
    `${night.bed} → ${night.wake}`,
    `${hoursLabel(night.deep)} deep`,
    /**
     * The two scales as their faces, not as "Mood Good · Energy Okay".
     *
     * Four phrases on a line that is read while scanning a fortnight of them,
     * where two of the four were the app naming its own controls back at the
     * reader. A face is recognised instead of read — the same reason the
     * scales are answered with faces rather than numbers — and a run of
     * nights compared down a column is exactly the job faces are better at.
     *
     * Unlabelled, and legible without labels, because the two scales do not
     * share a set of glyphs: mood is the faces and energy is the monkeys.
     * That pairing is not invented here — it is what the check-in timeline
     * has always drawn beside the hours for this same night, so a night now
     * reads the same on both pages.
     */
    mood ? MOOD_FACES[mood - 1] : undefined,
    energy ? ENERGY_FACES[energy - 1] : undefined,
  ]
    .filter(Boolean)
    .join(' · ');

  const measured = measuredLine(body);
  return measured ? `${said}\n${measured}` : said;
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
      aside: night.aside,
    });
  }

  // Emotions carry a day but no clock time, so they head their day's column.
  for (const [date, tags] of Object.entries(state.emotions)) {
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
      routineId: meal.routineId,
      aside: meal.aside,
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
      routineId: person.routineId,
      aside: person.aside,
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
      detail: meeting.note || (meeting.attended ? 'Attended' : undefined),
      closed: meeting.attended,
      tagIds: meeting.tagIds,
      routineId: meeting.routineId,
      aside: meeting.aside,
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
      routineId: task.routineId,
      aside: task.aside,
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
      routineId: idea.routineId,
      aside: idea.aside,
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
  const read = events.map((event) => ({
    ...event,
    title: withEnergyFaces(state, event.title),
    ...(event.detail ? { detail: withEnergyFaces(state, event.detail) } : {}),
  }));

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
