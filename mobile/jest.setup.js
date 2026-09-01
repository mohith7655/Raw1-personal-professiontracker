/**
 * What the tests stand on instead of a phone.
 *
 * jest-expo already mocks the native half of the Expo SDK. These are the few
 * native modules it does not reach: storage, which the store reads at import
 * time, and the reminder plumbing, which every screen that schedules anything
 * pulls in. Mocked here rather than per file so a test can be about the screen
 * it is testing.
 */

// The store reads storage on import, so this has to be in place before it.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Screens ask for insets at their first line; without a provider that throws.
jest.mock('react-native-safe-area-context', () =>
  // The shipped mock is a default export, so interop has to be unwrapped here.
  require('react-native-safe-area-context/jest/mock').default,
);

// The recorder reaches for a native module at import time, which is a phone.
// Nothing under test records anything; the mic is just furniture on the page.
jest.mock('expo-audio', () => ({
  AudioModule: { requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: false })) },
  setAudioModeAsync: jest.fn(async () => {}),
  RecordingPresets: { HIGH_QUALITY: {} },
  useAudioRecorder: () => ({ record: jest.fn(), stop: jest.fn(), uri: null }),
  useAudioRecorderState: () => ({ isRecording: false, durationMillis: 0, metering: 0 }),
}));
