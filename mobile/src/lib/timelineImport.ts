import { dayKey } from './date';
import type { Trip, Visit } from '../types';

/**
 * Reading a Google Maps Timeline export.
 *
 * This exists because there is no API. Google has never exposed a user's
 * Timeline to third parties and moved the data on-device in 2024; the export
 * is the only route to it, and it is a file the user fetches themselves — in
 * Google Maps, under Your Timeline → the three dots → Location and privacy
 * settings → Export Timeline data.
 *
 * ── Two formats ─────────────────────────────────────────────────────────
 * Google changed the shape when Timeline moved on-device, and both are still
 * in circulation depending on when and how the export was taken:
 *
 * - **`semanticSegments`** — the on-device export. A flat list where each
 *   entry is either a `visit` or an `activity`.
 * - **`timelineObjects`** — the older Takeout shape, with `placeVisit` and
 *   `activitySegment`.
 *
 * Both are read, because a person with a file has no reason to know which one
 * they have.
 *
 * ── What is deliberately not trusted ────────────────────────────────────
 * Google states a confidence for every guess it makes about where you were and
 * how you got there. A low-probability visit is a place the phone thinks you
 * might have been, which is not the same as a record — so those are dropped
 * rather than filed as though you had written them down.
 */

export type Imported = { visits: Visit[]; trips: Trip[] };

/** Below this, Google is guessing rather than reporting. */
const MIN_CONFIDENCE = 0.5;

/** Codes to words, so nothing downstream has to know Google's vocabulary. */
const MODES: Record<string, string> = {
  IN_PASSENGER_VEHICLE: 'Driving',
  IN_VEHICLE: 'Driving',
  DRIVING: 'Driving',
  MOTORCYCLING: 'Riding',
  WALKING: 'Walking',
  ON_FOOT: 'Walking',
  RUNNING: 'Running',
  CYCLING: 'Cycling',
  IN_BUS: 'Bus',
  IN_TRAIN: 'Train',
  IN_SUBWAY: 'Subway',
  IN_TRAM: 'Tram',
  IN_FERRY: 'Ferry',
  FLYING: 'Flying',
};

const modeOf = (code: unknown): string => {
  const key = String(code ?? '').toUpperCase();
  return MODES[key] ?? 'Moving';
};

