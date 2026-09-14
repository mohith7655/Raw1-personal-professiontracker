import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

// The scheduler is the only thing a crossing reaches for, and the only thing
// worth watching: the real one wants a device.
jest.mock('expo-notifications', () => ({
  scheduleNotificationAsync: jest.fn(async () => 'note-id'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
}));
import {
  answerWorkout,
  onArrival,
  pendingReviews,
  pendingWorkoutAsk,
  planOf,
  resyncStays,
  savePlan,
  settleVisits,
} from '../arrive';
import {
  DEFAULT_BREAKS,
  DEFAULT_DIAL,
  DEFAULT_GOALS,
  DEFAULT_REMINDERS,
  DEFAULT_SLEEP_SYNC,
  type Place,
  type PlaceCrossing,
  type State,
  type Trigger,
} from '../../types';

/**
 * What a crossed fence actually does.
 *
 * The background task cannot read the journal — it may be started with no UI
 * ever having run — so it works off a flat plan written when the fences were
 * armed. These are about that plan and what it fires: a trigger set to arrive
 * must not go off when you leave, and one set to leave must not go off when
 * you get there.
 */

const GYM: Place = {
  id: 'p1',
  name: 'Gym',
  address: '12 High Street',
  latitude: 51.5,
  longitude: -0.1,
  radius: 150,
  kind: 'gym',
};

const EMPTY: State = {
  nights: [],
  metrics: {},
  emotions: {},
  feels: {},
  meals: [],
  people: [],
  ideas: [],
  tasks: [],
  meetings: [],
  projects: [],
  reminders: DEFAULT_REMINDERS,
  goals: DEFAULT_GOALS,
  hydration: {},
  breaks: DEFAULT_BREAKS,
  asks: [],
  templates: [],
  dial: DEFAULT_DIAL,
  places: [GYM],
  triggers: [],
  routines: [],
  tags: [],
  visits: [],
  trips: [],
  sleepSync: DEFAULT_SLEEP_SYNC,
  autoCheckIn: true,
  answered: {},
  skipped: {},
};

const fence = (id: string, on: PlaceCrossing, over: Partial<Trigger> = {}): Trigger => ({
  id,
  label:
    on === 'arrive' ? 'At the Gym' : on === 'leave' ? 'Leaving the Gym' : 'After my time at the Gym',
  when: { kind: 'place', placeId: GYM.id, on, after: 0 },
  askIds: ['a1'],
  enabled: true,
  ...over,
});

const withTriggers = (triggers: Trigger[]): State => ({ ...EMPTY, triggers });

const scheduled = Notifications.scheduleNotificationAsync as jest.Mock;
const cancelled = Notifications.cancelScheduledNotificationAsync as jest.Mock;

/** The same gym, with a stay on it — see `Place.stayMinutes`. */
const timedGym = (stayMinutes: number): State => ({
  ...EMPTY,
  places: [{ ...GYM, stayMinutes }],
});

/** Only the stay notification, so a trigger firing alongside it is not counted. */
const stayCalls = () =>
  scheduled.mock.calls.filter((call) => call[0].content.data?.kind === 'stay');

/**
 * Only the triggers.
 *
 * The fixture gym is a gym, and a gym now asks its own question at the door —
 * see `WORKOUT_CATEGORY`. So "how many notifications went out" stopped being
 * the same question as "did the trigger fire", which is what these are about.
 */
const triggerCalls = () =>
  scheduled.mock.calls.filter((call) => call[0].content.data?.kind === 'trigger');

/** And only that question, for the tests that are about it. */
const workoutCalls = () =>
  scheduled.mock.calls.filter((call) => call[0].content.data?.kind === 'workout-ask');

const crossings = async () =>
  JSON.parse((await AsyncStorage.getItem('personal-tracker:crossings')) ?? '[]') as {
    placeId: string;
    on: string;
    at: string;
  }[];

beforeEach(async () => {
  await AsyncStorage.clear();
  scheduled.mockClear();
  cancelled.mockClear();
});

describe('the plan a crossed fence is answered from', () => {
  it('carries both crossings, so either one can be watched for', () => {
    const plan = planOf(withTriggers([fence('t1', 'arrive'), fence('t2', 'leave')]));

    expect(plan[GYM.id].placeName).toBe('Gym');
    expect(plan[GYM.id].triggers.map((t) => t.on).sort()).toEqual(['arrive', 'leave']);
  });

  it('leaves out a trigger that is switched off', () => {
    const plan = planOf(withTriggers([fence('t1', 'arrive', { enabled: false })]));
    // The gym is still in the plan — it is a gym, and that alone earns it an
    // entry now — but nothing is watching it.
    expect(plan[GYM.id].triggers).toEqual([]);
  });

  it('carries a gym on its kind alone, so the workout question has a fence', () => {
    const plan = planOf({ ...EMPTY, triggers: [] });

    // Nobody set anything up here: no trigger, no stay. The one prompt in the
    // app that builds itself cannot depend on their having built one.
    expect(plan[GYM.id]).toMatchObject({ placeName: 'Gym', kind: 'gym', triggers: [] });
  });

  it('leaves an ordinary place out until something watches it', () => {
    const cafe: Place = { ...GYM, id: 'p2', name: 'Cafe', kind: 'food' };
    const plan = planOf({ ...EMPTY, places: [cafe], triggers: [] });

    expect(plan[cafe.id]).toBeUndefined();
  });
});

describe('crossing a fence', () => {
  it('asks on the way in when the trigger says arrive, and not on the way out', async () => {
    await savePlan(withTriggers([fence('t1', 'arrive')]));

    await onArrival(GYM.id, 'arrive');
    expect(triggerCalls()).toHaveLength(1);
    expect(triggerCalls()[0][0].content.body).toMatch(/You're at Gym/);
    expect(triggerCalls()[0][0].content.data).toMatchObject({
      kind: 'trigger',
      triggerId: 't1',
      via: 'place',
    });

    scheduled.mockClear();
    await onArrival(GYM.id, 'leave');
    expect(triggerCalls()).toHaveLength(0);
  });

  it('asks on the way out when the trigger says leave, and not on the way in', async () => {
    await savePlan(withTriggers([fence('t1', 'leave')]));

    await onArrival(GYM.id, 'leave');
    expect(triggerCalls()).toHaveLength(1);
    expect(triggerCalls()[0][0].content.body).toMatch(/You've left Gym/);

    scheduled.mockClear();
    await onArrival(GYM.id, 'arrive');
    expect(triggerCalls()).toHaveLength(0);
  });

  it('answers each crossing with the trigger that asked for it', async () => {
    await savePlan(withTriggers([fence('t1', 'arrive'), fence('t2', 'leave')]));
    // A real stay between the two, because a departure inside the settle is a
    // drive-by and reports nothing at all — see the describe below.
    jest.useFakeTimers().setSystemTime(new Date('2026-09-02T10:00:00Z'));

    await onArrival(GYM.id, 'arrive');
    expect(triggerCalls().map((c) => c[0].content.data.triggerId)).toEqual(['t1']);

    jest.setSystemTime(new Date('2026-09-02T10:40:00Z'));
    scheduled.mockClear();
    await onArrival(GYM.id, 'leave');
    expect(triggerCalls().map((c) => c[0].content.data.triggerId)).toEqual(['t2']);
    jest.useRealTimers();
  });

  it('logs the crossing whether or not anything was waiting on it', async () => {
    await savePlan(withTriggers([fence('t1', 'arrive')]));

    await onArrival(GYM.id, 'leave');

    // Nothing asked, but where you were is still where you were.
    const raw = await AsyncStorage.getItem('personal-tracker:crossings');
    expect(JSON.parse(raw ?? '[]')).toMatchObject([{ placeId: GYM.id, on: 'leave' }]);
  });

  it('holds the question back by the delay the trigger asked for', async () => {
    await savePlan(withTriggers([fence('t1', 'arrive', { when: { kind: 'place', placeId: GYM.id, on: 'arrive', after: 20 } })]));

    await onArrival(GYM.id, 'arrive');
    expect(triggerCalls()[0][0].trigger).toMatchObject({ seconds: 20 * 60, repeats: false });
  });

  it('says nothing about a place no fence was planned for', async () => {
    await savePlan(withTriggers([fence('t1', 'arrive')]));

    await onArrival('somewhere-else', 'arrive');
    expect(scheduled).not.toHaveBeenCalled();
  });

  it('suppresses duplicate leave exit events until arriving again', async () => {
    await savePlan(withTriggers([fence('t1', 'leave')]));

    // First leave event fires
    await onArrival(GYM.id, 'leave');
    expect(triggerCalls()).toHaveLength(1);

    // Repeated leave event while staying outside is suppressed
    scheduled.mockClear();
    await onArrival(GYM.id, 'leave');
    expect(triggerCalls()).toHaveLength(0);

    // Arriving at place resets presence
    jest.useFakeTimers().setSystemTime(new Date('2026-09-02T10:00:00Z'));
    await onArrival(GYM.id, 'arrive');

    // Leaving again now fires — after long enough that the arrival counted.
    // A crossing shorter than the settle is dropped whole, which is its own
    // test below.
    jest.setSystemTime(new Date('2026-09-02T10:40:00Z'));
    scheduled.mockClear();
    await onArrival(GYM.id, 'leave');
    expect(triggerCalls()).toHaveLength(1);
    jest.useRealTimers();
  });

  it('includes time spent at place when leaving after an arrival', async () => {
    await savePlan(withTriggers([fence('t1', 'leave')]));

    // Mock time progression
    const startTime = new Date('2026-09-02T10:00:00Z');
    const leaveTime = new Date('2026-09-02T10:45:00Z');

    jest.useFakeTimers().setSystemTime(startTime);
    await onArrival(GYM.id, 'arrive');

    jest.setSystemTime(leaveTime);
    scheduled.mockClear();
    await onArrival(GYM.id, 'leave');

    expect(triggerCalls()).toHaveLength(1);
    expect(triggerCalls()[0][0].content.body).toContain("You've left Gym (stayed 45 mins)");

    jest.useRealTimers();
  });
});

/**
 * A doorway is not a visit.
 *
 * A geofence fires when the phone drifts inside a 150-metre circle: walking
 * past the building, parking outside it, a fix that jumped a street. Every one
 * of those used to land in the travel log, so a day at the gym read as six
 * entries of two and three minutes. These are about the arrival being held
 * back until it has lasted — see `SETTLE_MINUTES`.
 */
describe('holding an arrival back until it has lasted', () => {
  const at = (iso: string) => jest.setSystemTime(new Date(iso));

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('writes nothing at the door', async () => {
    await savePlan(withTriggers([fence('t1', 'arrive')]));
    at('2026-09-02T10:00:00Z');

    await onArrival(GYM.id, 'arrive');

    // The trigger still fires — its delay is the user's own answer to "how
    // long before you ask". It is the *log* that waits.
    expect(triggerCalls()).toHaveLength(1);
    expect(await crossings()).toEqual([]);
  });

  it('drops a two-minute drive-by whole', async () => {
    await savePlan(withTriggers([fence('t1', 'leave')]));
    at('2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'arrive');

    at('2026-09-02T10:02:00Z');
    scheduled.mockClear();
    await onArrival(GYM.id, 'leave');

    // No arrival, no departure, and no question about leaving somewhere you
    // were never really at.
    expect(await crossings()).toEqual([]);
    expect(triggerCalls()).toHaveLength(0);
  });

  it('writes both ends once the stay has lasted', async () => {
    await savePlan(withTriggers([fence('t1', 'leave')]));
    at('2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'arrive');

    at('2026-09-02T10:40:00Z');
    await onArrival(GYM.id, 'leave');

    const logged = await crossings();
    expect(logged.map((c) => c.on)).toEqual(['arrive', 'leave']);
    // Stamped with when it happened, not with when it was written down.
    expect(logged[0].at).toBe('2026-09-02T10:00:00.000Z');
  });

  it('opens the visit while you are still there, once it has settled', async () => {
    await savePlan(EMPTY);
    at('2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'arrive');

    at('2026-09-02T10:03:00Z');
    expect(await settleVisits()).toBe(false);
    expect(await crossings()).toEqual([]);

    at('2026-09-02T10:09:00Z');
    expect(await settleVisits()).toBe(true);
    expect((await crossings()).map((c) => c.on)).toEqual(['arrive']);
  });

  it('does not write the same arrival twice', async () => {
    await savePlan(EMPTY);
    at('2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'arrive');

    at('2026-09-02T10:20:00Z');
    await settleVisits();
    await settleVisits();
    at('2026-09-02T11:00:00Z');
    await onArrival(GYM.id, 'leave');

    expect((await crossings()).map((c) => c.on)).toEqual(['arrive', 'leave']);
  });
});

/**
 * The gym's own question.
 *
 * A fence can say you were in the building for fifty minutes. It cannot say
 * whether that was training, a shower, or waiting for somebody in the lobby —
 * and that difference is the whole of what the entry is worth.
 */
describe('asking whether you are training', () => {
  const at = (iso: string) => jest.setSystemTime(new Date(iso));

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('waits out the settle rather than asking at the door', async () => {
    await savePlan(EMPTY);
    at('2026-09-02T10:00:00Z');

    await onArrival(GYM.id, 'arrive');

    expect(workoutCalls()).toHaveLength(1);
    // Armed with the wait built into it, because nothing in this process is
    // guaranteed to be alive in seven minutes.
    expect(workoutCalls()[0][0].trigger).toMatchObject({ seconds: 7 * 60 });
    expect(workoutCalls()[0][0].content.title).toBe('Working out at Gym?');
  });

  it('takes the question back when you leave before it fires', async () => {
    await savePlan(EMPTY);
    at('2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'arrive');

    at('2026-09-02T10:02:00Z');
    await onArrival(GYM.id, 'leave');

    expect(cancelled).toHaveBeenCalledWith('note-id');
  });

  it('says nothing at a place that is not a gym', async () => {
    const cafe: Place = { ...GYM, id: 'p2', name: 'Cafe', kind: 'food', stayMinutes: 30 };
    await savePlan({ ...EMPTY, places: [cafe] });
    at('2026-09-02T10:00:00Z');

    await onArrival(cafe.id, 'arrive');

    expect(workoutCalls()).toHaveLength(0);
  });

  it('asks a second time half an hour in, when the first went unanswered', async () => {
    await savePlan(EMPTY);
    at('2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'arrive');
    scheduled.mockClear();

    // Not at ten minutes: the first ask is still the freshest thing the user
    // has been shown.
    at('2026-09-02T10:10:00Z');
    await settleVisits();
    expect(workoutCalls()).toHaveLength(0);

    at('2026-09-02T10:31:00Z');
    await settleVisits();
    expect(workoutCalls()).toHaveLength(1);

    // And never a third — see `MAX_ASKS`.
    scheduled.mockClear();
    at('2026-09-02T11:30:00Z');
    await settleVisits();
    expect(workoutCalls()).toHaveLength(0);
  });

  it('stops asking once it has been told no', async () => {
    await savePlan(EMPTY);
    at('2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'arrive');

    at('2026-09-02T10:10:00Z');
    await answerWorkout(GYM.id, false);

    scheduled.mockClear();
    at('2026-09-02T10:45:00Z');
    await settleVisits();
    expect(workoutCalls()).toHaveLength(0);
  });

  it('opens the visit the moment yes is said, settle or no settle', async () => {
    await savePlan(EMPTY);
    at('2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'arrive');

    at('2026-09-02T10:02:00Z');
    await answerWorkout(GYM.id, true);

    // Somewhere you have just said you are training is worth recording,
    // whether or not it has run its seven minutes.
    expect((await crossings()).map((c) => c.on)).toEqual(['arrive']);
  });

  it('asks how it went on the way out, counting from the yes', async () => {
    await savePlan(EMPTY);
    at('2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'arrive');
    at('2026-09-02T10:10:00Z');
    await answerWorkout(GYM.id, true);

    at('2026-09-02T11:00:00Z');
    await onArrival(GYM.id, 'leave');

    const waiting = await pendingReviews();
    // Fifty minutes, not sixty: the fence is the car park and the yes is the
    // floor.
    expect(waiting).toMatchObject([{ placeId: GYM.id, placeName: 'Gym', minutes: 50 }]);
    expect(
      scheduled.mock.calls.filter((c) => c[0].content.data?.kind === 'workout-review'),
    ).toHaveLength(1);
  });

  it('asks nothing about a workout that never really happened', async () => {
    await savePlan(EMPTY);
    at('2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'arrive');
    at('2026-09-02T10:01:00Z');
    await answerWorkout(GYM.id, true);

    at('2026-09-02T10:06:00Z');
    await onArrival(GYM.id, 'leave');

    expect(await pendingReviews()).toEqual([]);
  });

  it('asks nothing when the answer was no', async () => {
    await savePlan(EMPTY);
    at('2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'arrive');
    at('2026-09-02T10:10:00Z');
    await answerWorkout(GYM.id, false);

    at('2026-09-02T11:00:00Z');
    await onArrival(GYM.id, 'leave');

    expect(await pendingReviews()).toEqual([]);
    // The stop itself is still a stop, and still logged as one.
    expect((await crossings()).map((c) => c.on)).toEqual(['arrive', 'leave']);
  });

  it('offers the same question to the app, once the visit has settled', async () => {
    await savePlan(EMPTY);
    at('2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'arrive');

    at('2026-09-02T10:03:00Z');
    expect(await pendingWorkoutAsk()).toBeNull();

    at('2026-09-02T10:20:00Z');
    expect(await pendingWorkoutAsk()).toMatchObject({
      placeId: GYM.id,
      placeName: 'Gym',
      minutes: 20,
    });

    await answerWorkout(GYM.id, true);
    expect(await pendingWorkoutAsk()).toBeNull();
  });
});

/**
 * The stay timer: how long you meant to be somewhere.
 *
 * Its own thing rather than a trigger with a delay on it, and these are about
 * the difference. A trigger's delay counts from a crossing and fires whatever
 * you do next; a stay counts from arriving and is called off the moment you
 * leave, because the point of it was the staying.
 */
describe('the time you meant to spend somewhere', () => {
  it('reaches the task even when no question is watching the place', () => {
    const plan = planOf(timedGym(45));

    expect(plan[GYM.id].stay).toBe(45);
    expect(plan[GYM.id].triggers).toEqual([]);
  });

  it('is left out of the plan for a place with no stay on it', () => {
    expect(planOf(withTriggers([fence('t1', 'arrive')]))[GYM.id].stay).toBeUndefined();
  });

  it('is pulled into range, so a two-minute stay is not armed as one', () => {
    expect(planOf(timedGym(2))[GYM.id].stay).toBe(5);
    expect(planOf(timedGym(99999))[GYM.id].stay).toBe(1440);
  });

  it('starts on arrival, timed to the minutes asked for', async () => {
    await savePlan(timedGym(45));

    await onArrival(GYM.id, 'arrive');

    expect(stayCalls()).toHaveLength(1);
    expect(stayCalls()[0][0].content.data).toMatchObject({ kind: 'stay', placeId: GYM.id });
    expect(stayCalls()[0][0].trigger).toMatchObject({ seconds: 45 * 60, repeats: false });
    expect(stayCalls()[0][0].content.title).toContain('Gym');
  });

  it('is called off by leaving before it runs out', async () => {
    await savePlan(timedGym(45));

    await onArrival(GYM.id, 'arrive');
    await onArrival(GYM.id, 'leave');

    // The id the scheduler handed back on the way in, handed back to it.
    expect(cancelled).toHaveBeenCalledWith('note-id');
  });

  it('does not leave two timers running when one arrival is reported twice', async () => {
    await savePlan(timedGym(45));

    await onArrival(GYM.id, 'arrive');
    await onArrival(GYM.id, 'arrive');

    // Two armed, but the first was taken back before the second went up — and
    // with it the gym's question, which the same repeated arrival restarts.
    expect(stayCalls()).toHaveLength(2);
    expect(cancelled).toHaveBeenCalledTimes(2);
  });

  it('arms nothing on a place that is not timed', async () => {
    await savePlan(withTriggers([fence('t1', 'arrive')]));

    await onArrival(GYM.id, 'arrive');

    expect(stayCalls()).toHaveLength(0);
  });

  it('names the stay beside the time actually spent, on the way out', async () => {
    await savePlan({ ...timedGym(60), triggers: [fence('t1', 'leave')] });

    jest.useFakeTimers().setSystemTime(new Date('2026-09-02T10:00:00Z'));
    await onArrival(GYM.id, 'arrive');

    jest.setSystemTime(new Date('2026-09-02T10:45:00Z'));
    scheduled.mockClear();
    await onArrival(GYM.id, 'leave');

    expect(scheduled.mock.calls[0][0].content.body).toContain('(stayed 45 mins of 1 hr)');

    jest.useRealTimers();
  });
});

/**
 * Changing your mind while you are already there.
 *
 * The gap this closes: a fence only speaks when it is crossed, so a stay
 * chosen while standing in the place would otherwise sit unarmed until the
 * next visit — and that is the moment people are most likely to choose one.
 */
describe('a stay set while you are already at the place', () => {
  /**
   * Gets you to the gym at a given time, with or without a stay already on it.
   *
   * The trigger is what makes the untimed runs realistic rather than vacuous:
   * something has to be watching the place for the arrival to be recorded at
   * all, and a place with neither a question nor a stay has no fence and so no
   * presence to correct later.
   */
  const arriveAt = async (stay: number | undefined, at: string) => {
    jest.useFakeTimers().setSystemTime(new Date(at));
    const watched = withTriggers([fence('t1', 'arrive')]);
    await savePlan(
      stay === undefined ? watched : { ...watched, places: [{ ...GYM, stayMinutes: stay }] },
    );
    await onArrival(GYM.id, 'arrive');
    scheduled.mockClear();
    cancelled.mockClear();
  };

  afterEach(() => jest.useRealTimers());

  it('starts counting from when you got there, not from when you set it', async () => {
    await arriveAt(undefined, '2026-09-02T10:00:00Z');

    // Twenty minutes in, an hour is chosen: forty of it are left.
    jest.setSystemTime(new Date('2026-09-02T10:20:00Z'));
    await savePlan(timedGym(60));
    await resyncStays();

    expect(stayCalls()).toHaveLength(1);
    expect(stayCalls()[0][0].trigger).toMatchObject({ seconds: 40 * 60 });
    // Announced as the stay it is, not as the remainder it was armed for.
    expect(stayCalls()[0][0].content.body).toContain('1 hr');
  });

  it('replaces a timer that is already running rather than adding to it', async () => {
    await arriveAt(30, '2026-09-02T10:00:00Z');

    jest.setSystemTime(new Date('2026-09-02T10:10:00Z'));
    await savePlan(timedGym(90));
    await resyncStays();

    expect(cancelled).toHaveBeenCalledWith('note-id');
    expect(stayCalls()).toHaveLength(1);
    expect(stayCalls()[0][0].trigger).toMatchObject({ seconds: 80 * 60 });
  });

  it('leaves a timer alone when the stay has not changed', async () => {
    await arriveAt(30, '2026-09-02T10:00:00Z');

    await savePlan(timedGym(30));
    await resyncStays();

    expect(stayCalls()).toHaveLength(0);
    expect(cancelled).not.toHaveBeenCalled();
  });

  it('takes the timer back when the stay is turned off', async () => {
    await arriveAt(30, '2026-09-02T10:00:00Z');

    await savePlan(EMPTY);
    await resyncStays();

    expect(cancelled).toHaveBeenCalledWith('note-id');
    expect(stayCalls()).toHaveLength(0);
  });

  it('arms nothing for a stay that has already been spent', async () => {
    await arriveAt(undefined, '2026-09-02T10:00:00Z');

    // Two hours in, someone asks for an hour. There is no moment left to name.
    jest.setSystemTime(new Date('2026-09-02T12:00:00Z'));
    await savePlan(timedGym(60));
    await resyncStays();

    expect(stayCalls()).toHaveLength(0);
  });

  it('says nothing about a place you have already left', async () => {
    await arriveAt(30, '2026-09-02T10:00:00Z');
    await onArrival(GYM.id, 'leave');
    scheduled.mockClear();
    cancelled.mockClear();

    await savePlan(timedGym(90));
    await resyncStays();

    expect(stayCalls()).toHaveLength(0);
  });
});


/**
 * A question that waits out the time you meant to spend somewhere.
 *
 * Neither edge of the fence says it. Arriving is the visit starting and
 * leaving is it being over — "after my hour at the gym" is the moment in
 * between, and it is the one people actually describe. It runs off the place's
 * own timer rather than a length of its own, so three questions hanging off
 * the same hour cannot disagree about how long the hour is.
 */
describe('a question raised after the time spent', () => {
  /** The gym, timed, with a stay trigger on it. */
  const timedWithStay = (stayMinutes: number, over: Partial<Trigger> = {}): State => ({
    ...timedGym(stayMinutes),
    triggers: [fence('t1', 'stay', over)],
  });

  /** Everything scheduled that is a trigger rather than the stay's own note. */
  const triggerCalls = () =>
    scheduled.mock.calls.filter((call) => call[0].content.data?.kind === 'trigger');

  it('is armed at the door, for the far end of the stay', async () => {
    await savePlan(timedWithStay(45));

    await onArrival(GYM.id, 'arrive');

    const [call] = triggerCalls();
    expect(call[0].content.data).toMatchObject({ triggerId: 't1', via: 'place' });
    expect(call[0].content.body).toMatch(/45 mins at Gym/);
    // Armed on the way in and waited out by the OS: this process is not
    // guaranteed to be alive in three quarters of an hour.
    expect(call[0].trigger.seconds).toBe(45 * 60);
  });

  it('adds its own lag on top of the stay', async () => {
    await savePlan(timedWithStay(60, { when: { kind: 'place', placeId: GYM.id, on: 'stay', after: 10 } }));

    await onArrival(GYM.id, 'arrive');

    // "Ten minutes after my hour there" is one wait of seventy, not two.
    expect(triggerCalls()[0][0].trigger.seconds).toBe(70 * 60);
  });

  it('does not fire at either edge of the fence', async () => {
    await savePlan(timedWithStay(45));

    await onArrival(GYM.id, 'arrive');
    // The one call is the wait, not an arrival: nothing was raised at the door.
    expect(triggerCalls()).toHaveLength(1);
    expect(triggerCalls()[0][0].trigger.seconds).toBe(45 * 60);

    scheduled.mockClear();
    await onArrival(GYM.id, 'leave');
    expect(triggerCalls()).toHaveLength(0);
  });

  it('is taken back when the stay is cut short', async () => {
    await savePlan(timedWithStay(45));

    await onArrival(GYM.id, 'arrive');
    cancelled.mockClear();
    await onArrival(GYM.id, 'leave');

    // The question was about an hour there, and the hour did not happen.
    expect(cancelled).toHaveBeenCalled();
  });

  it('waits for nothing on a place with no timer', async () => {
    await savePlan({ ...EMPTY, triggers: [fence('t1', 'stay')] });

    await onArrival(GYM.id, 'arrive');

    // Nothing to wait out. Better silent than fired at the door under a label
    // that says it is about the time spent — the trigger form says so up front.
    expect(triggerCalls()).toHaveLength(0);
  });

  it('moves with a stay changed while you are standing there', async () => {
    await savePlan(timedWithStay(45));
    await onArrival(GYM.id, 'arrive');

    scheduled.mockClear();
    cancelled.mockClear();
    await savePlan(timedWithStay(90));
    await resyncStays();

    expect(cancelled).toHaveBeenCalled();
    // What is left of the new stay, not the whole of it: the clock still runs
    // from when you arrived.
    const [call] = triggerCalls();
    expect(call[0].trigger.seconds).toBeGreaterThan(89 * 60);
    expect(call[0].trigger.seconds).toBeLessThanOrEqual(90 * 60);
  });

  it('leaves a day it does not run on alone', async () => {
    const notToday = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== new Date().getDay());
    await savePlan(timedWithStay(45, { days: notToday }));

    await onArrival(GYM.id, 'arrive');

    expect(triggerCalls()).toHaveLength(0);
    // The stay's own note is not a question and still goes off.
    expect(stayCalls()).toHaveLength(1);
  });
});
