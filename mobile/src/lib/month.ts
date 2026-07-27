import { dayKey } from './date';

export type MonthCell = { key: string; day: number } | null;

export const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function monthLabel(year: number, month: number): string {
  return `${MONTHS[month]} ${year}`;
}

/** Shifts a year/month pair by whole months, rolling the year over. */
export function addMonths(year: number, month: number, delta: number) {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

/**
 * Weeks of a month, Sunday-first, padded with nulls so every row has 7 cells.
 * Padding with nulls rather than neighbouring months' days keeps the grid
 * honest: a blank cell is unambiguously "not this month".
 */
export function monthGrid(year: number, month: number): MonthCell[][] {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const lead = first.getDay();

  const cells: MonthCell[] = Array(lead).fill(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ key: dayKey(new Date(year, month, day)), day });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: MonthCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Every day key in a month, ascending. */
export function monthDays(year: number, month: number): string[] {
  const count = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: count }, (_, i) => dayKey(new Date(year, month, i + 1)));
}

/** True when the month is entirely in the future — nothing to show yet. */
export function isFutureMonth(year: number, month: number): boolean {
  const now = new Date();
  return year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth());
}
