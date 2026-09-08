import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

// The scheduler is the only thing a crossing reaches for, and the only thing
// worth watching: the real one wants a device.
jest.mock('expo-notifications', () => ({
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
}));
import { onArrival, planOf, savePlan } from '../arrive';
import {
  DEFAULT_BREAKS,
  DEFAULT_DIAL,
  DEFAULT_GOALS,
  DEFAULT_REMINDERS,
  DEFAULT_SLEEP_SYNC,
  type Place,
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

const fence = (id: string, on: 'arrive' | 'leave', over: Partial<Trigger> = {}): Trigger => ({
  id,
  label: on === 'arrive' ? 'At the Gym' : 'Leaving the Gym',
  when: { kind: 'place', placeId: GYM.id, on, after: 0 },
  askIds: ['a1'],
  enabled: true,
  ...over,
});

const withTriggers = (triggers: Trigger[]): State => ({ ...EMPTY, triggers });

const scheduled = Notifications.scheduleNotificationAsync as jest.Mock;

beforeEach(async () => {
  await AsyncStorage.clear();
  scheduled.mockClear();
});

describe('the plan a crossed fence is answered from', () => {
  it('carries both crossings, so either one can be watched for', () => {
    const plan = planOf(withTriggers([fence('t1', 'arrive'), fence('t2', 'leave')]));

    expect(plan[GYM.id].placeName).toBe('Gym');
    expect(plan[GYM.id].triggers.map((t) => t.on).sort()).toEqual(['arrive', 'leave']);
  });

  it('leaves out a trigger that is switched off', () => {
    const plan = planOf(withTriggers([fence('t1', 'arrive', { enabled: false })]));
    expect(plan[GYM.id]).toBeUndefined();
  });
});

describe('crossing a fence', () => {
  it('asks on the way in when the trigger says arrive, and not on the way out', async () => {
    await savePlan(withTriggers([fence('t1', 'arrive')]));

    await onArrival(GYM.id, 'arrive');
    expect(scheduled).toHaveBeenCalledTimes(1);
    expect(scheduled.mock.calls[0][0].content.body).toMatch(/You're at Gym/);
    expect(scheduled.mock.calls[0][0].content.data).toMatchObject({
      kind: 'trigger',
      triggerId: 't1',
      via: 'place',
    });

    scheduled.mockClear();
    await onArrival(GYM.id, 'leave');
    expect(scheduled).not.toHaveBeenCalled();
  });

  it('asks on the way out when the trigger says leave, and not on the way in', async () => {
    await savePlan(withTriggers([fence('t1', 'leave')]));

    await onArrival(GYM.id, 'leave');
    expect(scheduled).toHaveBeenCalledTimes(1);
    expect(scheduled.mock.calls[0][0].content.body).toMatch(/You've left Gym/);

    scheduled.mockClear();
    await onArrival(GYM.id, 'arrive');
    expect(scheduled).not.toHaveBeenCalled();
  });

  it('answers each crossing with the trigger that asked for it', async () => {
    await savePlan(withTriggers([fence('t1', 'arrive'), fence('t2', 'leave')]));

    await onArrival(GYM.id, 'arrive');
    expect(scheduled.mock.calls.map((c) => c[0].content.data.triggerId)).toEqual(['t1']);

    scheduled.mockClear();
    await onArrival(GYM.id, 'leave');
    expect(scheduled.mock.calls.map((c) => c[0].content.data.triggerId)).toEqual(['t2']);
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
    expect(scheduled.mock.calls[0][0].trigger).toMatchObject({ seconds: 20 * 60, repeats: false });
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
    expect(scheduled).toHaveBeenCalledTimes(1);

    // Repeated leave event while staying outside is suppressed
    scheduled.mockClear();
    await onArrival(GYM.id, 'leave');
    expect(scheduled).not.toHaveBeenCalled();

    // Arriving at place resets presence
    await onArrival(GYM.id, 'arrive');

    // Leaving again now fires
    scheduled.mockClear();
    await onArrival(GYM.id, 'leave');
    expect(scheduled).toHaveBeenCalledTimes(1);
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

    expect(scheduled).toHaveBeenCalledTimes(1);
    expect(scheduled.mock.calls[0][0].content.body).toContain("You've left Gym (stayed 45 mins)");

    jest.useRealTimers();
  });
});
