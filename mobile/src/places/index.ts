import type { Place, State } from '../types';

/**
 * Places, on the platforms that cannot watch them.
 *
 * Geofencing is a phone capability: it needs a radio, a background task and a
 * permission the browser has no equivalent for. Metro picks `index.native.ts`
 * over this file on Android and iOS, so the web bundle never pulls
 * expo-location in and the rest of the app can call these without asking what
 * it is running on.
 */

export const PLACES_SUPPORTED = false;

/**
 * - `unsupported` — not a phone.
 * - `denied` — location refused outright.
 * - `foreground` — location granted, but not in the background, which is the
 *   half geofencing needs: nothing is watched at all in this state.
 * - `ready` — background location granted; geofences run with the app closed.
 */
export type PlaceAccess = 'unsupported' | 'denied' | 'foreground' | 'ready';

export async function placeAccess(): Promise<PlaceAccess> {
  return 'unsupported';
}

export async function requestPlaceAccess(): Promise<PlaceAccess> {
  return 'unsupported';
}

export async function openPlaceSettings(): Promise<void> {
  /* no app settings page to open */
}

export type Coords = { latitude: number; longitude: number };

export async function hereNow(): Promise<Coords | null> {
  return null;
}

export type Found = { address: string; latitude: number; longitude: number };

export async function findAddress(_query: string): Promise<Found[]> {
  return [];
}

export async function syncGeofences(_state: State): Promise<void> {
  /* nothing to watch */
}

export async function stopGeofences(): Promise<void> {
  /* nothing to stop */
}

/** Named for its counterpart on the phone, so callers need not branch. */
export async function distanceOf(_place: Place): Promise<number | null> {
  return null;
}
