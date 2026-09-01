import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QuestionsScreen, clearComposer } from '../QuestionsScreen';
import { actions, getState, unloadStore } from '../../store';

/**
 * The Questions page: what its filter bar says, and what it will let you make.
 *
 * The store is a module singleton, so each case starts from an empty journal
 * rather than whatever the one before it wrote.
 */
beforeEach(() => {
  unloadStore();
  // The composer draft outlives the component on purpose, so it also
  // outlives a test case. Each one starts on a blank form.
  clearComposer();
});

const open = () => render(<QuestionsScreen onBack={() => {}} />);

const tagNamed = (label: string) => getState().tags.find((t) => t.label === label);

/**
 * Opens a category group, which starts shut.
 *
 * The page lists categories and folds their questions away, so anything
 * reaching for a question by name has to lift the lid on its heading first.
 */
const openGroup = async (heading: string) =>
  fireEvent.press(screen.getByLabelText(new RegExp(`^${heading}, `)));

/**
 * Opens the new-question form.
 *
 * The only way in is the dial in the corner, which lets its own dismissal
 * animate before acting — so this waits for the form rather than assuming it
 * arrived on the same tick.
 */
const compose = async () => {
  // The dial floats over the page in a `box-none` container, which the
  // query helpers read as hidden even though every child of it is touchable.
  await fireEvent.press(screen.getByLabelText('Open add menu', { includeHiddenElements: true }));
  await fireEvent.press(screen.getByText('Add New Question'));
  await waitFor(() => expect(screen.getByText('New Question')).toBeOnTheScreen());
};

/**
 * Turns on renaming for a filter row.
 *
 * It lives behind the row's ⋮ menu, and the menu lets its own dismissal
 * animate before acting — so this waits for the Done chip that only exists
 * once the mode is actually on.
 */
const manage = async (row: 'category' | 'tag') => {
  const noun = row === 'category' ? 'Category' : 'Tag';
  await fireEvent.press(screen.getByLabelText(`${noun} row options`));
  await fireEvent.press(screen.getByLabelText(`Rename or delete a ${row}`));
  const done = `Done managing ${row === 'category' ? 'categories' : 'tags'}`;
  await waitFor(() => expect(screen.getByLabelText(done)).toBeOnTheScreen());
};

/** The editable "how close counts" cell on a place row. */
const RADIUS = 'How close counts for Gym, in metres';

describe('the filter bar', () => {
  it('holds the headings the user made, and nothing the app supplied', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Gym', 'tag', '#222', health.id);
    await open();

    expect(screen.getByLabelText('Show Health')).toBeOnTheScreen();
    expect(screen.getByLabelText('Show tag 🏷️ Gym')).toBeOnTheScreen();

    // The strip used to open with All and N/A and close with five chips that
    // read a question's type — seven of the app's own dressed as categories,
    // before the first one of yours.
    for (const gone of ['Show All', 'Show N/A', 'Show Sleep', 'Show Meal', 'Show Emotion']) {
      expect(screen.queryByLabelText(gone)).not.toBeOnTheScreen();
    }
    expect(screen.queryByLabelText('Show tag All')).not.toBeOnTheScreen();
    expect(screen.queryByText('BY TYPE')).not.toBeOnTheScreen();
  });

  it('clears a filter by tapping the chip that set it', async () => {
    actions.addTag('Health', 'box', '#111');
    actions.addTag('Work', 'box', '#222');
    const ask = actions.addAsk('How was your workout?', '20:00', 'task')!;
    actions.updateAsk(ask.id, { categoryId: tagNamed('Work')!.id });
    await open();

    // With no chip lit the whole list shows, so the lit chip has to be its own
    // way back — there is no All to return to any more.
    await fireEvent.press(screen.getByLabelText('Show Health'));
    expect(screen.getByLabelText('Show Health')).toBeSelected();
    expect(screen.queryByLabelText(/^Work, /)).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Show Health'));
    expect(screen.getByLabelText('Show Health')).not.toBeSelected();
    expect(screen.getByLabelText(/^Work, /)).toBeOnTheScreen();
  });

  it('will not make a tag until it is told where the tag goes', async () => {
    actions.addTag('Health', 'box', '#111');
    await open();

    await fireEvent.press(screen.getByLabelText('Add new tag'));
    expect(screen.getByText('PICK A CATEGORY FOR THIS TAG')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByPlaceholderText('New Tag name…'), 'Stretching');
    expect(screen.getByText('Add Tag')).toBeDisabled();

    await fireEvent.press(screen.getByText('Add Tag'));
    expect(tagNamed('Stretching')).toBeUndefined();

    // Answered, and only now will it make one.
    await fireEvent.press(screen.getByLabelText('File under Health'));
    expect(screen.getByText('Add Tag')).not.toBeDisabled();
    await fireEvent.press(screen.getByText('Add Tag'));

    expect(tagNamed('Stretching')?.parentId).toBe(tagNamed('Health')?.id);
  });

  it('files a tag nowhere when None is the answer', async () => {
    actions.addTag('Health', 'box', '#111');
    await open();

    await fireEvent.press(screen.getByLabelText('Add new tag'));
    await fireEvent.changeText(screen.getByPlaceholderText('New Tag name…'), 'Stretching');
    await fireEvent.press(screen.getByLabelText('File under no category'));
    await fireEvent.press(screen.getByText('Add Tag'));

    const made = tagNamed('Stretching');
    // Nowhere, rather than under Health because Health was the only one going.
    expect(made?.parentId).toBeUndefined();
    // And it is still a tag, not a new heading — `isCategory` reads a
    // parentless tag as a category unless the kind says otherwise.
    expect(made?.kind).toBe('tag');
  });
});

