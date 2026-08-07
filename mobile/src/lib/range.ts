import { mealsFor } from '../store';
import type { State } from '../types';
import { dayKey, minutesOfDay } from './date';
import { nightsIn } from './metrics';

/**
 * The two windows the overview reads its charts over.
 *
 * Rolling windows ending today, not calendar weeks and months: the question
 * being asked is "how have I been lately", and on the 2nd of the month a
 * calendar month answers it with two days of data. The calendar screen is
 * still there for "what happened in July".
 */
export type Range = 'week' | 'month';

export const RANGE_DAYS: Record<Range, number> = { week: 7, month: 30 };

export const RANGE_LABEL: Record<Range, string> = { week: 'Week', month: 'Month' };

/** Day keys in the window, oldest first, ending today. */
export function rangeDays(range: Range, now: Date = new Date()): string[] {
  const count = RANGE_DAYS[range];
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (count - 1 - i));
    return dayKey(d);
  });
}

// ── sleep ───────────────────────────────────────────────────────────────

export type SleepStats = {
  /** One entry per day in the window; null where nothing was recorded. */
  series: { date: string; total: number; deep: number }[];
  nights: number;
  meanTotal: number;
  meanDeep: number;
  /** Mean bedtime and waking as minutes-of-day, or null without nights. */
  meanBed: number | null;
  meanWake: number | null;
};

const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;

/**
 * Bedtimes average around midnight, where the clock wraps.
 *
 * 23:40 and 00:20 are forty minutes apart, but averaged as 1420 and 20 they
 * give 12:00 — the middle of the following day. Late-evening times are carried
 * past midnight before averaging so the mean lands between them, then wrapped
 * back onto the clock.
 */
function meanClock(times: string[]): number | null {
  if (times.length === 0) return null;
  const minutes = times.map(minutesOfDay).map((m) => (m >= 12 * 60 ? m - 24 * 60 : m));
  return ((Math.round(mean(minutes)) % 1440) + 1440) % 1440;
}

export function sleepStats(state: State, days: string[]): SleepStats {
  const nights = nightsIn(state, days);
  const byDate = new Map(nights.map((n) => [n.date, n]));

  return {
    series: days.map((date) => ({
      date,
      total: byDate.get(date)?.total ?? 0,
      deep: byDate.get(date)?.deep ?? 0,
    })),
    nights: nights.length,
    meanTotal: mean(nights.map((n) => n.total)),
    meanDeep: mean(nights.map((n) => n.deep)),
    meanBed: meanClock(nights.map((n) => n.bed)),
    meanWake: meanClock(nights.map((n) => n.wake)),
  };
}

// ── eating ──────────────────────────────────────────────────────────────

export type MealPoint = { date: string; minutes: number; text: string };

export type MealStats = {
  /** Every meal in the window, placed by day and clock time. */
  points: MealPoint[];
  count: number;
  /** Meals per day across the whole window, days with none included. */
  perDay: number;
  /** Days carrying at least one meal. */
  daysWithMeals: number;
  earliest: number | null;
  latest: number | null;
  /** Mean time of the first meal of a day — the one habit worth a number. */
  meanFirst: number | null;
};

export function mealStats(state: State, days: string[]): MealStats {
  const points: MealPoint[] = [];
  const firsts: number[] = [];

  for (const date of days) {
    const meals = mealsFor(state, date);
    if (meals.length > 0) firsts.push(minutesOfDay(meals[0].time));
    for (const meal of meals) {
      points.push({ date, minutes: minutesOfDay(meal.time), text: meal.text });
    }
  }

  const times = points.map((p) => p.minutes);

  return {
    points,
    count: points.length,
    perDay: days.length ? points.length / days.length : 0,
    daysWithMeals: firsts.length,
    earliest: times.length ? Math.min(...times) : null,
    latest: times.length ? Math.max(...times) : null,
    meanFirst: firsts.length ? Math.round(mean(firsts)) : null,
  };
}
