import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { FilingPicker } from '../FilingPicker';
import type { Tag } from '../../types';

/**
 * One label at a time, on purpose.
 *
 * The list of labels used to stay live for as long as the row was open, which
 * is a row of one-tap words sitting under the thumb that scrolls the card. A
 * label taken by accident is silent — the word your finger covers is the word
 * that moved — and it files the entry somewhere nobody chose. So the list
 * shuts behind the first pick and a ＋ asks for the next one.
 */
const cat = (id: string, label: string): Tag => ({
  id,
  label,
  icon: 'box',
  color: '#111',
  kind: 'category',
});

const tag = (id: string, label: string, parentId: string): Tag => ({
  id,
  label,
  icon: 'tag',
  color: '#222',
  kind: 'tag',
  parentId,
});

const HEALTH = cat('c1', 'Health');
const SLEEP = tag('t1', 'Sleep', 'c1');
const MOVEMENT = tag('t2', 'Movement', 'c1');

/** The picker, driven as a caller drives it: state in, toggles back out. */
function Harness({ start = [] as string[] }) {
  const [tagIds, setTagIds] = React.useState<string[]>(start);
  const [categoryId, setCategoryId] = React.useState<string | undefined>(HEALTH.id);
  return (
    <FilingPicker
      categories={[HEALTH]}
      tags={[SLEEP, MOVEMENT]}
      categoryId={categoryId}
      tagIds={tagIds}
      locked={false}
      onCategory={setCategoryId}
      onToggleTag={(id) =>
        setTagIds((on) => (on.includes(id) ? on.filter((t) => t !== id) : [...on, id]))
      }
    />
  );
}

describe('picking labels one at a time', () => {
  it('offers the whole list while nothing is filed', async () => {
    await render(<Harness />);

    expect(screen.getByLabelText('Tag Sleep')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tag Movement')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Add another tag')).not.toBeOnTheScreen();
  });

  it('shuts the list behind a ＋ once one is taken', async () => {
    await render(<Harness />);

    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    // The one that is on stays drawn — it is the answer. The rest go away.
    expect(screen.getByLabelText('Tag Sleep')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Movement')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Add another tag')).toBeOnTheScreen();
  });

  it('opens it again on ＋, and takes a second label', async () => {
    await render(<Harness />);

    await fireEvent.press(screen.getByLabelText('Tag Sleep'));
    await fireEvent.press(screen.getByLabelText('Add another tag'));
    expect(screen.getByLabelText('Tag Movement')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Tag Movement'));

    // And shuts again behind it: three labels is three presses of ＋, which is
    // the point — the second one is a decision, asked for once each time.
    expect(screen.getByLabelText('Add another tag')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tag Sleep')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tag Movement')).toBeOnTheScreen();
  });

  it('closes a list opened by mistake', async () => {
    await render(<Harness />);

    await fireEvent.press(screen.getByLabelText('Tag Sleep'));
    await fireEvent.press(screen.getByLabelText('Add another tag'));
    await fireEvent.press(screen.getByLabelText('Done adding tags'));

    expect(screen.queryByLabelText('Tag Movement')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Add another tag')).toBeOnTheScreen();
  });

  it('opens the list again when the last label comes off', async () => {
    await render(<Harness />);

    await fireEvent.press(screen.getByLabelText('Tag Sleep'));
    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    // Back to nothing filed, which is the state the open list belongs to.
    expect(screen.getByLabelText('Tag Movement')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Add another tag')).not.toBeOnTheScreen();
  });

  it('refuses the ＋ when there is nothing left to add', async () => {
    await render(<Harness start={[SLEEP.id, MOVEMENT.id]} />);

    expect(screen.getByLabelText('Add another tag')).toBeDisabled();
    expect(screen.getByText('No other tags here')).toBeOnTheScreen();
  });
});

/**
 * Filing picks; it does not write the vocabulary.
 *
 * A ⋮ on each line used to open the tag manager over the answer being written
 * — "rename this heading, everywhere, for everything" one slip away from "file
 * this under it", with nothing afterwards to say which had happened.
 */
