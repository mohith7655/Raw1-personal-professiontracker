import {
  readDayMetrics,
  readRecentNights,
  sleepSyncStatus,
  SLEEP_SYNC_SUPPORTED,
} from './health';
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

  /**
   * Permission is the consent; the switch in Account only records it.
   *
   * Granting access in Health Connect's own settings — or on an install whose
   * flag never got written — used to leave the app reading nothing, forever,
   * with every toggle in Health Connect showing green and no way to tell from
   * the dashboard that anything was wrong. So a journal that has never been
   * asked catches up the moment it is allowed to.
   *
   * `off` is the exception, and the reason it exists: somebody who turned the
   * sync off by hand meant it, and is not overruled by a permission they left
   * granted.
   */
  const sync = getState().sleepSync;
  if (!sync.enabled) {
    if (sync.off) return 0;
    if ((await sleepSyncStatus()) !== 'ready') return 0;
    actions.setSleepSync({ enabled: true });
  }

  try {
    // Settled rather than all: steps and sleep are separate grants, and a
    // refused one must not take the other down with it.
    const [nights, metrics] = await Promise.allSettled([
      readRecentNights(WINDOW_DAYS),
      readDayMetrics(WINDOW_DAYS),
    ]);

    if (nights.status === 'fulfilled') actions.importNights(nights.value);
    if (metrics.status === 'fulfilled') actions.importMetrics(metrics.value);

    actions.setSleepSync({ lastAt: Date.now() });
    return nights.status === 'fulfilled' ? nights.value.length : 0;
  } catch {
    return 0;
  }
}
