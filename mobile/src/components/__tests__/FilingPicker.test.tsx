import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { FilingPicker } from '../FilingPicker';
import { ScreenHeader } from '../ScreenHeader';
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
/** A third, for the runs that need one left over after two are taken. */
const MEAL = tag('t3', 'Meal', 'c1');

/** The picker, driven as a caller drives it: state in, toggles back out. */
function Harness({ start = [] as string[], tags = [SLEEP, MOVEMENT], tagsBelow = false }) {
  const [tagIds, setTagIds] = React.useState<string[]>(start);
  const [categoryId, setCategoryId] = React.useState<string | undefined>(HEALTH.id);
  return (
    <FilingPicker
      categories={[HEALTH]}
      tags={tags}
      categoryId={categoryId}
      tagIds={tagIds}
      locked={false}
      tagsBelow={tagsBelow}
      onCategory={setCategoryId}
      onToggleTag={(id) =>
        setTagIds((on) => (on.includes(id) ? on.filter((t) => t !== id) : [...on, id]))
      }
    />
  );
}

/**
 * The category, then its tags beside it, on one row.
 *
 * It was two rows — Categories, and Tags under them — with every tag in the
 * journal on offer before anything said which heading they were being read
 * against. If this stopped holding, the second row would come back.
 */
describe('the category first, its tags beside it', () => {
  function Fresh() {
    const [tagIds, setTagIds] = React.useState<string[]>([]);
    const [categoryId, setCategoryId] = React.useState<string | undefined>();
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

  it('offers only the categories until one is picked', async () => {
    await render(<Fresh />);

    expect(screen.getByText('Categories')).toBeOnTheScreen();
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Sleep')).not.toBeOnTheScreen();
    expect(screen.queryByText('Tags')).not.toBeOnTheScreen();
  });

  it('puts the tags on the category’s own row once it is', async () => {
    await render(<Fresh />);

    await fireEvent.press(screen.getByLabelText('Category Health'));

    const lane = within(screen.getByTestId('filing-lane'));
    expect(lane.getByLabelText('Clear the category Health')).toBeOnTheScreen();
    expect(lane.getByLabelText('Tag Sleep')).toBeOnTheScreen();
    expect(lane.getByLabelText('Tag Movement')).toBeOnTheScreen();
    // The row's own label was the prompt for the choice, and it is made.
    expect(screen.queryByText('Categories')).not.toBeOnTheScreen();
  });

  it('takes the tags away again with the category', async () => {
    await render(<Fresh />);
    await fireEvent.press(screen.getByLabelText('Category Health'));

    await fireEvent.press(screen.getByLabelText('Clear the category Health'));

    expect(screen.queryByLabelText('Tag Sleep')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
  });
});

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
    await render(<Harness tags={[SLEEP, MOVEMENT, MEAL]} />);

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

  it('draws no ＋ when there is nothing left to add', async () => {
    await render(<Harness start={[SLEEP.id, MOVEMENT.id]} />);

    // The ＋ carries no words now, so a dead one would explain nothing.
    expect(screen.queryByLabelText('Add another tag')).not.toBeOnTheScreen();
    expect(screen.queryByText('No other tags here')).not.toBeOnTheScreen();
  });

  it('is the ＋ alone, with its words on its label', async () => {
    await render(<Harness start={[SLEEP.id]} />);

    expect(screen.getByLabelText('Add another tag')).toBeOnTheScreen();
    expect(screen.queryByText('Add another')).not.toBeOnTheScreen();
  });
});

/**
 * Filing picks; it does not rewrite the vocabulary.
 *
 * A ⋮ on each line used to open the tag manager over the answer being written
 * — "rename this heading, everywhere, for everything" one slip away from "file
 * this under it", with nothing afterwards to say which had happened. Making a
 * label is the one thing that came back, and only because it is additive:
 * nothing already filed changes meaning because a new word now exists.
 */
/**
 * Letting the heading go.
 *
 * A label outliving its heading is an orphan — it was only ever offered
 * because of the heading it sits under — so the ✕ on the heading takes the
 * pair. Which it has to do without putting the heading back, and that is the
 * part that was wrong: most hosts keep the heading among the labels in one
 * flat list, and the ✕ walked that list toggling everything in it, heading
 * included.
 */