describe('managing the chips', () => {
  it('offers nothing to manage until the user has made something', async () => {
    await open();

    // The strips hold only what the user made, so with nothing made they are
    // empty and a rename item would open onto nothing. The menu is still
    // worth opening — it is also the way to the full list.
    await fireEvent.press(screen.getByLabelText('Category row options'));
    expect(screen.queryByLabelText('Rename or delete a category')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Show all tags & categories')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Close menu'));

    await fireEvent.press(screen.getByLabelText('Tag row options'));
    expect(screen.queryByLabelText('Rename or delete a tag')).not.toBeOnTheScreen();
  });

  it('renames a category', async () => {
    actions.addTag('Helth', 'box', '#111');
    await open();

    await manage('category');

    await fireEvent.press(screen.getByLabelText('Edit Helth'));
    await fireEvent.changeText(screen.getByPlaceholderText('Rename this category…'), 'Health');
    await fireEvent.press(screen.getByText('Save'));

    expect(tagNamed('Health')).toBeDefined();
    expect(tagNamed('Helth')).toBeUndefined();
  });

  it('refuses a rename onto a name already taken', async () => {
    actions.addTag('Health', 'box', '#111');
    actions.addTag('Sleep', 'box', '#222');
    await open();

    await manage('category');
    await fireEvent.press(screen.getByLabelText('Edit Sleep'));
    await fireEvent.changeText(screen.getByPlaceholderText('Rename this category…'), 'Health');
    await fireEvent.press(screen.getByText('Save'));

    // Two chips reading "Health" would be indistinguishable in the strip, so
    // the old name stands and the editor stays open to be corrected.
    expect(tagNamed('Sleep')).toBeDefined();
    expect(getState().tags.filter((t) => t.label === 'Health')).toHaveLength(1);
  });

  it('asks twice before deleting, and keeps the tags that were inside', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Gym', 'tag', '#222', health.id);
    await open();

    await manage('category');
    await fireEvent.press(screen.getByLabelText('Edit Health'));

    // One press only arms it — the same two-step the question rows use.
    await fireEvent.press(screen.getByLabelText('Delete this category'));
    expect(tagNamed('Health')).toBeDefined();

    await fireEvent.press(screen.getByLabelText('Confirm deleting this category'));
    expect(tagNamed('Health')).toBeUndefined();
    // The tag underneath was the user's own label and survives its grouping.
    expect(tagNamed('Gym')).toBeDefined();
    expect(tagNamed('Gym')?.parentId).toBeUndefined();
  });

  it('deletes a tag from the tags row', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Gym', 'tag', '#222', health.id);
    await open();

    await manage('tag');
    await fireEvent.press(screen.getByLabelText('Edit tag 🏷️ Gym'));
    await fireEvent.press(screen.getByLabelText('Delete this tag'));
    await fireEvent.press(screen.getByLabelText('Confirm deleting this tag'));

    expect(tagNamed('Gym')).toBeUndefined();
    // Its category is untouched — deleting a tag is not deleting its heading.
    expect(tagNamed('Health')).toBeDefined();
  });
});

