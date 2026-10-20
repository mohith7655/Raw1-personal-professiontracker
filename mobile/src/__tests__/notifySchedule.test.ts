import * as Notifications from 'expo-notifications';
import { armDeadline, armFollowUp, disableAll, resyncAll, syncAsks, syncBreaks } from '../notify';
import { actions, getState, unloadStore } from '../store';

/**
 * What actually ends up on the clock.
 *
 * Every rewrite here is cancel-then-rebuild — read what is queued, cancel
 * ours, schedule the new set — and each step awaits the platform. They are
 * called fire-and-forget from twenty-odd places, so two rebuilds of the same
 * kind overlapped routinely, and interleaved they corrupt each other in both
 * directions: a second run's cancel sweeps up what the first has just created,
 * and where the state changed between them the old set survives beside the
 * new one. The second is the one a reader notices — a question they moved to
 * nine o'clock still going off at eight.
 *
 * A fake scheduler stands in for the platform, with a real await between the
 * read and the cancel so an unserialised pair would interleave exactly as it
 * does on a device.
 */

type Queued = { identifier: string; content: { data: unknown }; trigger: unknown };

let mockQueued: Queued[] = [];
let mockSeq = 0;

/** Yields the microtask queue, the way a platform call does. */
const mockTick = () => new Promise((r) => setTimeout(r, 0));

jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DAILY: 'daily', WEEKLY: 'weekly', DATE: 'date' },
  AndroidImportance: { DEFAULT: 3 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => {}),
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getAllScheduledNotificationsAsync: jest.fn(async () => {
    await mockTick();
    return [...mockQueued];
  }),
  scheduleNotificationAsync: jest.fn(async (request: { content: unknown; trigger: unknown }) => {
    await mockTick();
    const identifier = `n${(mockSeq += 1)}`;
    mockQueued.push({ identifier, ...(request as { content: { data: unknown }; trigger: unknown }) });
    return identifier;
  }),
  cancelScheduledNotificationAsync: jest.fn(async (id: string) => {
    await mockTick();
    mockQueued = mockQueued.filter((q) => q.identifier !== id);
  }),
}));

beforeEach(() => {
  unloadStore();
  mockQueued = [];
  mockSeq = 0;
  jest.clearAllMocks();
});

/** Every hour something is queued to fire at, in clock order. */
const hours = () =>
  mockQueued
    .map((q) => q.trigger as { hour: number; minute: number })
    .map((t) => `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`)
    .sort();

describe('scheduling one question', () => {
  it('queues it at the hour it was given', async () => {
    actions.addAsk('Did you walk today?', '09:00', 'idea');
    await syncAsks(getState());

    expect(hours()).toEqual(['09:00']);
  });

  it('replaces the old hour rather than adding to it', async () => {
    const ask = actions.addAsk('Did you walk today?', '09:00', 'idea');
    await syncAsks(getState());

    actions.setAskTime(ask.id, '17:30');
    await syncAsks(getState());

    expect(hours()).toEqual(['17:30']);
  });

  it('leaves nothing behind for a question a routine took over', async () => {
    // The reported bug, end to end: written on the clock, moved onto a routine
    // afterwards. It used to keep arriving at nine for ever.
    const ask = actions.addAsk('How is the focus going?', '09:00', 'idea');
    const work = actions.addRoutine('Workday')!;
    await syncAsks(getState());
    expect(hours()).toEqual(['09:00']);

    actions.setAskRaising(ask.id, { routineId: work.id });
    await syncAsks(getState());

    expect(hours()).toEqual([]);
  });
});

describe('two rewrites racing', () => {
  it('does not leave the old hour armed beside the new one', async () => {
    const ask = actions.addAsk('Did you walk today?', '09:00', 'idea');

    // Both started before either finishes — which is what every screen does:
    // `void syncAsks(getState())` on each change, with no await between them.
    const first = syncAsks(getState());
    actions.setAskTime(ask.id, '17:30');
    const second = syncAsks(getState());
    await Promise.all([first, second]);

    // Unserialised this came out as ['09:00', '17:30']: the reader moved the
    // question and went on being asked at the old time as well.
    expect(hours()).toEqual(['17:30']);
  });

  it('does not lose a question to another run cancelling it', async () => {
    actions.addAsk('Did you walk today?', '09:00', 'idea');
    actions.addAsk('Did you eat?', '13:00', 'meal');

    await Promise.all([syncAsks(getState()), syncAsks(getState()), syncAsks(getState())]);

    // One set, not three, and not a set with holes in it.
    expect(hours()).toEqual(['09:00', '13:00']);
  });
});

describe('disabling notifications', () => {
  it('does not ask for OS permission just because the app launched', async () => {
    actions.addAsk('Did you walk today?', '09:00', 'idea');
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValueOnce({ granted: false } as never);

    await resyncAll(getState());

    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(hours()).toEqual([]);
  });

  it('keeps a user-created question quiet across a launch resync until re-enabled', async () => {
    actions.addAsk('Did you walk today?', '09:00', 'idea');
    await syncAsks(getState());
    expect(hours()).toEqual(['09:00']);

    await disableAll();
    await resyncAll(getState());
    expect(hours()).toEqual([]);

    actions.setNotificationsEnabled(true);
    await resyncAll(getState());
    expect(hours()).toEqual(['09:00']);
  });
});

it('removes a deadline notification when its entry is gone', async () => {
  const task = actions.addTask('Old promise', undefined, undefined, undefined, undefined, {
    due: Date.now() + 60 * 60 * 1000,
  });
  await armDeadline(task);
  expect(mockQueued.some((item) => (item.content.data as { kind?: string }).kind === 'due')).toBe(true);

  actions.removeEntry('Task', task.id);
  await resyncAll(getState());

  expect(mockQueued.some((item) => (item.content.data as { kind?: string }).kind === 'due')).toBe(false);
});

