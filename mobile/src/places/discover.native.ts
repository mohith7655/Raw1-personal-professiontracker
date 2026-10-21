import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { placeToOffer, trimTrail, type Ping, type Refusal } from '../lib/discover';
import type { State } from '../types';
import { validLocation } from '../lib/locationTime';
import { recordLocation } from './locationHistory';

/**
 * Asking whether somewhere you have stopped is worth keeping.
 *
 * The fences only ever watch places already saved, which is the wrong way
 * round for the one question worth asking unprompted: a place you have *not*
 * saved is precisely the one the app cannot recognise, and the one you would
 * want offered. So this keeps a coarse trail of where the phone has been, and
 * when the trail stops moving somewhere the journal does not know, it asks.
 *
 * Off unless switched on. It is the only thing in the app that costs battery
 * while nothing is running, and Android shows a standing notice the whole time
 * it does — that is not a cost to impose on somebody who has not agreed to it.
 *
 * The same constraint the geofence task lives under applies here: Android may
 * start the app straight into this with no screen and no journal loaded, so
 * everything it needs is written out flat under fixed keys and nothing is read
 * through the store.
 */

const TASK = 'personal-tracker:discover';
const TRAIL_KEY = 'personal-tracker:discover-trail';
const REFUSED_KEY = 'personal-tracker:discover-refused';
const PLACES_KEY = 'personal-tracker:discover-places';
const SAMPLING_KEY = 'personal-tracker:discover-sampling';
const SAMPLING_VERSION = 2;
let planWrites: Promise<void> = Promise.resolve();
let watching: Promise<void> = Promise.resolve();
/** The notification's buttons live on a category; this is its name. */
export const DISCOVER_CATEGORY = 'record-place';

export const DISCOVER_SUPPORTED = true;

/** The saved places, flattened for a task that cannot reach the journal. */
type KnownPlaces = {
  places: { latitude: number; longitude: number; radius: number }[];
  owner?: string | null;
  tracking?: boolean;
  discovery?: boolean;
};

const read = async <T>(key: string, fallback: T): Promise<T> => {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

const write = async (key: string, value: unknown): Promise<void> => {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* a trail that cannot be written is a question that does not get asked */
  }
};

/**
 * Mirrors the places the task has to check against.
 *
 * Called wherever the fences are rewritten, for the same reason they are:
 * the background task has no session and cannot open the journal, so what it
 * needs has to be sitting under a fixed key before it runs.
 */
export function saveKnownPlaces(state: State, owner: string | null = null): Promise<void> {
  const flat: KnownPlaces = {
    owner, tracking: !!state.trackLocation, discovery: !!state.discoverPlaces,
    places: state.places.map((p) => ({
      latitude: p.latitude,
      longitude: p.longitude,
      radius: p.radius,
    })),
  };
  planWrites = planWrites.then(() => write(PLACES_KEY, flat));
  return planWrites;
}

/** Signing out stops the old owner's recording without stopping a newer session. */
export function pauseLocationCapture(owner: string): Promise<void> {
  planWrites = planWrites.then(async () => {
    const plan = await read<KnownPlaces>(PLACES_KEY, { places: [] });
    if (plan.owner !== owner) return;
    await write(PLACES_KEY, { ...plan, owner: null, tracking: false, discovery: false });
    await watchForNewPlaces(false);
  });
  return planWrites;
}

/** The two buttons, registered once so the notification can carry them. */
export async function armDiscoverButtons(): Promise<void> {
  try {
    await Notifications.setNotificationCategoryAsync(DISCOVER_CATEGORY, [
      { identifier: 'yes', buttonTitle: 'Add to journal', options: { opensAppToForeground: true } },
      { identifier: 'no', buttonTitle: 'No', options: { opensAppToForeground: false } },
    ]);
  } catch {
    /* categories are best-effort; the notification still opens on a tap */
  }
}

/**
 * Starts or stops the watching.
 *
 * Balanced fixes are enough to recognise a building. Keep receiving them while
 * stationary: a distance filter or automatic pause prevents a ten-minute dwell
 * from ever being proved. The OS may still delay background delivery.
 */
export function watchForNewPlaces(on: boolean): Promise<void> {
  watching = watching.then(() => updateWatcher(on));
  return watching;
}