const hhmm = (at: Date): string =>
  `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;

/**
 * Google writes coordinates three ways across the two formats: a decorated
 * string ("34.0195°, -118.4912°"), a plain "lat,lng", and a pair of E7
 * integers. All three arrive here.
 */
function latLng(raw: unknown): { latitude: number; longitude: number } | null {
  if (typeof raw === 'string') {
    const [lat, lng] = raw.replace(/°/g, '').split(',').map((part) => Number(part.trim()));
    return Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: lat, longitude: lng } : null;
  }
  if (raw && typeof raw === 'object') {
    const point = raw as Record<string, unknown>;
    if (typeof point.latLng === 'string') return latLng(point.latLng);
    const lat = Number(point.latitudeE7);
    const lng = Number(point.longitudeE7);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { latitude: lat / 1e7, longitude: lng / 1e7 };
    }
  }
  return null;
}

const when = (raw: unknown): Date | null => {
  if (!raw) return null;
  const at = new Date(String(raw));
  return Number.isNaN(at.getTime()) ? null : at;
};

const confident = (value: unknown): boolean => {
  const p = Number(value);
  // Absent is not a reason to drop it: the older format omits probability on
  // plenty of entries it is perfectly sure about.
  return !Number.isFinite(p) || p >= MIN_CONFIDENCE;
};

/** Stable across re-imports of the same file, so importing twice is not doubling. */
const keyOf = (kind: string, start: string, extra: string): string =>
  `gmaps:${kind}:${start}:${extra}`;

export function parseTimeline(raw: string): Imported {
  const doc = JSON.parse(raw) as Record<string, unknown>;
  const visits: Visit[] = [];
  const trips: Trip[] = [];

  const segments = Array.isArray(doc.semanticSegments) ? doc.semanticSegments : null;
  const objects = Array.isArray(doc.timelineObjects) ? doc.timelineObjects : null;

  for (const entry of (segments ?? objects ?? []) as Record<string, unknown>[]) {
    // ── on-device export ──
    if (entry.visit || entry.activity) {
      const from = when(entry.startTime);
      const to = when(entry.endTime);
      if (!from) continue;

      if (entry.visit) {
        const visit = entry.visit as Record<string, unknown>;
        const best = (visit.topCandidate ?? {}) as Record<string, unknown>;
        if (!confident(visit.probability) || !confident(best.probability)) continue;

        const at = latLng(best.placeLocation);
        if (!at) continue;
        visits.push({
          id: keyOf('visit', from.toISOString(), String(best.placeId ?? '')),
          date: dayKey(from),
          // An export names a place by id, not by label. Reverse geocoding
          // gives it a name later; until then its coordinates are its name.
          placeId: String(best.placeId ?? ''),
          name: placeName(best) ?? `${at.latitude.toFixed(4)}, ${at.longitude.toFixed(4)}`,
          latitude: at.latitude,
          longitude: at.longitude,
          arrived: hhmm(from),
          ...(to ? { left: hhmm(to) } : {}),
        });
        continue;
      }

      const activity = entry.activity as Record<string, unknown>;
      const best = (activity.topCandidate ?? {}) as Record<string, unknown>;
      if (!confident(best.probability)) continue;
      const metres = Number(activity.distanceMeters);
      if (!to || !Number.isFinite(metres)) continue;

      trips.push({
        id: keyOf('trip', from.toISOString(), String(best.type ?? '')),
        date: dayKey(from),
        start: hhmm(from),
        end: hhmm(to),
        metres,
        mode: modeOf(best.type),
      });
      continue;
    }

    // ── the older Takeout shape ──
    const placeVisit = entry.placeVisit as Record<string, unknown> | undefined;
    if (placeVisit) {
      const location = (placeVisit.location ?? {}) as Record<string, unknown>;
      const duration = (placeVisit.duration ?? {}) as Record<string, unknown>;
      const from = when(duration.startTimestamp ?? duration.startTimestampMs);
      const to = when(duration.endTimestamp ?? duration.endTimestampMs);
      const at = latLng(location);
      if (!from || !at) continue;

      visits.push({
        id: keyOf('visit', from.toISOString(), String(location.placeId ?? '')),
        date: dayKey(from),
        placeId: String(location.placeId ?? ''),
        name: String(location.name ?? location.address ?? '')
          || `${at.latitude.toFixed(4)}, ${at.longitude.toFixed(4)}`,
        latitude: at.latitude,
        longitude: at.longitude,
        arrived: hhmm(from),
        ...(to ? { left: hhmm(to) } : {}),
      });
      continue;
    }

    const activity = entry.activitySegment as Record<string, unknown> | undefined;
    if (!activity) continue;
    const duration = (activity.duration ?? {}) as Record<string, unknown>;
    const from = when(duration.startTimestamp ?? duration.startTimestampMs);
    const to = when(duration.endTimestamp ?? duration.endTimestampMs);
    const metres = Number(activity.distance ?? activity.distanceMeters);
    if (!from || !to || !Number.isFinite(metres)) continue;

    trips.push({
      id: keyOf('trip', from.toISOString(), String(activity.activityType ?? '')),
      date: dayKey(from),
      start: hhmm(from),
      end: hhmm(to),
      metres,
      mode: modeOf(activity.activityType),
    });
  }

  return { visits, trips };
}

/** The on-device export sometimes carries a label; often it carries only an id. */
function placeName(candidate: Record<string, unknown>): string | null {
  const name = candidate.name ?? candidate.placeName ?? candidate.address;
  const text = typeof name === 'string' ? name.trim() : '';
  return text.length > 0 ? text : null;
}
