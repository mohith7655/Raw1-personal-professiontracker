import { readRecentNights, SLEEP_SYNC_SUPPORTED } from './health';
import { actions, getState } from './store';

/**
 * Pulling sleep from Health Connect into the journal.
 *
 * The one place that decides *when* to read, so the launch path and the Account
 * screen's manual sync cannot drift apart. What to read, and how a session
 * becomes a night, lives under `health/`.
 */

/**
 * How far back a read reaches.
 *
 * Two weeks, because the cost of asking for more is a few hundred milliseconds
 * and the benefit is that a fortnight away from the app refills itself. The
 * import drops days that are already accounted for, so a wide window is mostly
 * work the store throws away — which is the cheap half of this.
 */
const WINDOW_DAYS = 14;

/**
 * Reads and files whatever is new. Returns how many nights were read.
 *
 * Silent by design: this runs when the app opens, and sleep sync failing is
 * never worth a message over the top of a journal. Health Connect being absent,
 * the permission having been revoked in settings, the phone being mid-sync —
 * all of it comes back as nothing to file, and the next open tries again.
 */
export async function syncSleep(): Promise<number> {
  if (!SLEEP_SYNC_SUPPORTED) return 0;
  if (!getState().sleepSync.enabled) return 0;

  try {
    const nights = await readRecentNights(WINDOW_DAYS);
    actions.importNights(nights);
    actions.setSleepSync({ lastAt: Date.now() });
    return nights.length;
  } catch {
    return 0;
  }
}