describe('clearing the heading', () => {
  /** A host that files the way the journal does: one flat list of tag ids. */
  function Flat() {
    const [filed, setFiled] = React.useState<string[]>([HEALTH.id, SLEEP.id]);
    return (
      <>
        <FilingPicker
          categories={[HEALTH]}
          tags={[SLEEP, MOVEMENT]}
          categoryId={filed.find((id) => id === HEALTH.id)}
          tagIds={filed}
          locked={false}
          onCategory={(next) =>
            // The heading among the labels, one at a time — what `withCategory`
            // does for every real host.
            setFiled((on) => [...(next ? [next] : []), ...on.filter((id) => id !== HEALTH.id)])
          }
          onToggleTag={(id) =>
            setFiled((on) => (on.includes(id) ? on.filter((t) => t !== id) : [...on, id]))
          }
        />
        <Text accessibilityLabel="filed">{filed.join(',')}</Text>
      </>
    );
  }

  it('takes the labels with it, and does not put itself back', async () => {
    await render(<Flat />);

    await fireEvent.press(screen.getByLabelText('Clear the category Health'));

    // It used to leave "c1" behind: `onCategory(undefined)` took the heading
    // out of the list and the sweep that followed toggled it straight back in,
    // so the ✕ cleared the labels and left the heading exactly where it was.
    expect(screen.getByLabelText('filed')).toHaveTextContent('');
  });
});

