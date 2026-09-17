import { heartRateForDisplay } from '../health';

describe('the heart-rate card reading', () => {
  it('uses the normal heart-rate stream when no resting record was shared', () => {
    expect(heartRateForDisplay({ date: '2026-09-18', avgHr: 67 })).toEqual({
      value: 67,
      source: 'average',
    });
  });

  it('prefers the dedicated resting record when it is available', () => {
    expect(heartRateForDisplay({ date: '2026-09-18', restingHr: 54, avgHr: 67 })).toEqual({
      value: 54,
      source: 'resting',
    });
  });
});
