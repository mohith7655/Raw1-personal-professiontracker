import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { VoiceEntry } from '../VoiceEntry';
import { actions, getState, unloadStore } from '../../store';
import type { MeetingSummary } from '../../lib/summary';

/**
 * A spoken meeting is asked about before it is filed.
 *
 * Every other capture on this screen files on the way past, which is the right
 * trade for a sentence. A meeting is a paragraph, and a paragraph filed whole
 * is the row of the day nobody reads back — so the model writes a heading and
 * a few lines, both versions are shown, and the user says which one is the
 * record. What is tested here is that the question is a real one: that both
 * answers are reachable, that what was previewed is what lands, and that no
 * way out of the screen loses the words.
 */

// The recorder is furniture in most tests, so the setup file gives it no clip
// to hand back. This one is about what happens to the clip.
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

// Stands in for a recording. `readClip` is mocked, so only the shape matters —
// the `mock` prefix is what lets a mock factory reach it.
const mockClip = 'A'.repeat(4000);

jest.mock('../../voice', () => ({
  ...jest.requireActual('../../voice'),
  openMic: jest.fn(async () => true),
  closeMic: jest.fn(async () => {}),
  readClip: jest.fn(async () => ({ clip: { base64: mockClip, mime: 'audio/m4a' } })),
}));

jest.mock('../../ai', () => ({
  isApiConfigured: true,
  transcribe: jest.fn(async () => ({ text: SPOKEN })),
  // Nothing of the chosen kind found, so the words file whole as a meeting —
  // `pick`'s fallback, which is the path a long spoken meeting actually takes.
  extractEntries: jest.fn(async () => []),
  summariseMeeting: jest.fn(async () => SUMMARY),
}));

const SPOKEN =
  'Had a meeting with Juan and we talked about what the game plan for September is, and the ' +
  'main gist is we worked on what should be the hook using a market fact, kind of improve ' +
  'what we are going to talk about in the September game plan.';

const SUMMARY: MeetingSummary = {
  title: 'September game plan',
  people: ['Juan'],
  summary: 'Hook should lead on a market fact.',
};

const ai = jest.requireMock('../../ai');

beforeEach(() => {
  unloadStore();
  ai.transcribe.mockResolvedValue({ text: SPOKEN });
  ai.extractEntries.mockResolvedValue([]);
  ai.summariseMeeting.mockResolvedValue(SUMMARY);
});

/** Records a meeting and stops, which is everything up to the question. */
async function speak(props: Partial<React.ComponentProps<typeof VoiceEntry>> = {}) {
  const onType = jest.fn();
  const onClose = jest.fn();
  const view = await render(
    <VoiceEntry
      intent={{ domain: 'professional', type: 'meeting' }}
      onClose={onClose}
      onType={onType}
      {...props}
    />,
  );
  // The sheet opens waiting rather than listening now: a field to type in and
  // a microphone to press. Recording is a decision, so the tests make it too.
  await fireEvent.press(await screen.findByLabelText('Press to record'));
  await fireEvent.press(await screen.findByLabelText('Stop and save'));
  return { onType, onClose, view };
}

const meetings = () => getState().meetings;

/**
 * The sheet before anything has been said.
 *
 * It used to open with the recorder already running, on the reasoning that
 * reaching for the capture button was the consent to speak. That held while
 * that was the only door; it stopped holding the moment a kind could be picked
 * off a dial or a question answered from the ring, and it was never true of
 * somebody who wanted to write a sentence.
 */
describe('opening the sheet', () => {
  const open = async (props: Partial<React.ComponentProps<typeof VoiceEntry>> = {}) => {
    const onType = jest.fn();
    const onClose = jest.fn();
    await render(
      <VoiceEntry
        intent={{ domain: 'professional', type: 'meeting' }}
        onClose={onClose}
        onType={onType}
        {...props}
      />,
    );
    return { onType, onClose };
  };

  it('waits, rather than listening', async () => {
    await open();

    expect(await screen.findByLabelText('What you want to say')).toBeOnTheScreen();
    expect(screen.getByLabelText('Press to record')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Stop and save')).not.toBeOnTheScreen();
  });

  it('records only once the microphone is pressed', async () => {
    await open();

    await fireEvent.press(screen.getByLabelText('Press to record'));

    expect(await screen.findByLabelText('Stop and save')).toBeOnTheScreen();
  });

  it('files what was typed, with the microphone never opening', async () => {
    await open();

    await fireEvent.changeText(
      screen.getByLabelText('What you want to say'),
      'Standup with the design team',
    );
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(meetings()[0]?.title).toBe('Standup with the design team'));
  });

  it('has nothing to save until something is written', async () => {
    await open();

    await fireEvent.press(screen.getByLabelText('Save it'));

    expect(meetings()).toHaveLength(0);
  });

  it('asks which kind when none was picked, rather than guessing', async () => {
    const { onType } = await open({ intent: undefined });

    await fireEvent.changeText(screen.getByLabelText('What you want to say'), 'A thought');
    await fireEvent.press(screen.getByLabelText('Save it'));

    // With no kind there is nothing to file it *as*, so the words go to the
    // sheet that asks.
    await waitFor(() => expect(onType).toHaveBeenCalledWith('A thought'));
  });
});