describe('what the picker cannot do', () => {
  it('offers no way to rename or delete anything', async () => {
    await render(<Harness />);

    expect(screen.queryByLabelText('Manage tags')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Manage categories')).not.toBeOnTheScreen();
  });

  it('offers no way to make one either, unless the caller asked for it', async () => {
    await render(<Harness />);

    expect(screen.queryByLabelText('Make a new tag')).not.toBeOnTheScreen();
  });
});

/**
 * Making the word you meant, without leaving what you were writing.
 *
 * The ＋ used to lead one place: back into the list of what already exists.
 * Once every label under the heading was on, it went dead and said "No other
 * tags here" — a sentence with no next step in it, at the exact moment
 * somebody most wants a new word. The way out was to abandon the entry, go to
 * the Tags screen, make the label, and come back to whatever survived.
 */
describe('making a label from the picker', () => {
  /** The same harness, with a vocabulary that can be added to. */
  function Making({ start = [] as string[], tags = [SLEEP, MOVEMENT] }) {
    const [made, setMade] = React.useState<Tag[]>([]);
    const [tagIds, setTagIds] = React.useState<string[]>(start);
    return (
      <FilingPicker
        categories={[HEALTH]}
        tags={[...tags, ...made]}
        categoryId={HEALTH.id}
        tagIds={tagIds}
        locked={false}
        onCategory={() => {}}
        onToggleTag={(id) =>
          setTagIds((on) => (on.includes(id) ? on.filter((t) => t !== id) : [...on, id]))
        }
        onCreateTag={(label) => {
          const next = tag(`new-${label}`, label, HEALTH.id);
          setMade((had) => [...had, next]);
          return next;
        }}
      />
    );
  }

  it('offers the way to one at the end of the list', async () => {
    await render(<Making />);

    // Last, and after the words it is offering one more of.
    expect(screen.getByLabelText('Make a new tag')).toBeOnTheScreen();
  });

  it('makes the word that was typed, and puts it on', async () => {
    await render(<Making />);

    await fireEvent.press(screen.getByLabelText('Make a new tag'));
    await fireEvent.changeText(screen.getByLabelText('Name of the new tag'), 'Rota');
    await fireEvent.press(screen.getByLabelText('Make it and put it on'));

    // On the entry, drawn as an answer rather than as something still to pick.
    expect(await screen.findByLabelText('Tag Rota')).toBeOnTheScreen();
  });

  it('will not make a word out of nothing', async () => {
    await render(<Making />);

    await fireEvent.press(screen.getByLabelText('Make a new tag'));

    expect(screen.getByLabelText('Make it and put it on')).toBeDisabled();
  });

  it('keeps the ＋ alive when there is nothing left to pick', async () => {
    await render(<Making start={[SLEEP.id, MOVEMENT.id]} />);

    // The moment somebody most wants a new word is the moment the old ＋ went
    // dead. Its label says what it now does.
    expect(screen.getByLabelText('Make a new tag')).toBeEnabled();
  });

  it('goes straight to the field when the list has nothing in it', async () => {
    await render(<Making start={[SLEEP.id, MOVEMENT.id]} />);

    // Pressing ＋ and being shown an empty list is the dead end again, one tap
    // further in.
    await fireEvent.press(screen.getByLabelText('Make a new tag'));

    expect(await screen.findByLabelText('Name of the new tag')).toBeOnTheScreen();
  });

  it('offers it on a journal with no labels in it at all', async () => {
    await render(<Making tags={[]} />);

    expect(screen.getByLabelText('Make a new tag')).toBeOnTheScreen();
  });

  it('leaves the field open when the name cannot be used', async () => {
    await render(
      <FilingPicker
        categories={[HEALTH]}
        tags={[SLEEP]}
        categoryId={HEALTH.id}
        tagIds={[]}
        locked={false}
        onCategory={() => {}}
        onToggleTag={() => {}}
        // Null is "there is nothing to hand back at all" — a word taken by a
        // heading rather than a label. The name has to be changed, so the
        // field stays where it is.
        onCreateTag={() => null}
      />,
    );

    await fireEvent.press(screen.getByLabelText('Make a new tag'));
    await fireEvent.changeText(screen.getByLabelText('Name of the new tag'), 'Health');
    await fireEvent.press(screen.getByLabelText('Make it and put it on'));

    expect(screen.getByLabelText('Name of the new tag')).toBeOnTheScreen();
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
 * Everything stays on the heading's one row now, open list included.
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

  it('opens the list in place of the ＋, on the same row', async () => {
    await render(<Harness start={[SLEEP.id]} />);

    await fireEvent.press(screen.getByLabelText('Add another tag'));

    // The chips and the rest of the list scroll together along the heading's
    // row, so the list is never squeezed into what the chips leave over.
    const lane = within(screen.getByTestId('filing-lane'));
    expect(lane.getByLabelText('Tag Movement')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Add another tag')).not.toBeOnTheScreen();
  });

  it('comes back inline once a label has been taken', async () => {
    await render(<Harness start={[SLEEP.id]} tags={[SLEEP, MOVEMENT, MEAL]} />);
    await fireEvent.press(screen.getByLabelText('Add another tag'));

    await fireEvent.press(screen.getByLabelText('Tag Movement'));

    // Shut behind each pick, so a third label is a third deliberate press.
    expect(screen.getByLabelText('Add another tag')).toBeOnTheScreen();
  });
});

/**
 * Beside a title, the tags go on the line below.
 *
 * On the interview's title line the category fits and its tags do not: a
 * third of a phone held two of them and the rest ran off the edge unseen. The
 * owner's call, 30 Sep — so a picker asked for `tagsBelow` puts them on the
 * header's own line under its row, the header's full width, and anywhere
 * without a header, on a line under the category.
 */
describe('the tags below the category', () => {
  it('puts them on the header’s line under the title, not beside the category', async () => {
    await render(<ScreenHeader title="Meeting" onBack={() => {}} beside={<Harness tagsBelow />} />);

    expect(screen.getAllByTestId('filing-tags-below')).toHaveLength(1);
    expect(within(screen.getByTestId('filing-lane')).queryByLabelText('Tag Sleep')).not.toBeOnTheScreen();
    expect(within(screen.getByTestId('filing-tags-below')).getByLabelText('Tag Sleep')).toBeOnTheScreen();
  });

  it('still takes a tag from there', async () => {
    await render(<ScreenHeader title="Meeting" onBack={() => {}} beside={<Harness tagsBelow />} />);

    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    expect(screen.getByLabelText('Tag Sleep')).toBeChecked();
  });

  it('puts them on a line under the category where no header holds it', async () => {
    await render(<Harness tagsBelow />);

    expect(within(screen.getByTestId('filing-lane')).queryByLabelText('Tag Sleep')).not.toBeOnTheScreen();
    expect(within(screen.getByTestId('filing-tags-below')).getByLabelText('Tag Sleep')).toBeOnTheScreen();
  });

  it('leaves them beside the category everywhere else', async () => {
    await render(<Harness />);

    expect(screen.queryByTestId('filing-tags-below')).not.toBeOnTheScreen();
    expect(within(screen.getByTestId('filing-lane')).getByLabelText('Tag Sleep')).toBeOnTheScreen();
  });
});
