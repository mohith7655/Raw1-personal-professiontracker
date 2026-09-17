import { nameOf, hereNow } from '../places';
import { actions } from '../store';
import { DEFAULT_PLACE_RADIUS, type Place } from '../types';
import { metresBetween } from './geo';

/** A location captured for an entry but not written until that entry is saved. */
export type PendingEntryLocation = {
  latitude: number;
  longitude: number;
  /** A best-effort reverse-geocoded address, when the device can provide one. */
  address?: string;
};

/** A known place, or a fresh coordinate held until its entry is saved. */
export type EntryPlace =
  | { id: string; label: string }
  | { pending: PendingEntryLocation; label: string };

/**
 * Gets one foreground location, then resolves a readable address once.
 *
 * The caller keeps the result as a draft so cancelling an entry never leaves
 * behind an orphaned saved place.
 */
export async function captureEntryLocation(): Promise<PendingEntryLocation | null> {
  const at = await hereNow();
  if (!at) return null;
  const address = await nameOf(at);
  return { ...at, ...(address ? { address } : {}) };
}

/** Returns the saved place whose own radius contains this captured point. */
export function placeAt(places: Place[], at: PendingEntryLocation): Place | undefined {
  return places.find(
    (place) =>
      metresBetween(place.latitude, place.longitude, at.latitude, at.longitude) <= place.radius,
  );
}

/** Reuses a nearby place or saves this drafted point as a new place once. */
export function saveEntryLocation(
  places: Place[],
  at: PendingEntryLocation,
  fallbackName: string,
): Place {
  return (
    placeAt(places, at) ??
    actions.addPlace(
      (at.address ?? fallbackName) || 'Current location',
      at.address ?? '',
      at.latitude,
      at.longitude,
      DEFAULT_PLACE_RADIUS,
    )
  );
}
