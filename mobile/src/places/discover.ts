import type { State } from '../types';

/**
 * Watching for new places, on the platforms that cannot.
 *
 * Background location is a native arrangement, and this is what the web export
 * resolves to — Metro picks `discover.native.ts` over this one on a device.
 * The split keeps the location and task modules out of the web bundle entirely
 * rather than guarding every call with `Platform.OS`.
 */

export const DISCOVER_SUPPORTED = false;
export const DISCOVER_CATEGORY = 'record-place';

export async function saveKnownPlaces(_state: State, _owner: string | null = null): Promise<void> {
  /* nothing watching, nothing to mirror */
}

export async function pauseLocationCapture(_owner: string): Promise<void> { /* no background task */ }

export async function armDiscoverButtons(): Promise<void> {
  /* no notification categories without notifications */
}

export async function watchForNewPlaces(_on: boolean): Promise<void> {
  /* nothing to start */
}

export async function refuseHere(_at: { latitude: number; longitude: number }): Promise<void> {
  /* nothing ever asked, so nothing to refuse */
}

export async function offeredPlace(): Promise<{ latitude: number; longitude: number } | null> {
  return null;
}
