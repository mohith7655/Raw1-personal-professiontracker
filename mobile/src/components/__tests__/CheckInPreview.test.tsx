import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { CheckIn } from '../CheckIn';
import { feelFor, getState, ideasFor, unloadStore } from '../../store';
import { dayKey } from '../../lib/date';
import type { Prompt } from '../../lib/prompts';

/**
 * A question previewed from the Questions screen.
 *
 * The preview is the check-in page itself, so what the writer sees is what the
 * reader will be asked. That makes it the real page's writes as well — the
 * scales land on the day the moment they are touched, Done files every
 * answer, and the way out stops the check-in for the rest of the day. If any
 * of that leaked through, looking at how a question is put would file an
 * answer to it, move today's mood, or silence today's real questions.
 */

beforeEach(() => {
  unloadStore();
});

const asked = (over: Partial<Prompt> = {}): Prompt => ({
  id: 'ask:train',
  question: 'Did you train?',
  domain: 'personal',
  type: 'idea',
  responseFormat: 'yesno',
  followUpYes: 'What did you do?',
  ...over,
});

const previewing = async (prompt: Prompt = asked()) => {
  const onDone = jest.fn();
  const onDismiss = jest.fn();
  await render(<CheckIn preview prompts={[prompt]} onDone={onDone} onDismiss={onDismiss} />);
  return { onDone, onDismiss };
};

describe('a question previewed from its list', () => {
  it('asks it on the check-in’s own page, and says nothing is kept', async () => {
    await previewing();

    expect(screen.getByText('Preview · nothing is kept')).toBeOnTheScreen();
    expect(screen.getByText('Did you train?')).toBeOnTheScreen();
    // Live, so what opens on an answer can be seen as well.
    await fireEvent.press(screen.getByText('✓ Yes'));
    expect(screen.getByText('What did you do?')).toBeOnTheScreen();
  });

  it('files nothing and marks nothing, however it is answered', async () => {
    const { onDone } = await previewing();

    await fireEvent.press(screen.getByText('✓ Yes'));
    // The footer's, which is the one that files; the answer's own tick is the other.
    await fireEvent.press(screen.getAllByLabelText('Done').at(-1)!);

    expect(onDone).toHaveBeenCalled();
    expect(ideasFor(getState(), dayKey())).toHaveLength(0);
    expect(getState().answered[dayKey()] ?? []).toEqual([]);
  });

  it('moves the scales on the page and never the day', async () => {
    await previewing(asked({ responseFormat: 'energy', followUpYes: undefined }));

    await fireEvent.press(screen.getByLabelText('Energy: High'));

    expect(feelFor(getState(), dayKey()).energy).toBeUndefined();
    // It answered here, which is what the preview is for.
    expect(screen.getByText(/1 answered$/)).toBeOnTheScreen();
  });

  it('leaves without deciding anything about the day, and offers nothing that would', async () => {
    const { onDismiss } = await previewing();

    // "Not now" stops the check-in for the rest of today; a preview only closes.
    expect(screen.queryByLabelText('Not now')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Stop asking me these questions')).not.toBeOnTheScreen();
    // Other days are the journal's real questions, not this one.
    expect(screen.queryByLabelText('The day before')).not.toBeOnTheScreen();
    // It would save a real place.
    expect(screen.queryByLabelText('Save where I am as a place')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Close the preview'));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('closes when tapped outside, having nothing to lose', async () => {
    const { onDismiss } = await previewing();

    await fireEvent.press(screen.getByLabelText('Close'));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('keeps all of that on the real check-in', async () => {
    await render(
      <CheckIn prompts={[asked()]} onDone={jest.fn()} onDismiss={jest.fn()} onStopAsking={jest.fn()} />,
    );

    expect(screen.getByLabelText('Not now')).toBeOnTheScreen();
    expect(screen.getByLabelText('Stop asking me these questions')).toBeOnTheScreen();
    expect(screen.getByLabelText('The day before')).toBeOnTheScreen();
    expect(screen.getByLabelText('Save where I am as a place')).toBeOnTheScreen();
  });
});
