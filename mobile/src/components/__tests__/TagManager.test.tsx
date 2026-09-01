import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TagManager } from '../TagManager';
import { actions, getState, unloadStore } from '../../store';

/**
 * The whole list, with what each label is on.
 *
 * The filter strips scroll, so they can show a few chips and no usage at all.
 * This is the other view: everything, vertical, each row saying how many
 * questions it is on and editable where it sits.
 */
beforeEach(() => {
  unloadStore();
});

const open = () => render(<TagManager onClose={() => {}} />);

const tagNamed = (label: string) => getState().tags.find((t) => t.label === label);

describe('the tag manager', () => {
  it('shows every category and tag with what it is used on', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Gym', 'tag', '#222', health.id);
    const ask = actions.addAsk('How was your workout?', '20:00', 'task');
    actions.updateAsk(ask.id, { categoryId: health.id });

    await open();

    // The count is the point of this view — a chip can only say the name.
    expect(screen.getByLabelText('Edit category Health — 1 question')).toBeOnTheScreen();
    // And a label nothing uses says so rather than showing a bare 0, which
    // reads as a number you failed to understand.
    expect(screen.getByLabelText('Edit tag Gym — Not used yet')).toBeOnTheScreen();
  });

  it('lists tags nobody filed under a heading of their own', async () => {
    // Pickable everywhere the others are, so a list that hid them would be
    // lying about what you have.
    actions.addTag('Loose', 'tag', '#333');
    await open();

    expect(screen.getByText('No category')).toBeOnTheScreen();
    expect(screen.getByLabelText('Edit tag Loose — Not used yet')).toBeOnTheScreen();
  });

  it('adds a tag under the category it was opened from', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    await open();

    await fireEvent.press(screen.getByLabelText('Add a tag under Health'));
    await fireEvent.changeText(
      screen.getByLabelText('Name for the new tag under Health'),
      'Stretching',
    );
    await fireEvent.press(screen.getByLabelText('Add this tag'));

    expect(tagNamed('Stretching')?.parentId).toBe(health.id);
  });

  it('renames a category, and refuses a name already taken', async () => {
    actions.addTag('Helth', 'box', '#111');
    actions.addTag('Work', 'box', '#222');
    await open();

    await fireEvent.press(screen.getByLabelText('Edit category Helth — Not used yet'));
    await fireEvent.changeText(screen.getByLabelText('New name for this category'), 'Work');
    await fireEvent.press(screen.getByLabelText('Save new name'));

    // Two headings reading "Work" are indistinguishable, so the old name holds.
    expect(tagNamed('Helth')).toBeDefined();

    await fireEvent.changeText(screen.getByLabelText('New name for this category'), 'Health');
    await fireEvent.press(screen.getByLabelText('Save new name'));
    expect(tagNamed('Health')).toBeDefined();
    expect(tagNamed('Helth')).toBeUndefined();
  });

  it('asks twice before deleting, and keeps the tags that were inside', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Gym', 'tag', '#222', health.id);
    await open();

    await fireEvent.press(screen.getByLabelText('Edit category Health — Not used yet'));
    await fireEvent.press(screen.getByLabelText('Delete this category'));
    expect(tagNamed('Health')).toBeDefined();

    await fireEvent.press(screen.getByLabelText('Confirm deleting this category'));
    expect(tagNamed('Health')).toBeUndefined();
    // The tag under it was a label of the user's own and survives its grouping.
    expect(tagNamed('Gym')).toBeDefined();
    expect(tagNamed('Gym')?.parentId).toBeUndefined();
  });

  it('makes a category from inside the sheet', async () => {
    await open();

    await fireEvent.press(screen.getByLabelText('Add a category'));
    await fireEvent.changeText(screen.getByLabelText('Name for the new category'), 'Health');
    await fireEvent.press(screen.getByLabelText('Add this category'));

    expect(tagNamed('Health')?.kind).toBe('category');
  });
});
