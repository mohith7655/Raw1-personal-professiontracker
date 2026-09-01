import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TagRow } from '../TagRow';
import type { Tag } from '../../types';

/**
 * A tag is only made once its category has been chosen.
 *
 * What these cover is not "a tag has a parent" — it is that nothing picks the
 * parent except the user. The row used to fall through to `categories[0]`, so
 * a tag typed in a hurry was filed under whichever heading happened to be
 * first and nothing on screen said which one. A tag means different things
 * under different headings, which makes a silent wrong answer worse than no
 * answer, so the Add button waits.
 */

const cat = (id: string, label: string): Tag => ({
  id,
  label,
  icon: 'box',
  color: '#111',
  kind: 'category',
});

const tag = (id: string, label: string, parentId?: string): Tag => ({
  id,
  label,
  icon: 'tag',
  color: '#222',
  kind: 'tag',
  ...(parentId ? { parentId } : {}),
});

const HEALTH = cat('c1', 'Health');
const WORK = cat('c2', 'Work');
const CARDIO = tag('t1', 'Cardio', 'c1');

/** A made tag, as `store.addTag` hands one back. */
const MADE = tag('t9', 'Stretching', 'c1');

async function setup(overrides: Partial<React.ComponentProps<typeof TagRow>> = {}) {
  const onCreate = jest.fn(() => MADE);
  const onToggle = jest.fn();
  await render(
    <TagRow
      tags={[CARDIO]}
      chosen={[]}
      onToggle={onToggle}
      onCreate={onCreate}
      categories={[HEALTH, WORK]}
      {...overrides}
    />,
  );
  return { onCreate, onToggle };
}

/** Opens the composer, and optionally types a name into it. */
async function compose(name?: string) {
  await fireEvent.press(screen.getByLabelText('Make a new tag'));
  if (name !== undefined) {
    await fireEvent.changeText(screen.getByLabelText('Name of the new tag'), name);
  }
}

const pick = (label: string) => fireEvent.press(screen.getByLabelText(label));
const addButton = () => screen.getByText('Add Tag');
const add = () => fireEvent.press(addButton());

describe('TagRow — making a tag', () => {
  it('asks for a category, and says so, before anything is typed', async () => {
    await setup();
    await compose();

    expect(screen.getByText('PICK A CATEGORY FOR THIS TAG')).toBeOnTheScreen();
    expect(screen.queryByText('CATEGORY FOR THIS TAG')).not.toBeOnTheScreen();
  });

  it('starts with no category chosen for you', async () => {
    await setup();
    await compose();

    // The regression this exists for: the first category used to come up lit,
    // which reads as an answer and files the tag whether or not it was read.
    expect(screen.getByLabelText('File under Health')).not.toBeSelected();
    expect(screen.getByLabelText('File under Work')).not.toBeSelected();
    expect(screen.getByLabelText('File under no category')).not.toBeSelected();
  });

  it('holds the Add button shut while only the name is answered', async () => {
    const { onCreate } = await setup();
    await compose('Stretching');

    expect(addButton()).toBeDisabled();
    await add();
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('holds it shut while only the category is answered', async () => {
    const { onCreate } = await setup();
    await compose();
    await pick('File under Health');

    expect(addButton()).toBeDisabled();
    await add();
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('files the tag under the category that was picked', async () => {
    const { onCreate, onToggle } = await setup();
    await compose('Stretching');
    await pick('File under Work');

    expect(screen.getByText('CATEGORY FOR THIS TAG')).toBeOnTheScreen();
    expect(screen.getByLabelText('File under Work')).toBeSelected();
    expect(addButton()).not.toBeDisabled();

    await add();
    expect(onCreate).toHaveBeenCalledWith('Stretching', 'c2');
    // The tag it just made goes onto the thing being edited, or making one from
    // here was a trip to the Tags screen with extra steps.
    expect(onToggle).toHaveBeenCalledWith('t9');
  });

  it('treats None as an answer, and files nowhere', async () => {
    const { onCreate } = await setup();
    await compose('Stretching');
    await pick('File under no category');

    expect(addButton()).not.toBeDisabled();
    await add();
    // Undefined, not the first category: "nowhere" has to survive the trip.
    expect(onCreate).toHaveBeenCalledWith('Stretching', undefined);
  });

  it('asks again for the next tag rather than reusing the last answer', async () => {
    const { onCreate } = await setup();
    await compose('First');
    await pick('File under Health');
    await add();
    expect(onCreate).toHaveBeenCalledWith('First', 'c1');

    await compose('Second');
    expect(screen.getByText('PICK A CATEGORY FOR THIS TAG')).toBeOnTheScreen();
    expect(addButton()).toBeDisabled();
  });

  it('does not ask when there is nothing to choose between', async () => {
    const { onCreate } = await setup({ categories: [] });
    await compose('Stretching');

    // No categories yet is not a question, so a name is the whole answer.
    expect(screen.queryByText('PICK A CATEGORY FOR THIS TAG')).not.toBeOnTheScreen();
    expect(addButton()).not.toBeDisabled();

    await add();
    expect(onCreate).toHaveBeenCalledWith('Stretching', undefined);
  });

  it('refuses a name that is only whitespace, category or no category', async () => {
    const { onCreate } = await setup();
    await compose('   ');
    await pick('File under Health');

    expect(addButton()).toBeDisabled();
    await add();
    expect(onCreate).not.toHaveBeenCalled();
  });
});

describe('what a tag is filed under', () => {
  it('announces the heading without printing it on the chip', async () => {
    await setup();

    // A tag only means anything inside its own category — two people can both
    // have "Sleep", one under Health and one under Work — so the heading is
    // still said. It is no longer drawn as a second line: these chips match
    // the filter chips at the top of the Questions page, which are one line,
    // and the same tag reading as two different objects depending on where
    // you met it was the thing worth fixing.
    expect(screen.getByLabelText('Cardio, under Health')).toBeOnTheScreen();
    expect(screen.queryByText('Health')).not.toBeOnTheScreen();
  });

  it('still says which tags are filed nowhere', async () => {
    await setup({ tags: [tag('t2', 'Loose')] });

    expect(screen.getByLabelText('Loose, uncategorised')).toBeOnTheScreen();
    expect(screen.queryByText('N/A')).not.toBeOnTheScreen();
  });

  it('shows a count beside the name when it is given one', async () => {
    await setup({ counts: new Map([['t1', 4]]) });

    // The same figure the filter chips show, so a tag reads the same in both
    // places. Absent where no counts are passed — inside a check-in the
    // number would be a fact about a screen you are not on.
    expect(screen.getByText('4')).toBeOnTheScreen();
  });

  it('reads the heading off the list it is given, not off the chip', async () => {
    // Callers that pass every tag rather than a categories list still resolve
    // it — the parent is in `tags` for those, and both lookups are tried.
    await setup({ tags: [HEALTH, CARDIO], categories: undefined });

    expect(screen.getByLabelText('Cardio, under Health')).toBeOnTheScreen();
  });
});
