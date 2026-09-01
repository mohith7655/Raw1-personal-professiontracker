import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TriggersScreen } from '../TriggersScreen';
import { actions, getState, unloadStore } from '../../store';

beforeEach(() => {
  unloadStore();
});

const open = () => render(<TriggersScreen onBack={() => {}} />);

/**
 * The screen is two lists now: the parts of the day, and the places.
 *
 * Building a trigger used to be its third tab, and the whole of what the
 * screen was named after. That is done where the question is written instead —
 * a trigger with no question on it is a nudge about nothing.
 */
describe('routines and places', () => {
  it('offers exactly the two lists, and no way to build a trigger', async () => {
    actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();

    expect(screen.getByText('Triggers & Places')).toBeOnTheScreen();
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.queryByText('Add New Trigger')).not.toBeOnTheScreen();
    expect(screen.queryByText('New Trigger')).not.toBeOnTheScreen();
  });

  it('shows the places on the places tab', async () => {
    actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();

    await fireEvent.press(screen.getByLabelText(/^Places/));
    expect(screen.getByText('51.5000, -0.1000')).toBeOnTheScreen();
  });
});

/**
 * A time slot says when part of the day happens. How close a place counts, and
 * which questions ride on a slot, are both asked elsewhere now.
 */
describe('a time slot', () => {
  const openSlots = async () => {
    const routine = actions.addRoutine('Workday')!;
    const slot = actions.addBreakSlot('07:30', 0, 'Work time', routine.id);
    await open();
    // The slots live inside the routine's row, which starts shut.
    await fireEvent.press(screen.getByText('Workday'));
    return { routine, slot };
  };

  it('takes an end time, and says so is optional until one is given', async () => {
    const { slot } = await openSlots();

    // Blank rather than a guessed hour: a block that is a moment rather than a
    // stretch has no end worth naming.
    expect(screen.getByLabelText(/^End time\. Optional/)).toBeOnTheScreen();
    expect(getState().breaks.slots.find((s) => s.id === slot.id)?.hasEndTime).toBeFalsy();
  });

  it('no longer asks which questions it raises', async () => {
    await openSlots();

    expect(screen.queryByText(/Choose questions/)).not.toBeOnTheScreen();
    expect(screen.queryByText('ASKS WHEN IT COMES ROUND')).not.toBeOnTheScreen();
  });

  it('still asks for how close a place counts nowhere on this screen', async () => {
    actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();
    await fireEvent.press(screen.getByLabelText(/^Places/));

    // It is asked on the question that fires at the place, which is the only
    // screen that asks for it.
    expect(screen.queryByLabelText(/metres/)).not.toBeOnTheScreen();
    expect(screen.queryByText('How close counts')).not.toBeOnTheScreen();
  });
});
