import { metresBetween } from './geo';
import { weekOf } from './date';
import { kindOfPlace } from './placeKinds';
import { PLACE_KINDS, PLACE_LABEL, type LocationGoal, type LocationPoint, type LocationTarget, type Place, type PlaceKind } from '../types';

export const LOCATION_RETENTION_DAYS = 31;
export const MAX_LOCATION_GAP = 5 * 60_000;

/** A missing fix or a poor fix cannot establish where somebody spent an hour. */
export function validLocation(point: LocationPoint, now = Date.now()): boolean {
  return !!point && Number.isFinite(point.at) && point.at > 0 && point.at <= now &&
    Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90 &&
    Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180 &&
    (point.accuracy === undefined || (Number.isFinite(point.accuracy) && point.accuracy >= 0 && point.accuracy <= 200));
}

export function keepLocations(points: LocationPoint[], now = Date.now()): LocationPoint[] {
  const byTime = new Map<number, LocationPoint>();
  const floor = now - LOCATION_RETENTION_DAYS * 86_400_000;
  for (const point of points) {
    if (!validLocation(point, now) || point.at < floor) continue;
    const prior = byTime.get(point.at);
    if (!prior || (point.accuracy ?? 200) < (prior.accuracy ?? 200)) byTime.set(point.at, point);
  }
  return [...byTime.values()].sort((a, b) => a.at - b.at);
}

export function locationPlace(point: LocationPoint, places: Place[]): Place | undefined {
  return places.map((place) => ({ place, distance: metresBetween(point.latitude, point.longitude, place.latitude, place.longitude) }))
    .filter(({ place, distance }) => distance <= place.radius)
    .sort((a, b) => a.distance - b.distance)[0]?.place;
}

export function locationTargetLabel(target: LocationTarget, places: Place[]): string {
  if (target === 'outside') return 'Away from home';
  if (target.startsWith('place:')) return places.find((place) => place.id === target.slice(6))?.name ?? 'Deleted place';
  return PLACE_LABEL[target as PlaceKind];
}

/** Local calendar boundaries preserve midnight and daylight-saving changes. */
export function locationWindow(date: string, period: 'day' | 'week', now = Date.now()) {
  const start = new Date(`${period === 'week' ? weekOf(new Date(`${date}T12:00:00`))[0] : date}T00:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() + (period === 'week' ? 7 : 1));
  const until = Math.min(end.getTime(), now);
  let days = 0;
  for (const day = new Date(start); day.getTime() < until; day.setDate(day.getDate() + 1)) days++;
  return { start: start.getTime(), end: Math.max(start.getTime(), until), days };
}

/** Percentages describe observed intervals. Long gaps remain unrecorded. */
export function locationTime(points: LocationPoint[], places: Place[], date: string, period: 'day' | 'week' = 'day', now = Date.now()) {
  const window = locationWindow(date, period, now);
  const trail = keepLocations(points, now);
  const kinds = Object.fromEntries(PLACE_KINDS.map((kind) => [kind, 0])) as Record<PlaceKind, number>;
  const byPlace: Record<string, number> = {};
  let tracked = 0;
  const credit = (point: LocationPoint, minutes: number) => {
    const place = locationPlace(point, places);
    kinds[place ? kindOfPlace(place) : 'other'] += minutes;
    if (place) byPlace[place.id] = (byPlace[place.id] ?? 0) + minutes;
    tracked += minutes;
  };
  for (let i = 1; i < trail.length; i++) {
    const before = trail[i - 1], after = trail[i];
    if (after.at - before.at > MAX_LOCATION_GAP) continue;
    const from = Math.max(before.at, window.start), to = Math.min(after.at, window.end);
    if (to <= from) continue;
    // A transition happened between fixes; half the interval belongs to each
    // endpoint rather than charging a whole commute minute to one building.
    const middle = (before.at + after.at) / 2;
    if (middle > from) credit(before, (Math.min(to, middle) - from) / 60_000);
    if (to > middle) credit(after, (to - Math.max(from, middle)) / 60_000);
  }
  return {
    ...window,
    trackedMinutes: tracked,
    unrecordedMinutes: Math.max(0, (window.end - window.start) / 60_000 - tracked),
    homeKnown: places.some((place) => kindOfPlace(place) === 'home'),
    configured: ['other', ...places.flatMap((place) => [kindOfPlace(place), `place:${place.id}`])],
    kinds,
    byPlace,
    rows: PLACE_KINDS.filter((kind) => kinds[kind] > 0).map((kind) => ({
      kind, minutes: kinds[kind], percentage: tracked ? kinds[kind] / tracked * 100 : 0,
    })).sort((a, b) => b.minutes - a.minutes),
    points: trail.filter((point) => point.at >= window.start && point.at <= window.end),
  };
}

export function locationGoalProgress(goal: LocationGoal, time: ReturnType<typeof locationTime>) {
  const actual = goal.target === 'outside' ? time.trackedMinutes - time.kinds.home
    : goal.target.startsWith('place:') ? time.byPlace[goal.target.slice(6)] ?? 0
    : time.kinds[goal.target as PlaceKind];
  const target = goal.minutes * time.days;
  const known = time.trackedMinutes > 0 && (goal.target === 'outside' ? time.homeKnown : time.configured.includes(goal.target));
  return { actual, target, known, met: known && (goal.direction === 'at-least' ? actual >= target : actual <= target) };
}
