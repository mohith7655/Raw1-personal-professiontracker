import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { EntryActions } from '../EntryActions';
import { actions, getState, unloadStore } from '../../store';
import { buildTimeline } from '../../lib/timeline';

/**
 * Correcting a night from the row that shows it.
 *
 * The sheet could change the hours' note and delete the record, and the two
 * scales — the half a watch cannot report — were the one thing it printed and
 * could not edit. A night rated in a hurry, or not rated at all because the
 * check-in was skipped, had nowhere to be revisited from.
 */
beforeEach(() => {
  unloadStore();
});

const DATE = '2026-09-10';

const openNight = async () => {
  actions.logSleep(8.3, 1, DATE);
  const event = buildTimeline(getState()).find((e) => e.kind === 'Sleep')!;
  const onClose = jest.fn();
  await render(<EntryActions event={event} onClose={onClose} />);
  return { onClose };
};

const nightFeel = () => getState().nights.find((n) => n.date === DATE)?.feel;

describe('the two scales on a night', () => {
  it('offers both, where only the note used to be', async () => {
    await openNight();

    expect(screen.getByLabelText('Mood: Okay')).toBeOnTheScreen();
    expect(screen.getByLabelText('Energy: Okay')).toBeOnTheScreen();
  });

  it('writes them on Save', async () => {
    await openNight();

    await fireEvent.press(screen.getByLabelText('Mood: Good'));
    await fireEvent.press(screen.getByLabelText('Energy: Low'));
    await fireEvent.press(screen.getByLabelText('Save changes'));

    expect(nightFeel()).toMatchObject({ mood: 4, energy: 2 });
  });

  it('opens on what the night already says', async () => {
    actions.logSleep(8.3, 1, DATE);
    actions.setNightFeel(DATE, { mood: 5 });
    const event = buildTimeline(getState()).find((e) => e.kind === 'Sleep')!;
    await render(<EntryActions event={event} onClose={() => {}} />);

    // The row draws a face, and a face cannot be read back as its number —
    // so the sheet reads the night rather than the row.
    expect(screen.getByLabelText('Mood: Great').props.accessibilityState).toMatchObject({
      selected: true,
    });
    // And the one nobody answered opens unanswered rather than guessing.
    expect(screen.getByLabelText('Energy: Okay').props.accessibilityState).toMatchObject({
      selected: false,
    });
  });

  it('leaves the night alone when closed without saving', async () => {
    const { onClose } = await openNight();

    await fireEvent.press(screen.getByLabelText('Mood: Good'));
    await fireEvent.press(screen.getByLabelText('Close without saving'));

    // A close that put back the note and kept the mood would be a way out
    // that undoes only some of what you did.
    expect(nightFeel()?.mood).toBeUndefined();
    expect(onClose).toHaveBeenCalled();
  });

  it('wakes the Save tick, which a night with no note could not', async () => {
    await openNight();
    expect(screen.getByLabelText('Done')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Energy: Max'));
    expect(screen.getByLabelText('Save changes')).toBeOnTheScreen();
  });

  it('takes a scale back off, since an answer given by accident needs a way out', async () => {
    actions.logSleep(8.3, 1, DATE);
    actions.setNightFeel(DATE, { mood: 4, energy: 4 });
    const event = buildTimeline(getState()).find((e) => e.kind === 'Sleep')!;
    await render(<EntryActions event={event} onClose={() => {}} />);

    // Tapping the chosen face again clears it — see `FeelScale`.
    await fireEvent.press(screen.getByLabelText('Mood: Good'));
    await fireEvent.press(screen.getByLabelText('Save changes'));

    expect(nightFeel()?.mood).toBeUndefined();
    expect(nightFeel()?.energy).toBe(4);
  });

  it('offers nothing of the sort on a record that is not a night', async () => {
    actions.addIdea('A thought', DATE);
    const event = buildTimeline(getState()).find((e) => e.kind === 'Idea')!;
    await render(<EntryActions event={event} onClose={() => {}} />);

    // An idea is a sentence somebody wrote; it has no night to have left them
    // feeling anything.
    expect(screen.getByLabelText('Entry wording')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Mood: Okay')).not.toBeOnTheScreen();
  });
});
