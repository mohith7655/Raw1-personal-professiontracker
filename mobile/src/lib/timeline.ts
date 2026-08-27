import type { Domain, State } from '../types';
import { clockNow, hoursLabel } from './date';

export type TimelineKind = 'Sleep' | 'Emotion' | 'Meal' | 'Person' | 'Meeting' | 'Task' | 'Idea';

export type TimelineEvent = {
  id: string;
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
 * Everything the journal knows, on one spine.
 *
 * The two horizons stay visually separate — each event keeps its domain — but
 * a single chronology is the only way to see a day whole: that the 4pm idea
 * followed a 5.9h night.
 */
export function buildTimeline(state: State): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  for (const night of state.nights) {
    events.push({
      id: `sleep-${night.date}`,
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
      date,
      time: '',
      domain: 'personal',
      kind: 'Emotion',
      title: tags.join(' · '),
      detail: tags.length > 1 ? `${tags.length} tags` : undefined,
    });
  }

  for (const meal of state.meals) {
    events.push({
      id: meal.id,
      date: meal.date,
      time: meal.time,
      domain: 'personal',
      kind: 'Meal',
      title: meal.text,
      tagIds: meal.tagIds,
    });
  }

  for (const person of state.people) {
    events.push({
      id: person.id,
      date: person.date,
      time: person.time,
      domain: 'personal',
      kind: 'Person',
      title: `Met ${person.name}`,
      detail: person.note,
      closed: person.followedUp,
      tagIds: person.tagIds,
    });
  }

  for (const meeting of state.meetings) {
    events.push({
      id: meeting.id,
      date: meeting.date,
      time: meeting.time,
      domain: 'professional',
      kind: 'Meeting',
      title: meeting.title,
      detail: meeting.attended ? 'Attended' : undefined,
      closed: meeting.attended,
      tagIds: meeting.tagIds,
    });
  }

  for (const task of state.tasks) {
    const when = new Date(task.ts);
    events.push({
      id: task.id,
      date: dayOf(when),
      time: clockNow(when),
      domain: 'professional',
      kind: 'Task',
      title: task.text,
      detail: task.done ? 'Done' : undefined,
      closed: task.done,
      tagIds: task.tagIds,
    });
  }

  for (const idea of state.ideas) {
    const when = new Date(idea.ts);
    events.push({
      id: idea.id,
      date: dayOf(when),
      time: clockNow(when),
      domain: 'professional',
      kind: 'Idea',
      title: idea.text,
      tagIds: idea.tagIds,
    });
  }

  // Newest day first, chronological within the day, all-day entries leading.
  return events.sort((a, b) =>
    a.date === b.date ? a.time.localeCompare(b.time) : b.date.localeCompare(a.date),
  );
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
