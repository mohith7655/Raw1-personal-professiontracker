import { keepLocations, locationGoalProgress, locationTime, locationWindow } from '../locationTime';
import type { LocationGoal, LocationPoint, Place } from '../../types';

const day = '2026-10-21';
const start = new Date(`${day}T00:00:00`).getTime();
const now = start + 12 * 60 * 60_000;
const home: Place = { id: 'home', name: 'Home', address: '', latitude: 12, longitude: 77, radius: 150, kind: 'home' };
const gym: Place = { ...home, id: 'gym', name: 'Gym', latitude: 13, kind: 'gym' };
const point = (minute: number, place = home): LocationPoint => ({ latitude: place.latitude, longitude: place.longitude, at: start + minute * 60_000, accuracy: 10 });
const run = (from: number, to: number, place = home) => Array.from({ length: to - from + 1 }, (_, i) => point(from + i, place));

it('divides observed time into home, gym and other without double counting overlapping places', () => {
  const overlapping = { ...home, id: 'nearby', latitude: 12.0005, kind: 'work' as const };
  const away = { ...home, latitude: 14 };
  const time = locationTime([...run(0, 60), ...run(90, 120, gym), ...run(150, 180, away)], [home, overlapping, gym], day, 'day', now);
  expect(time.trackedMinutes).toBe(120);
  expect(time.kinds).toMatchObject({ home: 60, gym: 30, other: 30, work: 0 });
  expect(time.byPlace).toEqual({ home: 60, gym: 30 });
  expect(time.rows.map((row) => row.percentage)).toEqual([50, 25, 25]);
  expect(time.unrecordedMinutes).toBe(600);
});

it('splits a transition between fixes and leaves long GPS gaps unrecorded', () => {
  const time = locationTime([point(0), point(2, gym), point(60, gym), point(61, gym)], [home, gym], day, 'day', now);
  expect(time.kinds).toMatchObject({ home: 1, gym: 2 });
  expect(time.trackedMinutes).toBe(3);
  expect(time.unrecordedMinutes).toBe(717);
});

it('clips intervals at local midnight without inventing time before or after the trail', () => {
  const trail = [point(-1), point(1), point(2)];
  const time = locationTime(trail, [home], day, 'day', now);
  expect(time.trackedMinutes).toBe(2);
  expect(time.points).toHaveLength(2);
  expect(locationTime([point(1)], [home], day, 'day', now).trackedMinutes).toBe(0);
});

it('drops stale, future, inaccurate and malformed fixes and prefers the best duplicate', () => {
  const good = point(1);
  const kept = keepLocations([point(-32 * 1440), { ...good, accuracy: 100 }, good, point(2), point(1000),
    { ...point(3), accuracy: 201 }, { ...point(4), latitude: NaN }, null as any], now);
  expect(kept).toEqual([good, point(2)]);
});

it('uses local calendar days and week-to-date targets', () => {
  const week = locationWindow(day, 'week', now);
  expect(new Date(week.start).getDay()).toBe(1);
  expect(week.days).toBe(3);
  expect(week.end).toBe(now);
  expect(locationWindow('2026-10-19', 'day', now).days).toBe(1);
  expect(locationWindow('2026-10-25', 'day', now).days).toBe(0);
  const time = locationTime(run(0, 60, gym), [home, gym], day, 'week', now);
  expect(locationGoalProgress({ id: 'g', target: 'gym', minutes: 30, direction: 'at-least' }, time)).toMatchObject({ actual: 60, target: 90, met: false });
});

it('evaluates daily minimums, limits, away time and a specific place', () => {
  const time = locationTime([...run(0, 60), ...run(90, 120, gym)], [home, gym], day, 'day', now);
  const goal: LocationGoal = { id: 'g', target: 'outside', minutes: 30, direction: 'at-least' };
  expect(locationGoalProgress(goal, time)).toMatchObject({ actual: 30, target: 30, known: true, met: true });
  expect(locationGoalProgress({ ...goal, target: 'home', minutes: 45, direction: 'at-most' }, time).met).toBe(false);
  expect(locationGoalProgress({ ...goal, target: 'place:gym' }, time).met).toBe(true);
  expect(locationGoalProgress({ ...goal, target: 'work', direction: 'at-most' }, time).known).toBe(false);
});

it('cannot claim success from absent data or classify away time without a home', () => {
  const goal: LocationGoal = { id: 'g', target: 'outside', minutes: 30, direction: 'at-most' };
  expect(locationGoalProgress(goal, locationTime([], [home], day, 'day', now)).met).toBe(false);
  expect(locationGoalProgress(goal, locationTime(run(0, 60, gym), [gym], day, 'day', now)).known).toBe(false);
});
