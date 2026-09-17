import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

/**
 * Filing a spoken entry while it is still being spoken.
 *
 * The minute you know what something is about is the minute you are saying it.
 * "Caught up with Priya about the rota" tells you, as it leaves your mouth,
 * that this is a meeting and it is Work — and the sheet answered that with a
 * round glyph you had to go hunting for once the paragraph was already filed
 * and you had moved on.
 *
 * So while the microphone is open the filing comes out from behind its button
 * and sits under the memo, and the kinds along the top stay live. Nothing
 * becomes a mode: the fields are still typeable and the transcript still lands
 * in the memo when it arrives.
 */

const mockListener = { words: 'caught up with Priya about the rota' };

jest.mock('../Listener', () => {
  const React = jest.requireActual('react');
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    Listener: ({ onHeard }: { onHeard: (text: string | null) => void }) =>
      React.createElement(
        Pressable,
        { accessibilityLabel: 'Finish listening', onPress: () => onHeard(mockListener.words) },
        React.createElement(Text, null, 'Listening'),
      ),
  };
});

jest.mock('../ConversationSheet', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return { ConversationSheet: ({ children }: { children: React.ReactNode }) => React.createElement(View, null, children) };
});

jest.mock('../../notify', () => ({
  armDeadline: async () => {},
  cancelDeadline: async () => {},
  armFollowUp: async () => {},
  resyncAll: async () => {},
}));

jest.mock('../../places', () => ({
  hereNow: async () => null,
  nameOf: async () => null,
}));

import { EntryComposer } from '../EntryComposer';
import { actions, getState, unloadStore } from '../../store';

beforeEach(async () => {
  mockListener.words = 'caught up with Priya about the rota';
  await unloadStore();
});

/** Opens the sheet and starts talking into it. */
const speaking = async () => {
  await render(<EntryComposer onClose={() => {}} />);
  await fireEvent.press(screen.getByLabelText('Talk to add to this entry'));
};

const stop = async () => {
  await fireEvent.press(screen.getByLabelText('Finish listening'));
};

describe('while the microphone is open', () => {
  it('keeps tags on screen before and during a hands-free entry', async () => {
    actions.addTag('Work', 'box', '#111');
    await speaking();

    // The heading it files under, right there — rather than behind a glyph
    // somebody has to recognise and press mid-sentence.
    expect(await screen.findByLabelText('Category Work')).toBeOnTheScreen();
    expect(screen.getByText('Tags')).toBeOnTheScreen();
  });

  it('takes a category chosen while talking, and files under it', async () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    await speaking();

    await fireEvent.press(await screen.findByLabelText('Category Work'));
    await stop();
    await fireEvent.press(screen.getByLabelText('Save it'));

    expect(getState().ideas[0]?.tagIds).toEqual([work.id]);
  });

  it('leaves the kinds live, so what it is can be settled as it is said', async () => {
    await speaking();

    // "Caught up with Priya" is a meeting, and you know it while you are
    // saying it — not after the sheet has filed it as an idea.
    await fireEvent.press(screen.getByLabelText('File as Meeting'));
    await stop();
    await fireEvent.press(screen.getByLabelText('Save it'));

    expect(getState().meetings).toHaveLength(1);
    expect(getState().ideas).toHaveLength(0);
  });

  it('keeps the memo typeable, because this is not a mode', async () => {
    await speaking();

    await fireEvent.changeText(screen.getByLabelText('Memo'), 'typed while talking');
    await stop();

    expect(screen.getByLabelText('Memo').props.value).toContain('typed while talking');
  });

  it('keeps the toolbox reachable, because it is not a mode', async () => {
    await speaking();

    // The controls under the fields say what they are on the buttons
    // themselves now — there is no menu to stand down, and nothing about a
    // recording makes them unreachable.
    expect(screen.getByText('When')).toBeOnTheScreen();
    expect(screen.queryByText('File')).not.toBeOnTheScreen();
  });

  it('keeps tags available after the recording ends', async () => {
    actions.addTag('Work', 'box', '#111');
    await speaking();
    expect(await screen.findByLabelText('Category Work')).toBeOnTheScreen();

    await stop();

    // Nothing was chosen, so there is nothing to keep showing — the sheet goes
    // back to being a sheet you write in.
    expect(screen.getByText('Tags')).toBeOnTheScreen();
    expect(screen.getByLabelText('Category Work')).toBeOnTheScreen();
  });

  it('says the filing once, as everywhere else', async () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    await speaking();
    await fireEvent.press(await screen.findByLabelText('Category Work'));

    // The picker is the view while it is open, microphone or no microphone —
    // tags stay visible before, during, and after recording.
    expect(
      screen.queryByLabelText(`Clear the category ${work.label} and its tags`),
    ).not.toBeOnTheScreen();
  });
});
