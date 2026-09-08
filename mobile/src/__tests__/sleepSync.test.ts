import { syncSleep } from '../sleepSync';
import { actions, getState, unloadStore } from '../store';

/**
 * When the app reads what the watch recorded.
 *
 * Health Connect's permission is the consent. The switch in Account only
 * records it — so a permission granted in Health Connect's own settings, or on
 * an install whose flag never got written, must start the reading rather than
 * leaving the dashboard empty with every toggle in Health Connect showing
 * green.
 */
jest.mock('../health', () => ({
  SLEEP_SYNC_SUPPORTED: true,
  sleepSyncStatus: jest.fn(),
  readRecentNights: jest.fn(),
  readDayMetrics: jest.fn(),
}));

const health = jest.requireMock('../health') as {
  sleepSyncStatus: jest.Mock;
  readRecentNights: jest.Mock;
  readDayMetrics: jest.Mock;
};

beforeEach(() => {
  unloadStore();
  // Call counts are what most of these assert on, so they start from nothing.
  jest.clearAllMocks();
  health.sleepSyncStatus.mockResolvedValue('ready');
  health.readRecentNights.mockResolvedValue([]);
  health.readDayMetrics.mockResolvedValue([]);
});

describe('syncing what the watch recorded', () => {
  it('reads as soon as the permission is there, without a second switch', async () => {
    // A fresh journal has never been asked, and Health Connect says yes.
    expect(getState().sleepSync.enabled).toBe(false);

    await syncSleep();

    expect(health.readRecentNights).toHaveBeenCalled();
    expect(health.readDayMetrics).toHaveBeenCalled();
  });

  it('remembers that it is connected, so the screen agrees', async () => {
    await syncSleep();

    expect(getState().sleepSync.enabled).toBe(true);
  });

  it('reads nothing while the permission is missing', async () => {
    health.sleepSyncStatus.mockResolvedValue('needs-permission');

    await syncSleep();

    expect(health.readRecentNights).not.toHaveBeenCalled();
    expect(getState().sleepSync.enabled).toBe(false);
  });

  it('reads nothing when there is no Health Connect at all', async () => {
    health.sleepSyncStatus.mockResolvedValue('no-provider');

    await syncSleep();

    expect(health.readRecentNights).not.toHaveBeenCalled();
  });

  it('stays off once it has been switched off by hand', async () => {
    // Turned off in Account, with the permission left granted — the one case
    // the rule above must not overrule.
    actions.setSleepSync({ enabled: false, off: true });

    await syncSleep();

    expect(health.readRecentNights).not.toHaveBeenCalled();
    expect(getState().sleepSync.enabled).toBe(false);
  });

  it('reads again once it is switched back on', async () => {
    actions.setSleepSync({ enabled: false, off: true });
    actions.setSleepSync({ enabled: true, off: false });

    await syncSleep();

    expect(health.readRecentNights).toHaveBeenCalled();
  });

  it('files steps even when sleep is refused', async () => {
    actions.setSleepSync({ enabled: true });
    health.readRecentNights.mockRejectedValue(new Error('no sleep grant'));

    await syncSleep();

    // Separate grants: a refused one must not take the other down with it.
    expect(health.readDayMetrics).toHaveBeenCalled();
  });

  it('records when it last managed to read', async () => {
    expect(getState().sleepSync.lastAt).toBeNull();

    await syncSleep();

    expect(getState().sleepSync.lastAt).not.toBeNull();
  });
});
