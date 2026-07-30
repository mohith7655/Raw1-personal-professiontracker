import {
  emotionsFor,
  entryCountFor,
  ideasFor,
  mealsFor,
  meetingsFor,
  nightFor,
  peopleFor,
  tasksFor,
} from '../store';
import type { Domain, Night, State } from '../types';
import { clockNow } from './date';

export type MetricKey =
  | 'nights'
  | 'meanSleep'
  | 'meanDeep'
  | 'meals'
  | 'moodDays'
  | 'people'
  | 'entries'
  | 'meetings'
  | 'tasks'
  | 'ideas'
  | 'activeDays';

export type SummaryRow = { key: MetricKey; label: string; value: string };

export const METRIC_TITLE: Record<MetricKey, string> = {
  nights: 'Nights logged',
  meanSleep: 'Mean sleep',
  meanDeep: 'Mean deep',
  meals: 'Meals',
  moodDays: 'Days with a mood',
  people: 'People met',
  entries: 'Entries',
  meetings: 'Meetings',
  tasks: 'Tasks',
  ideas: 'Ideas',
  activeDays: 'Active days',
};

/** The one-line gloss under each metric's headline figure. */
export const METRIC_CAPTION: Record<MetricKey, string> = {
  nights: 'Nights with sleep recorded this month',
  meanSleep: 'Average total sleep across recorded nights',
  meanDeep: 'Average deep sleep across recorded nights',
  meals: 'Meals logged this month',
  moodDays: 'Days carrying at least one emotion tag',
  people: 'Someone new recorded this month',
  entries: 'Everything filed to the professional horizon',
  meetings: 'Meetings on the calendar this month',
  tasks: 'Tasks created this month',
  ideas: 'Ideas captured this month',
  activeDays: 'Days with at least one professional entry',
};

export function nightsIn(state: State, days: string[]): Night[] {
  return days.map((d) => nightFor(state, d)).filter((n): n is Night => !!n);
}

const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;

export function summaryRows(state: State, domain: Domain, days: string[]): SummaryRow[] {
  if (domain === 'personal') {
    const nights = nightsIn(state, days);
    const has = nights.length > 0;
    return [
      { key: 'nights', label: METRIC_TITLE.nights, value: String(nights.length) },
      {
        key: 'meanSleep',
        label: METRIC_TITLE.meanSleep,
        value: has ? `${mean(nights.map((n) => n.total)).toFixed(1)}h` : '—',
      },
      {
        key: 'meanDeep',
        label: METRIC_TITLE.meanDeep,
        value: has ? `${mean(nights.map((n) => n.deep)).toFixed(1)}h` : '—',
      },
      {
        key: 'meals',
        label: METRIC_TITLE.meals,
        value: String(days.reduce((s, d) => s + mealsFor(state, d).length, 0)),
      },
      {
        key: 'moodDays',
        label: METRIC_TITLE.moodDays,
        value: String(days.filter((d) => emotionsFor(state, d).length > 0).length),
      },
      {
        key: 'people',
        label: METRIC_TITLE.people,
        value: String(days.reduce((s, d) => s + peopleFor(state, d).length, 0)),
      },
    ];
  }

  return [
    {
      key: 'entries',
      label: METRIC_TITLE.entries,
      value: String(days.reduce((s, d) => s + entryCountFor(state, d), 0)),
    },
    {
      key: 'meetings',
      label: METRIC_TITLE.meetings,
      value: String(days.reduce((s, d) => s + meetingsFor(state, d).length, 0)),
    },
    {
      key: 'tasks',
      label: METRIC_TITLE.tasks,
      value: String(days.reduce((s, d) => s + tasksFor(state, d).length, 0)),
    },
    {
      key: 'ideas',
      label: METRIC_TITLE.ideas,
      value: String(days.reduce((s, d) => s + ideasFor(state, d).length, 0)),
    },
    {
      key: 'activeDays',
      label: METRIC_TITLE.activeDays,
      value: String(days.filter((d) => entryCountFor(state, d) > 0).length),
    },
  ];
}

// ── flattened professional records ──────────────────────────────────────

export type EntryKind = 'Meeting' | 'Task' | 'Idea';

export type FlatEntry = {
  id: string;
  date: string;
  time: string;
  kind: EntryKind;
  text: string;
  /** Struck through in lists: an attended meeting or a completed task. */
  closed: boolean;
};

/**
 * Meetings, tasks and ideas as one comparable list.
 *
 * Meetings carry a date and a clock time; tasks and ideas carry an epoch. This
 * normalises both onto date + HH:MM so a day's records can interleave.
 */
export function flatEntries(state: State, days: string[], kinds?: EntryKind[]): FlatEntry[] {
  const want = (k: EntryKind) => !kinds || kinds.includes(k);
  const out: FlatEntry[] = [];

  for (const date of days) {
    if (want('Meeting')) {
      for (const m of meetingsFor(state, date)) {
        out.push({
          id: m.id,
          date,
          time: m.time,
          kind: 'Meeting',
          text: m.title,
          closed: m.attended,
        });
      }
    }
    if (want('Task')) {
      for (const t of tasksFor(state, date)) {
        out.push({
          id: t.id,
          date,
          time: clockNow(new Date(t.ts)),
          kind: 'Task',
          text: t.text,
          closed: t.done,
        });
      }
    }
    if (want('Idea')) {
      for (const i of ideasFor(state, date)) {
        out.push({
          id: i.id,
          date,
          time: clockNow(new Date(i.ts)),
          kind: 'Idea',
          text: i.text,
          closed: false,
        });
      }
    }
  }

  return out.sort((a, b) =>
    a.date === b.date ? a.time.localeCompare(b.time) : b.date.localeCompare(a.date),
  );
}
