import { geocode } from '../ai';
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

export async function applyCrossings(_state: State): Promise<void> {
  /* no fences here, so nothing ever crossed one */
}

export async function openPlaceSettings(): Promise<void> {
  /* no app settings page to open */
}

export type Coords = { latitude: number; longitude: number };

export async function hereNow(): Promise<Coords | null> {
  return null;
}

export type Found = { address: string; latitude: number; longitude: number };

/**
 * The one thing on this platform that does work.
 *
 * A browser cannot hold a geofence, but looking a place up is just the proxy —
 * so the web build can still find and save a place, ready for the phone that
 * will actually watch it.
 */
export async function findAddress(query: string): Promise<Found[]> {
  const wanted = query.trim();
  if (wanted.length < 3) return [];
  const served = await geocode({ query: wanted });
  return served ? served.slice(0, 5) : [];
}

export async function nameOf(at: { latitude: number; longitude: number }): Promise<string | null> {
  const served = await geocode({ lat: at.latitude, lng: at.longitude });
  return served && served.length > 0 ? served[0].address : null;
}

export async function syncGeofences(_state: State): Promise<void> {
  /* nothing to watch */
}

export async function stopGeofences(): Promise<void> {
  /* nothing to stop */
}

/**
 * The gym's question, on a platform with no fence to raise it.
 *
 * Every one of these is the empty answer rather than a missing export: the
 * screens that ask are shared, and a browser having no geofence is not a
 * reason for them to have to know that.
 */
export type WorkoutReview = {
  placeId: string;
  placeName: string;
  minutes: number;
  at: string;
};

export async function settleVisits(): Promise<boolean> {
  return false;
}

export async function pendingWorkoutAsk(): Promise<{
  placeId: string;
  placeName: string;
  minutes: number;
} | null> {
  return null;
}

export async function answerWorkout(_placeId: string, _yes: boolean): Promise<void> {
  /* nothing was ever asked */
}

export async function pendingReviews(): Promise<WorkoutReview[]> {
  return [];
}

export async function clearReview(_placeId: string, _at: string): Promise<void> {
  /* nothing queued */
}

export async function armWorkoutButtons(): Promise<void> {
  /* no notification categories in a browser */
}

export function markVisitWorkout(_state: State, _placeId: string): void {
  /* no visits without fences */
}

/** Named for its counterpart on the phone, so callers need not branch. */
export async function distanceOf(_place: Place): Promise<number | null> {
  return null;
}
