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

/**
 * Which day a number belongs to.
 *
 * `aggregateGroupByPeriod` slices the window into one-day periods from the
 * start time and stamps each bucket with the moment it began. Ask at 11:04 for
 * "the last fourteen days" measured as fourteen times twenty-four hours, and
 * the buckets run 11:04 to 11:04: this morning's steps land in a bucket
 * stamped yesterday, and the window ends exactly where today's bucket would
 * have started, so today gets none at all. The watch looked like it was
 * syncing a day late. It was reading a day late.
 */
describe('the window a day is read from', () => {
  /** The filter handed to Health Connect on the last call. */
  const askedFor = () => {
    const call = mockAggregateGroupByPeriod.mock.calls[0][0] as {
      timeRangeFilter: { startTime: string; endTime: string };
    };
    return call.timeRangeFilter;
  };

  beforeEach(() => {
    mockInitialize.mockResolvedValue(true);
    mockGetGrantedPermissions.mockResolvedValue([
      { accessType: 'read', recordType: 'Steps' },
    ]);
  });

  it('starts at local midnight, so a day’s bucket is that day', async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 8, 10, 11, 4));
    try {
      await load().readDayMetrics(14);
    } finally {
      jest.useRealTimers();
    }

    const start = new Date(askedFor().startTime);
    expect([start.getHours(), start.getMinutes(), start.getSeconds()]).toEqual([0, 0, 0]);
    // Fourteen calendar days back, counted on the calendar rather than in
    // 86,400,000s — the two disagree either side of a clock change.
    expect(start.getDate()).toBe(27);
    expect(start.getMonth()).toBe(7);
  });

  it('reaches up to now, so today is inside the window at all', async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 8, 10, 11, 4));
    try {
      await load().readDayMetrics(14);
    } finally {
      jest.useRealTimers();
    }

    const end = new Date(askedFor().endTime);
    expect(end.getDate()).toBe(10);
    expect(end.getHours()).toBe(11);
  });

  it('files a bucket under the day it opened, which is now the right one', async () => {
    // What Health Connect hands back once the window starts at midnight: one
    // bucket per calendar day, today's among them and still filling.
    mockAggregateGroupByPeriod.mockResolvedValue([
      { result: { COUNT_TOTAL: 9120 }, startTime: '2026-09-09T00:00', endTime: '2026-09-10T00:00' },
      { result: { COUNT_TOTAL: 3081 }, startTime: '2026-09-10T00:00', endTime: '2026-09-10T11:04' },
    ]);

    const read = await load().readDayMetrics(14);

    expect(read.find((d) => d.date === '2026-09-10')?.steps).toBe(3081);
    expect(read.find((d) => d.date === '2026-09-09')?.steps).toBe(9120);
  });
});

describe('heart and vital records', () => {
  it('files ordinary heart rate, resting heart rate, HRV, and oxygen independently', async () => {
    mockInitialize.mockResolvedValue(true);
    mockGetGrantedPermissions.mockResolvedValue([
      { accessType: 'read', recordType: 'HeartRate' },
      { accessType: 'read', recordType: 'RestingHeartRate' },
      { accessType: 'read', recordType: 'HeartRateVariabilityRmssd' },
      { accessType: 'read', recordType: 'OxygenSaturation' },
    ]);
    mockAggregateGroupByPeriod.mockImplementation((request: { recordType: string }) => {
      if (request.recordType === 'HeartRate') {
        return Promise.resolve([
          {
            result: { BPM_AVG: 68, BPM_MIN: 51, BPM_MAX: 124 },
            startTime: '2026-09-18T00:00:00.000Z',
            endTime: '2026-09-18T23:59:59.000Z',
          },
        ]);
      }
      if (request.recordType === 'RestingHeartRate') {
        return Promise.resolve([
          {
            result: { BPM_AVG: 56 },
            startTime: '2026-09-18T00:00:00.000Z',
            endTime: '2026-09-18T23:59:59.000Z',
          },
        ]);
      }
      return Promise.resolve([]);
    });
    mockReadRecords.mockImplementation((recordType: string) => {
      if (recordType === 'HeartRateVariabilityRmssd') {
        return Promise.resolve({
          records: [
            { time: '2026-09-18T06:00:00.000Z', heartRateVariabilityMillis: 41.5 },
            { time: '2026-09-18T07:00:00.000Z', heartRateVariabilityMillis: 44.5 },
          ],
        });
      }
      if (recordType === 'OxygenSaturation') {
        return Promise.resolve({
          records: [{ time: '2026-09-18T06:00:00.000Z', percentage: 97.4 }],
        });
      }
      return Promise.resolve({ records: [] });
    });

    const metrics = await load().readDayMetrics(14);

    expect(metrics).toContainEqual({
      date: '2026-09-18',
      avgHr: 68,
      minHr: 51,
      maxHr: 124,
      restingHr: 56,
      hrv: 43,
      spo2: 97.4,
    });
  });
});
