import { buildTimeline, measuredLine, sleptLine } from '../timeline';
import { actions, getState, unloadStore } from '../../store';
import type { DayMetrics, Night } from '../../types';

/**
 * What the watch measured overnight, on the night's own row.
 *
 * Resting heart rate, HRV and blood oxygen are recorded while you sleep and
 * attributed to the day the night ended on — the day a `Night` is keyed by.
 * The app has read all three since sleep sync was built and showed them only
 * on the Health tab, for today, where they answer "how am I now" rather than
 * "what was that night".
 */
beforeEach(() => {
  unloadStore();
});

const night = (over: Partial<Night> = {}): Night => ({
  date: '2026-09-10',
  total: 8.3,
  deep: 1,
  bed: '00:40',
  wake: '08:59',
  ...over,
});

const body = (over: Partial<DayMetrics> = {}): DayMetrics => ({
  date: '2026-09-10',
  restingHr: 52,
  hrv: 41,
  spo2: 97,
  ...over,
});

describe('measuredLine', () => {
  it('says the three the watch records overnight', () => {
    expect(measuredLine(body())).toBe('♥ 52 bpm · HRV 41ms · SpO₂ 97%');
  });

  it('rounds, rather than printing a sensor’s decimals', () => {
    expect(measuredLine(body({ restingHr: 52.4, hrv: 41.77, spo2: 96.5 }))).toBe(
      '♥ 52 bpm · HRV 42ms · SpO₂ 97%',
    );
  });

  it('leaves out what was not measured', () => {
    // A night the watch half covered is a shorter line, not a line of dashes.
    expect(measuredLine({ date: '2026-09-10', restingHr: 52 })).toBe('♥ 52 bpm');
  });

  it('says nothing at all for a day the watch did not cover', () => {
    expect(measuredLine({ date: '2026-09-10' })).toBe('');
    expect(measuredLine(undefined)).toBe('');
  });
});

describe('the night’s row', () => {
  it('keeps the measures on a line of their own', () => {
    // Two different kinds of claim — the night as the clock describes it, and
    // what a sensor recorded — so they are not run into one sentence.
    expect(sleptLine(night(), body())).toBe(
      '00:40 → 08:59 · 1h 00m deep\n♥ 52 bpm · HRV 41ms · SpO₂ 97%',
    );
  });

  it('is the one line it always was when nothing was measured', () => {
    expect(sleptLine(night())).toBe('00:40 → 08:59 · 1h 00m deep');
  });

  it('reads the measures off the day the night ended on', async () => {
    actions.logSleep(8.3, 1, '2026-09-10');
    actions.importMetrics([body(), { ...body({ restingHr: 99 }), date: '2026-09-09' }]);

    const row = buildTimeline(getState()).find((e) => e.kind === 'Sleep');
    expect(row?.detail).toContain('♥ 52 bpm');
    // The night before's resting rate belongs to the night before.
    expect(row?.detail).not.toContain('99');
  });
});
