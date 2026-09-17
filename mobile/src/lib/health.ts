import type { DayMetrics, Night, State } from '../types';
import { dayKey } from './date';
import { nightFor } from '../store';

/**
 * Readiness, computed from your own history rather than a population norm.
 *
 * Every component is a comparison against *your* recent baseline, because an
 * absolute figure says nothing useful: seven hours is a short night for one
 * person and a long one for another, and a resting heart rate of 64 is only
 * meaningful next to what yours usually is.
 *
 * The score is deliberately refusable. It needs a baseline to compare against,
 * and until one exists `readiness` returns null and the screen shows nothing —
 * a number invented on day one would be the same fiction as a seeded journal.
 */

/** Days of history needed before a baseline means anything. */
const MIN_BASELINE_DAYS = 3;

/** How far back a baseline looks. */
const BASELINE_DAYS = 14;

export type Component = {
  key: 'sleep' | 'deep' | 'hrv' | 'restingHr';
  label: string;
  /** 0–1, where 0.5 is "exactly your usual". */
  ratio: number;
  weight: number;
};

export type Readiness = {
  /** 0–100. */
  score: number;
  /** Change against yesterday's score, or null when yesterday cannot be scored. */
  delta: number | null;
  components: Component[];
  /** The plainest true sentence about what drove it. */
  summary: string;
};

/**
 * The headline pulse should show the normal heart-rate stream when Samsung
 * Health has not written its separate resting-heart-rate record. The two are
 * intentionally not interchangeable for readiness, but a real average pulse
 * is much more useful than an empty "Heart rate" card.
 */
export function heartRateForDisplay(
  metrics: DayMetrics | undefined,
): { value: number | undefined; source: 'resting' | 'average' | null } {
  if (metrics?.restingHr !== undefined) return { value: metrics.restingHr, source: 'resting' };
  if (metrics?.avgHr !== undefined) return { value: metrics.avgHr, source: 'average' };
  return { value: undefined, source: null };
}

const median = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** The days before `date`, most recent first, that a baseline may draw on. */
function historyBefore(date: string, days = BASELINE_DAYS): string[] {
  const out: string[] = [];
  const at = new Date(`${date}T12:00:00`);
  for (let i = 1; i <= days; i++) {
    const d = new Date(at);
    d.setDate(d.getDate() - i);
    out.push(dayKey(d));
  }
  return out;
}

/**
 * Scores one measure against its baseline.
 *
 * Ratios are centred on 0.5 and clamped, so "the same as usual" is a neutral
 * half-mark and a spectacular night cannot drag the whole score to 100 on its
 * own. `higherIsBetter` is false for resting heart rate, where a rise is the
 * unfavourable direction.
 */
function scoreAgainst(
  value: number | undefined,
  baseline: number | null,
  higherIsBetter = true,
): number | null {
  if (value === undefined || baseline === null || baseline <= 0) return null;
  const change = (value - baseline) / baseline;
  const signed = higherIsBetter ? change : -change;
  // ±25% away from baseline saturates the component.
  return Math.max(0, Math.min(1, 0.5 + signed * 2));
}

function componentsFor(state: State, date: string): Component[] {
  const night = nightFor(state, date);
  const body = state.metrics[date];
  const history = historyBefore(date);

  const pastNights = history
    .map((d) => nightFor(state, d))
    .filter((n): n is Night => !!n);
  const pastMetrics = history
    .map((d) => state.metrics[d])
    .filter((m): m is DayMetrics => !!m);

  if (pastNights.length < MIN_BASELINE_DAYS && pastMetrics.length < MIN_BASELINE_DAYS) return [];

  const out: Component[] = [];

  const sleepRatio = scoreAgainst(night?.total, median(pastNights.map((n) => n.total)));
  if (sleepRatio !== null) {
    out.push({ key: 'sleep', label: 'Sleep length', ratio: sleepRatio, weight: 35 });
  }

  const deepRatio = scoreAgainst(
    night && night.total > 0 ? night.deep / night.total : undefined,
    median(pastNights.filter((n) => n.total > 0).map((n) => n.deep / n.total)),
  );
  if (deepRatio !== null) {
    out.push({ key: 'deep', label: 'Deep sleep', ratio: deepRatio, weight: 20 });
  }

  const hrvRatio = scoreAgainst(
    body?.hrv,
    median(pastMetrics.map((m) => m.hrv).filter((v): v is number => v !== undefined)),
  );
  if (hrvRatio !== null) {
    out.push({ key: 'hrv', label: 'HRV', ratio: hrvRatio, weight: 25 });
  }

  const rhrRatio = scoreAgainst(
    body?.restingHr,
    median(pastMetrics.map((m) => m.restingHr).filter((v): v is number => v !== undefined)),
    false,
  );
  if (rhrRatio !== null) {
    out.push({ key: 'restingHr', label: 'Resting heart rate', ratio: rhrRatio, weight: 20 });
  }

  return out;
}

/** The weighted score for a day, or null when nothing can be compared. */
function scoreFor(state: State, date: string): number | null {
  const components = componentsFor(state, date);
  if (components.length === 0) return null;

  const total = components.reduce((sum, c) => sum + c.weight, 0);
  const raw = components.reduce((sum, c) => sum + c.ratio * c.weight, 0) / total;
  return Math.round(raw * 100);
}

/**
 * Today's readiness, or null when there is not enough history to say.
 *
 * The summary names the measure that moved furthest from its baseline, in
 * either direction, and says what it did — a description of the inputs rather
 * than a verdict on the person reading it.
 */
export function readiness(state: State, date: string = dayKey()): Readiness | null {
  const components = componentsFor(state, date);
  if (components.length === 0) return null;

  const score = scoreFor(state, date);
  if (score === null) return null;

  const yesterday = historyBefore(date, 1)[0];
  const previous = scoreFor(state, yesterday);
  const delta = previous === null ? null : score - previous;

  // Furthest from neutral, weighted — the measure actually carrying the score.
  const driver = [...components].sort(
    (a, b) => Math.abs(b.ratio - 0.5) * b.weight - Math.abs(a.ratio - 0.5) * a.weight,
  )[0];

  const direction = driver.ratio >= 0.5 ? 'above' : 'below';
  const strength = Math.abs(driver.ratio - 0.5) < 0.12 ? 'close to' : `${direction}`;
  const summary =
    strength === 'close to'
      ? `${driver.label} is close to your usual, and the rest of today's measures are too.`
      : `${driver.label} is ${direction} your two-week usual, which is what moved today's score most.`;

  return { score, delta, components, summary };
}

/** A one-word reading of a component, for the small labels on metric cards. */
export function band(ratio: number): 'Low' | 'Usual' | 'Good' {
  if (ratio < 0.38) return 'Low';
  if (ratio > 0.62) return 'Good';
  return 'Usual';
}

/** The measure's own baseline, so a card can say what "usual" is worth. */
export function baselineOf(
  state: State,
  pick: (m: DayMetrics) => number | undefined,
  date: string = dayKey(),
): number | null {
  const values = historyBefore(date)
    .map((d) => state.metrics[d])
    .filter((m): m is DayMetrics => !!m)
    .map(pick)
    .filter((v): v is number => v !== undefined);
  return values.length >= MIN_BASELINE_DAYS ? median(values) : null;
}
