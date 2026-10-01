import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { CheckIn } from '../CheckIn';
import { getState, unloadStore } from '../../store';
import { dayAt, dayKey } from '../../lib/date';
import type { Prompt } from '../../lib/prompts';

/**
 * "When was this?" — a missed question, answered late.
 *
 * Every answer used to be stamped with the minute it was typed, so breakfast
 * answered at three in the afternoon was a three o'clock breakfast on the
 * timeline and in every chart that reads it — and yesterday's breakfast
 * answered this morning was this morning's. A missed question now asks when,
 * already set to the minute it was asked for; one from an earlier day offers
 * the days since as well.
 */

beforeEach(() => {
  unloadStore();
});

const breakfast = (due?: Prompt['due']): Prompt => ({
  id: 'ask:breakfast',
  question: 'What did you have for breakfast?',
  domain: 'personal',
  type: 'meal',
  ...(due ? { due } : {}),
});

const answer = async (prompt: Prompt) => {
  await render(
    <CheckIn prompts={[prompt]} onDone={jest.fn()} onDismiss={jest.fn()} onStopAsking={jest.fn()} />,
  );
  return {
    say: async (words: string) => {
      await fireEvent.changeText(screen.getByPlaceholderText('Write or speak your answer...'), words);
      // The footer's, which is the one that files.
      await fireEvent.press(screen.getAllByLabelText('Done').at(-1)!);
    },
  };
};

describe('a missed question, answered late', () => {
  it('asks when it was, set to the minute it was asked for', async () => {
    await answer(breakfast({ date: dayKey(), time: '00:00' }));

    expect(screen.getByText('When was this?')).toBeOnTheScreen();
    expect(screen.getByLabelText('Save it at. 00:00.')).toBeOnTheScreen();
    // Earlier today needs only the hour.
    expect(screen.queryByLabelText(/^Save it on /)).not.toBeOnTheScreen();
  });

  it('files at that minute unless told otherwise', async () => {
    const { say } = await answer(breakfast({ date: dayKey(), time: '00:00' }));

    await say('Porridge');

    expect(getState().meals[0]).toMatchObject({ text: 'Porridge', date: dayKey(), time: '00:00' });
  });

  it('offers the days since for a question from yesterday, and files on yesterday', async () => {
    const yesterday = dayAt(-1);
    const { say } = await answer(breakfast({ date: yesterday, time: '08:45' }));

    expect(screen.getByLabelText('Save it on Yesterday')).toBeChecked();
    expect(screen.getByLabelText('Save it on Today')).not.toBeChecked();
    await say('Greek yoghurt');

    expect(getState().meals[0]).toMatchObject({ date: yesterday, time: '08:45' });
    // Answered on its own day, so yesterday stops saying it was missed.
    expect(getState().answered[yesterday]).toContain('ask:breakfast');
  });

  it('files on the day chosen instead', async () => {
    const { say } = await answer(breakfast({ date: dayAt(-1), time: '08:45' }));

    await fireEvent.press(screen.getByLabelText('Save it on Today'));
    await say('Greek yoghurt');

    expect(getState().meals[0]).toMatchObject({ date: dayKey(), time: '08:45' });
  });

  it('asks nothing of a question with no hour of its own', async () => {
    // Raised by a trigger as you arrive: the arrival is the moment.
    await answer(breakfast());

    expect(screen.queryByText('When was this?')).not.toBeOnTheScreen();
  });
});