describe('a spoken meeting', () => {
  it('asks which version to keep, and shows both', async () => {
    await speak();

    expect(await screen.findByText('Keep which one?')).toBeOnTheScreen();
    // The heading the summary would file under: subject, date, and who with.
    expect(screen.getByText(/September game plan · .* · with Juan/)).toBeOnTheScreen();
    expect(screen.getByText('Hook should lead on a market fact.')).toBeOnTheScreen();
    expect(screen.getByText(SPOKEN)).toBeOnTheScreen();
  });

  it('files nothing until the question is answered', async () => {
    await speak();
    await screen.findByText('Keep which one?');

    expect(meetings()).toHaveLength(0);
  });

  it('files the summary as a heading with the lines under it', async () => {
    await speak();
    await fireEvent.press(await screen.findByText('File the summary'));

    expect(meetings()).toHaveLength(1);
    expect(meetings()[0].title).toMatch(/^September game plan · .* · with Juan$/);
    expect(meetings()[0].note).toBe('Hook should lead on a market fact.');
  });

  it('files the words unchanged when that is what was asked for', async () => {
    await speak();
    await fireEvent.press(await screen.findByLabelText(/^As spoken:/));
    await fireEvent.press(screen.getByText('File it as spoken'));

    expect(meetings()[0].title).toBe(SPOKEN);
    expect(meetings()[0].note).toBeUndefined();
  });

  it('shows the receipt once it is filed', async () => {
    await speak();
    await fireEvent.press(await screen.findByText('File the summary'));

    expect(screen.getByText('One entry saved.')).toBeOnTheScreen();
  });
});

describe('where a spoken meeting files', () => {
  it('offers the headings and files under the one chosen', async () => {
    const work = actions.addTag('Work', 'box', '#2563eb')!;
    await speak();
    await screen.findByText('Keep which one?');

    await fireEvent.press(screen.getByLabelText('Category Work'));
    await fireEvent.press(screen.getByText('File the summary'));

    expect(meetings()[0].tagIds).toEqual([work.id]);
  });

  it('files under a label as well as its heading', async () => {
    const work = actions.addTag('Work', 'box', '#2563eb')!;
    const plan = actions.addTag('Planning', 'tag', '#059669', work.id)!;
    await speak();
    await screen.findByText('Keep which one?');

    await fireEvent.press(screen.getByLabelText('Category Work'));
    await fireEvent.press(await screen.findByLabelText('Tag Planning'));
    await fireEvent.press(screen.getByText('File the summary'));

    expect(meetings()[0].tagIds).toEqual([work.id, plan.id]);
  });

  it('files under nothing when nothing is chosen, which is the default', async () => {
    actions.addTag('Work', 'box', '#2563eb');
    await speak();
    await fireEvent.press(await screen.findByText('File the summary'));

    expect(meetings()[0].tagIds).toBeUndefined();
  });
});

describe('a spoken meeting the summary cannot help', () => {
  it('files as spoken when there is no summary to offer', async () => {
    // Offline, unsure, or a server that is not there: the capture files the
    // way it did before any of this existed, without asking a question it has
    // only one answer to.
    ai.summariseMeeting.mockResolvedValue(null);
    await speak();

    expect(await screen.findByText('One entry saved.')).toBeOnTheScreen();
    expect(meetings()).toHaveLength(1);
    expect(screen.queryByText('Keep which one?')).not.toBeOnTheScreen();
  });

  it('does not stop to ask about a sentence', async () => {
    // `worthSummarising` is the floor, but the app declining to ask is the
    // behaviour: a heading of "sync with design at four" is longer than it is.
    ai.transcribe.mockResolvedValue({ text: 'Sync with design at four' });
    await speak();

    expect(await screen.findByText('One entry saved.')).toBeOnTheScreen();
    expect(meetings()[0].title).toBe('Sync with design at four');
  });
});

describe('leaving the question unanswered', () => {
  it('files the words rather than losing them', async () => {
    const { view } = await speak();
    await screen.findByText('Keep which one?');

    await act(async () => view.unmount());

    // The clip is gone, the screen is gone, and the transcript is the one
    // version the user certainly said.
    expect(meetings()).toHaveLength(1);
    expect(meetings()[0].title).toBe(SPOKEN);
  });

  it('hands the words to the typed sheet without also filing them', async () => {
    const { onType, view } = await speak();
    await screen.findByText('Keep which one?');

    await fireEvent.press(screen.getByText('Type it instead'));
    await act(async () => view.unmount());

    expect(onType).toHaveBeenCalledWith(SPOKEN);
    // One meeting, or one meeting and a half-written sheet holding the same one.
    expect(meetings()).toHaveLength(0);
  });

  it('does not file twice when the receipt is dismissed', async () => {
    const { view } = await speak();
    await fireEvent.press(await screen.findByText('File the summary'));

    await act(async () => view.unmount());

    expect(meetings()).toHaveLength(1);
  });
});
