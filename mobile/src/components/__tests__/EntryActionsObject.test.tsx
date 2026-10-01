import React from 'react';
import { StyleSheet } from 'react-native';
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

    // No partial change leaks out of an editor that can still be closed unsaved.
    expect(getState().ideas[0].aside).toBeUndefined();
    expect(getState().ideas[0].checklist).toBeUndefined();

    await fireEvent.press(screen.getByLabelText('Save changes'));

    await waitFor(() =>
      expect(getState().ideas[0]).toEqual(
        expect.objectContaining({
          aside: 'Start with research.',
          checklist: [{ id: expect.any(String), text: 'Define the audience', checked: true }],
        }),
      ),
    );
  });

  /**
   * One page, not two. Filing at the top, the rest of what the record *is* as
   * a row of glyphs under it, and the words below both — the editor used to
   * hide half of itself behind a Properties tab, so the date and the sentence
   * could not be seen at once.
   */
  it('keeps filing first, the properties beside it, and the words on the same page', async () => {
    actions.addIdea('Plan the launch');
    const work = actions.addTag('Work', 'box', '#111')!;
    const event = buildTimeline(getState()).find((item) => item.kind === 'Idea')!;
    await render(<EntryActions event={event} onClose={() => {}} />);

    // The shared picker, on its one row — not a heading of this sheet's — and
    // above the kind and the date the sheet is headed with.
    expect(screen.getByText('Categories')).toBeOnTheScreen();
    expect(screen.getByLabelText('Category Work')).toBeOnTheScreen();
    expect(screen.getByLabelText('Additional note')).toBeOnTheScreen();
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('Category Work')).toBeLessThan(tree.indexOf('"Idea"'));

    // The hour is behind its own glyph, and opening it takes nothing away.
    expect(screen.queryByLabelText('Entry date')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText(/^Date and time:/));
    expect(screen.getByLabelText('Additional note')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Entry date'), '2026-10-01');
    await fireEvent.changeText(screen.getByLabelText('Entry time'), '09:15');
    await fireEvent.press(screen.getByLabelText('Category Work'));
    await fireEvent.press(screen.getByLabelText('Save changes'));

    await waitFor(() => expect(getState().ideas[0].tagIds).toEqual([work.id]));
    expect(buildTimeline(getState()).find((item) => item.kind === 'Idea')).toEqual(
      expect.objectContaining({ date: '2026-10-01', time: '09:15' }),
    );
  });
});

/**
 * The foot of the sheet, as one line.
 *
 * The record's own controls — its date, its place, making a task of it — on
 * the left, and the bin and the tick on the right of the same line, the
 * owner's call. They were two rows, the pills centred on one of their own
 * under the glyphs. If they parted again, the sheet would spend a second row
 * on two buttons that fit beside the first.
 */
describe('the foot of an entry sheet', () => {
  it('ends the controls’ line with the bin and the tick', async () => {
    actions.addIdea('Plan the launch');
    const event = buildTimeline(getState()).find((item) => item.kind === 'Idea')!;
    await render(<EntryActions event={event} onClose={() => {}} />);

    type Node = { parent: Node | null; props: { style?: unknown } };
    const ancestors = (node: Node) => {
      const out: Node[] = [];
      for (let at = node.parent; at; at = at.parent) out.push(at);
      return out;
    };
    const task = ancestors(screen.getByLabelText('Make a task out of this') as unknown as Node);
    const done = ancestors(screen.getByLabelText('Done') as unknown as Node);
    const shared = task.find((node) => done.includes(node))!;

    // The nearest thing both sit in is the footer line itself, laid out as a row.
    const { StyleSheet } = jest.requireActual('react-native');
    expect(StyleSheet.flatten(shared.props.style)?.flexDirection).toBe('row');

    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn.indexOf('Make a task out of this')).toBeLessThan(drawn.indexOf('Delete this entry'));
  });

  /**
   * The four glyphs, the bin and the tick, on one line — the owner's call,
   * 30 Sep. At their full size they did not fit a phone's sheet and the pills
   * wrapped onto a line of their own; beside the tools they are the compact
   * size, as the glyphs are 36 across.
   */
  it('draws the bin and the tick compact, to share the tools’ line', async () => {
    actions.addIdea('Plan the launch');
    const event = buildTimeline(getState()).find((item) => item.kind === 'Idea')!;
    await render(<EntryActions event={event} onClose={() => {}} />);

    const heightOf = (label: string) =>
      (StyleSheet.flatten(screen.getByLabelText(label).props.style) ?? {}).height;
    expect(heightOf('Delete this entry')).toBe(36);
    expect(heightOf('Done')).toBe(36);
    expect(heightOf('Add a location')).toBe(36);
  });
});
