import { actions, getState, unloadStore } from '../store';

/**
 * Providers finish at different times. A refresh containing only steps must
 * not turn a previously received HRV or oxygen measurement into an empty card.
 */
describe('filing Health Connect metrics', () => {
  beforeEach(() => unloadStore());

  it('keeps readings omitted from a later partial response', () => {
    const date = '2026-09-18';
    actions.importMetrics([{ date, hrv: 42.7, spo2: 97.2, avgHr: 66 }]);
    actions.importMetrics([{ date, steps: 8421 }]);

    expect(getState().metrics[date]).toEqual({
      date,
      steps: 8421,
      hrv: 42.7,
      spo2: 97.2,
      avgHr: 66,
    });
  });
});
