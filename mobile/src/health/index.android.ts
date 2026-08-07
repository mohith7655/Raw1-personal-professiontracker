import {
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
  SdkAvailabilityStatus,
} from 'react-native-health-connect';
import type { Night } from '../types';
import { nightsFromSessions } from './map';

/**
 * Sleep sync on Android, through Health Connect.
 *
 * The watch syncs to Samsung Health, Samsung Health writes into Health Connect,
 * and this reads from there — so nothing here talks to Samsung directly, and
 * any other app writing sleep works the same way. Health Connect is built into
 * Android 14 and up, and installable from Play below that.
 *
 * Reads are pull-only: Health Connect has nothing to push with, so the app asks
 * when it opens. Sleep from last night is not urgent enough to want more.
 */

export type SleepSyncStatus = 'unsupported' | 'no-provider' | 'needs-permission' | 'ready';

export const SLEEP_SYNC_SUPPORTED = true;

const SLEEP_PERMISSION = { accessType: 'read', recordType: 'SleepSession' } as const;

/** `initialize` is idempotent but not free; one result is enough per launch. */
let ready: Promise<boolean> | null = null;

function start(): Promise<boolean> {
  ready ??= initialize().catch(() => false);
  return ready;
}

async function hasSleepPermission(): Promise<boolean> {
  const granted = await getGrantedPermissions();
  return granted.some(
    (permission) =>
      'recordType' in permission &&
      permission.recordType === 'SleepSession' &&
      permission.accessType === 'read',
  );
}

export async function sleepSyncStatus(): Promise<SleepSyncStatus> {
  try {
    if ((await getSdkStatus()) !== SdkAvailabilityStatus.SDK_AVAILABLE) return 'no-provider';
    if (!(await start())) return 'no-provider';
    return (await hasSleepPermission()) ? 'ready' : 'needs-permission';
  } catch {
    return 'no-provider';
  }
}

/**
 * Asks for sleep, if it has not been granted already.
 *
 * Health Connect shows its own dialog, and a refusal comes back as the same
 * `needs-permission` the app started from — there is no separate "denied", and
 * the user can grant it later from Health Connect without the app noticing.
 */
export async function connectSleepSync(): Promise<SleepSyncStatus> {
  const status = await sleepSyncStatus();
  if (status !== 'needs-permission') return status;

  try {
    await requestPermission([SLEEP_PERMISSION]);
  } catch {
    return 'needs-permission';
  }
  return (await hasSleepPermission()) ? 'ready' : 'needs-permission';
}

/**
 * The last `days` of sleep, already shaped as nights.
 *
 * A window rather than only last night: a phone left behind, a watch that
 * synced late, or a stretch away from the app all leave gaps that a re-read
 * fills for free. Sessions are read by when they *started*, so a night that
 * began before the window and ended inside it is still caught.
 */
export async function readRecentNights(days: number): Promise<Night[]> {
  if ((await sleepSyncStatus()) !== 'ready') return [];

  const end = new Date();
  const start = new Date(end.getTime() - days * 86400e3);

  const { records } = await readRecords('SleepSession', {
    timeRangeFilter: {
      operator: 'between',
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    },
  });

  return nightsFromSessions(records);
}

export function openHealthSettings(): void {
  openHealthConnectSettings();
}
