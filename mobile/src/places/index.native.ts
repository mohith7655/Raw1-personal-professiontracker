import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Linking, Platform } from 'react-native';
import { geocode } from '../ai';
import { actions, getJournalScope } from '../store';
import { clampStay, type Place, type State, type Trigger } from '../types';
import {
  answerWorkout,
  armWorkoutButtons,
  clearReview,
  drainCrossings,
  onArrival,
  pendingReviews,
  pendingWorkoutAsk,
  resyncStays,
  savePlan,
  settleVisits,
  type WorkoutReview,
} from './arrive';
import { saveKnownPlaces, watchForNewPlaces } from './discover.native';
import { triggerLive } from '../lib/triggers';
import { isOpenVisit } from '../lib/visits';

/**
 * Watching the places you saved, through the phone's own geofencing.
 *
 * The OS holds the fences and wakes the app when one is crossed, which is the
 * only way this can work with the app closed — polling location ourselves would
 * mean a foreground service running all day to answer a question that gets asked
 * twice. Registering costs nothing while nothing is crossed.
 *
 * ── What this cannot do ─────────────────────────────────────────────────
 * Fire the instant you cross a line. Android batches geofence transitions and
 * may sit on one for minutes to save the battery, and it will not report a
 * crossing at all while location is off or the phone has no fix. Every trigger
 * here is "shortly after you arrive", never "the moment you arrive" — which is
 * why the delay below is measured from the transition rather than the schedule.
 */

export const PLACES_SUPPORTED = true;

/** A phone can always be asked where it is — see `hereNow`, and the web's own. */
export const CAN_LOCATE = true;

export type PlaceAccess = 'unsupported' | 'denied' | 'foreground' | 'ready';

/** One task for every fence: the OS hands back which region was crossed. */
const TASK = 'personal-tracker:geofence';

export async function placeAccess(): Promise<PlaceAccess> {
  try {
    const fore = await Location.getForegroundPermissionsAsync();
    if (!fore.granted) return 'denied';
    const back = await Location.getBackgroundPermissionsAsync();
    return back.granted ? 'ready' : 'foreground';
  } catch {
    return 'denied';
  }
}

/**
 * Asks for location, foreground first and background second.
 *
 * Two steps in that order because Android requires it: background location
 * cannot be requested until foreground has been granted, and asking for it
 * first simply fails.
 *
 * ── Why the second step is not a prompt ──────────────────────────
 * Android 11 took background location out of the runtime dialog entirely.
 * Requesting it there returns denied without ever showing the user anything —
 * so the old second `request` was a no-op that reported `foreground`, the
 * screen redrew unchanged, and the button looked broken. Worse, nothing is
 * armed in that state: `syncGeofences` requires `ready`, so every place trigger
 * silently did nothing. On 11 and up the only route is the app's own settings
 * page, which `openPlaceSettings` opens and the caller sends the user to.
 */
export async function requestPlaceAccess(): Promise<PlaceAccess> {
  try {
    const fore = await Location.requestForegroundPermissionsAsync();
    if (!fore.granted) return 'denied';

    // Checked before asking: coming back from settings this is already granted,
    // and a fresh request would prompt for what the user just gave.
    const already = await Location.getBackgroundPermissionsAsync();
    if (already.granted) return 'ready';

    if (Platform.OS === 'android' && Number(Platform.Version) >= 30) return 'foreground';

    const back = await Location.requestBackgroundPermissionsAsync();
    return back.granted ? 'ready' : 'foreground';
  } catch {
    return 'denied';
  }
}

/**
 * The app's own settings page — the only place "Allow all the time" exists on
 * Android 11 and up. Best-effort: a phone that refuses to open it leaves the
 * user where they were rather than breaking the screen.
 */
export async function openPlaceSettings(): Promise<void> {
  try {
    await Linking.openSettings();
  } catch {
    /* nothing to open */
  }
}

export type Coords = { latitude: number; longitude: number };

/**
 * Where the phone is, right now.
 *
 * The most reliable way to save a place is to be standing in it: a gym's
 * postal address geocodes to the front door of a building that may be a
 * hundred metres from where the phone actually sits, and a fence centred on
 * the wrong side of it fires late or not at all.
 */
