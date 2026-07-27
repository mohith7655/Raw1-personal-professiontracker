import { dayKey, daysAgo, shortDate } from './date';

export type DayGroup<T> = {
  /** yyyy-mm-dd */
  key: string;
  /** TODAY / YESTERDAY / 26 JUL */
  label: string;
  items: T[];
};

/** "2026-07-28" -> "TODAY" */
export function dayHeading(key: string): string {
  if (key === dayKey()) return 'Today';
  if (key === daysAgo(1)) return 'Yesterday';
  return shortDate(key);
}

/**
 * Buckets a list into days, newest day first, preserving each day's own order.
 *
 * The professional log is append-only and grows without bound; without a date
 * spine an idea from last week reads as though it were captured just now.
 */
export function groupByDay<T>(items: T[], dateOf: (item: T) => string): DayGroup<T>[] {
  const buckets = new Map<string, T[]>();

  for (const item of items) {
    const key = dateOf(item);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else buckets.set(key, [item]);
  }

  return [...buckets.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, group]) => ({ key, label: dayHeading(key), items: group }));
}