describe('what the picker cannot do', () => {
  it('offers no way to make, rename or delete anything', async () => {
    await render(<Harness />);

    expect(screen.queryByLabelText('Manage tags')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Manage categories')).not.toBeOnTheScreen();
  });
});

/**
 * A heading with nothing under it.
 *
 * Narrowing the labels to the chosen heading is what stops two Sleeps — one
 * under Health, one under Work — from looking alike. Narrowing a list of
 * nothing protects nobody from anything, though; it just ends the row. "No
 * tags under Idea yet" is a sentence with no next step in it, on a card whose
 * only purpose is to be answered, and the way out was to abandon the entry,
 * go to the Tags screen, make a label, and come back.
 */
describe('a category with no labels of its own', () => {
  const IDEA = cat('c2', 'Idea');

  /** Two headings, and every label belonging to the first of them. */
  function Empty({ start = [] as string[] }) {
    const [tagIds, setTagIds] = React.useState<string[]>(start);
    const [categoryId, setCategoryId] = React.useState<string | undefined>(IDEA.id);
    return (
      <FilingPicker
        categories={[HEALTH, IDEA]}
        tags={[SLEEP, MOVEMENT]}
        categoryId={categoryId}
        tagIds={tagIds}
        locked={false}
        onCategory={setCategoryId}
        onToggleTag={(id) =>
          setTagIds((on) => (on.includes(id) ? on.filter((t) => t !== id) : [...on, id]))
        }
      />
    );
  }

  it('offers every label there is, rather than a dead end', async () => {
    await render(<Empty />);

    expect(screen.getByLabelText('Tag Sleep')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tag Movement')).toBeOnTheScreen();
    expect(screen.queryByText(/No tags under/)).not.toBeOnTheScreen();
  });

  it('files a borrowed label the same as any other', async () => {
    await render(<Empty />);

    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    // Chosen, and shown as chosen — one tap to take off again if it was wrong.
    expect(screen.getByLabelText('Tag Sleep')).toBeOnTheScreen();
  });

  it('goes back to narrowing the moment the heading has one of its own', async () => {
    // The fallback is for an empty heading, not a way around the narrowing:
    // Idea owning a single label must hide Health's again, or two Sleeps
    // under two headings go back to looking alike.
    const OWN = tag('t3', 'Spark', IDEA.id);
    await render(
      <FilingPicker
        categories={[HEALTH, IDEA]}
        tags={[SLEEP, MOVEMENT, OWN]}
        categoryId={IDEA.id}
        tagIds={[]}
        locked={false}
        onCategory={() => {}}
        onToggleTag={() => {}}
      />,
    );

    expect(screen.getByLabelText('Tag Spark')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Sleep')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Movement')).not.toBeOnTheScreen();
  });

  it('keeps a label already on the entry when the heading narrows past it', async () => {
    // Filed under Health's Sleep, then moved to Idea, which has its own
    // labels. Sleep is still filing the entry, and a label you cannot see is
    // worse than one you can.
    const OWN = tag('t3', 'Spark', IDEA.id);
    await render(
      <FilingPicker
        categories={[HEALTH, IDEA]}
        tags={[SLEEP, MOVEMENT, OWN]}
        categoryId={IDEA.id}
        tagIds={[SLEEP.id]}
        locked={false}
        onCategory={() => {}}
        onToggleTag={() => {}}
      />,
    );

    expect(screen.getByLabelText('Tag Sleep')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Movement')).not.toBeOnTheScreen();
  });

  it('still says so when the journal holds no labels at all', async () => {
    await render(
      <FilingPicker
        categories={[IDEA]}
        tags={[]}
        categoryId={IDEA.id}
        tagIds={[]}
        locked={false}
        onCategory={() => {}}
        onToggleTag={() => {}}
      />,
    );

    // A fact about the journal rather than about the heading, so it is the
    // one sentence left for an empty lane.
    expect(screen.getAllByText(/No tags yet/).length).toBeGreaterThan(0);
  });
});

/**
 * Where the way to add the next label sits.
 *
 * Once something is chosen the list of labels shuts and leaves a ＋ in its
 * place. That control is two chips wide, and it was being sent to a line of
 * its own — a whole row spent saying "Add another", with the way to add a
 * second label further from the first than the first was from the heading.
 * The open list still needs its own line; the shut ＋ does not.
 */
describe('the ＋ that adds another label', () => {
  it('sits on the same row as the labels it adds to', async () => {
    await render(<Harness start={[SLEEP.id]} />);

    const plus = screen.getByLabelText('Add another tag');
    const chip = screen.getByLabelText('Tag Sleep');

    // Same lane: walking up from each lands on the row the heading is on.
    const laneOf = (node: { parent: unknown }) => {
      let at = node as { parent: (typeof node | null) & { props?: { testID?: string } } } | null;
      while (at) {
        if ((at as { props?: { testID?: string } }).props?.testID === 'filing-lane') return at;
        at = (at as { parent: typeof at }).parent;
      }
      return null;
    };

    expect(laneOf(plus as never)).not.toBeNull();
    expect(laneOf(plus as never)).toBe(laneOf(chip as never));
  });

  it('gives the list its own line once it is actually open', async () => {
    await render(<Harness start={[SLEEP.id]} />);

    await fireEvent.press(screen.getByLabelText('Add another tag'));

    // A scroller of every remaining label cannot share the row with the chips:
    // two of them leave it a few points wide, which is a control you can see
    // and cannot use. So the open list drops below and the ＋ is gone.
    expect(screen.getByLabelText('Tag Movement')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Add another tag')).not.toBeOnTheScreen();
  });

  it('comes back inline once a label has been taken', async () => {
    await render(<Harness start={[SLEEP.id]} />);
    await fireEvent.press(screen.getByLabelText('Add another tag'));

    await fireEvent.press(screen.getByLabelText('Tag Movement'));

    // Shut behind each pick, so a third label is a third deliberate press.
    expect(screen.getByLabelText('Add another tag')).toBeOnTheScreen();
  });
});
