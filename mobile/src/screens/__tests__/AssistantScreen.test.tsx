import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Said } from '../../speech';

/**
 * The conversation, not the microphone.
 *
 * What is under test is the loop: that it opens by saying something, that a
 * pause does not end it, and that a question the day is waiting on is filed
 * and marked exactly as the check-in sheet would have done it.
 *
 * The recorder and the speaker are a phone, so both are stood in for. The
 * listener is a button here: mounting it is what opens the microphone in the
 * real one, and pressing it is the nearest thing to having spoken.
 */
const mockSay = jest.fn<Promise<Said>, [string, string]>(async () => 'spoke');
const mockHush = jest.fn();
const mockAssistantTurn = jest.fn(async (_input: unknown) => null as unknown);

jest.mock('../../speech', () => ({
  say: (text: string, voice: string) => mockSay(text, voice),
  hush: () => mockHush(),
}));

jest.mock('../../ai', () => ({
  isApiConfigured: true,
  assistantTurn: (input: unknown) => mockAssistantTurn(input),
}));

/** What the stand-in listener hands back when it is pressed. */
const mockHeard: { words: string | null } = { words: null };

jest.mock('../../components/Listener', () => {
  const { Pressable, Text } = require('react-native');
  return {
    Listener: ({ onHeard }: { onHeard: (text: string | null) => void }) => (
      <Pressable accessibilityLabel="listening" onPress={() => onHeard(mockHeard.words)}>
        <Text>listening</Text>
      </Pressable>
    ),
  };
});

import { AssistantScreen } from '../AssistantScreen';
import { actions, getState, unloadStore } from '../../store';

beforeEach(async () => {
  mockSay.mockClear();
  mockSay.mockResolvedValue('spoke');
  mockHush.mockClear();
  mockAssistantTurn.mockReset();
  mockAssistantTurn.mockResolvedValue(null);
  mockHeard.words = null;
  await unloadStore();
});

/** Stands in for having spoken — or, with null, for a pause. */
const answer = async (text: string | null) => {
  mockHeard.words = text;
  await fireEvent.press(await screen.findByLabelText('listening'));
};

/** The typed way in, which is the same turn by another door. */
const type = async (words: string) => {
  await fireEvent.changeText(screen.getByLabelText('Say something to the assistant'), words);
  await fireEvent.press(screen.getByLabelText('Send'));
};

describe('opening the conversation', () => {
  it('says something first, rather than waiting to be spoken to', async () => {
    await render(<AssistantScreen onDone={() => {}} />);

    await waitFor(() => expect(mockSay).toHaveBeenCalled());
    expect(mockSay.mock.calls[0][0]).toBe('What do you need?');
    expect(await screen.findByText('What do you need?')).toBeOnTheScreen();
  });

  it('opens the microphone once it has finished talking, not during', async () => {
    await render(<AssistantScreen onDone={() => {}} />);

    // `say` resolves on the end of the clip for exactly this: a recorder
    // started while the phone is still talking records the phone talking.
    expect(await screen.findByLabelText('listening')).toBeOnTheScreen();
  });

  it('says so when it could not be read out, instead of going quietly mute', async () => {
    mockSay.mockResolvedValue('no-voice');
    await render(<AssistantScreen onDone={() => {}} />);

    // A mute assistant and a broken one look identical from the sofa.
    expect(await screen.findByText(/voice could not be reached/i)).toBeOnTheScreen();
  });
});

describe('a pause in the conversation', () => {
  it('does not take silence for goodbye', async () => {
    const onDone = jest.fn();
    await render(<AssistantScreen onDone={onDone} />);

    // This used to close the screen outright — five seconds after it opened,
    // every time somebody took a moment to think of what to ask.
    await answer(null);

    expect(onDone).not.toHaveBeenCalled();
  });

  it('leaves both ways back in when the ear closes', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);

    // The microphone is the page's main control; the typed field is the way in
    // for a room you cannot talk in.
    expect(await screen.findByLabelText('Talk to the assistant')).toBeOnTheScreen();
    expect(screen.getByText('Tap to talk')).toBeOnTheScreen();
    expect(screen.getByLabelText('Say something to the assistant')).toBeOnTheScreen();
  });

  it('reopens the microphone on request', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);

    await fireEvent.press(await screen.findByLabelText('Talk to the assistant'));

    expect(await screen.findByLabelText('listening')).toBeOnTheScreen();
  });
});

describe('what it does with what it is told', () => {
  it('takes a task down and says it did', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type('remind me to call the dentist');

    await waitFor(() => expect(getState().tasks[0]?.text).toBe('Call the dentist'));
    // The receipt is the journal's claim, separate from the assistant's
    // sentence about it.
    expect(await screen.findByText('Task · Call the dentist')).toBeOnTheScreen();
  });

  it('reads the day’s numbers back without writing anything', async () => {
    actions.addWater(1500);
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type('how much water have I had today');

    await waitFor(() => expect(screen.getByText(/1\.5 litres/)).toBeOnTheScreen());
    expect(getState().tasks).toHaveLength(0);
    expect(getState().ideas).toHaveLength(0);
  });

  it('ends when it is told it is finished', async () => {
    const onDone = jest.fn();
    await render(<AssistantScreen onDone={onDone} />);
    await answer(null);
    await type('that is all thanks');

    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });
});
