import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { BottomNav, TABS } from '../BottomNav';
import { actions, unloadStore } from '../../store';
import { dayKey } from '../../lib/date';

/**
 * Three places, and one seat that is not a place.
 *
 * Health held the fourth seat and was never a fourth part of a life — it is
 * the same day the Personal tab is about, and it reads as a section of that
 * page now. What took the seat is the pair of controls the bar was missing:
 * what is waiting, which used to be a bell in the opposite corner, and the way
 * to say something, which used to float over the bottom right.
 *
 * The distinction the bar has to keep is between a tab you can be *on* and a
 * button that opens something. If that stopped holding, the seat would start
 * claiming to be a destination it never navigates to.
 */
beforeEach(() => {
  unloadStore();
});

const daysBack = (n: number) => {
  const at = new Date();
  at.setDate(at.getDate() - n);
  return dayKey(at);
};

const open = async (active: 'timeline' | 'personal' | 'professional' = 'personal') =>
  render(
    <BottomNav
      active={active}
      onChange={() => {}}
      onNotifications={() => {}}
      onFlows={() => {}}
    />,
  );

describe('the bottom bar', () => {
  it('offers three tabs, and no longer offers Health', async () => {
    await open();

    expect(TABS.map((t) => t.key)).toEqual(['timeline', 'personal', 'professional']);
    expect(screen.queryByLabelText('Health')).not.toBeOnTheScreen();
  });

  it('answers the badge on a press, and never navigates', async () => {
    const onNotifications = jest.fn();
    const onChange = jest.fn();
    await render(
      <BottomNav
        active="personal"
        onChange={onChange}
        onNotifications={onNotifications}
        onFlows={() => {}}
      />,
    );

    fireEvent.press(screen.getByLabelText('Nothing waiting'));

    expect(onNotifications).toHaveBeenCalled();
    // It is a button, not a tab: pressing it must not move the selection.
    expect(onChange).not.toHaveBeenCalled();
  });

  /**
   * The two gestures are two errands, and the commoner one is the hold.
   *
   * They were one sheet with the ways in stacked over the list, which made
   * saying something cost a press and then a second press past a list nobody
   * asked to read. If the hold stopped reaching the dial, capture would go
   * back to being two moves.
   */
  it('opens the day’s questions and every kind on a hold', async () => {
    const onFlows = jest.fn();
    const onNotifications = jest.fn();
    await render(
      <BottomNav
        active="personal"
        onChange={() => {}}
        onNotifications={onNotifications}
        onFlows={onFlows}
      />,
    );

    fireEvent(screen.getByLabelText('Nothing waiting'), 'longPress');

    expect(onFlows).toHaveBeenCalled();
    // A hold is not a press: one gesture must not fire both.
    expect(onNotifications).not.toHaveBeenCalled();
  });

  it('says nothing about a backlog there is none of', async () => {
    await open();

    expect(screen.getByLabelText('Nothing waiting')).toBeOnTheScreen();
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

    expect(screen.getByLabelText(/^\d+ waiting, not answered$/)).toBeOnTheScreen();
  });

  it('marks the tab you are on, and only that one', async () => {
    await open('professional');

    // Asked by role, because that is the difference this bar has to keep: the
    // three are tabs with a selected state, and the fourth seat is a button
    // with none.
    expect(screen.getByRole('tab', { selected: true, name: 'Professional' })).toBeOnTheScreen();
    expect(screen.queryByRole('tab', { selected: true, name: 'Personal' })).not.toBeOnTheScreen();
  });
});