async function updateWatcher(on: boolean): Promise<void> {
  try {
    const running = await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false);
    if (!on) {
      if (running) await Location.stopLocationUpdatesAsync(TASK).catch(() => {});
      return;
    }
    const granted = await Location.getBackgroundPermissionsAsync().catch(() => null);
    if (!granted?.granted) return;
    const plan = await read<KnownPlaces>(PLACES_KEY, { places: [] });
    // A route needs GPS precision; a dwell reminder only needs a building.
    const accuracy = plan.tracking ? Location.Accuracy.High : Location.Accuracy.Balanced;
    const sampling = `${SAMPLING_VERSION}:${accuracy}`;

    await armDiscoverButtons();
    // Replace the old distance-filtered task once after upgrading. Ordinary
    // journal writes still leave an already-current watcher alone.
    if (running && await read<unknown>(SAMPLING_KEY, 0) === sampling) return;
    if (running) await Location.stopLocationUpdatesAsync(TASK);
    await Location.startLocationUpdatesAsync(TASK, {
      accuracy,
      distanceInterval: 0,
      timeInterval: 60_000,
      pausesUpdatesAutomatically: false,
      foregroundService: {
        notificationTitle: 'Location active',
        notificationBody: 'Recording location history or watching for journal reminders.',
      },
    });
    await write(SAMPLING_KEY, sampling);
  } catch {
    /* nothing to watch with; the app is simply no worse off than before */
  }
}

/** Remembers that a spot was offered and turned down — see `askedAlready`. */
export async function refuseHere(at: { latitude: number; longitude: number }): Promise<void> {
  const refusals = await read<Refusal[]>(REFUSED_KEY, []);
  // A fortnight is the longest a refusal is consulted for, so anything older
  // is dead weight in a list this is read from on every position fix.
  const now = Date.now();
  const kept = refusals.filter((no) => now - no.at < 30 * 86_400_000);
  await write(REFUSED_KEY, [...kept, { ...at, at: now }]);
}

/** The spot the last notification was about, for the app to act on. */
export async function offeredPlace(): Promise<{ latitude: number; longitude: number } | null> {
  const trail = await read<Ping[]>(TRAIL_KEY, []);
  const last = trail[trail.length - 1];
  return last ? { latitude: last.latitude, longitude: last.longitude } : null;
}

/**
 * One position fix: remember it, and decide whether it is worth a word.
 *
 * Split out from the task itself so the decision can be exercised without the
 * platform — everything it does is storage and a notification.
 */
export async function considerFix(ping: Ping & { accuracy?: number }, now = Date.now()): Promise<boolean> {
  if (!validLocation(ping, now)) return false;
  const trail = trimTrail([...(await read<Ping[]>(TRAIL_KEY, [])), ping], now);
  await write(TRAIL_KEY, trail);

  const known = await read<KnownPlaces>(PLACES_KEY, { places: [] });
  if (known.tracking && known.owner) await recordLocation(known.owner, ping, now);
  if (known.discovery === false) return false;
  const refusals = await read<Refusal[]>(REFUSED_KEY, []);

  // `placeToOffer` wants a `State` for its places and reads nothing else off
  // it, so the flattened mirror stands in for one.
  const spot = placeToOffer(
    { places: known.places } as unknown as State,
    trail,
    refusals,
    now,
  );
  if (!spot) return false;

  const name = await Location.reverseGeocodeAsync(spot)
    .then((found) => {
      const first = found[0];
      if (!first) return null;
      return [first.name, first.street, first.city].filter(Boolean).join(', ');
    })
    .catch(() => null);

  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Add this location to your journal?',
      body: name ? `10 minutes at ${name}. What brought you here, and who did you meet?` : 'You have stopped here for 10 minutes. What brought you here, and who did you meet?',
      categoryIdentifier: DISCOVER_CATEGORY,
      data: { kind: 'discover', latitude: spot.latitude, longitude: spot.longitude, name, since: spot.since },
    },
    trigger: null,
  });

  // Marked as asked the moment it is asked, not when it is answered: a
  // notification left unread is still a question that was put, and asking it
  // again every three minutes is how this feature would come to be switched
  // off for good.
  await refuseHere(spot);
  return true;
}

TaskManager.defineTask(TASK, async ({ data, error }) => {
  if (error) return;
  const fixes = (data as { locations?: Location.LocationObject[] } | undefined)?.locations ?? [];
  for (const fix of fixes) {
    await considerFix({
      latitude: fix.coords.latitude,
      longitude: fix.coords.longitude,
      at: fix.timestamp,
      ...(fix.coords.accuracy != null ? { accuracy: fix.coords.accuracy } : {}),
    });
  }
});
