import { act, renderHook } from '@testing-library/react-native';
import { cancelPush, pushState, resetSync, schedulePush, useSyncStatus } from '../cloud';
import { getState, unloadStore } from '../store';

let mockActive = 0;
let mockPeak = 0;
let mockSteps: number[] = [];
let mockUserId = 'queue-test';
let mockSwitchDuringWrite = false;
let mockAuthFailure: 'return' | 'throw' | null = null;
const mockWritten: Array<{ user_id?: string }> = [];
const mockCleanup: unknown[][] = [];

jest.mock('../supabase', () => ({
  supabase: {
    auth: { getUser: async () => {
      if (mockAuthFailure === 'throw') throw new Error('Offline');
      return mockAuthFailure ? { data: { user: null }, error: new Error('Offline') }
        : { data: { user: { id: mockUserId } }, error: null };
    } },
    from: (table: string) => ({
      upsert: async (rows: Array<{ user_id?: string; goals?: { steps: number } }>) => {
        if (mockSwitchDuringWrite) { mockSwitchDuringWrite = false; mockUserId = 'next-account'; }
        mockWritten.push(...rows);
        if (table === 'tracker_settings') {
          mockActive += 1;
          mockPeak = Math.max(mockPeak, mockActive);
          await new Promise((resolve) => setTimeout(resolve, rows[0].goals?.steps === 111 ? 20 : 0));
          mockSteps.push(rows[0].goals!.steps);
          mockActive -= 1;
        }
        return { error: null };
      },
      delete: () => ({ eq: (...filter: unknown[]) => {
        mockCleanup.push(filter);
        return { not: async () => ({ error: null }), gte: async () => ({ error: null }) };
      } }),
      insert: async (rows: Array<{ user_id?: string }>) => { mockWritten.push(...rows); return { error: null }; },
    }),
  },
}));

beforeEach(() => {
  cancelPush();
  resetSync();
  unloadStore();
  mockUserId = 'queue-test';
  mockSwitchDuringWrite = false;
  mockAuthFailure = null;
  mockActive = mockPeak = 0;
  mockSteps = [];
  mockWritten.length = mockCleanup.length = 0;
});

it('does not back up on each GPS fix but still backs up a location goal change', async () => {
  const base = getState();
  schedulePush(base, 'queue-test', 0);
  await new Promise((resolve) => setTimeout(resolve, 80));
  const count = mockWritten.length;
  expect(count).toBeGreaterThan(0);
  schedulePush({ ...base, trackLocation: true, locationHistory: [{ latitude: 12, longitude: 77, at: Date.now() }] }, 'queue-test', 0);
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(mockWritten).toHaveLength(count);
  schedulePush({ ...base, locationGoals: [{ id: 'goal', target: 'gym', direction: 'at-least', minutes: 30 }] }, 'queue-test', 0);
  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(mockWritten.length).toBeGreaterThan(count);
});

it('finishes an older backup before writing the newer journal', async () => {
  unloadStore();
  mockActive = 0;
  mockPeak = 0;
  mockSteps = [];
  const base = getState();

  await Promise.all([
    pushState({ ...base, goals: { ...base.goals, steps: 111 } }, 'queue-test'),
    pushState({ ...base, goals: { ...base.goals, steps: 222 } }, 'queue-test'),
  ]);

  expect(mockPeak).toBe(1);
  expect(mockSteps).toEqual([111, 222]);
});

it('pins writes and cleanup to the snapshot owner if authentication changes in flight', async () => {
  const base = getState();
  mockSwitchDuringWrite = true;
  await pushState({ ...base,
    ideas: [{ id: '11111111-1111-4111-8111-111111111111', text: 'Private idea', ts: Date.now() }],
    emotions: { '2026-10-20': ['CALM'] },
  }, 'queue-test');
  expect(mockWritten.length).toBeGreaterThan(3);
  expect(mockUserId).toBe('next-account');
  expect(mockWritten.every((row) => row.user_id === 'queue-test')).toBe(true);
  expect(mockCleanup.length).toBeGreaterThan(5);
  expect(mockCleanup.every((filter) => filter[0] === 'user_id' && filter[1] === 'queue-test')).toBe(true);
});

it('drops a queued old-account snapshot when signing out before it starts', async () => {
  const base = getState();
  const first = pushState({ ...base, goals: { ...base.goals, steps: 111 } }, 'queue-test');
  const queued = pushState({ ...base, goals: { ...base.goals, steps: 222 } }, 'queue-test');
  await new Promise((resolve) => setTimeout(resolve, 5));
  cancelPush();
  await Promise.all([first, queued]);
  mockUserId = 'next-account';
  await pushState({ ...base, goals: { ...base.goals, steps: 333 } }, 'next-account');
  expect(mockSteps).toEqual([111, 333]);
});

it.each(['return', 'throw'] as const)('shows a failed backup when the auth request fails by %s', async (mode) => {
  mockAuthFailure = mode;
  const { result } = await renderHook(useSyncStatus);
  await act(async () => { await pushState(getState(), 'queue-test'); });
  expect(result.current).toMatchObject({ state: 'error', error: 'Offline', lastAt: null });
  expect(mockWritten).toHaveLength(0);
  expect(mockCleanup).toHaveLength(0);
});
