import { metresBetween } from './geo';
import type { State } from '../types';

/**
 * Noticing that you have settled somewhere the journal does not know about.
 *
 * The geofences only ever watch places already saved, which is the wrong way
 * round for the thing worth asking: a place you have not saved is exactly the
 * one the app cannot recognise, and it is the one you would want recorded. So
 * this reads a trail of positions and asks whether they have stopped moving.
 *
 * Entirely pure, and deliberately: it is the half of the feature that decides
 * whether to interrupt somebody, and "twelve minutes in a café fires once, a
 * traffic jam never does" has to be answerable without a phone in a car.
 */

/** A position the background task recorded, with the moment it arrived. */
export type Ping = { latitude: number; longitude: number; at: number };

/** A spot the trail has settled on. */
export type Settled = { latitude: number; longitude: number; since: number };

export type DwellRules = {
  /** How long the trail must stay put before it counts as having stopped. */
  minutes: number;
  /** How far it may wander and still count as one spot, in metres. */
  radius: number;
  /** Below this many fixes there is not enough trail to judge by. */
  minPings: number;
};

export const DWELL: DwellRules = { minutes: 10, radius: 120, minPings: 3 };

/** The original stop travels with the notification, even when opened elsewhere. */
export type DiscoveredSpot = Settled & { name: string };

export function discoveryOf(data: unknown, now = Date.now()): DiscoveredSpot | null {
  if (!data || typeof data !== 'object') return null;
  const raw = data as Record<string, unknown>;
  if (raw.kind !== 'discover' || typeof raw.latitude !== 'number' || typeof raw.longitude !== 'number' ||
      !Number.isFinite(raw.latitude) || !Number.isFinite(raw.longitude) ||
      Math.abs(raw.latitude) > 90 || Math.abs(raw.longitude) > 180) return null;
  return {
    latitude: raw.latitude,
    longitude: raw.longitude,
    name: typeof raw.name === 'string' ? raw.name.trim() : '',
    since: typeof raw.since === 'number' && Number.isFinite(raw.since) && raw.since > 0
      ? Math.min(raw.since, now) : now,
  };
}

/** The middle of a set of points. Good enough at the scale of one building. */
function centre(pings: Ping[]): { latitude: number; longitude: number } {
  const lat = pings.reduce((sum, p) => sum + p.latitude, 0) / pings.length;
  const lon = pings.reduce((sum, p) => sum + p.longitude, 0) / pings.length;
  return { latitude: lat, longitude: lon };
}

/**
 * Where the trail has settled, or null if it is still moving.
 *
 * Measured from the *newest* fix backwards: the question is "have you been
 * still for the last ten minutes", not "were you still at some point today".
 * Walking back through the trail and stopping at the first fix outside the
 * radius is what makes that the question — a stop an hour ago followed by a
 * drive somewhere else must not read as a stop now.
 *
 * A trail that has been still for hours keeps returning the same spot, which
 * is why the caller has to remember what it already asked about — see
 * `askedAlready`. This says where you are, not whether it is news.
 */
export function settledAt(
  pings: Ping[],
  now: number,
  rules: DwellRules = DWELL,
): Settled | null {
  if (pings.length < rules.minPings) return null;

  const trail = [...pings].sort((a, b) => a.at - b.at);
  const latest = trail[trail.length - 1];
  // A trail that has gone quiet is a phone that was switched off, not a person
  // standing still: the last fix has to be recent or this knows nothing.
  if (now - latest.at > rules.minutes * 60_000) return null;

  const held: Ping[] = [];
  for (let i = trail.length - 1; i >= 0; i -= 1) {
    const ping = trail[i];
    const away = metresBetween(ping.latitude, ping.longitude, latest.latitude, latest.longitude);
    if (away > rules.radius) break;
    held.unshift(ping);
  }

  if (held.length < rules.minPings) return null;
  const since = held[0].at;
  if (latest.at - since < rules.minutes * 60_000) return null;

  return { ...centre(held), since };
}

/**
 * Whether somewhere is already one of the journal's places.
 *
 * Against the place's own radius rather than a fixed distance, because that
 * radius is the answer to "how close counts" for this place and was set by
 * hand on the Triggers screen. A generous fence around a gym should not be
 * asked about as though it were somewhere new.
 */
export function isKnown(state: State, at: { latitude: number; longitude: number }): boolean {
  return state.places.some(
    (place) =>
      metresBetween(at.latitude, at.longitude, place.latitude, place.longitude) <=
      Math.max(place.radius, 80),
  );
}

/** A spot that was offered and turned down, and when. */
export type Refusal = { latitude: number; longitude: number; at: number };

/**
 * Whether this spot has already been put to the reader and declined.
 *
 * The whole of what stops the feature becoming a nuisance. Without it, every
 * fix from the same café re-asks the same question, and the answer to "do you
 * want to record this place" being no is not a thing that changes minute to
 * minute. A fortnight, then it may ask once more — tastes change, and a
 * permanent refusal is a decision nobody meant to make from a notification.
 */
export function askedAlready(
  refusals: Refusal[],
  at: { latitude: number; longitude: number },
  now: number,
  { metres = 150, days = 14 }: { metres?: number; days?: number } = {},
): boolean {
  return refusals.some(
    (no) =>
      now - no.at < days * 86_400_000 &&
      metresBetween(at.latitude, at.longitude, no.latitude, no.longitude) <= metres,
  );
}

/**
 * The trail, trimmed to what is still worth keeping.
 *
 * A ring buffer by time rather than by count: the rules are written in minutes,
 * so the trail has to hold at least that many minutes however often the phone
 * happened to report. Twice the window, so a dwell that has only just matured
 * still has the fixes that prove it.
 */
export function trimTrail(pings: Ping[], now: number, rules: DwellRules = DWELL): Ping[] {
  const floor = now - rules.minutes * 2 * 60_000;
  return pings.filter((ping) => ping.at >= floor).sort((a, b) => a.at - b.at);
}

/**
 * Everything the decision needs, in one answer.
 *
 * The caller has the phone and the notification; this has the judgement. It
 * returns the spot to ask about, or null for every reason not to ask — still
 * moving, somewhere already known, or somewhere already turned down.
 */
export function placeToOffer(
  state: State,
  pings: Ping[],
  refusals: Refusal[],
  now: number,
  rules: DwellRules = DWELL,
): Settled | null {
  const settled = settledAt(pings, now, rules);
  if (!settled) return null;
  if (isKnown(state, settled)) return null;
  if (askedAlready(refusals, settled, now)) return null;
  return settled;
}
