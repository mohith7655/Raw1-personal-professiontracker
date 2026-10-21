import AsyncStorage from '@react-native-async-storage/async-storage';
import { actions, applyPulled, getState, hydrate, unloadStore } from '../store';
import { journalOf } from '../lib/cloudShape';
import { recordLocation, recordedLocations } from '../places/locationHistory';

beforeEach(async () => { unloadStore(); await AsyncStorage.clear(); });

it('persists editable daily goals and removes goals for deleted places', async () => {
  await hydrate('location-goals-test');
  const place = actions.addPlace('My gym', '', 12, 77, 150, 'gym');
  actions.saveLocationGoal({ target: `place:${place.id}`, direction: 'at-least', minutes: 30 });
  const goal = getState().locationGoals![0];
  actions.saveLocationGoal({ target: 'home', direction: 'at-most', minutes: 720 }, goal.id);
  actions.saveLocationGoal({ target: 'outside', direction: 'at-least', minutes: 60 });
  actions.saveLocationGoal({ target: 'outside', direction: 'at-least', minutes: 90 });
  actions.saveLocationGoal({ target: 'gym', direction: 'at-least', minutes: NaN });
  actions.saveLocationGoal({ target: 'gym', direction: 'at-least', minutes: 1441 });
  expect(getState().locationGoals).toHaveLength(2);
  unloadStore(); await hydrate('location-goals-test');
  expect(getState().locationGoals).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: goal.id, target: 'home', minutes: 720 }),
    expect.objectContaining({ target: 'outside', minutes: 90 }),
  ]));
  actions.removeLocationGoal(goal.id);
  actions.saveLocationGoal({ target: `place:${place.id}`, direction: 'at-least', minutes: 30 });
  actions.removePlace(place.id);
  expect(getState().locationGoals?.map((g) => g.target)).toEqual(['outside']);
});

it('keeps device history and opt-in local while goals are backed up', () => {
  const point = { latitude: 12, longitude: 77, at: Date.now() };
  actions.setTrackLocation(true);
  actions.recordLocationHistory([point]);
  actions.saveLocationGoal({ target: 'gym', direction: 'at-least', minutes: 30 });
  const backup = journalOf(getState());
  expect(backup.locationGoals).toHaveLength(1);
  expect(backup).not.toHaveProperty('locationHistory');
  expect(backup).not.toHaveProperty('trackLocation');
  applyPulled({ locationHistory: [], trackLocation: false });
  expect(getState().trackLocation).toBe(true);
  expect(getState().locationHistory).toEqual([point]);
});

it('serializes background fixes, isolates accounts and recovers from invalid storage', async () => {
  const at = Date.now();
  await AsyncStorage.setItem('personal-tracker:location-history:first:days', '{}');
  await Promise.all([recordLocation('first', { latitude: 12, longitude: 77, at: at - 60_000 }),
    recordLocation('first', { latitude: 13, longitude: 77, at }),
    recordLocation('second', { latitude: 14, longitude: 77, at })]);
  expect(await recordedLocations('first')).toHaveLength(2);
  expect((await recordedLocations('second'))[0].latitude).toBe(14);
  expect(await recordedLocations('third')).toEqual([]);
});

it('loads background history on restart without duplicating it in the journal row', async () => {
  const at = Date.now();
  const point = { latitude: 12, longitude: 77, at };
  await recordLocation('local-location-test', point);
  await hydrate('local-location-test');
  expect(getState().locationHistory).toEqual([point]);
  actions.saveLocationGoal({ target: 'home', direction: 'at-most', minutes: 720 });
  unloadStore(); await hydrate('local-location-test');
  expect(getState().locationHistory).toEqual([point]);
  const saved = JSON.parse((await AsyncStorage.getItem('dual-horizon:v1:local-location-test'))!);
  expect(saved).not.toHaveProperty('locationHistory');
  expect(saved.locationGoals).toHaveLength(1);
  unloadStore(); await hydrate('different-location-owner');
  expect(getState().locationHistory).toBeUndefined();
});

it('bounds frequent iOS fixes to the best sample per minute and prunes expired daily chunks', async () => {
  const at = Math.floor(Date.now() / 60_000) * 60_000;
  await recordLocation('sampling-test', { latitude: 12, longitude: 77, at, accuracy: 5 });
  await recordLocation('sampling-test', { latitude: 13, longitude: 77, at: at + 1000, accuracy: 20 }, at + 1000);
  expect(await recordedLocations('sampling-test')).toEqual([{ latitude: 12, longitude: 77, at, accuracy: 5 }]);
  const future = at + 32 * 86_400_000;
  await recordLocation('sampling-test', { latitude: 14, longitude: 77, at: future }, future);
  const days = JSON.parse((await AsyncStorage.getItem('personal-tracker:location-history:sampling-test:days'))!);
  expect(days).toEqual([new Date(future).toISOString().slice(0, 10)]);
  expect(await AsyncStorage.getItem(`personal-tracker:location-history:sampling-test:${new Date(at).toISOString().slice(0, 10)}`)).toBeNull();
});
