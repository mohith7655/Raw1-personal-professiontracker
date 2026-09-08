import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TriggersScreen } from '../TriggersScreen';
import { actions, getState, unloadStore } from '../../store';
import { triggerLive } from '../../lib/triggers';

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
  it('offers both lists on one page, and no way to build a trigger', async () => {
    actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();

    expect(screen.getByText('Triggers')).toBeOnTheScreen();
    // All, Routines, Places — a filter over one page rather than two tabs.
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(screen.getByLabelText(/^All/)).toBeOnTheScreen();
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

/**
 * A trigger belongs to a routine, and now always has one.
 *
 * This screen only ever drew triggers under the routine holding them, and had
 * no heading for the rest — so a trigger in no routine went on firing while
 * being invisible and unmanageable. The question forms no longer offer them
 * loose either, which would have stranded them completely.
 */
describe('triggers that belonged to no routine', () => {
  const loose = (label: string) =>
    actions.addTrigger(label, { kind: 'time', time: '09:00' }, []);

  const routineOf = (label: string) => {
    const trigger = getState().triggers.find((t) => t.label === label);
    return getState().routines.find((r) => r.id === trigger?.routineId);
  };

  it('puts them in one on sight', async () => {
    loose('At 09:00');
    expect(getState().triggers[0].routineId).toBeUndefined();

    await open();

    expect(routineOf('At 09:00')?.label).toBe('My triggers');
  });

  it('leaves them firing exactly as they were', async () => {
    loose('At 09:00');
    await open();

    // A trigger in no routine answers to itself alone; one in a routine
    // answers to the routine too. So the routine that adopts them has to be
    // switched on and run every day, or tidying them up silences them.
    const routine = routineOf('At 09:00')!;
    expect(routine.enabled).toBe(true);
    expect(routine.days).toBeUndefined();
    expect(triggerLive(getState(), getState().triggers[0])).toBe(true);
  });

  it('does not put them in the blocks’ routine, which is usually off', async () => {
    actions.setBreaks({ enabled: false });
    loose('At 09:00');
    await open();

    // `adoptBlocks` gives "My day" the breaks' own switch, and that is off by
    // default — a trigger in a switched-off routine is a silenced trigger.
    expect(routineOf('At 09:00')?.label).not.toBe('My day');
  });

  it('runs once and leaves nothing ungrouped', async () => {
    loose('At 09:00');
    loose('Midday');
    await open();

    expect(getState().triggers.every((t) => !!t.routineId)).toBe(true);
    expect(getState().routines.filter((r) => r.label === 'My triggers')).toHaveLength(1);
    // A second pass finds nothing to do.
    expect(actions.adoptTriggers('My triggers')).toBeNull();
  });

  it('leaves a trigger that already has a routine where it is', async () => {
    const work = actions.addRoutine('Workday')!;
    const trigger = actions.addTrigger('Standup', { kind: 'time', time: '09:30' }, [])!;
    actions.setTriggerRoutine(trigger.id, work.id);

    await open();

    expect(routineOf('Standup')?.label).toBe('Workday');
  });
});

/**
 * What a routine is holding, said one line at a time.
 *
 * A routine has three kinds of contents — questions, time slots and triggers —
 * and only two of them had a section. The triggers were a comma-joined line in
 * the card's footer, clipped at its edge and sharing a `space-between` row
 * with the delete control: eight of them pushed "Keep" and "Delete Routine"
 * off the card, so the confirmation could be started and not safely answered.
 */
describe('the triggers inside a routine', () => {
  const openRoutine = async (label = 'My triggers') => {
    const routine = actions.addRoutine(label)!;
    return { routine, open: async () => {
      await open();
      // The contents live inside the row, which starts shut.
      await fireEvent.press(screen.getByText(label));
    } };
  };

  const put = (routineId: string, label: string, when = '09:00', askIds: string[] = []) => {
    const trigger = actions.addTrigger(label, { kind: 'time', time: when }, askIds)!;
    actions.setTriggerRoutine(trigger.id, routineId);
    return trigger;
  };

  it('gives each trigger a line of its own, saying when it fires', async () => {
    const { routine, open: show } = await openRoutine();
    put(routine.id, 'At 09:00', '09:00');
    put(routine.id, 'Midday', '12:00');
    await show();

    // The names, and what each of them actually does — rather than the two of
    // them joined by a comma and cut off wherever the card ends.
    expect(screen.getByText('At 09:00')).toBeOnTheScreen();
    expect(screen.getByText('Midday')).toBeOnTheScreen();
    expect(screen.getByText('Every day at 09:00')).toBeOnTheScreen();
    expect(screen.getByText('Every day at 12:00')).toBeOnTheScreen();
  });

  it('says how many questions each one carries', async () => {
    const { routine, open: show } = await openRoutine();
    const ask = actions.addAsk('How did it go?', '09:00', 'idea')!;
    put(routine.id, 'At 09:00', '09:00', [ask.id]);
    await show();

    expect(screen.getByText('1 question')).toBeOnTheScreen();
  });

  it('marks a trigger whose questions are gone', async () => {
    const { routine, open: show } = await openRoutine();
    const ask = actions.addAsk('How did it go?', '09:00', 'idea')!;
    put(routine.id, 'At 09:00', '09:00', [ask.id]);
    actions.removeAsk(ask.id);
    await show();

    // A trigger pointing at nothing fires and asks nothing, which is worth
    // saying where the trigger is rather than leaving to be discovered.
    expect(screen.getByText('Its questions are gone')).toBeOnTheScreen();
  });

  it('says so when a routine holds none', async () => {
    const { open: show } = await openRoutine('Workday');
    await show();

    expect(screen.getByText(/None in it\./)).toBeOnTheScreen();
  });

  it('leaves the footer to the delete control alone', async () => {
    const { routine, open: show } = await openRoutine();
    for (const label of ['At 09:00', 'Midday', 'Night', 'Leaving the studio']) {
      put(routine.id, label);
    }
    await show();

    // The line that used to crowd it is gone from the card entirely — the
    // names are up in the section above, one row each.
    expect(
      screen.queryByText('At 09:00, Midday, Night, Leaving the studio'),
    ).not.toBeOnTheScreen();

    // So the confirmation is reachable however many triggers the routine
    // holds: both answers to it are on the card, not pushed past its edge.
    await fireEvent.press(screen.getByText('Delete Routine'));
    expect(screen.getByText('Keep')).toBeOnTheScreen();
    expect(screen.getByText('Delete Routine')).toBeOnTheScreen();
  });
});

/**
 * Deleting a routine, which for a while could not be done at all.
 *
 * The triggers inside used to be set free instead of deleted, and this screen
 * picks up every free trigger on sight — so deleting "My triggers", the routine
 * that pick-up builds, rebuilt it under the same name holding the same triggers
 * before the render was over. The button worked; nothing on screen said so.
 */
describe('deleting a routine', () => {
  const put = (routineId: string, label: string) => {
    const trigger = actions.addTrigger(label, { kind: 'time', time: '09:00' }, [])!;
    actions.setTriggerRoutine(trigger.id, routineId);
    return trigger;
  };

  const remove = async (label: string) => {
    await open();
    await fireEvent.press(screen.getByText(label));
    await fireEvent.press(screen.getByText('Delete Routine'));
    // The second press is the confirmation, and the two share a label.
    await fireEvent.press(screen.getAllByText('Delete Routine')[0]);
  };

  it('takes the triggers in it, so nothing puts the routine straight back', async () => {
    const routine = actions.addRoutine('My triggers')!;
    put(routine.id, 'Night');
    put(routine.id, 'Leaving the studio');

    await remove('My triggers');

    // Gone, and still gone after the pick-up effect has had its render: the
    // triggers left with it, so there is nothing loose for it to be rebuilt
    // around. ("My day" is the blocks' own routine, adopted on every mount.)
    expect(getState().routines.some((r) => r.label === 'My triggers')).toBe(false);
    expect(getState().triggers).toHaveLength(0);
    expect(screen.queryByText('My triggers')).not.toBeOnTheScreen();
  });

  it('takes its time slots too, and leaves other routines alone', async () => {
    const routine = actions.addRoutine('Workday')!;
    actions.addBreakSlot('07:30', 0, 'Work time', routine.id);
    const other = actions.addRoutine('Weekend')!;
    const kept = put(other.id, 'Lie in');

    await remove('Workday');

    expect(getState().routines.some((r) => r.label === 'Workday')).toBe(false);
    expect(getState().routines.some((r) => r.label === 'Weekend')).toBe(true);
    expect(getState().breaks.slots.some((s) => s.label === 'Work time')).toBe(false);
    expect(getState().triggers.map((t) => t.id)).toEqual([kept.id]);
  });

  it('says what goes with it before it asks', async () => {
    const routine = actions.addRoutine('Workday')!;
    put(routine.id, 'Night');
    actions.addBreakSlot('07:30', 0, 'Work time', routine.id);

    await open();
    await fireEvent.press(screen.getByText('Workday'));
    await fireEvent.press(screen.getByText('Delete Routine'));

    // A control labelled "Delete Routine" that deletes a trigger and a time
    // slot as well has to say so while there is still a way back.
    expect(screen.getByText('1 trigger and 1 time slot in it will go too.')).toBeOnTheScreen();
  });

  it('leaves the questions filed to it, which outlive it', async () => {
    const routine = actions.addRoutine('Workday')!;
    const ask = actions.addAsk('How did it go?', '09:00', 'idea')!;
    actions.updateAsk(ask.id, { routineId: routine.id });

    await remove('Workday');

    // A question is filed to a routine, not held inside it: it goes back to
    // being asked by the clock rather than away. See `routineSilences`.
    expect(getState().asks.find((a) => a.id === ask.id)).toBeDefined();
  });
});
