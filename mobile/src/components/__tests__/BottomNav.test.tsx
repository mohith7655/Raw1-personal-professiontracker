import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { BottomNav, TABS } from '../BottomNav';
import { actions, unloadStore } from '../../store';
import { dayKey } from '../../lib/date';

/**
 * Four places, and a direct pending-questions action between them.
 *
 * Health held a seat once and was never a fourth part of a life — it is the
 * same day the Personal tab is about, and it reads as a section of that page
 * now. Insights holds the fourth seat instead, outside Professional, because
 * it reads across both horizons rather than belonging to either.
 *
 * The distinction the bar has to keep is between a tab you can be *on* and a
 * button that opens something. If that stopped holding, the centre seat would
 * start claiming to be a destination it never navigates to.
 *
 * The centre seat is asked for by name rather than by its count: the count is
 * what today has left outstanding, so at one minute past midnight on an empty
 * journal it is legitimately nothing. Only the test that seeds a journal
 * asserts a number.
 */
beforeEach(() => {
  unloadStore();
});

const daysBack = (n: number) => {
  const at = new Date();
  at.setDate(at.getDate() - n);
  return dayKey(at);
};

const open = async (active: 'timeline' | 'personal' | 'professional' | 'insights' = 'personal') =>
  render(
    <BottomNav
      active={active}
      onChange={() => {}}
      onFlows={() => {}}
    />,
  );

describe('the bottom bar', () => {
  it('offers four tabs, and no longer offers Health', async () => {
    await open();

    expect(TABS.map((t) => t.key)).toEqual([
      'timeline',
      'personal',
      'professional',
      'insights',
    ]);
    expect(screen.queryByLabelText('Health')).not.toBeOnTheScreen();
  });

  it('puts pending questions in the dock centre', async () => {
    const onVoice = jest.fn();
    const onFlows = jest.fn();
    await render(
      <BottomNav
        active="timeline"
        onChange={() => {}}
        onVoice={onVoice}
        onFlows={onFlows}
      />,
    );

    fireEvent.press(screen.getByLabelText(/pending questions$/));

    expect(onVoice).toHaveBeenCalled();
    expect(onFlows).not.toHaveBeenCalled();
  });

  /**
   * A hold names what kind of capture is wanted; a press on the centre seat
   * opens what is waiting. Both remain direct, distinct gestures.
   */
  it('opens the day’s questions and every kind on a hold', async () => {
    const onFlows = jest.fn();
    await render(
      <BottomNav
        active="personal"
        onChange={() => {}}
        onFlows={onFlows}
      />,
    );

    fireEvent(screen.getByLabelText(/pending questions$/), 'longPress');

    expect(onFlows).toHaveBeenCalled();
  });

  it('names the centre action even before it is used', async () => {
    await open();

    expect(screen.getByLabelText(/pending questions$/)).toBeOnTheScreen();
  });

  it('counts what is waiting into the seat that opens it', async () => {
    // Seeded before the bar is mounted: the count is read from the journal on
    // render, and writing to the store under a live component is an update
    // React has every right to complain about.
    //
    // A task is outstanding for having been *written* on a day that ended, not
    // for its deadline — see `inbox` — and the anchor is what gives the
    // journal a first day to reach back from.
    actions.addMeal('Anchor', undefined, daysBack(3));
    actions.addTask('Post the letter', daysBack(1));
    await open();

    expect(screen.getByLabelText(/^Show \d+ pending questions$/)).toBeOnTheScreen();
  });

  it('marks the tab you are on, and only that one', async () => {
    await open('professional');

    // Asked by role, because that is the difference this bar has to keep: the
    // four are tabs with a selected state, and the centre seat is a button
    // with none.
    expect(screen.getByRole('tab', { selected: true, name: 'Professional' })).toBeOnTheScreen();
    expect(screen.queryByRole('tab', { selected: true, name: 'Personal' })).not.toBeOnTheScreen();
  });
});
