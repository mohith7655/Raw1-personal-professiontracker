import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { MicButton } from '../MicButton';

/**
 * What the microphone says when it comes back with nothing.
 *
 * This is the control the interview answers through, and every way it can fail
 * used to read as one sentence: "Nothing to transcribe". That sentence blames
 * the room, and it was wrong for most of the ways this ends — a recorder that
 * never opened, a clip that never landed, a server that said no. The tests
 * here are that each of those says which it was, and that the button always
 * finds its way back to idle so a failure is not a control stuck on
 * "Transcribing" with no way out.
 */

const mockRecorder = {
  prepareToRecordAsync: jest.fn(async () => {}),
  record: jest.fn(),
  stop: jest.fn(async () => {}),
  uri: 'file:///clip.m4a',
};

/** Mutated per test: the difference between a live recorder and a dead one. */
const mockState = { isRecording: false, durationMillis: 0 };

jest.mock('expo-audio', () => ({
  AudioModule: { requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })) },
  setAudioModeAsync: jest.fn(async () => {}),
  RecordingPresets: { HIGH_QUALITY: {} },
  useAudioRecorder: () => mockRecorder,
  useAudioRecorderState: () => mockState,
}));

jest.mock('../../voice', () => ({
  ...jest.requireActual('../../voice'),
  openMic: jest.fn(async () => true),
  closeMic: jest.fn(async () => {}),
  readClip: jest.fn(async () => ({ clip: { base64: 'A'.repeat(4000), mime: 'audio/m4a' } })),
}));

jest.mock('../../ai', () => ({
  isApiConfigured: true,
  transcribe: jest.fn(async () => ({ text: 'a spoken answer' })),
}));

const mockSaid: string[] = [];
jest.mock('../Toast', () => ({ toast: (line: string) => mockSaid.push(line) }));

const ai = jest.requireMock('../../ai');

beforeEach(() => {
  mockSaid.length = 0;
  mockState.isRecording = false;
  mockState.durationMillis = 0;
  ai.transcribe.mockResolvedValue({ text: 'a spoken answer' });
});

/** Records and stops, which is the whole of the interaction. */
const speak = async (heard: string[]) => {
  // Awaited: `render` resolves in this harness, and `screen` is not bound
  // until it has — an unawaited one reads as "render has not been called".
  await render(<MicButton onText={(text) => heard.push(text)} />);
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Record an entry'));
  });
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Stop recording'));
  });
};

describe('speaking an answer', () => {
  it('hands the words to the screen that asked for them', async () => {
    mockState.isRecording = true;
    const heard: string[] = [];

    await speak(heard);

    expect(heard).toEqual(['a spoken answer']);
    expect(mockSaid).toEqual([]);
  });

  it('names a recorder that never opened, rather than blaming the room', async () => {
    // `record()` is a silent no-op on Android when the recorder was not
    // prepared: nothing throws, the countdown runs, and the clip is a header.
    // The state never reports live, and that is the only sign of it.
    mockState.isRecording = false;
    mockState.durationMillis = 0;

    await speak([]);

    expect(mockSaid).toEqual(['Nothing was recorded — the microphone never opened.']);
    // The one sentence this must not be: the microphone was not the fault.
    expect(mockSaid[0]).not.toMatch(/nothing to transcribe/i);
  });

  it('says the server refused when it did', async () => {
    mockState.isRecording = true;
    ai.transcribe.mockResolvedValue({ why: 'refused' });

    await speak([]);

    expect(mockSaid).toEqual(['The server could not transcribe that.']);
  });

  it('says the server could not be reached when it could not', async () => {
    mockState.isRecording = true;
    ai.transcribe.mockResolvedValue({ why: 'unreachable' });

    await speak([]);

    expect(mockSaid[0]).toMatch(/could not reach the server/i);
  });

  it('keeps "nothing to transcribe" for the clip that really held no words', async () => {
    mockState.isRecording = true;
    ai.transcribe.mockResolvedValue({ why: 'silent' });

    await speak([]);

    expect(mockSaid[0]).toMatch(/nothing to transcribe/i);
  });

  it('comes back to idle after a failure, rather than sticking on Transcribing', async () => {
    mockState.isRecording = true;
    ai.transcribe.mockResolvedValue({ why: 'refused' });

    await speak([]);

    // The label is the state: a button still reading "Transcribing" is one the
    // user cannot press again, which is how a single failure ends the session.
    expect(screen.getByLabelText('Record an entry')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Transcribing')).not.toBeOnTheScreen();
  });
});

/**
 * The microphone on its own, beside a field rather than under it.
 *
 * Its words move to the accessibility label, where a screen reader finds them
 * and they cost no room. If that stopped holding, the bare circle would be a
 * button nobody listening could name.
 */
describe('the microphone without its word', () => {
  it('shows no word, and says what it does on its label', async () => {
    const heard: string[] = [];
    await render(<MicButton iconOnly label="Say the note out loud" onText={(t) => heard.push(t)} />);

    expect(screen.queryByText('Say the note out loud')).not.toBeOnTheScreen();
    expect(screen.queryByText('Speak')).not.toBeOnTheScreen();

    mockState.isRecording = true;
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Say the note out loud'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Stop recording'));
    });

    expect(heard).toEqual(['a spoken answer']);
    expect(screen.getByLabelText('Say the note out loud')).toBeOnTheScreen();
  });
});
