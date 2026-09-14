import {
  ASK_AGAIN_MINUTES,
  MAX_ASKS,
  SETTLE_MINUTES,
  hasSettled,
  minutesSince,
  saidMinutes,
  shouldAskWorkout,
  workoutMinutes,
  type Presence,
} from '../visits';

/**
 * When a doorway becomes a visit, and when a gym gets to ask.
 *
 * The half of the feature that decides whether to write to somebody's journal
 * and whether to interrupt them — which is exactly why it is pure, and why
 * these are the tests that matter most. A rule that fires twice a day is a
 * rule that has to be right without a phone standing in a gym.
 */

const NOW = new Date('2026-09-02T11:00:00Z').getTime();
const ago = (mins: number) => new Date(NOW - mins * 60_000).toISOString();

describe('whether an arrival has lasted', () => {
  it('says no to the drive-by that made the log unreadable', () => {
    // A fence fires when the phone drifts inside a 150-metre circle: walking
    // past the building, parking outside it, a fix that jumped a street.
    expect(hasSettled(ago(2), NOW)).toBe(false);
    expect(hasSettled(ago(SETTLE_MINUTES - 1), NOW)).toBe(false);
  });

  it('says yes once the stay is worth a line in the journal', () => {
    expect(hasSettled(ago(SETTLE_MINUTES), NOW)).toBe(true);
    expect(hasSettled(ago(45), NOW)).toBe(true);
  });

  it('says no to a place you are not at', () => {
    expect(hasSettled(undefined, NOW)).toBe(false);
  });

  it('reads a broken stamp as no time at all rather than as NaN', () => {
    expect(minutesSince('not a date', NOW)).toBe(0);
    expect(hasSettled('not a date', NOW)).toBe(false);
  });
});

describe('when the gym asks whether you are training', () => {
  const here = (over: Partial<Presence> = {}): Presence => ({
    arrivedAt: ago(20),
    asks: 1,
    askedAt: ago(13),
    ...over,
  });

  it('does not ask at the door', () => {
    expect(shouldAskWorkout({ arrivedAt: ago(2) }, NOW)).toBe(false);
  });

  it('asks once the visit has settled', () => {
    expect(shouldAskWorkout({ arrivedAt: ago(SETTLE_MINUTES) }, NOW)).toBe(true);
  });

  it('holds the second ask until the visit is a workout by any reading', () => {
    // The first one often arrives at a phone in a locker. Asking again a
    // minute later is not a second attempt, it is nagging.
    expect(shouldAskWorkout(here({ arrivedAt: ago(15) }), NOW)).toBe(false);
    expect(shouldAskWorkout(here({ arrivedAt: ago(ASK_AGAIN_MINUTES + 1) }), NOW)).toBe(true);
  });

  it('never asks more than twice in one visit', () => {
    expect(shouldAskWorkout(here({ arrivedAt: ago(90), asks: MAX_ASKS }), NOW)).toBe(false);
  });

  it('stops the moment there is an answer, either way', () => {
    expect(shouldAskWorkout(here({ arrivedAt: ago(60), workout: true }), NOW)).toBe(false);
    // A no is final for the visit: changing your mind about whether you came
    // here to train is not a thing that happens twice in an hour.
    expect(shouldAskWorkout(here({ arrivedAt: ago(60), workout: false }), NOW)).toBe(false);
  });

  it('asks nothing about a place you have left', () => {
    expect(shouldAskWorkout({ lastLeftAt: ago(5) } as Presence, NOW)).toBe(false);
    expect(shouldAskWorkout(undefined, NOW)).toBe(false);
  });
});

describe('how long the workout ran', () => {
  it('counts from the yes, not from the car park', () => {
    const record: Presence = { arrivedAt: ago(60), workout: true, workoutSince: ago(50) };
    expect(workoutMinutes(record, NOW)).toBe(50);
  });

  it('falls back to the arrival when there is no moment of confirming', () => {
    expect(workoutMinutes({ arrivedAt: ago(40), workout: true }, NOW)).toBe(40);
  });

  it('is nothing at all where nobody said it was a workout', () => {
    expect(workoutMinutes({ arrivedAt: ago(40) }, NOW)).toBe(0);
  });
});

describe('saying a stretch of minutes out loud', () => {
  it('reads the way a person would say it', () => {
    expect(saidMinutes(0)).toBe('a moment');
    expect(saidMinutes(1)).toBe('1 min');
    expect(saidMinutes(45)).toBe('45 mins');
    expect(saidMinutes(60)).toBe('1 hr');
    expect(saidMinutes(135)).toBe('2 hrs 15 mins');
  });
});