it('rebuilds a missing early alert without duplicating the due alert', async () => {
  const task = actions.addTask('Prepare the report', undefined, undefined, undefined, undefined, {
    due: Date.now() + 2 * 60 * 60 * 1000,
    early: 30,
  });
  await armDeadline(task);
  mockQueued = mockQueued.filter((item) => (item.content.data as { kind?: string }).kind !== 'early');

  await resyncAll(getState());

  const kinds = mockQueued.map((item) => (item.content.data as { kind?: string }).kind);
  expect(kinds.filter((kind) => kind === 'due')).toHaveLength(1);
  expect(kinds.filter((kind) => kind === 'early')).toHaveLength(1);
});

it('removes a follow-up notification when its person is gone', async () => {
  actions.setReminders({ enabled: true });
  const person = actions.addPerson('Alex', 3);
  await armFollowUp(person);
  expect(mockQueued.some((item) => (item.content.data as { kind?: string }).kind === 'follow-up')).toBe(true);

  actions.removeEntry('Person', person.id);
  await resyncAll(getState());

  expect(mockQueued.some((item) => (item.content.data as { kind?: string }).kind === 'follow-up')).toBe(false);
});

/**
 * A question a block raises fifteen minutes after it, arriving fifteen minutes
 * after it — and not also on the hour the block opens.
 *
 * The block's own nudge speaks for every question on it that has no clock of
 * its own, which is what makes a routine-raised question audible at all. But
 * "no clock of its own" was the only test it applied: a question written to be
 * asked *after* the block was read out at the block's start as well, so the
 * phone asked at nine for something the form had promised at a quarter past
 * five, and then asked again at a quarter past five. The projection was right
 * and the reminder was early.
 */
describe('a question raised some minutes after a block', () => {
  /**
   * The distinct hours something is queued at.
   *
   * A block with no days of its own is scheduled as one weekly notification
   * per weekday, so every hour appears seven times. What is being asked here
   * is *which* hours, not how many days run.
   */
  const distinct = () => [...new Set(hours())].sort();

  const workdayWith = async (blockAfter: number) => {
    const work = actions.addRoutine('Work')!;
    const block = actions.addBreakSlot('09:00', 0, 'Deep work', work.id, 'focus');
    actions.updateBreakSlot(block.id, { endTime: '17:00', hasEndTime: true });
    const ask = actions.addAsk('How was your work today?', '20:00', 'idea', undefined, {
      blockAfter,
      noClock: true,
    })!;
    actions.updateAsk(ask.id, { routineId: work.id });
    actions.setAskOnRoutineBlocks(ask.id, work.id);
    await syncBreaks(getState());
    return { work, block, ask };
  };

  it('is announced once, at the minute it was promised for', async () => {
    await workdayWith(15);

    // After the block, because the block is a stretch and that is what "after"
    // means about one — see `blockLagMinutes`. And only then: the 09:00 that
    // used to sit beside it is the whole complaint.
    expect(distinct()).toEqual(['17:15']);
  });

  it('still opens the block for a question due with it', async () => {
    await workdayWith(0);

    // No lag is "ask when the block comes round", and the block's own nudge is
    // what carries it. Nothing about that changes.
    expect(distinct()).toEqual(['09:00']);
  });

  it('keeps the block quiet when everything on it is late', async () => {
    const { work } = await workdayWith(15);
    const second = actions.addAsk('Anything left open?', '20:00', 'task', undefined, {
      blockAfter: 30,
      noClock: true,
    })!;
    actions.updateAsk(second.id, { routineId: work.id });
    actions.setAskOnRoutineBlocks(second.id, work.id);
    await syncBreaks(getState());

    // A block with nothing due at its own moment has nothing to say then —
    // the same rule it already followed for questions carrying their own hour.
    expect(distinct()).toEqual(['17:15', '17:30']);
  });

  it('is announced when the block was made after the question joined the routine', async () => {
    // The question on "Work" first, the block second: nothing writes the
    // question onto a block made later, and the scheduler used to read the
    // block's own list alone — so "5 min after each #work" queued nothing.
    const work = actions.addRoutine('Work')!;
    const ask = actions.addAsk('How was your day?', '20:00', 'idea', undefined, {
      blockAfter: 5,
      noClock: true,
    })!;
    actions.updateAsk(ask.id, { routineId: work.id });
    const block = actions.addBreakSlot('09:00', 0, 'Work', work.id, 'focus');
    actions.updateBreakSlot(block.id, { endTime: '16:30', hasEndTime: true });
    await syncBreaks(getState());

    expect(distinct()).toEqual(['16:35']);
  });
});

describe('a question raised some minutes BEFORE a block', () => {
  const distinctB = () => [...new Set(hours())].sort();

  it('is announced ahead of the block, from its start', async () => {
    const work = actions.addRoutine('Work')!;
    const block = actions.addBreakSlot('07:30', 0, 'RA1', work.id, 'focus');
    actions.updateBreakSlot(block.id, { endTime: '16:30', hasEndTime: true });
    const ask = actions.addAsk('Ready for the day?', '20:00', 'idea', undefined, {
      blockAfter: -10,
      noClock: true,
    })!;
    actions.updateAsk(ask.id, { routineId: work.id });
    actions.setAskOnRoutineBlocks(ask.id, work.id);
    await syncBreaks(getState());

    // Before counts from the start, which is the edge being anticipated.
    expect(distinctB()).toEqual(['07:20']);
  });
});
