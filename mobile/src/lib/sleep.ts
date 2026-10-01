import { categoriesOf, isCategory, tagsIn, type Night, type Tag } from '../types';

/** The one filing every sleep record starts with: the Sleep label under Health. */
export function sleepFiling(tags: Tag[]): string[] {
  const vocabulary = tagsIn(tags, 'question');
  const health = categoriesOf(vocabulary).find((tag) => tag.label.trim().toLowerCase() === 'health');
  if (!health) return [];

  const sleep = vocabulary.find(
    (tag) =>
      tag.parentId === health.id &&
      !isCategory(vocabulary, tag) &&
      tag.label.trim().toLowerCase() === 'sleep',
  );
  return sleep ? [health.id, sleep.id] : [health.id];
}

/** Depth levels, plotted top-to-bottom on the chronogram. */
export const AWAKE = 0;
export const REM = 1;
export const NORMAL = 2;
export const DEEP = 3;

export const LEVEL_LABEL = ['AWAKE', 'REM', 'NORMAL', 'DEEP'];

export type Stage = {
  /** minutes from lights-out */
  start: number;
  end: number;
  level: 0 | 1 | 2 | 3;
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Expands a night's two recorded numbers into a plausible hypnogram.
 *
 * Users log totals, not cycles, but the chronogram needs a shape. This derives
 * one deterministically from the date so a given night always draws identically
 * — deep sleep front-loaded, REM growing toward morning, brief late wakes.
 */
export function stageSeries(night: Night): Stage[] {
  const totalMin = Math.max(30, night.total * 60);
  const deepMin = Math.max(0, Math.min(night.deep * 60, totalMin * 0.55));
  const rnd = mulberry32(hash(night.date));

  const cycles = Math.max(3, Math.min(6, Math.round(totalMin / 95)));
  const cycleLen = totalMin / cycles;

  // Deep sleep concentrates in the first cycles of the night.
  const weights = Array.from({ length: cycles }, (_, c) => Math.pow(cycles - c, 1.7));
  const weightSum = weights.reduce((a, b) => a + b, 0);

  const stages: Stage[] = [];
  let t = 0;
  const push = (len: number, level: Stage['level']) => {
    if (len <= 0.5) return;
    const end = Math.min(totalMin, t + len);
    if (end > t) stages.push({ start: t, end, level });
    t = end;
  };

  for (let c = 0; c < cycles; c++) {
    const deepLen = Math.min(deepMin * (weights[c] / weightSum), cycleLen * 0.6);
    const remLen = cycleLen * (0.09 + 0.07 * (c / Math.max(1, cycles - 1)));
    const awakeLen = c >= 2 && rnd() < 0.55 ? 3 + rnd() * 5 : 0;
    const lightLen = Math.max(0, cycleLen - deepLen - remLen - awakeLen);

    push(lightLen * 0.55, NORMAL);
    push(deepLen, DEEP);
    push(lightLen * 0.45, NORMAL);
    push(awakeLen, AWAKE);
    push(remLen, REM);
  }

  if (t < totalMin) push(totalMin - t, NORMAL);
  return stages;
}

/** Share of the night spent in deep sleep, 0–1. */
export function deepRatio(night: Night): number {
  return night.total > 0 ? night.deep / night.total : 0;
}

export function average(nights: Night[], pick: (n: Night) => number): number {
  if (!nights.length) return 0;
  return nights.reduce((sum, n) => sum + pick(n), 0) / nights.length;
}
