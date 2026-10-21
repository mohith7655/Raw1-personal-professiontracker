import AsyncStorage from '@react-native-async-storage/async-storage';
import { keepLocations, LOCATION_RETENTION_DAYS, validLocation } from '../lib/locationTime';
import type { LocationPoint } from '../types';

const keyFor = (owner: string) => `personal-tracker:location-history:${encodeURIComponent(owner)}`;
let writes: Promise<void> = Promise.resolve();

const readArray = async <T>(key: string): Promise<T[]> => {
  try {
    const value = JSON.parse(await AsyncStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
};

async function readHistory(owner: string): Promise<LocationPoint[]> {
  const base = keyFor(owner);
  const days = await readArray<string>(`${base}:days`);
  const chunks = await Promise.all(days.map((day) => readArray<LocationPoint>(`${base}:${day}`)));
  return chunks.flat();
}

export async function recordedLocations(owner: string): Promise<LocationPoint[]> {
  await writes;
  return keepLocations(await readHistory(owner));
}

/** The background task cannot hydrate an account; this queue belongs to its owner. */
export function recordLocation(owner: string, point: LocationPoint, now = Date.now()): Promise<void> {
  if (!validLocation(point, now) || point.at < now - LOCATION_RETENTION_DAYS * 86_400_000) return Promise.resolve();
  const next = writes.then(async () => {
    const base = keyFor(owner);
    const day = new Date(point.at).toISOString().slice(0, 10);
    const floorDay = new Date(now - LOCATION_RETENTION_DAYS * 86_400_000).toISOString().slice(0, 10);
    const days = await readArray<string>(`${base}:days`);
    const prior = await readArray<LocationPoint>(`${base}:${day}`);
    // iOS may deliver more often than Android's timeInterval. One best fix
    // per minute bounds the history on both platforms.
    const minute = Math.floor(point.at / 60_000);
    const withinMinute = prior.find((value) => value && Math.floor(value.at / 60_000) === minute);
    const best = withinMinute && (withinMinute.accuracy ?? 200) < (point.accuracy ?? 200) ? withinMinute : point;
    const sampled = [...prior.filter((value) => value && Math.floor(value.at / 60_000) !== minute), best];
    // A month in one SQLite value can exceed Android's cursor limit. Daily
    // chunks also avoid rewriting the entire route for every new minute.
    await AsyncStorage.setItem(`${base}:${day}`, JSON.stringify(keepLocations(sampled, now)));
    const kept = [...new Set([...days.filter((value) => value >= floorDay), day])].sort();
    await AsyncStorage.setItem(`${base}:days`, JSON.stringify(kept));
    await AsyncStorage.multiRemove(days.filter((value) => value < floorDay).map((value) => `${base}:${value}`));
  }).catch(() => {});
  writes = next;
  return next;
}
