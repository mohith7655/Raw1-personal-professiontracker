import {
  ASK_AGAIN_MINUTES,
  MAX_ASKS,
  SETTLE_MINUTES,
  hasSettled,
  minutesSince,
  saidMinutes,
  shouldAskWorkout,
  weekVisits,
  workoutMinutes,
  type Presence,
} from '../visits';
import { weekOf } from '../date';
import type { Place, Visit } from '../../types';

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

/**
 * Where the week went, place by place.
 *
 * The saved places and whatever a Google export brought in, counted together
 * over the calendar week — Monday first, as "this week" means everywhere else
 * in the app. If this stopped holding, the gym's four mornings could read as
 * one place for each name it was ever saved under, or a Sunday could be
 * counted into the week after it.
 */
describe('a week of visits', () => {
  // Wednesday 30 September 2026: the week is Monday 28 September to Sunday 4 October.
  const WEDNESDAY = new Date('2026-09-30T12:00:00');
  const gym: Place = { id: 'gym', name: 'The gym', address: '', latitude: 0, longitude: 0, radius: 120, kind: 'gym' };
  const at = (date: string, placeId: string, name: string, arrived: string, left?: string): Visit => ({
    id: `${date}-${name}-${arrived}`,
    date,
    placeId,
    name,
    latitude: 0,
    longitude: 0,
    arrived,
    ...(left ? { left } : {}),
  });

  it('counts the week from Monday', () => {
    expect(weekOf(WEDNESDAY)).toEqual([
      '2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04',
    ]);
    // A Sunday is the end of its week, not the start of the next.
    expect(weekOf(new Date('2026-10-04T12:00:00'))[0]).toBe('2026-09-28');
  });

  it('groups a saved place by its id and counts its visits, time and days', () => {
    const rows = weekVisits(
      [
        at('2026-09-28', 'gym', 'The gym', '07:00', '08:00'),
        // Renamed since: still the same place.
        at('2026-09-30', 'gym', 'Gym (old name)', '07:00', '07:45'),
        at('2026-09-27', 'gym', 'The gym', '07:00', '08:00'), // the Sunday before
      ],
      [gym],
      WEDNESDAY,
    );

    expect(rows).toEqual([
      {
        key: 'gym',
        name: 'The gym',
        kind: 'gym',
        count: 2,
        minutes: 105,
        days: [true, false, true, false, false, false, false],
      },
    ]);
  });

  it('counts a place only Google knew by its name, and guesses what it is', () => {
    const rows = weekVisits(
      [
        at('2026-10-03', '', 'Malpe Beach', '11:00', '15:30'),
        at('2026-10-04', '', 'malpe beach', '10:00'),
        at('2026-09-29', 'gym', 'The gym', '07:00', '08:00'),
      ],
      [gym],
      WEDNESDAY,
    );

    expect(rows[0]).toMatchObject({ name: 'Malpe Beach', kind: 'outdoors', count: 2, minutes: 270 });
    // Still there on Sunday: a visit, not yet a time.
    expect(rows[1]).toMatchObject({ key: 'gym', count: 1 });
  });
});
