import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ActionHub } from '../ActionHub';
import { actions, getState, unloadStore } from '../../store';
import { dayKey } from '../../lib/date';

/**
 * The bell's list, and the two ways a row leaves it.
 *
 * It is derived — nothing records that a question was asked, only that one is
 * still open — so setting a row aside has to be remembered somewhere, and that
 * somewhere must not be where answering writes to. A skipped check-in was not
 * answered.
 *
 * Counts are never asserted outright: the app's own check-ins fall behind as
 * the day goes on, so a journal with one task in it still has whatever hours
 * have already gone by on the list. The tests are about a named row leaving
 * and coming back.
 */

beforeEach(() => {
  unloadStore();
});

const open = async () =>
  render(
    <ActionHub
      onClose={() => {}}
      onOpenCheckIn={() => {}}
      onCapture={() => {}}
      onEveryKind={() => {}}
    />,
  );

const daysBack = (n: number) => {
  const at = new Date();
  at.setDate(at.getDate() - n);
  return dayKey(at);
};

/**
 * A task written yesterday, which is the simplest thing the bell lists.
 *
 * The meal is what dates the journal. The window never reaches back past the
 * first thing written in it — otherwise a fresh install opens on a week of
 * check-ins it was never there for — and a task is not one of the records that
 * counts as a first day.
 */
const staleTask = (text: string) => {
  actions.addMeal('Anchor', undefined, daysBack(3));
  actions.addTask(text, daysBack(1));
};

const clearAll = async () => {
  await fireEvent.press(screen.getByLabelText('Set every outstanding item aside'));
  await fireEvent.press(screen.getByLabelText(/^Confirm setting aside all /));
};

describe('setting an outstanding item aside', () => {
  it('takes the row off the list without answering it', async () => {
    staleTask('Post the letter');
    await open();

    expect(screen.getByText('Post the letter')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Skip Post the letter'));

    expect(screen.queryByText('Post the letter')).not.toBeOnTheScreen();
    // Skipping is not doing: the task itself is untouched.
    expect(getState().tasks.find((t) => t.text === 'Post the letter')?.done).toBe(false);
  });

  it('leaves the rest of the list where it was', async () => {
    staleTask('Post the letter');
    staleTask('Ring the bank');
    await open();

    await fireEvent.press(screen.getByLabelText('Skip Ring the bank'));

    expect(screen.queryByText('Ring the bank')).not.toBeOnTheScreen();
    expect(screen.getByText('Post the letter')).toBeOnTheScreen();
  });

  it('asks twice before clearing the lot', async () => {
    staleTask('Post the letter');
    await open();

    await fireEvent.press(screen.getByLabelText('Set every outstanding item aside'));
    // Armed, not fired: one tap that empties a list of forty is a tap nobody
    // meant to make.
    expect(screen.getByText('Post the letter')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText(/^Confirm setting aside all /));
    expect(screen.queryByText('Post the letter')).not.toBeOnTheScreen();
    expect(screen.getByText('All clear')).toBeOnTheScreen();
  });

  it('offers a way back once the list is empty, and puts everything back', async () => {
    staleTask('Post the letter');
    await open();

    // Nothing to undo while there is still a list to read.
    expect(screen.queryByLabelText('Put back everything that was set aside')).not.toBeOnTheScreen();

    await clearAll();

    await fireEvent.press(screen.getByLabelText('Put back everything that was set aside'));
    expect(screen.getByText('Post the letter')).toBeOnTheScreen();
  });

  it('remembers what was set aside, rather than only hiding it once', async () => {
    staleTask('Post the letter');
    await open();
    await fireEvent.press(screen.getByLabelText('Skip Post the letter'));

    // The list is worked out from the journal on every render, so "gone" has
    // to be written down or it comes straight back.
    screen.unmount();
    await open();
    expect(screen.queryByText('Post the letter')).not.toBeOnTheScreen();
  });
});
