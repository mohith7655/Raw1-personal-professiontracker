import { clockNow, dayKey } from '../lib/date';
import type { Night } from '../types';

/**
 * Health Connect's sleep sessions, turned into the journal's nights.
 *
 * Kept apart from the native module on purpose: this is the half with all the
 * decisions in it, and it should be readable — and runnable — on any platform,
 * including the ones where Health Connect does not exist.
 */

/** The shape this file needs from a session. The library's is wider. */
export type SleepStage = { startTime: string; endTime: string; stage: number };
export type SleepSession = { startTime: string; endTime: string; stages?: SleepStage[] };

/**
 * `SleepStageType.DEEP`. Inlined rather than imported so that importing this
 * file never pulls the native module in behind it.
 */
const DEEP_STAGE = 5;

const HOUR = 3600e3;

/**
 * Below this, it is a nap.
 *
 * Samsung files naps as sessions of their own, and the journal has one night
 * per day with a single bedtime and waking — so an afternoon hour would not
 * add to a night, it would replace one.
 */
const MIN_NIGHT_HOURS = 3;

/** Hours between two ISO timestamps; 0 if either is unreadable. */
function spanHours(from: string, to: string): number {
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return (end - start) / HOUR;
}

/** One decimal, the same precision the sleep question accepts by hand. */
const round = (hours: number) => Math.round(hours * 10) / 10;

/**
 * The nights in a batch of sessions, one per day at most.
 *
 * A night is filed under the day it *ended*: sleep starting at 23:10 on Tuesday
 * is Wednesday's night, which is both how the check-in asks about it in the
 * morning and how the calendar reads it back. Where a day somehow holds two
 * qualifying sessions, the longer one is the night.
 */
export function nightsFromSessions(sessions: SleepSession[]): Night[] {
  const byDay = new Map<string, Night>();

  for (const session of sessions) {
    const total = spanHours(session.startTime, session.endTime);
    if (total < MIN_NIGHT_HOURS) continue;

    const start = new Date(Date.parse(session.startTime));
    const end = new Date(Date.parse(session.endTime));
    const date = dayKey(end);

    const deep = (session.stages ?? [])
      .filter((stage) => stage.stage === DEEP_STAGE)
      .reduce((sum, stage) => sum + spanHours(stage.startTime, stage.endTime), 0);

    const night: Night = {
      date,
      total: round(total),
      // A watch that reports no stages reports no deep sleep, which is honest:
      // zero here reads as "not measured" everywhere the journal shows it.
      deep: round(Math.min(deep, total)),
      bed: clockNow(start),
      wake: clockNow(end),
      source: 'health',
    };

    const existing = byDay.get(date);
    if (!existing || night.total > existing.total) byDay.set(date, night);
  }

  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}
