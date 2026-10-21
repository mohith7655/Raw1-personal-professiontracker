import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { considerFix, pauseLocationCapture, saveKnownPlaces, watchForNewPlaces } from '../discover.native';
import { recordedLocations } from '../locationHistory';
import { actions, getState, unloadStore } from '../../store';

jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4 },
  reverseGeocodeAsync: jest.fn(async () => [{ name: 'Studio Cafe', city: 'Bengaluru' }]),
  hasStartedLocationUpdatesAsync: jest.fn(async () => false),
  getBackgroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  startLocationUpdatesAsync: jest.fn(async () => {}),
  stopLocationUpdatesAsync: jest.fn(async () => {}),
}));
jest.mock('expo-notifications', () => ({
  scheduleNotificationAsync: jest.fn(async () => 'offered-stop'),
  setNotificationCategoryAsync: jest.fn(async () => {}),
}));

beforeEach(async () => {
  unloadStore();
  jest.clearAllMocks();
  jest.mocked(Location.hasStartedLocationUpdatesAsync).mockResolvedValue(false);
  await AsyncStorage.clear();
  actions.setDiscoverPlaces(true);
  await saveKnownPlaces(getState());
});

it('records every good fix with discovery off, including time at saved places', async () => {
  actions.setDiscoverPlaces(false);
  actions.setTrackLocation(true);
  actions.addPlace('Home', '', 12.97, 77.59, 150, 'home');
  await saveKnownPlaces(getState(), 'owner-one');
  const now = Date.now();
  for (let minute = 0; minute <= 10; minute++) {
    const at = now - (10 - minute) * 60_000;
    await considerFix({ latitude: 12.97, longitude: 77.59, at, accuracy: 10 }, now);
  }
  expect(await recordedLocations('owner-one')).toHaveLength(11);
  expect(await recordedLocations('owner-two')).toEqual([]);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  await considerFix({ latitude: 12.97, longitude: 77.59, at: now, accuracy: 500 }, now);
  expect(await recordedLocations('owner-one')).toHaveLength(11);
});

it('stops recording when disabled, signed out, or the owner is missing', async () => {
  actions.setTrackLocation(true);
  await saveKnownPlaces(getState());
  const fix = { latitude: 12.97, longitude: 77.59, at: Date.now() };
  await considerFix(fix);
  expect(await recordedLocations('owner-one')).toEqual([]);
  await saveKnownPlaces(getState(), 'owner-one');
  await pauseLocationCapture('owner-one');
  await considerFix(fix);
  expect(await recordedLocations('owner-one')).toEqual([]);
  actions.setTrackLocation(false);
  await saveKnownPlaces(getState(), 'owner-one');
  await considerFix(fix);
  expect(await recordedLocations('owner-one')).toEqual([]);
});

it('does not let an old sign-out stop a new owner recording', async () => {
  actions.setTrackLocation(true);
  await saveKnownPlaces(getState(), 'new-owner');
  await pauseLocationCapture('old-owner');
  await considerFix({ latitude: 12.97, longitude: 77.59, at: Date.now() });
  expect(await recordedLocations('new-owner')).toHaveLength(1);
  expect(Location.stopLocationUpdatesAsync).not.toHaveBeenCalled();
});

it('uses GPS precision for history and replaces the watcher when its mode changes', async () => {
  await watchForNewPlaces(true);
  expect(Location.startLocationUpdatesAsync).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ accuracy: Location.Accuracy.Balanced }));
  jest.mocked(Location.hasStartedLocationUpdatesAsync).mockResolvedValue(true);
  actions.setTrackLocation(true);
  await saveKnownPlaces(getState(), 'owner-one');
  await watchForNewPlaces(true);
  expect(Location.stopLocationUpdatesAsync).toHaveBeenCalledTimes(1);
  expect(Location.startLocationUpdatesAsync).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ accuracy: Location.Accuracy.High }));
});

it('asks at ten minutes, includes the original stop and suppresses duplicate prompts', async () => {
  const since = Date.now();
  for (let minute = 0; minute < 10; minute++) {
    const at = since + minute * 60_000;
    expect(await considerFix({ latitude: 12.97, longitude: 77.59, at }, at)).toBe(false);
  }
  const at = since + 10 * 60_000;
  expect(await considerFix({ latitude: 12.97, longitude: 77.59, at }, at)).toBe(true);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
    content: expect.objectContaining({ data: expect.objectContaining({ kind: 'discover', since }) }),
  }));
  expect(await considerFix({ latitude: 12.97, longitude: 77.59, at: at + 60_000 }, at + 60_000)).toBe(false);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  expect(getState().places).toHaveLength(0);
});

it('continues receiving stationary fixes and opens the questions from the notification action', async () => {
  await watchForNewPlaces(true);
  expect(Location.startLocationUpdatesAsync).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
    distanceInterval: 0, timeInterval: 60_000, pausesUpdatesAutomatically: false,
  }));
  expect(Notifications.setNotificationCategoryAsync).toHaveBeenCalledWith('record-place', expect.arrayContaining([
    expect.objectContaining({ identifier: 'yes', options: { opensAppToForeground: true } }),
  ]));
});

it('replaces an older running watcher once, then leaves its sampling alone', async () => {
  jest.mocked(Location.hasStartedLocationUpdatesAsync).mockResolvedValue(true);
  await watchForNewPlaces(true);
  await watchForNewPlaces(true);
  expect(Location.stopLocationUpdatesAsync).toHaveBeenCalledTimes(1);
  expect(Location.startLocationUpdatesAsync).toHaveBeenCalledTimes(1);
});