export async function hereNow(): Promise<Coords | null> {
  try {
    let fore = await Location.getForegroundPermissionsAsync();
    if (!fore.granted) fore = await Location.requestForegroundPermissionsAsync();
    if (!fore.granted) return null;
    const at = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return { latitude: at.coords.latitude, longitude: at.coords.longitude };
  } catch {
    return null;
  }
}

export type Found = { address: string; latitude: number; longitude: number };

/**
 * Turns what was typed into coordinates, using the platform's own geocoder.
 *
 * No key and no account: Android answers this from Play Services and iOS from
 * CoreLocation. It does need foreground location permission first, which is
 * why the caller is expected to have asked.
 *
 * Returns at most a handful. The geocoder is rate-limited and documented as
 * resource-hungry, so this is called when a search is submitted, never per
 * keystroke.
 */
export async function findAddress(query: string): Promise<Found[]> {
  const wanted = query.trim();
  if (wanted.length < 3) return [];

  // Google first, when the deployment has a key. It resolves a business name
  // where the platform geocoder wants a postal address, and it hands back the
  // address it actually matched — so the saved place is named what Google
  // called it rather than whatever was typed into the box.
  const served = await geocode({ query: wanted });
  if (served && served.length > 0) return served.slice(0, 5);

  // Null means there was no proxy to ask; an empty list means Google looked
  // and found nothing. Only the first is worth a second attempt.
  if (served !== null) return [];

  try {
    const hits = await Location.geocodeAsync(wanted);
    return hits.slice(0, 5).map((hit) => ({
      address: wanted,
      latitude: hit.latitude,
      longitude: hit.longitude,
    }));
  } catch {
    return [];
  }
}

/**
 * What a coordinate is called — the direction the platform geocoder cannot do
 * well and a travel log needs. Null when nothing can answer, so a caller can
 * keep the raw coordinate rather than store a guess.
 */
export async function nameOf(at: Coords): Promise<string | null> {
  const served = await geocode({ lat: at.latitude, lng: at.longitude });
  if (served && served.length > 0) return served[0].address;
  if (served !== null) return null;

  try {
    const hits = await Location.reverseGeocodeAsync(at);
    const hit = hits[0];
    if (!hit) return null;
    return [hit.name, hit.street, hit.city].filter(Boolean).join(', ') || null;
  } catch {
    return null;
  }
}

/**
 * The fences a state actually needs, deduped by place.
 *
 * Two reasons a place is worth watching, and they are independent. A trigger
 * wants to ask something at the door; a stay timer wants to know when you got
 * there so it can tell you when your time is up. Either one on its own is
 * enough to arm the fence, and both together still arm exactly one — the task
 * looks up everything the crossed region is carrying.
 */
function fencesFor(state: State): Location.LocationRegion[] {
  const wanted = new Map<string, Location.LocationRegion>();
  const watch = (place: Place) => {
    wanted.set(place.id, {
      identifier: place.id,
      latitude: place.latitude,
      longitude: place.longitude,
      radius: place.radius,
      notifyOnEnter: true,
      notifyOnExit: true,
    });
  };

  for (const place of state.places) {
    if (clampStay(place.stayMinutes) !== undefined) watch(place);
    // And every gym, trigger or no trigger: the workout question is the one
    // prompt in the app that nobody has to build, so the fence that raises it
    // cannot depend on their having built one.
    if (place.kind === 'gym') watch(place);
  }

  for (const trigger of state.triggers) {
    const when = trigger.when;
    // Its own switch and its routine's — see `triggerLive`.
    if (!triggerLive(state, trigger) || when.kind !== 'place') continue;
    const place = state.places.find((p) => p.id === when.placeId);
    if (!place) continue;
    // One fence per place however many triggers watch it — the task looks up
    // every trigger for the region it was handed.
    watch(place);
  }
  return [...wanted.values()];
}

/**
 * Brings the OS's fences in line with the journal.
 *
 * Declarative, like the notification schedule: stop and restart rather than
 * diffing. Geofence sets are small and the platform takes the whole list at
 * once, so a rewrite is both cheaper and harder to get wrong than working out
 * which fence changed.
 */
