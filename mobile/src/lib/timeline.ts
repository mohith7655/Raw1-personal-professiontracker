import type { Domain, State } from '../types';
import { clockNow, hoursLabel } from './date';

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
   * The routine that raised the question this answers, when one did.
   *
   * Copied off the record rather than resolved to a name here: a routine can
   * be renamed while the day is on screen, and the id is what lets a row still
   * be matched to it. Rows with none are everything captured outside a routine.
   */
  routineId?: string;
};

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
      detail: `${night.bed} → ${night.wake} · ${hoursLabel(night.deep)} deep`,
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
      detail: task.done ? 'Done' : undefined,
      closed: task.done,
      tagIds: task.tagIds,
      routineId: task.routineId,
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
    });
  }

  // Newest day first, chronological within the day, all-day entries leading.
  return events.sort((a, b) =>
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
