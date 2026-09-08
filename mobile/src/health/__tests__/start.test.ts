/**
 * Getting Health Connect started, and getting it started again.
 *
 * `mockInitialize` is asked once per launch and the answer kept, because it is
 * idempotent but not free. Keeping a *failure* is what went wrong: the first
 * call happens at launch, inside `syncSleep`, which is the least reliable
 * moment to ask — Health Connect is being woken by the same cold start — and
 * one throw there answered every read for the rest of the process from the
 * cache. Empty dashboard, dead sync button, every permission green.
 */
const mockInitialize = jest.fn();
const mockGetSdkStatus = jest.fn();
const mockGetGrantedPermissions = jest.fn();
const mockAggregateGroupByPeriod = jest.fn();
const mockReadRecords = jest.fn();

jest.mock('react-native-health-connect', () => ({
  initialize: (...args: unknown[]) => mockInitialize(...args),
  getSdkStatus: (...args: unknown[]) => mockGetSdkStatus(...args),
  getGrantedPermissions: (...args: unknown[]) => mockGetGrantedPermissions(...args),
  aggregateGroupByPeriod: (...args: unknown[]) => mockAggregateGroupByPeriod(...args),
  readRecords: (...args: unknown[]) => mockReadRecords(...args),
  requestPermission: jest.fn(),
  openHealthConnectSettings: jest.fn(),
  SdkAvailabilityStatus: { SDK_AVAILABLE: 3 },
}));

const AVAILABLE = 3;

/** A fresh module, because the cache being tested lives at module scope. */
const load = () => require('../index.android') as typeof import('../index.android');

beforeEach(() => {
  jest.resetModules();
  mockInitialize.mockReset();
  mockGetSdkStatus.mockReset().mockResolvedValue(AVAILABLE);
  mockGetGrantedPermissions.mockReset().mockResolvedValue([]);
  mockAggregateGroupByPeriod.mockReset().mockResolvedValue([]);
  mockReadRecords.mockReset().mockResolvedValue({ records: [] });
});

describe('starting Health Connect', () => {
  it('asks once when it works, rather than on every read', async () => {
    mockInitialize.mockResolvedValue(true);
    const health = load();

    await health.healthGrants();
    await health.healthGrants();

    expect(mockInitialize).toHaveBeenCalledTimes(1);
  });

  it('tries again after a throw, instead of answering from the failure', async () => {
    // The launch call, made while the client is still coming up.
    mockInitialize.mockRejectedValueOnce(new Error('not bound yet'));
    mockInitialize.mockResolvedValue(true);
    const health = load();

    expect(await health.sleepSyncStatus()).toBe('no-provider');

    // The next foreground. Without the retry this stayed 'no-provider' until
    // the app was force-quit, with every permission granted the whole time.
    mockGetGrantedPermissions.mockResolvedValue([
      { accessType: 'read', recordType: 'SleepSession' },
    ]);
    expect(await health.sleepSyncStatus()).toBe('ready');
    expect(mockInitialize).toHaveBeenCalledTimes(2);
  });

  it('tries again after a plain false, which is the same failure', async () => {
    mockInitialize.mockResolvedValueOnce(false);
    mockInitialize.mockResolvedValue(true);
    const health = load();

    expect(await health.readDayMetrics(14)).toEqual([]);

    mockGetGrantedPermissions.mockResolvedValue([
      { accessType: 'read', recordType: 'Steps' },
    ]);
    mockAggregateGroupByPeriod.mockResolvedValue([
      {
        result: { COUNT_TOTAL: 8412 },
        startTime: '2026-09-08T00:00:00.000Z',
        endTime: '2026-09-09T00:00:00.000Z',
      },
    ]);

    const read = await health.readDayMetrics(14);
    expect(read.map((d) => d.steps)).toContain(8412);
  });

  it('does not lose every measure because the grant list stumbled', async () => {
    mockInitialize.mockResolvedValue(true);
    mockGetGrantedPermissions.mockRejectedValue(new Error('transient'));
    const health = load();

    // Empty, not rejected. Unguarded this threw out of `readDayMetrics` and
    // took all thirteen measures with it.
    await expect(health.readDayMetrics(14)).resolves.toEqual([]);
  });
});