describe('what raises a question', () => {
  it('offers the three ways as one choice, not three sections', async () => {
    await open();
    await compose();

    // Places and Routine used to be sections of their own above Raised by,
    // which made three answers to one question look like three settings.
    expect(screen.getByLabelText('By time')).toBeOnTheScreen();
    expect(screen.getByLabelText('By routine')).toBeOnTheScreen();
    expect(screen.getByLabelText('By place')).toBeOnTheScreen();
    expect(screen.queryByText('PLACED BY (PLACES)')).not.toBeOnTheScreen();
    expect(screen.queryByText('ROUTINE')).not.toBeOnTheScreen();
  });

  it('shows the places below, each with how close counts on the right', async () => {
    actions.addPlace('Gym', '12 High Street', 51.5, -0.1, 150, 'gym');
    await open();
    await compose();

    // Hidden until asked for: the strip leads with time, which is what most
    // questions are raised by.
    expect(screen.queryByLabelText(RADIUS)).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('By place'));
    // The radius is the number the row is really about, and it had nowhere to
    // sit while these were horizontal chips. It is a field, not a label: this
    // screen is the only place in the app that asks for it.
    expect(screen.getByLabelText(RADIUS)).toHaveDisplayValue('150');
    expect(screen.getByLabelText('Raised at Gym, within 150 metres')).toBeOnTheScreen();
  });

  it('shows one mode at a time', async () => {
    actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    actions.addRoutine('Meals');
    await open();
    await compose();

    await fireEvent.press(screen.getByLabelText('By routine'));
    expect(screen.queryByLabelText(RADIUS)).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('By place'));
    expect(screen.getByLabelText(RADIUS)).toBeOnTheScreen();
  });

  it('files the question against the one thing that raises it', async () => {
    const gym = actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    const meals = actions.addRoutine('Meals')!;
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Type your question/),
      'How was your workout?',
    );

    // Chosen, then changed its mind. The old form kept both, and saved a
    // question owned by a routine *and* pinned to a place with nothing on
    // screen saying which would fire it.
    await fireEvent.press(screen.getByLabelText('By routine'));
    await fireEvent.press(screen.getByLabelText('Routine Meals'));
    await fireEvent.press(screen.getByLabelText('By place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    await fireEvent.press(screen.getByText('Add Question'));

    const made = getState().asks.find((a) => a.question === 'How was your workout?');
    expect(made?.placeId).toBe(gym.id);
    expect(made?.routineId).toBeUndefined();
    expect(meals).toBeDefined();
  });

  it('edits how close counts on the place itself', async () => {
    const gym = actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();
    await compose();
    await fireEvent.press(screen.getByLabelText('By place'));

    // The radius belongs to the place, not to the question being written, so
    // this is an edit to the place every question at it will share.
    await fireEvent.changeText(screen.getByLabelText(RADIUS), '400');
    await fireEvent(screen.getByLabelText(RADIUS), 'blur');

    expect(getState().places.find((p) => p.id === gym.id)?.radius).toBe(400);
  });

  it('clamps a radius that could never hold a fence', async () => {
    const gym = actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();
    await compose();
    await fireEvent.press(screen.getByLabelText('By place'));

    // Below the floor the phone simply never reports the crossing, so the
    // number is pulled up rather than saved as typed.
    await fireEvent.changeText(screen.getByLabelText(RADIUS), '5');
    await fireEvent(screen.getByLabelText(RADIUS), 'blur');

    expect(getState().places.find((p) => p.id === gym.id)?.radius).toBe(50);
  });

  it('builds the fence the chosen crossing describes', async () => {
    const gym = actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Type your question/),
      'How was your workout?',
    );

    await fireEvent.press(screen.getByLabelText('By place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    await fireEvent.press(screen.getByLabelText('When I leave'));
    await fireEvent.press(screen.getByText('Add Question'));

    // Being "raised by" a place used to stamp the ask and build nothing:
    // geofencing runs off triggers, so the question was filed against the gym
    // and never actually raised there. The crossing now produces the fence.
    const made = getState().asks.find((a) => a.question === 'How was your workout?')!;
    const fence = getState().triggers.find((t) => t.askIds.includes(made.id));
    expect(fence?.when).toMatchObject({ kind: 'place', placeId: gym.id, on: 'leave' });
  });

  it('defaults the crossing to arriving', async () => {
    const gym = actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Type your question/),
      'How was your workout?',
    );

    await fireEvent.press(screen.getByLabelText('By place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    await fireEvent.press(screen.getByText('Add Question'));

    const made = getState().asks.find((a) => a.question === 'How was your workout?')!;
    const fence = getState().triggers.find((t) => t.askIds.includes(made.id));
    expect(fence?.when).toMatchObject({ on: 'arrive' });
  });
});

