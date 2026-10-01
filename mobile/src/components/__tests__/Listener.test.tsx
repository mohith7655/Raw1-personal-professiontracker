import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import { Listener, type ListenerHandle } from '../Listener';

/**
 * A turn that answers itself.
 *
 * The whole of hands-free is here: the microphone opens without being asked,
 * and it closes when the room goes quiet. What is pinned is that the *level*
 * only ever decides when to stop — the transcript decides whether anything was
 * said — because the threshold is a guess about two platforms' different ideas
 * of loudness, and a guess must not be allowed to throw an answer away.
 */

const mockRecorder = {
  prepareToRecordAsync: jest.fn(async () => {}),
  record: jest.fn(),
  stop: jest.fn(async () => {}),
  uri: 'file:///clip.m4a',
};

/** Mutated per test: what the microphone is hearing right now. */
const mockState = { isRecording: true, durationMillis: 0, metering: -80 };

jest.mock('expo-audio', () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  useAudioRecorder: () => mockRecorder,
  useAudioRecorderState: () => ({ ...mockState }),
}));

jest.mock('../../voice', () => ({
  ...jest.requireActual('../../voice'),
  openMic: jest.fn(async () => true),
  closeMic: jest.fn(async () => {}),
  readClip: jest.fn(async () => ({ clip: { base64: 'A'.repeat(4000), mime: 'audio/m4a' } })),
}));

jest.mock('../../ai', () => ({
  isApiConfigured: true,
  transcribe: jest.fn(async () => ({ text: 'the spoken answer' })),
}));

const mockSaid: string[] = [];
jest.mock('../Toast', () => ({ toast: (line: string) => mockSaid.push(line) }));

const ai = jest.requireMock('../../ai');
const voice = jest.requireMock('../../voice');

beforeEach(() => {
  // Fake timers stand in for the clock as well as the interval, so the pause
  // this component measures is one the test can control. With the real clock,
  // the microphone's own opening takes longer than a short pause and every
  // turn ended before it began.
  jest.useFakeTimers();
  mockSaid.length = 0;
  mockState.isRecording = true;
  mockState.durationMillis = 0;
  mockState.metering = -80;
  ai.transcribe.mockResolvedValue({ text: 'the spoken answer' });
  voice.readClip.mockResolvedValue({ clip: { base64: 'A'.repeat(4000), mime: 'audio/m4a' } });
  voice.openMic.mockResolvedValue(true);
  mockRecorder.record.mockClear();
  mockRecorder.stop.mockClear();
  mockRecorder.prepareToRecordAsync.mockResolvedValue(undefined);
});

afterEach(() => {
  jest.useRealTimers();
});

const PAUSE = 5000;

/**
 * Opens a turn, and hands back the way to tell it what the room is doing.
 *
 * The listener opens asynchronously — permission, then prepare, then record —
 * so nothing can be said to it until those have run. The returned `tick` is
 * one poll of the level: the real component is re-rendered by its own status
 * poll, and with that poll mocked the test has to do the re-rendering itself.
 */
const listen = async (heard: (text: string | null) => void) => {
  const ui = <Listener onHeard={heard} silenceMs={PAUSE} />;
  await render(ui);
  await act(async () => {});

  return async (metering: number, ms: number) => {
    mockState.metering = metering;
    mockState.durationMillis += ms;
    await act(async () => {
      jest.advanceTimersByTime(ms);
      screen.rerender(<Listener onHeard={heard} silenceMs={PAUSE} />);
    });
  };
};

describe('listening for one answer', () => {
  it('opens the microphone with nobody pressing anything', async () => {
    await listen(jest.fn());

    expect(mockRecorder.record).toHaveBeenCalled();
    // And draws nothing while it does: the talk row's microphone is red and
    // square for the length of the turn, which is the whole signal.
    expect(screen.queryByLabelText('Listening')).not.toBeOnTheScreen();
  });

  /**
   * The stop lives on the screen holding the listener, not here — the talk
   * row's own microphone becomes it while a turn is live, so a footer never
   * shows two ways to end the same recording. All this has to offer is the
   * handle that does it.
   */
  it('offers no stop of its own, and ends the turn when the screen asks', async () => {
    const heard = jest.fn();
    const handle = React.createRef<ListenerHandle>();
    await render(<Listener ref={handle} onHeard={heard} silenceMs={PAUSE} />);
    await act(async () => {});

    expect(screen.queryByLabelText('Stop recording')).not.toBeOnTheScreen();

    await act(async () => {
      handle.current?.stop();
    });

    // Kept, not discarded: a tap on stop is "I have finished talking".
    expect(heard).toHaveBeenCalledWith('the spoken answer');
    expect(mockRecorder.stop).toHaveBeenCalled();
  });

  it('hands over the words once the room has been quiet long enough', async () => {
    const heard = jest.fn();
    const tick = await listen(heard);

    await tick(-12, 400); // talking
    await tick(-90, PAUSE); // and then not

    expect(heard).toHaveBeenCalledWith('the spoken answer');
    expect(mockRecorder.stop).toHaveBeenCalled();
  });

  it('keeps listening while there is still someone talking', async () => {
    const heard = jest.fn();
    const tick = await listen(heard);

    // A pause nearly long enough to end the turn, broken by one word before it
    // does — the five seconds start again from that word, not from the tick.
    await tick(-90, PAUSE - 200);
    await tick(-10, 200);
    await tick(-90, PAUSE - 200);

    // Still open: nothing has been handed over, and the turn has not ended.
    expect(heard).not.toHaveBeenCalled();
    expect(mockRecorder.stop).not.toHaveBeenCalled();
  });

  it('says nothing was heard rather than nothing at all', async () => {
    // The clip arrived whole and held no words, which is a question nobody
    // answered — the run has to move on, not stall waiting for one.
    ai.transcribe.mockResolvedValue({ why: 'silent' });
    const heard = jest.fn();
    const tick = await listen(heard);

    await tick(-90, PAUSE);

    expect(heard).toHaveBeenCalledWith(null);
    // Not toasted: in a run with no buttons, silence is an ordinary answer.
    expect(mockSaid).toEqual([]);
  });

  it('moves on rather than stalling when the server could not be reached', async () => {
    ai.transcribe.mockResolvedValue({ why: 'unreachable' });
    const heard = jest.fn();
    const tick = await listen(heard);

    await tick(-90, PAUSE);

    expect(heard).toHaveBeenCalledWith(null);
    // This one is worth saying: it is not the room's fault and it will recur.
    expect(mockSaid[0]).toMatch(/could not reach the server/i);
  });

  it('moves on when the microphone would not open at all', async () => {
    voice.openMic.mockResolvedValue(false);
    const heard = jest.fn();

    await listen(heard);

    expect(heard).toHaveBeenCalledWith(null);
    expect(mockSaid[0]).toMatch(/permission denied/i);
  });

  it('never lets the level decide that nothing was said', async () => {
    // A whisper the threshold reads as silence still transcribes to words, and
    // the words are the answer. The level only ever says when to stop.
    const heard = jest.fn();
    const tick = await listen(heard);

    await tick(-90, PAUSE);

    expect(heard).toHaveBeenCalledWith('the spoken answer');
  });
});
