import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('../../notify', () => ({
  armDeadline: async () => {},
  cancelDeadline: async () => {},
  cancelFollowUp: async () => {},
  settleTask: async () => {},
}));

import { EntryActions } from '../EntryActions';
import { buildTimeline } from '../../lib/timeline';
import { actions, getState, unloadStore } from '../../store';

beforeEach(async () => {
  await unloadStore();
});

describe('an existing journal entry as an object', () => {
  it('stages an additional note and checkable bullets until Save', async () => {
    actions.addIdea('Plan the launch');
    const event = buildTimeline(getState()).find((item) => item.kind === 'Idea')!;
    await render(<EntryActions event={event} onClose={() => {}} />);

    await fireEvent.changeText(screen.getByLabelText('Additional note'), 'Start with research.');
    await fireEvent.press(screen.getByLabelText('Add checklist item'));
    await fireEvent.changeText(screen.getByLabelText('Checklist item'), 'Define the audience');
    await fireEvent.press(screen.getByLabelText('Check Define the audience'));

    // No partial change leaks out of an editor that still has Cancel.
    expect(getState().ideas[0].aside).toBeUndefined();
    expect(getState().ideas[0].checklist).toBeUndefined();

    await fireEvent.press(screen.getByText('Save changes'));

    await waitFor(() =>
      expect(getState().ideas[0]).toEqual(
        expect.objectContaining({
          aside: 'Start with research.',
          checklist: [{ id: expect.any(String), text: 'Define the audience', checked: true }],
        }),
      ),
    );
  });

  it('keeps filing first and the supporting properties below it', async () => {
    actions.addIdea('Plan the launch');
    const work = actions.addTag('Work', 'box', '#111')!;
    const event = buildTimeline(getState()).find((item) => item.kind === 'Idea')!;
    await render(<EntryActions event={event} onClose={() => {}} />);

    expect(screen.getByText('FILED UNDER')).toBeOnTheScreen();
    expect(screen.getByLabelText('Category Work')).toBeOnTheScreen();
    expect(screen.getByLabelText('Additional note')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Properties'));

    expect(screen.queryByLabelText('Additional note')).not.toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Entry date'), '2026-10-01');
    await fireEvent.changeText(screen.getByLabelText('Entry time'), '09:15');
    await fireEvent.press(screen.getByLabelText('Category Work'));
    await fireEvent.press(screen.getByText('Save changes'));

    await waitFor(() => expect(getState().ideas[0].tagIds).toEqual([work.id]));
    expect(buildTimeline(getState()).find((item) => item.kind === 'Idea')).toEqual(
      expect.objectContaining({ date: '2026-10-01', time: '09:15' }),
    );
  });
});