/**
 * Leaving the screen mid-sentence.
 *
 * The form invites you to leave it — "All triggers and routines" and
 * "+ Manage Places" are both links out to the Triggers screen — and the shell
 * renders one screen at a time, so following one unmounts this component and
 * takes every useState in it along. Everything below is about what survives
 * that round trip.
 *
 * The trip is staged by re-rendering under a different key, which is a real
 * unmount-and-remount of a fresh component. Calling `unmount()` and then
 * `render()` again would model it just as well, but it leaves this file's
 * `screen` unusable for every test after it.
 */
describe('a question left half-written', () => {
  const write = async (question: string) => {
    await compose();
    await fireEvent.changeText(screen.getByPlaceholderText(/Type your question/), question);
  };

  const leaveAndComeBack = async (view: Awaited<ReturnType<typeof open>>) =>
    view.rerender(<QuestionsScreen key="came-back" onBack={() => {}} />);

  it('is still there after a trip to another screen', async () => {
    const view = await open();
    await write('How was your workout?');
    await leaveAndComeBack(view);

    expect(screen.getByDisplayValue('How was your workout?')).toBeOnTheScreen();
  });

  it('brings back the rest of the form, not just the sentence', async () => {
    const gym = actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    const view = await open();
    await write('How was your workout?');
    await fireEvent.press(screen.getByLabelText('By place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    await fireEvent.press(screen.getByLabelText('When I leave'));

    await leaveAndComeBack(view);

    // The place and the crossing are what you would have gone to the Triggers
    // screen for in the first place, so losing them was the worst of it: you
    // came back having done the errand and had to fill the form in again.
    expect(screen.getByDisplayValue('How was your workout?')).toBeOnTheScreen();
    expect(screen.getByLabelText(`Raised at ${gym.name}, within 150 metres`)).toBeOnTheScreen();
    expect(screen.getByLabelText('When I leave')).toBeOnTheScreen();
  });

  it('is gone once the question is actually saved', async () => {
    actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    const view = await open();
    await write('How was your workout?');
    await fireEvent.press(screen.getByLabelText('By place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    await fireEvent.press(screen.getByText('Add Question'));
    await waitFor(() =>
      expect(getState().asks.some((a) => a.question === 'How was your workout?')).toBe(true),
    );

    await leaveAndComeBack(view);

    // Saved is finished. Coming back to the sentence you already filed would
    // read as the save not having worked.
    expect(screen.queryByDisplayValue('How was your workout?')).not.toBeOnTheScreen();
    expect(screen.queryByText('New Question')).not.toBeOnTheScreen();
  });

  it('is dropped on sign-out, and cannot surface in the next session', async () => {
    const view = await open();
    await write('How was your workout?');

    // What App does when the account goes away.
    clearComposer();
    await leaveAndComeBack(view);

    expect(screen.queryByDisplayValue('How was your workout?')).not.toBeOnTheScreen();
  });
});

describe('a form that will not save on a value nobody chose', () => {
  it('will not file a clock question until a time has been picked', async () => {
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Type your question/),
      'How was your workout?',
    );

    // The field opens saying it is waiting, rather than showing 20:00 as
    // though it had been answered.
    expect(screen.getByText('Pick a time')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Add Question'));
    expect(getState().asks.some((a) => a.question === 'How was your workout?')).toBe(false);
  });

  it('will not build a fence until how close counts has been said', async () => {
    actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Type your question/),
      'How was your workout?',
    );
    await fireEvent.press(screen.getByLabelText('At a place'));

    // The dropdown is offered even before anything is saved, so picking a
    // place reads as how this works.
    await fireEvent.press(screen.getByLabelText(/^Place\./));
    await fireEvent.press(screen.getByText('Gym'));

    // Chosen from the list, the fence arrives at the size it already has —
    // that is the place's own number, not a suggestion.
    expect(screen.getByLabelText('How close counts, in metres')).toHaveDisplayValue('150');

    // Cleared, it will not save: a fence drawn to nothing never reports a
    // crossing, and nothing on screen would ever say so.
    await fireEvent.changeText(screen.getByLabelText('How close counts, in metres'), '');
    await fireEvent.press(screen.getByText('Add Question'));
    expect(getState().asks.some((a) => a.question === 'How was your workout?')).toBe(false);

    await fireEvent.changeText(screen.getByLabelText('How close counts, in metres'), '400');
    await fireEvent.press(screen.getByText('Add Question'));
    await waitFor(() =>
      expect(getState().asks.some((a) => a.question === 'How was your workout?')).toBe(true),
    );

    // Typed against the place, so it is the place that now has that fence.
    expect(getState().places.find((pl) => pl.name === 'Gym')?.radius).toBe(400);
  });
});

/**
 * The two filter rows are one sentence: the category says which shelf, the
 * tags row says what is on it.
 */
describe('the tags row under a chosen category', () => {
  const twoShelves = () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const work = actions.addTag('Work', 'box', '#222')!;
    actions.addTag('Sleep', 'tag', '#333', health.id);
    actions.addTag('Focus', 'tag', '#444', work.id);
    return { health, work };
  };

  it('offers every tag while no category is chosen', async () => {
    twoShelves();
    await open();

    expect(screen.getByLabelText('Show tag 🏷️ Sleep')).toBeOnTheScreen();
    expect(screen.getByLabelText('Show tag 🏷️ Focus')).toBeOnTheScreen();
  });

  it('drops the tags that belong to other categories', async () => {
    twoShelves();
    await open();

    await fireEvent.press(screen.getByLabelText('Show Health'));

    // Health's own tag stays; Work's goes. Offering it could only ever narrow
    // the list to nothing, since no question is filed under both.
    expect(screen.getByLabelText('Show tag 🏷️ Sleep')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Show tag 🏷️ Focus')).not.toBeOnTheScreen();

    // And back again, by tapping the lit chip.
    await fireEvent.press(screen.getByLabelText('Show Health'));
    expect(screen.getByLabelText('Show tag 🏷️ Focus')).toBeOnTheScreen();
  });
});

/**
 * One list, holding both kinds of question.
 *
 * They used to be two tabs, which split the page by who wrote a question
 * rather than by what it is about — so a category you made held some of its
 * questions on one tab and the rest on the other.
 */
describe('an opened row shows what it is set to, not every option', () => {
  const SLEEP = 'How did you sleep last night?';

  /** The question the row is about. Every question is one somebody wrote. */
  const written = () => actions.addAsk(SLEEP, '07:00', 'sleep')!;

  /** The row's own control is labelled with the question and its summary. */
  const expand = async () => fireEvent.press(screen.getByLabelText(new RegExp('^' + SLEEP)));

  it('summarises the setting, and hides the options until asked', async () => {
    written();
    await open();
    await expand();

    // Shut, it offers a way in and nothing else — there is no Done to press
    // because there is nothing open to be done with.
    expect(screen.getByLabelText('Edit Triggered by')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Done editing Triggered by')).not.toBeOnTheScreen();

    // Asking for it brings the options out, and offers a way to be done.
    await fireEvent.press(screen.getByLabelText('Edit Triggered by'));
    expect(screen.getByLabelText('Done editing Triggered by')).toBeOnTheScreen();
  });

  it('says what is unset rather than opening onto a blank picker', async () => {
    written();
    await open();
    await expand();

    expect(screen.getByText('Nothing yet')).toBeOnTheScreen();
  });

  /**
   * Filing is shown on the row, but it is not live on it.
   *
   * Where a question is filed is read far more often than it is changed, and a
   * row of chips under a thumb that is scrolling past is a row that gets
   * changed by accident — so the chips are readable and inert until Edit says
   * otherwise. One Edit for the pair, not one each: the category and its tags
   * are one decision.
   */
  it('shows the filing, and will not change it until Edit is pressed', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Breakfast', 'tag', '#222', health.id);
    written();
    await open();
    await expand();

    // Readable, and out of reach. Nor is there anything to make one with.
    expect(screen.getByLabelText('Category Health')).toBeDisabled();
    expect(screen.getByLabelText('Tag Breakfast')).toBeDisabled();
    expect(screen.queryByLabelText('Make a new category')).not.toBeOnTheScreen();

    // One Edit, and both rows come to life.
    await fireEvent.press(screen.getByLabelText('Edit category and tags'));
    expect(screen.getByLabelText('Category Health')).not.toBeDisabled();
    expect(screen.getByLabelText('Tag Breakfast')).not.toBeDisabled();
    expect(screen.getByLabelText('Make a new category')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Category Health'));
    expect(getState().asks[0]?.categoryId).toBe(health.id);
  });

  it('narrows the tags to the category the question is filed under', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const work = actions.addTag('Work', 'box', '#222')!;
    const breakfast = actions.addTag('Breakfast', 'tag', '#333', health.id)!;
    const nap = actions.addTag('Nap', 'tag', '#444', health.id)!;
    actions.addTag('Standup', 'tag', '#555', work.id);
    const ask = written();
    actions.updateAsk(ask.id, { categoryId: health.id });
    await open();
    await openGroup('Health');
    await expand();
    await fireEvent.press(screen.getByLabelText('Edit category and tags'));

    // A tag under another heading means nothing here, so it is not offered.
    expect(screen.getByLabelText('Tag Breakfast')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Standup')).not.toBeOnTheScreen();

    // And tags are taken many at a time, unlike the category above them.
    await fireEvent.press(screen.getByLabelText('Tag Breakfast'));
    await fireEvent.press(screen.getByLabelText('Tag Nap'));
    expect(getState().asks.find((a) => a.id === ask.id)?.tagIds).toEqual([breakfast.id, nap.id]);
  });

  it('offers every tag while the question is filed nowhere', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const work = actions.addTag('Work', 'box', '#222')!;
    actions.addTag('Breakfast', 'tag', '#333', health.id);
    actions.addTag('Standup', 'tag', '#555', work.id);
    written();
    await open();
    await expand();

    // Filed nowhere is not the same as tagged nowhere: a question with no
    // heading can still wear a label, so it is offered all of them.
    expect(screen.getByLabelText('Tag Breakfast')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tag Standup')).toBeOnTheScreen();
  });

  it('gathers the three ways a question is raised into one field', async () => {
    written();
    await open();
    await expand();

    // By time, by routine, by place is one answer, so it reads as one line
    // and opens as one editor rather than as separate stacked pickers.
    expect(screen.getByLabelText('Edit Triggered by')).toBeOnTheScreen();
  });

  it('offers daily or named days on your own questions', async () => {
    const ask = actions.addAsk('How was your workout?', '20:00', 'task');
    actions.updateAsk(ask.id, { days: [1, 2, 3, 4, 5] });
    await open();
    // The row's own control is labelled with the question and its summary.
    await fireEvent.press(screen.getByLabelText(/^How was your workout\?\./));

    // The summary is the selector while it is shut.
    expect(screen.getByText('Weekdays')).toBeOnTheScreen();
    expect(screen.getByLabelText('Edit Asked on')).toBeOnTheScreen();
  });
});

/**
 * The page holds both your questions and the app's, which is a long scroll to
 * read past when you came for one heading.
 */
/**
 * A saved question can be re-timed the same way a new one is written.
 *
 * The three answers used to be a switch on the new-question form and two
 * stacked pickers on a saved one — and By place was missing from the saved one
 * entirely, so "ask me this when I get to the gym" could only be said while
 * the question was being written.
 */
describe('what raises a question, once it is saved', () => {
  const workout = () => actions.addAsk('How was your workout?', '20:00', 'task')!;

  const openRow = async () => {
    await open();
    await fireEvent.press(screen.getByLabelText(/^How was your workout\?\./));
    await fireEvent.press(screen.getByLabelText('Edit Triggered by'));
  };

  it('offers the same three answers as the form that wrote it', async () => {
    workout();
    await openRow();

    expect(screen.getByLabelText('By time')).toBeOnTheScreen();
    expect(screen.getByLabelText('By routine')).toBeOnTheScreen();
    expect(screen.getByLabelText('By place')).toBeOnTheScreen();
  });

  it('asks for different things depending on which of the three it is', async () => {
    actions.addPlace('Gym', '12 High Street', 51.5, -0.1, 150, 'gym');
    actions.addRoutine('Workday');
    workout();
    await openRow();

    // By time hangs the question off a trigger; there is no place to pick.
    expect(screen.queryByLabelText('Raised at Gym, within 150 metres')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('By routine'));
    expect(screen.getByLabelText('Routine Workday')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Raised at Gym, within 150 metres')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('By place'));
    expect(screen.getByLabelText('Raised at Gym, within 150 metres')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Routine Workday')).not.toBeOnTheScreen();

    // And the crossing is only asked once there is a place to cross.
    expect(screen.queryByLabelText('When I get there')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    expect(screen.getByLabelText('When I get there')).toBeOnTheScreen();
    expect(screen.getByLabelText('When I leave')).toBeOnTheScreen();
  });

  it('builds the fence, since a place on the question alone raises nothing', async () => {
    actions.addPlace('Gym', '12 High Street', 51.5, -0.1, 150, 'gym');
    const ask = workout();
    await openRow();

    await fireEvent.press(screen.getByLabelText('By place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));

    const fence = getState().triggers.find((t) => t.when.kind === 'place');
    expect(fence?.when).toMatchObject({ kind: 'place', on: 'arrive' });
    expect(fence?.askIds).toContain(ask.id);
  });

  it('moves the fence to the other crossing rather than watching both', async () => {
    actions.addPlace('Gym', '12 High Street', 51.5, -0.1, 150, 'gym');
    const ask = workout();
    await openRow();

    await fireEvent.press(screen.getByLabelText('By place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    await fireEvent.press(screen.getByLabelText('When I leave'));

    const fences = getState().triggers.filter(
      (t) => t.when.kind === 'place' && t.askIds.includes(ask.id),
    );
    expect(fences).toHaveLength(1);
    expect(fences[0].when).toMatchObject({ on: 'leave' });
  });

  it('takes the fence away when the place is let go of', async () => {
    actions.addPlace('Gym', '12 High Street', 51.5, -0.1, 150, 'gym');
    const ask = workout();
    await openRow();

    await fireEvent.press(screen.getByLabelText('By place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    // Tapping the chosen place again clears it.
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));

    expect(
      getState().triggers.filter((t) => t.when.kind === 'place' && t.askIds.includes(ask.id)),
    ).toHaveLength(0);
  });

  it('opens on the answer the question already carries', async () => {
    const place = actions.addPlace('Gym', '12 High Street', 51.5, -0.1, 150, 'gym');
    const ask = workout();
    actions.addTrigger(
      'Leaving Gym',
      { kind: 'place', placeId: place.id, on: 'leave', after: 20 },
      [ask.id],
    );
    await openRow();

    // Not "By time" — a row that opened on the wrong tab would be lying about
    // itself.
    expect(screen.getByLabelText('When I leave')).toBeOnTheScreen();
  });
});

describe('the category groups fold', () => {
  const SLEEP = 'How did you sleep last night?';

  it('opens as headings, with the questions folded away behind a count', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk('How was your workout?', '20:00', 'task');
    actions.updateAsk(ask.id, { categoryId: health.id });
    await open();

    // The heading and its count are the answer to "is there anything here".
    expect(screen.getByLabelText('Health, 1 question')).toBeOnTheScreen();
    expect(screen.queryByText('How was your workout?')).not.toBeOnTheScreen();
  });

  it('lifts and replaces the lid', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk('How was your workout?', '20:00', 'task');
    actions.updateAsk(ask.id, { categoryId: health.id });
    await open();

    await openGroup('Health');
    expect(screen.getByText('How was your workout?')).toBeOnTheScreen();

    await openGroup('Health');
    expect(screen.queryByText('How was your workout?')).not.toBeOnTheScreen();
  });

  it('opens what survived a filter, rather than making you press through it', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Gym', 'tag', '#333', health.id);
    const ask = actions.addAsk('How was your workout?', '20:00', 'task');
    actions.updateAsk(ask.id, { categoryId: health.id });
    await open();

    // Filtering is already the act of looking for something.
    await fireEvent.press(screen.getByLabelText('Show Health'));
    expect(screen.getByText('How was your workout?')).toBeOnTheScreen();
  });

  it('keeps a plain list plain when there are no categories to fold', async () => {
    actions.addAsk('How was your workout?', '20:00', 'task');
    await open();

    // Nothing filed anywhere: one run of questions under no heading, so there
    // is no lid to lift and the questions are simply there.
    expect(screen.getByText('How was your workout?')).toBeOnTheScreen();
  });

  it('starts a category made later shut, like the rest', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk('How was your workout?', '20:00', 'task');
    actions.updateAsk(ask.id, { categoryId: health.id });
    await open();
    await openGroup('Health');

    // Open groups are tracked as what is open, not what is shut, so a heading
    // that did not exist when the screen was drawn cannot spring open.
    const work = actions.addTag('Work', 'box', '#222')!;
    const other = actions.addAsk('What shipped today?', '18:00', 'task');
    actions.updateAsk(other.id, { categoryId: work.id });

    expect(screen.getByText('How was your workout?')).toBeOnTheScreen();
    expect(screen.queryByText('What shipped today?')).not.toBeOnTheScreen();
  });
});

describe('a filter that matches nothing', () => {
  it('says which chip emptied the list, rather than showing a blank', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Work', 'box', '#222');
    const ask = actions.addAsk('How was your workout?', '20:00', 'task');
    actions.updateAsk(ask.id, { categoryId: health.id });
    await open();

    // The question is there under its own heading, once that heading is open.
    await openGroup('Health');
    expect(screen.getByText('How was your workout?')).toBeOnTheScreen();

    // Filtered to a heading nothing is under, the list used to render an
    // empty array and stop: a blank stretch of page under lit chips, which
    // reads as the app having lost the question rather than as a filter doing
    // its job.
    //
    await fireEvent.press(screen.getByLabelText('Show Work'));
    expect(screen.queryByText('How was your workout?')).not.toBeOnTheScreen();
    expect(screen.getByText('No questions under Work.')).toBeOnTheScreen();
  });

  it('offers a way back out of the filter', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Work', 'box', '#222');
    const ask = actions.addAsk('How was your workout?', '20:00', 'task');
    actions.updateAsk(ask.id, { categoryId: health.id });
    await open();

    await fireEvent.press(screen.getByLabelText('Show Work'));
    await fireEvent.press(screen.getByLabelText('Clear the filter and show everything'));

    // Cleared, the headings are shut again — the filter was what held them
    // open — so the question is back where it was rather than on screen.
    await openGroup('Health');
    expect(screen.getByText('How was your workout?')).toBeOnTheScreen();
  });

  it('says the page is empty rather than showing questions nobody wrote', async () => {
    await open();

    // The app used to open onto ten prompts of its own. A journal with
    // nothing in it now has nothing in it, and says so.
    expect(screen.queryByText('How did you sleep last night?')).not.toBeOnTheScreen();
    expect(screen.queryByText('Built-in')).not.toBeOnTheScreen();
  });
});
