import { buildTimeline, type TimelineEvent } from './timeline';
import { dayKey } from './date';
import type { State, Tag } from '../types';

/**
 * One category's whole record, read back a day at a time.
 *
 * The Timeline is scoped to a single day — a week strip picks one, and the
 * category chips narrow what that day shows. That answers "what did I record
 * on Tuesday" and cannot answer "what has this category ever held", which is
 * the question a heading is for: you file under Health for months in order to
 * be able to read Health back.
 *
 * Newest first, today at the top. A journal is read backwards — what happened
 * today, then yesterday — and a category's page is the same journal with
 * everything outside the heading taken out of it.
 */

/** The windows the page can be read over. */
export type LogRange = 'today' | 'thisWeek' | 'last7' | 'all';

export const RANGE_LABEL: Record<LogRange, string> = {
  today: 'Today',
  thisWeek: 'This week',
  last7: 'Last 7 days',
  all: 'All',
};

/**
 * The earliest day a window includes, or null where it includes everything.
 *
 * `thisWeek` and `last7` are deliberately different things, because they
 * answer different questions and agree only on a Sunday. This week is the
 * calendar week so far — Monday to today — and is what "have I done it this
 * week" means; the last seven days is a rolling window and is what "how have
 * I been lately" means. Offering one under both names would be the app
 * pretending to a distinction it was not keeping.
 */
export function since(range: LogRange, now: Date = new Date()): string | null {
  if (range === 'all') return null;
  if (range === 'today') return dayKey(now);

  const from = new Date(now);
  if (range === 'last7') {
    from.setDate(from.getDate() - 6);
    return dayKey(from);
  }

  // Monday as the first day of the week; `getDay` counts from Sunday, so
  // Sunday is six days into the week rather than the start of the next one.
  const weekday = (from.getDay() + 6) % 7;
  from.setDate(from.getDate() - weekday);
  return dayKey(from);
}

/**
 * The ids an entry may wear to count as being in a category.
 *
 * The heading *and* everything under it. "Health" is not a label most entries
 * wear — they wear its children — so a page listing only entries tagged with
 * the heading itself would read as an empty category rather than as a
 * narrowing. The same rule the Timeline's own filter uses.
 */
export function idsUnder(state: State, categoryId: string): string[] {
  return [
    categoryId,
    ...state.tags.filter((tag) => tag.parentId === categoryId).map((tag) => tag.id),
  ];
}

/** A day of the log: its date, and what was recorded under the heading on it. */
export type LogDay = { date: string; events: TimelineEvent[] };

/**
 * Everything filed under a heading, newest day first.
 *
 * Days with nothing in them are left out rather than drawn empty. A category
 * you write in twice a week would otherwise be five blank rows for every two
 * that say anything, and the gaps are not information — the dates on the rows
 * that remain already say where the silences were.
 */
export function categoryLog(
  state: State,
  categoryId: string,
  range: LogRange,
  now: Date = new Date(),
): LogDay[] {
  const ids = new Set(idsUnder(state, categoryId));
  const from = since(range, now);
  const today = dayKey(now);

  const byDay = new Map<string, TimelineEvent[]>();
  for (const event of buildTimeline(state)) {
    // Nothing after today. A record cannot be made in the future, and a date
    // ahead of today is a clock that was wrong when something was written —
    // which would otherwise sit permanently at the top of the page.
    if (event.date > today) continue;
    if (from && event.date < from) continue;
    if (!(event.tagIds ?? []).some((id) => ids.has(id))) continue;

    const day = byDay.get(event.date);
    if (day) day.push(event);
    else byDay.set(event.date, [event]);
  }

  return [...byDay.entries()]
    .map(([date, events]) => ({
      date,
      // Within a day, latest first: the day is read back the way the page is.
      events: events.sort((a, b) => b.time.localeCompare(a.time)),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** How many entries a heading holds in the window — for the count on the page. */
export function logCount(days: LogDay[]): number {
  return days.reduce((total, day) => total + day.events.length, 0);
}

/**
 * A day's heading: Today, Yesterday, or the date written out.
 *
 * The two nearest days are named rather than dated because that is how they
 * are referred to, and because "Thu 11 Sep" at the top of a page opened today
 * makes the reader work out that it is today.
 */
export function dayLabel(date: string, now: Date = new Date()): string {
  const today = dayKey(now);
  if (date === today) return 'Today';

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date === dayKey(yesterday)) return 'Yesterday';

  const at = new Date(`${date}T12:00:00`);
  return at.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    // The year only where it is not this one, so a page of recent days is not
    // four identical suffixes down the left.
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/** The heading itself, for the page's title. */
export function categoryOf(state: State, categoryId: string): Tag | undefined {
  return state.tags.find((tag) => tag.id === categoryId);
}
