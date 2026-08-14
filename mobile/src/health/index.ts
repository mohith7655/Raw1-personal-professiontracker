import type { DayMetrics, Night } from '../types';

/**
 * Sleep sync, on the platforms that cannot have it.
 *
 * Health Connect is an Android service, and this file is what the web export
 * and iOS resolve to — Metro picks `index.android.ts` over this one on Android.
 * The split keeps the native module out of the web bundle entirely rather than
 * guarding it with `Platform.OS` at every call, and it means the rest of the
 * app can import and call this without asking what it is running on.
 */

/**
 * - `unsupported` — not Android; nothing to connect to.
 * - `no-provider` — Health Connect is missing or needs updating.
 * - `needs-permission` — installed, but the app has not been granted sleep.
 * - `ready` — readable.
 */
export type SleepSyncStatus = 'unsupported' | 'no-provider' | 'needs-permission' | 'ready';

export const SLEEP_SYNC_SUPPORTED = false;

export async function sleepSyncStatus(): Promise<SleepSyncStatus> {
  return 'unsupported';
}

export async function connectSleepSync(): Promise<SleepSyncStatus> {
  return 'unsupported';
}

export async function readRecentNights(_days: number): Promise<Night[]> {
  return [];
}

export async function readDayMetrics(_days: number): Promise<DayMetrics[]> {
  return [];
}

export function openHealthSettings(): void {
  /* nothing to open */
}

export async function healthGrants(): Promise<{ granted: string[]; missing: string[] }> {
  return { granted: [], missing: [] };
}