export async function syncGeofences(state: State): Promise<void> {
  try {
    // Written before the fences are armed, so a crossing can never arrive at a
    // plan that still describes the previous set of triggers.
    await savePlan(state);
    // The same arrangement, for the watcher that asks about places you have
    // *not* saved: it runs with no session either, so the places it must rule
    // out have to be under a fixed key before it does. Here because this is
    // the one call that knows the places have changed.
    await saveKnownPlaces(state, getJournalScope());
    await watchForNewPlaces(!!state.discoverPlaces || !!state.trackLocation);
    // Registered here because this runs whenever the places change, and a gym
    // saved a minute ago must be able to ask its question tonight.
    if (state.places.some((place) => place.kind === 'gym')) await armWorkoutButtons();
    // After the plan and before the fences: a stay the user changed while
    // standing in the place has no crossing coming to pick it up, so this is
    // the only thing that will.
    await resyncStays();
    const regions = fencesFor(state);
    const running = await Location.hasStartedGeofencingAsync(TASK).catch(() => false);
    if (running) await Location.stopGeofencingAsync(TASK).catch(() => {});
    if (regions.length === 0) return;
    if ((await placeAccess()) !== 'ready') return;
    await Location.startGeofencingAsync(TASK, regions);
  } catch {
    /* the triggers stay listed in the app; only the watching is lost */
  }
}

/**
 * Turns queued crossings into visits.
 *
 * Run when the app opens, because that is the first moment the journal is
 * loaded and safe to write to. Ordered by time so an arrival is always applied
 * before the departure that closes it, whatever order the OS reported them in.
 */
export async function applyCrossings(state: State): Promise<void> {
  // First, because it is what turns a stay that has lasted into a crossing to
  // apply. An arrival is held pending at the fence and promoted here — the app
  // being open is one of the two moments anything is in a position to notice
  // that seven minutes have passed. See `settleVisits`.
  await settleVisits();

  const queued = await drainCrossings();
  if (queued.length === 0) return;

  for (const crossing of [...queued].sort((a, b) => a.at.localeCompare(b.at))) {
    const place = state.places.find((p) => p.id === crossing.placeId);
    if (!place) continue;
    const at = new Date(crossing.at);
    if (crossing.on === 'arrive') actions.arriveAt(place, at);
    else actions.leaveFrom(place.id, at);
  }
}

/**
 * The gym question and its answer, for the screens that also put it.
 *
 * Re-exported rather than reached for directly, so nothing outside this folder
 * has to know that the presence map and the fence plan exist.
 */
export { answerWorkout, armWorkoutButtons, clearReview, pendingReviews, pendingWorkoutAsk, settleVisits };
export type { WorkoutReview };

/**
 * Marks the open visit at a place as a workout, in the journal itself.
 *
 * The fence task records the answer under its own key — it has no journal to
 * write to — so this is the app's side of the same fact, applied once a visit
 * exists to carry it.
 */
export function markVisitWorkout(state: State, placeId: string): void {
  const open = state.visits.find((visit) => visit.placeId === placeId && isOpenVisit(visit));
  if (open) actions.markWorkout(open.id);
}

export async function stopGeofences(): Promise<void> {
  try {
    if (await Location.hasStartedGeofencingAsync(TASK)) {
      await Location.stopGeofencingAsync(TASK);
    }
  } catch {
    /* nothing registered */
  }
}

/**
 * Registered at import time, per the platform contract: the OS may start the
 * app straight into this task with no UI ever having run, so defining it inside
 * a component or an effect would mean the crossing arrives with nothing
 * listening.
 */
TaskManager.defineTask(TASK, async ({ data, error }) => {
  if (error || !data) return;
  const { eventType, region } = data as {
    eventType: Location.GeofencingEventType;
    region: Location.LocationRegion;
  };
  if (!region.identifier) return;
  const on = eventType === Location.GeofencingEventType.Enter ? 'arrive' : 'leave';
  await onArrival(region.identifier, on);
});

/** Straight-line metres to a place, or null when there is no fix to compare. */
export async function distanceOf(place: Place): Promise<number | null> {
  try {
    const here = await Location.getLastKnownPositionAsync();
    if (!here) return null;
    return metresBetween(
      here.coords.latitude,
      here.coords.longitude,
      place.latitude,
      place.longitude,
    );
  } catch {
    return null;
  }
}

/** Haversine. Good to a metre at city scale, which is all a radius needs. */
function metresBetween(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371e3;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLon = rad(bLon - aLon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export type { Trigger };
