import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { CheckIn } from '../CheckIn';
import { getState, ideasFor, unloadStore } from '../../store';
import { dayKey } from '../../lib/date';
import type { Prompt } from '../../lib/prompts';

/**
 * "Nothing" is an answer; Skip is a refusal. They used to be the same button.
 *
 * Both were wired to `onSkip`, so the one labelled "Nothing" — offered as
 * `Answer: Nothing` to a screen reader — filed no record and left the footer
 * saying the question was still unanswered. Saying nothing happened today is a
 * thing that happened, and the page has to take it as one.
 */

const IDEA: Prompt = {
  id: 'idea',
  question: 'Any idea worth keeping?',
  domain: 'personal',
  type: 'idea',
};

beforeEach(() => {
  unloadStore();
});

async function openCheckIn() {
  const onDone = jest.fn();
  await render(
    <CheckIn prompts={[IDEA]} onDone={onDone} onDismiss={jest.fn()} onStopAsking={jest.fn()} />,
  );
  return { onDone };
}

const ideasToday = () => ideasFor(getState(), dayKey());

describe('CheckIn — nothing happened', () => {
  it('starts with the question unanswered', async () => {
    await openCheckIn();
    expect(screen.getByText('0 of 1 answered')).toBeOnTheScreen();
  });

  it('counts Nothing as an answer', async () => {
    await openCheckIn();
    await fireEvent.press(screen.getByLabelText('Answer: Nothing'));

    expect(screen.getByText('1 of 1 answered')).toBeOnTheScreen();
  });

  it('files Nothing as the answer at Done', async () => {
    const { onDone } = await openCheckIn();
    await fireEvent.press(screen.getByLabelText('Answer: Nothing'));
    await fireEvent.press(screen.getByText('Done'));

    expect(ideasToday().map((i) => i.text)).toEqual(['Nothing']);
    expect(onDone).toHaveBeenCalled();
  });

  it('still treats Skip as a refusal, and files nothing', async () => {
    await openCheckIn();
    await fireEvent.press(screen.getByLabelText('Skip this question for today'));

    expect(screen.getByText('0 of 1 answered')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Done'));
    expect(ideasToday()).toEqual([]);
  });

  it('drops the Nothing button once something has been written', async () => {
    await openCheckIn();
    await fireEvent.changeText(
      screen.getByPlaceholderText('Write or speak your answer...'),
      'Two things about the router',
    );

    // Nothing is the shorthand for a blank, so it has no business sitting next
    // to a filled-in field.
    expect(screen.queryByLabelText('Answer: Nothing')).not.toBeOnTheScreen();
    expect(screen.getByText('1 of 1 answered')).toBeOnTheScreen();
  });
});
