import { dayKey } from '../lib/date';

/**
 * The two things the watch measures but does not report: when you stopped.
 *
 * Health Connect has no "break" record and Samsung does not write one. What it
 * does write is a dense run of step intervals through the day, and the shape of
 * a break is the hole between them. This turns those holes into something the
 * journal can show.
 *
 * Everything here is pure, so it lives outside the platform-split files and can
 * be read on any platform — including the web bundle, which never loads the
 * native module at all.
 */

/** A step interval as Health Connect reports it. */
export type StepSpan = { startTime: string; endTime: string; count: number };

export type Break = { start: string; end: string; minutes: number };

/**
 * Below this a gap is just a quiet few minutes at a desk, not a break worth
 * naming. Above it, someone stopped doing whatever they were doing.
 */
const BREAK_MINUTES = 45;

/** Gaps outside these hours are sleep or wind-down, not breaks in a day. */
const WAKING_START = 7;
const WAKING_END = 22;

const clock = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/**
 * Breaks in one day, oldest first, plus the longest still stretch in minutes.
 *
 * Spans are sorted and merged as we go because Health Connect makes no ordering
 * promise and Samsung writes overlapping intervals when two sources (watch and
 * phone) both counted the same walk — an unmerged overlap would read as a gap
 * that never happened.
 */
export function breaksFor(
  spans: StepSpan[],
  date: string,
): { breaks: Break[]; longestStill: number } {
  const active = spans
    .filter((s) => s.count > 0 && dayKey(new Date(s.startTime)) === date)
    .map((s) => ({ start: new Date(s.startTime), end: new Date(s.endTime) }))
    .sort((a, b) => a.start.getTime() - b.start.getTime());

  if (active.length === 0) return { breaks: [], longestStill: 0 };

  const breaks: Break[] = [];
  let longest = 0;
  // The running end of the merged span we are measuring the next gap from.
  let cursor = active[0].end;

  for (const span of active.slice(1)) {
    if (span.start <= cursor) {
      if (span.end > cursor) cursor = span.end;
      continue;
    }

    const minutes = Math.round((span.start.getTime() - cursor.getTime()) / 60000);
    const withinWakingHours =
      cursor.getHours() >= WAKING_START && span.start.getHours() < WAKING_END;

    if (minutes >= BREAK_MINUTES && withinWakingHours) {
      breaks.push({ start: clock(cursor), end: clock(span.start), minutes });
      if (minutes > longest) longest = minutes;
    }

    cursor = span.end;
  }

  return { breaks, longestStill: longest };
}

/** Mean of the values that exist, or undefined when none do. */
export function meanOf(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Drops undefined and zero-length fields so an empty day stays empty. */
export function compact<T extends Record<string, unknown>>(input: T): T {
  const out = {} as T;
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    out[key as keyof T] = value as T[keyof T];
  }
  return out;
}
