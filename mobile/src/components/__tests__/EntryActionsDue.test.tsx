import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

/** The notification scheduler is a phone; the deadline it is handed is not. */
const mockArm = jest.fn(async (_record: unknown) => {});
const mockCancel = jest.fn(async (_remindId?: string, _earlyId?: string) => {});
jest.mock('../../notify', () => ({
  armDeadline: (record: unknown) => mockArm(record),
  cancelDeadline: (remindId?: string, earlyId?: string) => mockCancel(remindId, earlyId),
  cancelFollowUp: async () => {},
  settleTask: async () => {},
}));

import { EntryActions } from '../EntryActions';
import { actions, getState, unloadStore } from '../../store';
import { buildTimeline } from '../../lib/timeline';
import { dayKey } from '../../lib/date';
import { dueAt } from '../../lib/deadline';

/**
 * Changing what a record is owed by, after it is written.
 *
 * The one thing about an entry that could be set exactly once. A deadline was
 * fixed at the moment of writing — `setDue` existed in the store and nothing in
 * the app ever called it — so a task you meant for Tuesday and now need by
 * Friday had to be deleted and typed again. A deadline you cannot change is a
 * deadline you stop setting.
 */
beforeEach(async () => {
  mockArm.mockClear();
  mockCancel.mockClear();
  await unloadStore();
});

const TOMORROW = () => dayKey(new Date(Date.now() + 86_400_000));

/** Opens the sheet on the one task in the journal. */
const openTask = async (extra = {}) => {
  const task = actions.addTask('Send the deck', undefined, undefined, undefined, undefined, extra);
  const event = buildTimeline(getState()).find((e) => e.kind === 'Task')!;
  await render(<EntryActions event={event} onClose={() => {}} />);
  return task;
};

describe('the deadline on a record already written', () => {
  it('offers it on the kinds that can be owed something', async () => {
    await openTask();

    // A meal is a thing that happened and a night is hours off a watch;
    // neither is owed, so neither is asked.
    expect(screen.getByLabelText('Set when it is owed')).toBeOnTheScreen();
  });

  it('does not offer it on a record of something that happened', async () => {
    actions.addMeal('Grain bowl');
    const event = buildTimeline(getState()).find((e) => e.kind === 'Meal')!;
    await render(<EntryActions event={event} onClose={() => {}} />);

    expect(screen.queryByLabelText('Set when it is owed')).not.toBeOnTheScreen();
  });

  it('sets one on a task that never had one', async () => {
    const task = await openTask();

    await fireEvent.press(screen.getByLabelText('Set when it is owed'));
    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));
    await fireEvent.press(screen.getByLabelText('Set the deadline'));
    await fireEvent.press(screen.getByLabelText('Save changes'));

    await waitFor(() => expect(getState().tasks[0].due).toBe(dueAt(TOMORROW())));
    expect(getState().tasks[0].timed).toBe(false);
    expect(mockArm).toHaveBeenCalledWith(
      expect.objectContaining({ id: task.id, due: dueAt(TOMORROW()) }),
    );
  });

  it('takes back the old nudges before arming the new ones', async () => {
    await openTask({
      due: dueAt(dayKey(), '09:00'),
      timed: true,
      early: 30,
      remindId: 'due-1',
      earlyId: 'early-1',
    });

    await fireEvent.press(screen.getByLabelText(/^Due .* — change when it is owed/));
    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));
    await fireEvent.press(screen.getByLabelText('Set the deadline'));
    await fireEvent.press(screen.getByLabelText('Save changes'));

    // A deadline moved with its old notification still queued is the phone
    // announcing an hour the journal no longer believes in.
    await waitFor(() => expect(mockCancel).toHaveBeenCalledWith('due-1', 'early-1'));
  });

  it('does not re-arm what was just taken off', async () => {
    await openTask({ due: dueAt(dayKey(), '09:00'), timed: true, early: 30 });

    await fireEvent.press(screen.getByLabelText(/change when it is owed/));
    await fireEvent.press(await screen.findByLabelText(/^Clear the deadline/));
    await fireEvent.press(screen.getByLabelText('Set the deadline'));
    await fireEvent.press(screen.getByLabelText('Save changes'));

    await waitFor(() => expect(getState().tasks[0]).not.toHaveProperty('due'));
    // Built from the words and the new deadline rather than spread over the
    // old record — a spread would leave the head start that was just removed.
    expect(getState().tasks[0]).not.toHaveProperty('early');
    expect(mockArm.mock.calls[0][0]).not.toHaveProperty('early');
  });

  it('leaves it alone when nothing about it was touched', async () => {
    await openTask({ due: dueAt(TOMORROW()), timed: false });

    // Nothing changed, so the button is the way out rather than a write.
    expect(screen.getByLabelText(/change when it is owed/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Done'));

    expect(mockCancel).not.toHaveBeenCalled();
    expect(mockArm).not.toHaveBeenCalled();
  });

  it('works the same on an idea, which is why it is one control', async () => {
    // An idea with a deadline is an ordinary thing to want, and the journal
    // has always let one carry it.
    actions.addIdea('Pricing note');
    const event = buildTimeline(getState()).find((e) => e.kind === 'Idea')!;
    await render(<EntryActions event={event} onClose={() => {}} />);

    await fireEvent.press(screen.getByLabelText('Set when it is owed'));
    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));
    await fireEvent.press(screen.getByLabelText('Set the deadline'));
    await fireEvent.press(screen.getByLabelText('Save changes'));

    await waitFor(() => expect(getState().ideas[0].due).toBe(dueAt(TOMORROW())));
  });

  it('writes nothing when the sheet is cancelled', async () => {
    await openTask();

    await fireEvent.press(screen.getByLabelText('Set when it is owed'));
    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));
    await fireEvent.press(screen.getByLabelText('Set the deadline'));
    // Staged like the words, and dropped by the same tap outside — otherwise
    // the deadline would be the one thing on this sheet closing does not undo.
    await fireEvent.press(screen.getByLabelText('Close without saving'));

    expect(getState().tasks[0]).not.toHaveProperty('due');
  });
});
