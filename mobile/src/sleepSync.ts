import {
  readDayMetrics,
  readRecentNights,
  sleepSyncStatus,
  SLEEP_SYNC_SUPPORTED,
} from './health';
import { dueAutomations } from './lib/automations';
import { dayKey } from './lib/date';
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
    // The figures have just landed, which is the first of the two moments a
    // rule is evaluated — see `runAutomations`. Here rather than in the app's
    // launch effect because "the data changed" is this module's news to have,
    // and a rule about steps read before the steps arrived is a rule that
    // waits a day for no reason.
    runDueAutomations();
    return nights.status === 'fulfilled' ? nights.value.length : 0;
  } catch {
    return 0;
  }
}

/**
 * Evaluates the rules against today, and applies whatever is true.
 *
 * Safe to call as often as you like: `dueAutomations` skips anything already
 * marked as fired, so the second call of a day finds nothing to do. That is
 * what lets this sit on the foreground path, which runs every time the app is
 * looked at.
 *
 * Yesterday as well as today, and only yesterday. A rule with an evening hour
 * on a phone not opened until the morning would otherwise never fire at all —
 * its hour passed while nothing was running — and the day it was about is
 * still recent enough to be worth a line. Further back is deliberately not
 * caught up: a fortnight away from the app should not fill the journal with
 * two weeks of rules firing at once.
 */
export function runDueAutomations(now: Date = new Date()): number {
  const today = dayKey(now);
  const before = new Date(now);
  before.setDate(before.getDate() - 1);

  let fired = 0;
  for (const date of [dayKey(before), today]) {
    fired += actions.runAutomations(date, dueAutomations(getState(), date, now));
  }
  return fired;
}
