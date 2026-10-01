import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { VoiceEntry } from '../VoiceEntry';
import { getState, unloadStore } from '../../store';
import { dayAt, dayKey } from '../../lib/date';

/**
 * "When was this?" on a question answered by voice off the rail.
 *
 * The rail's microphone answers a question as of its point on the day, and it
 * used to file there without a word on screen — while the same question typed
 * into the check-in asked. Both ask now, and file where the control says:
 * typed into the voice sheet's box, or spoken and sorted by the model, whose
 * guess at the hour gives way to the one on screen.
 */

jest.mock('expo-audio', () => ({
  AudioModule: { requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })) },
  setAudioModeAsync: jest.fn(async () => {}),
  RecordingPresets: { HIGH_QUALITY: {} },
  useAudioRecorder: () => ({
    prepareToRecordAsync: jest.fn(async () => {}),
    record: jest.fn(),
    stop: jest.fn(async () => {}),
    uri: 'file:///clip.m4a',
  }),
  useAudioRecorderState: () => ({ isRecording: true, durationMillis: 4000, metering: 0 }),
}));

jest.mock('../../voice', () => ({
  ...jest.requireActual('../../voice'),
  openMic: jest.fn(async () => true),
  closeMic: jest.fn(async () => {}),
  readClip: jest.fn(async () => ({ clip: { base64: 'A'.repeat(4000), mime: 'audio/m4a' } })),
}));

jest.mock('../../ai', () => ({
  isApiConfigured: true,
  transcribe: jest.fn(async () => ({ text: 'Greek yoghurt and berries' })),
  // The model's reading: a meal, stamped the minute it was said.
  extractEntries: jest.fn(async () => [
    { type: 'meal', date: jest.requireActual('../../lib/date').dayKey(), time: '15:10', text: 'Greek yoghurt and berries' },
  ]),
  summariseMeeting: jest.fn(async () => null),
}));

beforeEach(() => {
  unloadStore();
});

const breakfast = (at = { date: dayAt(-1), time: '08:45' }) =>
  render(
    <VoiceEntry
      onClose={() => {}}
      onType={() => {}}
      intent={{ domain: 'personal', type: 'meal', at }}
    />,
  );

describe('a question answered by voice off the rail', () => {
  it('asks when it was, set to the question’s own day and minute', async () => {
    await breakfast();

    expect(await screen.findByText('When was this?')).toBeOnTheScreen();
    expect(screen.getByLabelText('Save it on Yesterday')).toBeChecked();
    expect(screen.getByLabelText('Save it at. 08:45.')).toBeOnTheScreen();
  });

  it('files a typed answer there', async () => {
    await breakfast();

    await fireEvent.changeText(await screen.findByLabelText('What you want to say'), 'Porridge');
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().meals).toHaveLength(1));
    expect(getState().meals[0]).toMatchObject({ date: dayAt(-1), time: '08:45' });
  });

  it('files on the day chosen instead', async () => {
    await breakfast();

    await fireEvent.press(await screen.findByLabelText('Save it on Today'));
    await fireEvent.changeText(screen.getByLabelText('What you want to say'), 'Porridge');
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().meals).toHaveLength(1));
    expect(getState().meals[0]).toMatchObject({ date: dayKey(), time: '08:45' });
  });

  it('files a spoken answer there too, over the minute the model heard it at', async () => {
    await breakfast();

    await fireEvent.press(await screen.findByLabelText('Press to record'));
    await fireEvent.press(await screen.findByLabelText('Stop and save'));

    await waitFor(() => expect(getState().meals).toHaveLength(1));
    expect(getState().meals[0]).toMatchObject({ date: dayAt(-1), time: '08:45' });
  });

  it('asks nothing of a live capture, which is now', async () => {
    await render(
      <VoiceEntry onClose={() => {}} onType={() => {}} intent={{ domain: 'personal', type: 'meal' }} />,
    );

    await screen.findByLabelText('What you want to say');
    expect(screen.queryByText('When was this?')).not.toBeOnTheScreen();
  });
});
