import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QuestionsScreen, clearComposer } from '../QuestionsScreen';
import { actions, getState, unloadStore } from '../../store';
import { opacity } from '../../theme';
import { askTime } from '../../lib/asks';
import { color } from '../../theme';
import { askText } from '../../lib/askText';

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
/**
 * Writes something in the question box.
 *
 * The rest of the form waits on it: how a question is answered is a question
 * about the question, so the formats and the branches are not drawn until
 * there is one. Every case that looks at them has to write one first, the same
 * way a person would.
 */
const askSomething = async (text = 'Did you walk today?') => {
  // The box is the question's name in both modes — on a detailed one the
  // sentence it opens with is written further down, under Question flow.
  // See `startWith`.
  await fireEvent.changeText(
    screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
    text,
  );
};

/**
 * Writes the sentence a detailed question opens with.
 *
 * The box at the top of the form is the question's name, and a detailed
 * question is a set rather than a sentence — so what the reader is actually
 * asked is written at the head of the flow, where the rest of the set is. See
 * `Ask.startQuestion`.
 */
const startWith = async (text = 'How was your work today?') => {
  await fireEvent.changeText(
    screen.getByLabelText('The question this flow starts with'),
    text,
  );
};

const compose = async (kind: 'Simple' | 'Detailed' = 'Simple') => {
  // The dial floats over the page in a `box-none` container, which the
  // query helpers read as hidden even though every child of it is touchable.
  await fireEvent.press(screen.getByLabelText('Open add menu', { includeHiddenElements: true }));
  await fireEvent.press(screen.getByText(`${kind} Question`));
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

/**
 * Works a control that lives behind the ⋮ menu.
 *
 * Two taps rather than one: the dots open the menu, and the item inside does
 * the work. `dots` is what the button calls itself, `item` the row to press.
 */
const viaMenu = async (dots: string, item: string) => {
  await fireEvent.press(screen.getByLabelText(dots));
  await fireEvent.press(screen.getByLabelText(item));
  // The menu lets its own dismissal animate before acting, so the work has not
  // happened yet when the press returns.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
};

/**
 * Files the open form under a heading and a label.
 *
 * The form will not save without them — filing is what makes a question
 * findable again — so every case that saves one has to do this, the same way a
 * person would. Made here rather than assumed, because most cases start from
 * an empty journal.
 */
const fileForm = async () => {
  if (!getState().tags.some((t) => t.label === 'Filing')) {
    const box = actions.addTag('Filing', 'box', '#111')!;
    actions.addTag('Bits', 'tag', '#222', box.id);
  }
  // Made after the screen was rendered, so the store has to reach it first.
  await waitFor(() => expect(screen.getByLabelText('Category Filing')).toBeOnTheScreen());
  await fireEvent.press(screen.getByLabelText('Category Filing'));
  await fireEvent.press(screen.getByLabelText('Tag Bits'));
};

/** Gives the open form a clock time, which it also needs before saving. */
const pickTime = async () => {
  await fireEvent.press(screen.getByLabelText('Add a custom time'));
  await fireEvent.press(screen.getByLabelText('Set time'));
};

/** The editable "how close counts" cell on a place row. */
const RADIUS = 'How close counts for Gym, in metres';

/**
 * The Library's doors, one for each half, at the foot of the list.
 *
 * Your own questions are what this page is read for; the Library is the
 * occasional visit, so its doors come after them. If a door stopped saying
 * which half it opens, the public half would be two taps away again.
 */
describe('the way into the Library', () => {
  it('opens the half each door is for', async () => {
    const onOpenLibrary = jest.fn();
    await render(<QuestionsScreen onBack={() => {}} onOpenLibrary={onOpenLibrary} />);

    await fireEvent.press(screen.getByLabelText('Library, public: what everyone has shared'));
    await fireEvent.press(screen.getByLabelText('Library, private: your questions, templates and routines'));

    expect(onOpenLibrary.mock.calls).toEqual([['public'], ['private']]);
  });
});

describe('the filter bar', () => {
  it('holds the headings the user made, and nothing the app supplied', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Gym', 'tag', '#222', health.id);
    await open();

    expect(screen.getByLabelText('Show Health')).toBeOnTheScreen();
    expect(screen.getByLabelText('Show tag Gym')).toBeOnTheScreen();

    // All is the readable way back to the whole list, on both rows.
    expect(screen.getByLabelText('Show All')).toBeOnTheScreen();
    expect(screen.getByLabelText('Show tag All')).toBeOnTheScreen();

    // What is gone are the app's own: the uncategorised bucket and the five
    // chips that read a question's type rather than its filing.
    for (const gone of ['Show N/A', 'Show Sleep', 'Show Meal', 'Show Emotion']) {
      expect(screen.queryByLabelText(gone)).not.toBeOnTheScreen();
    }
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

  /**
   * The strips filter, and that is all they do.
   *
   * They used to make a heading, make a label, rename either and delete
   * either — a "manage" mode in which the same tap that filters instead
   * rewrote the filing of every entry wearing that word. Both verbs live on
   * the Tags screen now, and this page picks from what is there.
   */
  it('makes nothing and renames nothing', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Gym', 'tag', '#222', health.id);
    await open();

    expect(screen.queryByLabelText('Add new tag')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Category row options')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag row options')).not.toBeOnTheScreen();
    expect(screen.queryByText('PICK A CATEGORY FOR THIS TAG')).not.toBeOnTheScreen();
    // And a chip is still only ever a filter, whatever is tapped.
    expect(screen.queryByLabelText('Edit Health')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Edit tag Gym')).not.toBeOnTheScreen();
  });

  it('points at the screen where they are made instead', async () => {
    const onOpenTags = jest.fn();
    await render(<QuestionsScreen onBack={() => {}} onOpenTags={onOpenTags} />);

    await viaMenu('More options', 'Tags & Categories');

    expect(onOpenTags).toHaveBeenCalled();
  });
});

describe('what raises a question', () => {
  it('offers the three ways as one choice, not three sections', async () => {
    await open();
    await compose();

    // Places and Routine used to be sections of their own above Raised by,
    // which made three answers to one question look like three settings.
    expect(screen.getByLabelText('At a time')).toBeOnTheScreen();
    expect(screen.getByLabelText('By routine')).toBeOnTheScreen();
    expect(screen.getByLabelText('At a place')).toBeOnTheScreen();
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

    await fireEvent.press(screen.getByLabelText('At a place'));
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

    await fireEvent.press(screen.getByLabelText('At a place'));
    expect(screen.getByLabelText(RADIUS)).toBeOnTheScreen();
  });

  it('files the question against the one thing that raises it', async () => {
    const gym = actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    const meals = actions.addRoutine('Meals')!;
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'How was your workout?',
    );

    // Chosen, then changed its mind. The old form kept both, and saved a
    // question owned by a routine *and* pinned to a place with nothing on
    // screen saying which would fire it.
    await fireEvent.press(screen.getByLabelText('By routine'));
    await fireEvent.press(screen.getByLabelText('Routine Meals'));
    await fireEvent.press(screen.getByLabelText('At a place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    const made = getState().asks.find((a) => a.question === 'How was your workout?');
    expect(made?.placeId).toBe(gym.id);
    expect(made?.routineId).toBeUndefined();
    expect(meals).toBeDefined();
  });

  it('edits how close counts on the place itself', async () => {
    const gym = actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();
    await compose();
    await fireEvent.press(screen.getByLabelText('At a place'));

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
    await fireEvent.press(screen.getByLabelText('At a place'));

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
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'How was your workout?',
    );

    await fireEvent.press(screen.getByLabelText('At a place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    await fireEvent.press(screen.getByLabelText('When I leave'));
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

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
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'How was your workout?',
    );

    await fireEvent.press(screen.getByLabelText('At a place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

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
    await fireEvent.changeText(screen.getByPlaceholderText(/Title for your question|Name this detailed question/), question);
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
    await fireEvent.press(screen.getByLabelText('At a place'));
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
    await fireEvent.press(screen.getByLabelText('At a place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));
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
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'How was your workout?',
    );

    // The row opens with nothing on it chosen, rather than with 20:00 lit as
    // though it had been answered.
    expect(screen.getByLabelText('Add a custom time')).toBeOnTheScreen();

    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));
    expect(getState().asks.some((a) => a.question === 'How was your workout?')).toBe(false);
  });

  it('updates how close counts for a place when changed', async () => {
    actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'How was your workout?',
    );
    await fireEvent.press(screen.getByLabelText('At a place'));

    // Picking a place from the list
    await fireEvent.press(screen.getByText('Gym'));

    const radiusInput = screen.getByLabelText('How close counts for Gym, in metres');
    expect(radiusInput).toHaveDisplayValue('150');

    await fireEvent.changeText(radiusInput, '400');
    await fireEvent(radiusInput, 'submitEditing');
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));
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

    expect(screen.getByLabelText('Show tag Sleep')).toBeOnTheScreen();
    expect(screen.getByLabelText('Show tag Focus')).toBeOnTheScreen();
  });

  it('drops the tags that belong to other categories', async () => {
    twoShelves();
    await open();

    await fireEvent.press(screen.getByLabelText('Show Health'));

    // Health's own tag stays; Work's goes. Offering it could only ever narrow
    // the list to nothing, since no question is filed under both.
    expect(screen.getByLabelText('Show tag Sleep')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Show tag Focus')).not.toBeOnTheScreen();

    // And back again, by tapping the lit chip.
    await fireEvent.press(screen.getByLabelText('Show Health'));
    expect(screen.getByLabelText('Show tag Focus')).toBeOnTheScreen();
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

    // Shut, the row offers a way in and nothing else — there is no Done to
    // press because there is nothing open to be done with. The way in belongs
    // to the question rather than to any one of its settings.
    expect(screen.getByLabelText(`Edit ${SLEEP}`)).toBeOnTheScreen();
    expect(screen.queryByLabelText(`Done editing ${SLEEP}`)).not.toBeOnTheScreen();

    // Asking for it brings the options out, and offers a way to be done.
    await viaMenu(`Edit ${SLEEP}`, 'Edit');
    expect(screen.getByLabelText(`Done editing ${SLEEP}`)).toBeOnTheScreen();
  });

  it('opens for editing from a shut setting, not only from the ⋮', async () => {
    written();
    await open();
    await expand();

    // The setting is what anybody reaches for — the owner's "edit is not
    // working" was a tap on "Asked on · Every day" that did nothing, with the
    // way in a small ⋮ up in the header.
    await fireEvent.press(screen.getByLabelText('Asked on: Every day. Change it'));
    expect(screen.getByLabelText(`Done editing ${SLEEP}`)).toBeOnTheScreen();
  });

  it('says what is unset rather than opening onto a blank picker', async () => {
    written();
    await open();
    await expand();

    expect(screen.getByText('Nothing yet')).toBeOnTheScreen();
  });

  /**
   * A read is the answer; the options arrive with the editing.
   *
   * The filing used to draw both at once, locked: the whole row of headings
   * and the whole row of labels, greyed, with the chosen ones picked out among
   * them. On a question filed under one heading and one label that is the
   * answer said twice — once plainly beside the heading, once to be hunted for
   * among its alternatives — and it cost two rows of a card to say it.
   *
   * And it carried a second ⋮ of its own, directly under the row's, which did
   * not open it. One question, one way in.
   */
  it('shows what it is filed as, and offers the options only when editing', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const breakfast = actions.addTag('Breakfast', 'tag', '#222', health.id)!;
    const ask = written();
    actions.updateAsk(ask.id, { categoryId: health.id, tagIds: [breakfast.id] });
    await open();
    await openGroup('Health');
    await expand();

    // The answer, and only the answer.
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
    expect(screen.getByLabelText('Filed under Breakfast')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Breakfast')).not.toBeOnTheScreen();

    // No lock of its own under the row's own. There is one Edit here.
    expect(screen.queryByLabelText('Edit category and tags')).not.toBeOnTheScreen();

    // And it is the row's, which opens the filing along with everything else.
    await viaMenu(`Edit ${SLEEP}`, 'Edit');
    expect(screen.getByLabelText('Tag Breakfast')).not.toBeDisabled();

    // Editing lets you choose from what exists; it never makes anything.
    // Headings and labels are made in Tags, not mid-question.
    expect(screen.queryByLabelText('Make a new category')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Tag Breakfast'));
    expect(getState().asks[0]?.tagIds ?? []).toEqual([]);
  });

  it('says so plainly when a question is filed nowhere', async () => {
    written();
    await open();
    await expand();

    // Rather than a row of headings with none of them on, which is the
    // question being asked of somebody who is not being asked anything.
    expect(screen.getByText('Not filed under a category')).toBeOnTheScreen();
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
    await viaMenu(`Edit ${SLEEP}`, 'Edit');

    // A tag under another heading means nothing here, so it is not offered.
    expect(screen.getByLabelText('Tag Breakfast')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Standup')).not.toBeOnTheScreen();

    // And tags are taken many at a time, unlike the category above them —
    // one press of ＋ per label, because the list shuts behind each one.
    await fireEvent.press(screen.getByLabelText('Tag Breakfast'));
    await fireEvent.press(screen.getByLabelText('Add another tag'));
    await fireEvent.press(screen.getByLabelText('Tag Nap'));
    expect(getState().asks.find((a) => a.id === ask.id)?.tagIds).toEqual([breakfast.id, nap.id]);
  });

  it('offers the headings, and no tag, while the question is filed nowhere', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const work = actions.addTag('Work', 'box', '#222')!;
    actions.addTag('Breakfast', 'tag', '#333', health.id);
    actions.addTag('Standup', 'tag', '#555', work.id);
    written();
    await open();
    await expand();
    await viaMenu(`Edit ${SLEEP}`, 'Edit');

    // A tag is read against its heading, so the heading comes first and the
    // tags wait for it — the same rule as the new-question form.
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Breakfast')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Standup')).not.toBeOnTheScreen();
  });

  it('gathers the three ways a question is raised into one field', async () => {
    written();
    await open();
    await expand();

    // By time, by routine, by place is one answer, so it reads as one line
    // and opens as one editor rather than as separate stacked pickers.
    expect(screen.getByText('Triggered by')).toBeOnTheScreen();
    await viaMenu(`Edit ${SLEEP}`, 'Edit');
    expect(screen.getByLabelText('At a time')).toBeOnTheScreen();
  });

  it('opens every setting at once, not one menu per setting', async () => {
    written();
    await open();
    await expand();

    // A column of identical ⋮ menus each holding the same single word was the
    // question asking which field you meant, when what you had decided was
    // that you wanted to change the question.
    expect(screen.queryByLabelText('Edit Triggered by')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Edit Asked on')).not.toBeOnTheScreen();

    await viaMenu(`Edit ${SLEEP}`, 'Edit');

    // One press, and both fields are open.
    expect(screen.getByLabelText('At a time')).toBeOnTheScreen();
    expect(screen.getByLabelText('Monday')).toBeOnTheScreen();
  });

  it('keeps the way in off a closed row', async () => {
    written();
    await open();

    // Closed, the row is a line in a list to read down: the chevron already
    // promises what tapping it does, and the menu said the same word again.
    expect(screen.queryByLabelText(`Edit ${SLEEP}`)).not.toBeOnTheScreen();
    await expand();
    expect(screen.getByLabelText(`Edit ${SLEEP}`)).toBeOnTheScreen();
  });

  it('offers daily or named days on your own questions', async () => {
    const ask = actions.addAsk('How was your workout?', '20:00', 'task');
    actions.updateAsk(ask.id, { days: [1, 2, 3, 4, 5] });
    await open();
    // The row's own control is labelled with the question and its summary.
    await fireEvent.press(screen.getByLabelText(/^How was your workout\?\./));

    // The summary is the selector while it is shut.
    expect(screen.getByText('Weekdays')).toBeOnTheScreen();
    expect(screen.getByText('Asked on')).toBeOnTheScreen();
  });
});

/**
 * A question raised at a place, listed with the place in it.
 *
 * "How was the gym workout?" is one sentence and can be hung on two fences, so
 * a list of them said the same words twice and left the reader to open each
 * one to find out which gym it meant. See `askAt`.
 */
describe('a question the list shows a place for', () => {
  const atTheGym = (name: string, question: string) => {
    const place = actions.addPlace(name, '', 51.5, -0.1, 150, 'gym');
    const ask = actions.addAsk(question, '20:00', 'task')!;
    actions.addTrigger(
      `Leaving ${name}`,
      { kind: 'place', placeId: place.id, on: 'leave', after: 5 },
      [ask.id],
    );
    return ask;
  };

  it('works the place into the row rather than only into the chip below it', async () => {
    atTheGym('Apartment gym', 'How was the gym workout?');
    await open();

    expect(screen.getByText('How was the gym workout at Apartment gym?')).toBeOnTheScreen();
  });

  it('tells two copies of one question apart by where each is asked', async () => {
    atTheGym('Apartment gym', 'How was the gym workout?');
    atTheGym('Club Studio', 'How was the gym workout?');
    await open();

    expect(screen.getByText('How was the gym workout at Apartment gym?')).toBeOnTheScreen();
    expect(screen.getByText('How was the gym workout at Club Studio?')).toBeOnTheScreen();
  });

  it('leaves a question no place raises exactly as it was written', async () => {
    actions.addAsk('How did you sleep?', '07:00', 'sleep');
    await open();

    expect(screen.getByText('How did you sleep?')).toBeOnTheScreen();
  });
});

/**
 * Re-filing a question, without losing it.
 *
 * The list is grouped by heading and every heading starts shut, so choosing a
 * category for an open question moved its row into a group that was not being
 * drawn: the card unmounted mid-edit, and the question was gone from the page
 * it was being edited on. Nothing said where it had gone, and nothing had gone
 * wrong — the list had simply filed it out of sight.
 */
describe('filing an open question under a heading', () => {
  const SLEEP = 'How did you sleep last night?';

  const openEditor = async () => {
    await fireEvent.press(screen.getByLabelText(new RegExp('^' + SLEEP)));
    await viaMenu(`Edit ${SLEEP}`, 'Edit');
  };

  it('leaves the card open where it lands, rather than unmounting it', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addAsk(SLEEP, '07:00', 'sleep');
    await open();
    await openEditor();

    await fireEvent.press(screen.getByLabelText('Category Health'));

    expect(getState().asks[0].categoryId).toBe(health.id);
    // Still the same card, still open and still being edited.
    expect(screen.getByLabelText(`Done editing ${SLEEP}`)).toBeOnTheScreen();
  });

  it('leaves it on the page once the card is closed again', async () => {
    actions.addTag('Health', 'box', '#111');
    actions.addAsk(SLEEP, '07:00', 'sleep');
    await open();
    await openEditor();
    await fireEvent.press(screen.getByLabelText('Category Health'));

    // Shut it the way it was opened. The heading it moved under was opened by
    // the move, so the question is where the reader left it rather than folded
    // away behind a heading they never touched.
    await fireEvent.press(screen.getByLabelText(new RegExp('^' + SLEEP)));

    expect(screen.getByText(SLEEP)).toBeOnTheScreen();
  });

  it('opens the loose heading when the category is taken off again', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk(SLEEP, '07:00', 'sleep')!;
    actions.addAsk('How was your workout?', '20:00', 'task');
    actions.updateAsk(ask.id, { categoryId: health.id });
    await open();
    await openGroup('Health');
    await openEditor();

    await fireEvent.press(screen.getByLabelText('Clear the category Health'));
    await fireEvent.press(screen.getByLabelText(new RegExp('^' + SLEEP)));

    // Filed nowhere is still filed somewhere on this page: the loose group,
    // headed "N/A" once anything else has a heading of its own.
    expect(getState().asks.find((a) => a.id === ask.id)?.categoryId).toBeUndefined();
    expect(screen.getByText(SLEEP)).toBeOnTheScreen();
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
    await viaMenu('Edit How was your workout?', 'Edit');
  };

  it('offers the same three answers as the form that wrote it', async () => {
    workout();
    await openRow();

    expect(screen.getByLabelText('At a time')).toBeOnTheScreen();
    expect(screen.getByLabelText('By routine')).toBeOnTheScreen();
    expect(screen.getByLabelText('At a place')).toBeOnTheScreen();

    // And no fourth, nor a trigger list under the times: a trigger belongs to
    // a routine, so the routine is how it is reached — the same three answers
    // the form that wrote this one offers.
    expect(screen.queryByLabelText('By trigger')).not.toBeOnTheScreen();
    expect(screen.queryByText('Or a trigger')).not.toBeOnTheScreen();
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

    await fireEvent.press(screen.getByLabelText('At a place'));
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

    await fireEvent.press(screen.getByLabelText('At a place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));

    const fence = getState().triggers.find((t) => t.when.kind === 'place');
    expect(fence?.when).toMatchObject({ kind: 'place', on: 'arrive' });
    expect(fence?.askIds).toContain(ask.id);
  });

  it('moves the fence to the other crossing rather than watching both', async () => {
    actions.addPlace('Gym', '12 High Street', 51.5, -0.1, 150, 'gym');
    const ask = workout();
    await openRow();

    await fireEvent.press(screen.getByLabelText('At a place'));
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

    await fireEvent.press(screen.getByLabelText('At a place'));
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

/**
 * A detailed question's name and the question it opens with.
 *
 * They were one box, and one box cannot be both. A journal of detailed
 * questions listed six rows of "How was your work today?" with nothing to tell
 * them apart, and naming them instead meant being asked "Work reflection" at
 * six in the evening — a filing label where a sentence should be. So the box
 * at the top is the name and the sentence is written at the head of the flow,
 * under the filing that decides where the name is shelved.
 */
describe('what a detailed question is called, and what it asks', () => {
  it('stores the name and the question apart', async () => {
    await open();
    await compose('Detailed');
    await askSomething('Work reflection');
    await startWith('How was your work today?');
    await pickTime();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.question === 'Work reflection')!;
      expect(ask.startQuestion).toBe('How was your work today?');
    });
  });

  it('lists the question under its name', async () => {
    await open();
    await compose('Detailed');
    await askSomething('Work reflection');
    await startWith('How was your work today?');
    await pickTime();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    // The row is what you scan a page of forty questions by, so it is the
    // name that has to be on it — the sentence would say nothing about which
    // of six work questions this one is.
    await waitFor(() => expect(screen.getByLabelText('Filing, 1 question')).toBeOnTheScreen());
    await fireEvent.press(screen.getByLabelText('Filing, 1 question'));

    expect(screen.getByText('Work reflection')).toBeOnTheScreen();
    expect(screen.queryByText('How was your work today?')).not.toBeOnTheScreen();
  });

  it('asks the starting question, not the name', async () => {
    await open();
    await compose('Detailed');
    await askSomething('Work reflection');
    await startWith('How was your work today?');
    await pickTime();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.question === 'Work reflection')!;
      // What the check-in and the notification put in front of the reader.
      expect(askText(ask)).toBe('How was your work today?');
    });
  });

  it('will not save a detailed question with nothing to ask', async () => {
    await open();
    await compose('Detailed');
    await askSomething('Work reflection');
    await pickTime();
    await fileForm();

    // Named, filed, timed — and it would arrive reading "Work reflection".
    // The button says which step is missing rather than sitting dead.
    expect(screen.getByText('Write the starting question')).toBeOnTheScreen();
  });

  it('leaves a simple question as the one sentence it is', async () => {
    await open();
    await compose();
    await askSomething('Did you walk today?');
    await pickTime();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.question === 'Did you walk today?')!;
      // One box, and no second copy of it: a simple question is its own name.
      expect(ask.startQuestion).toBeUndefined();
      expect(askText(ask)).toBe('Did you walk today?');
    });
  });
});

/**
 * The two kinds of question, and the branches the detailed one splits into.
 *
 * A simple question asks one thing. A detailed one asks a first thing and then
 * decides what to ask next from how that was answered — "did you go to the
 * gym", and then either "how long did you train" or "what got in the way".
 * The builder draws that as lanes, because "what happens if they say no" is
 * one question and a flat list answers it a chip at a time.
 */
describe('a detailed question', () => {
  it('is offered at the door, beside the simple one', async () => {
    await open();
    await fireEvent.press(screen.getByLabelText('Open add menu', { includeHiddenElements: true }));

    // The choice that used to sit halfway down the form under a heading you
    // had to already know to look for.
    expect(screen.getByText('Simple Question')).toBeOnTheScreen();
    expect(screen.getByText('Detailed Question')).toBeOnTheScreen();
  });

  it('opens with something to branch on', async () => {
    await open();
    await compose('Detailed');
    await askSomething();

    // A flow whose root takes a paragraph has nothing to split, so a fresh
    // one starts on the format that gives it two lanes.
    expect(screen.getByLabelText('If they say Yes')).toBeOnTheScreen();
    expect(screen.getByLabelText('If they say No')).toBeOnTheScreen();
  });

  it('leaves a simple question simple', async () => {
    await open();
    await compose();

    expect(screen.queryByLabelText('If they say Yes')).not.toBeOnTheScreen();
  });

  it('draws a lane per outcome, and the trunk that is always asked', async () => {
    await open();
    await compose('Detailed');
    await askSomething();

    expect(screen.getByLabelText('Add a follow-up to Always asked next')).toBeOnTheScreen();
    expect(screen.getByLabelText('Add a follow-up to If they say Yes')).toBeOnTheScreen();
    expect(screen.getByLabelText('Add a follow-up to If they say No')).toBeOnTheScreen();
  });

  it('files a question into the branch whose plus was tapped', async () => {
    await open();
    await compose('Detailed');
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Did you go to the gym today?',
    );

    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say No'));
    await fireEvent.changeText(
      screen.getByLabelText('Follow-up 3.1 wording'),
      'What got in the way?',
    );

    await startWith();
    await pickTime();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.question === 'Did you go to the gym today?')!;
      expect(ask.flowMode).toBe('flow');
      expect(ask.flowSteps).toHaveLength(1);
      expect(ask.flowSteps?.[0].question).toBe('What got in the way?');
      // The lane it was added under, without anyone having to pick a chip.
      expect(ask.flowSteps?.[0].condition).toBe('if_no');
    });
  });

  it('keeps the branches apart', async () => {
    await open();
    await compose('Detailed');
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Did you go to the gym today?',
    );

    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say Yes'));
    await fireEvent.changeText(
      screen.getByLabelText('Follow-up 2.1 wording'),
      'How long did you train?',
    );
    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say No'));
    await fireEvent.changeText(
      screen.getByLabelText('Follow-up 3.1 wording'),
      'What got in the way?',
    );

    await startWith();
    await pickTime();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.question === 'Did you go to the gym today?')!;
      expect(ask.flowSteps).toHaveLength(2);
      const byCondition = Object.fromEntries(
        (ask.flowSteps ?? []).map((step) => [step.condition, step.question]),
      );
      expect(byCondition.if_yes).toBe('How long did you train?');
      expect(byCondition.if_no).toBe('What got in the way?');
    });
  });

  it('moves a question from one branch to the other', async () => {
    await open();
    await compose('Detailed');
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Did you go to the gym today?',
    );

    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say Yes'));
    await fireEvent.changeText(
      screen.getByLabelText('Follow-up 2.1 wording'),
      'What got in the way?',
    );
    // Written into the wrong lane, which is the one edit the lanes cannot
    // express by themselves.
    await fireEvent.press(screen.getByLabelText('Move to If they say No'));

    await startWith();
    await pickTime();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.question === 'Did you go to the gym today?')!;
      expect(ask.flowSteps?.[0].condition).toBe('if_no');
    });
  });

  it('numbers each branch and the questions housed in it', async () => {
    await open();
    await compose('Detailed');
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Did you go to the gym today?',
    );

    // Every branch is numbered in the order it is drawn — the trunk first,
    // then one per outcome — so a question can be named by where it sits
    // rather than described. Nothing on the page said which branch a question
    // was in except how far in from the left it started.
    expect(screen.getByText('1.0')).toBeOnTheScreen();
    expect(screen.getByText('2.0')).toBeOnTheScreen();
    expect(screen.getByText('3.0')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say Yes'));
    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say Yes'));
    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say No'));

    // Counted within its own branch, not across the flow: the second question
    // under Yes is 2.2, and the first under No goes back to 3.1.
    expect(screen.getByText('2.1')).toBeOnTheScreen();
    expect(screen.getByText('2.2')).toBeOnTheScreen();
    expect(screen.getByText('3.1')).toBeOnTheScreen();
  });

  it('renumbers a question when its branch goes', async () => {
    await open();
    await compose('Detailed');
    await askSomething();
    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say No'));
    expect(screen.getByText('3.1')).toBeOnTheScreen();

    // The branches go with the format, and the question falls back to the
    // trunk — so its number changes to say so, which is the number doing the
    // job an indent could not.
    await fireEvent.press(screen.getByText('Rating (1-5)'));

    expect(screen.getByText('1.1')).toBeOnTheScreen();
    expect(screen.queryByText('3.1')).not.toBeOnTheScreen();
  });

  it('says so when the root answer cannot be branched on', async () => {
    await open();
    await compose('Detailed');
    await askSomething();

    // A rating from one to five gives no outcome you could write a rule
    // against, so the branches go and the builder says why.
    await fireEvent.press(screen.getByText('Rating (1-5)'));

    expect(screen.queryByLabelText('If they say Yes')).not.toBeOnTheScreen();
    expect(screen.getByText(/Set the answer format to Yes \/ No/)).toBeOnTheScreen();
  });

  it('keeps a branch question when the branch under it goes', async () => {
    await open();
    await compose('Detailed');
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Did you go to the gym today?',
    );
    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say No'));
    await fireEvent.changeText(
      screen.getByLabelText('Follow-up 3.1 wording'),
      'What got in the way?',
    );

    await fireEvent.press(screen.getByText('Rating (1-5)'));

    // Falls back to the trunk rather than vanishing: it is still a question
    // somebody wrote, and losing it because a chip above it changed would be
    // the worse of the two.
    expect(
      screen.getByLabelText('Follow-up 1.1 wording'),
    ).toHaveDisplayValue('What got in the way?');
  });
});

/**
 * Choosing a routine to be asked by.
 *
 * A routine has no clock of its own — its blocks are its times — so picking
 * one has to say which hours that actually means, and the lag underneath is
 * counted from each of those blocks rather than from the routine as a whole.
 */
describe('asking by routine', () => {
  /** Picks "By routine" on the open composer, then the routine named. */
  const byRoutine = async (label: string) => {
    await fireEvent.press(screen.getByLabelText('By routine'));
    await fireEvent.press(screen.getByLabelText(`Routine ${label}`));
  };

  /** A routine with one block, which is the smallest thing that runs. */
  const workday = (start = '09:00', end?: string) => {
    const work = actions.addRoutine('Workday')!;
    const block = actions.addBreakSlot(start, 0, 'Deep work', work.id, 'focus');
    if (end) actions.updateBreakSlot(block.id, { hasEndTime: true, endTime: end });
    return work;
  };

  it('shows the hours the routine actually runs', async () => {
    workday('09:00', '17:30');
    await open();
    await compose();
    await byRoutine('Workday');

    // "Work" says nothing about whether a question lands at nine or at six.
    // The blocks carry their own hours, so they are the answer rather than a
    // line above them summarising what they already say — and a block that
    // runs until half five says so, rather than only when it opens.
    expect(screen.getByLabelText('Block Deep work, 09:00 to 17:30')).toBeOnTheScreen();
    expect(screen.getByText('09:00 – 17:30')).toBeOnTheScreen();
    expect(screen.queryByText('09:00 – 17:30 · 1 block')).not.toBeOnTheScreen();
  });

  it('reads a block with no end time as the one moment it is', async () => {
    workday('19:00');
    await open();
    await compose();
    await byRoutine('Workday');

    expect(screen.getByLabelText('Block Deep work, 19:00')).toBeOnTheScreen();
  });

  it('counts the blocks, since each of them raises the question', async () => {
    const work = workday('09:00', '12:00');
    actions.addBreakSlot('14:00', 0, 'Afternoon', work.id, 'focus');
    await open();
    await compose();
    await byRoutine('Workday');

    // Both of them, each under its own hour — the count was a worse way of
    // saying what the list says by being a list.
    expect(screen.getByLabelText('Block Deep work, 09:00 to 12:00')).toBeOnTheScreen();
    // And one with no end is a moment, not a period, so it reads as one.
    expect(screen.getByLabelText('Block Afternoon, 14:00')).toBeOnTheScreen();
    expect(screen.queryByText('09:00 – 14:00 · 2 blocks')).not.toBeOnTheScreen();
  });

  it('warns when the routine has no blocks to raise anything', async () => {
    actions.addRoutine('Workday');
    await open();
    await compose();
    await byRoutine('Workday');

    // Worth saying at the moment of choosing rather than leaving to be
    // discovered by a question that is never asked.
    expect(screen.getByText(/No blocks yet/)).toBeOnTheScreen();
  });

  it('offers to ask right after the block, or a while after it', async () => {
    workday('09:00', '17:30');
    await open();
    await compose();
    await byRoutine('Workday');

    expect(screen.getByLabelText('Right after')).toBeOnTheScreen();
    expect(screen.getByLabelText('15 min')).toBeOnTheScreen();
    expect(screen.getByLabelText('A custom number of minutes')).toBeOnTheScreen();
  });

  it('takes a number of minutes nobody thought to offer', async () => {
    workday('09:00', '17:30');
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'How is it going?',
    );
    await byRoutine('Workday');

    // Forty minutes into a workout is a real answer, and the chips do not
    // have it.
    // Typed into the rail's last chip, where the number goes.
    await fireEvent.changeText(screen.getByLabelText('Minutes to wait'), '40');

    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));
    await waitFor(() =>
      expect(getState().asks.find((a) => a.question === 'How is it going?')?.blockAfter).toBe(40),
    );
  });

  it('puts the question on every block of the routine', async () => {
    const work = workday('09:00', '12:00');
    actions.addBreakSlot('14:00', 0, 'Afternoon', work.id, 'focus');
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'How is it going?',
    );
    await byRoutine('Workday');

    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.question === 'How is it going?')!;
      // A routine's blocks are its times, so the whole of it raises the
      // question rather than one block picked out by hand. Its own blocks
      // only: a journal opens with a default schedule that belongs to no
      // routine, and nothing here should have reached those.
      const blocks = getState().breaks.slots.filter((s) => s.routineId === work.id);
      expect(blocks).toHaveLength(2);
      for (const slot of blocks) expect(slot.askIds).toContain(ask.id);
      for (const slot of getState().breaks.slots.filter((s) => s.routineId !== work.id)) {
        expect(slot.askIds ?? []).not.toContain(ask.id);
      }
    });
  });
});

/**
 * One part of the form lit, the rest receded.
 *
 * The form asks for five unrelated things down one column under headings in
 * the same grey, so the eye has to re-find its place after every tap. Lighting
 * the part in hand says where you are without taking anything away.
 */
describe('the part of the form in hand', () => {
  /** The opacity a style array actually resolves to, flattened as RN would. */
  const opacityOf = (node: ReturnType<typeof screen.getByLabelText>) => {
    const style = StyleSheet.flatten(node.props.style) ?? {};
    return style.opacity ?? 1;
  };

  /** Whether a section is the one in hand — only that one draws a border. */
  const inHand = (node: ReturnType<typeof screen.getByLabelText>) => {
    const style = StyleSheet.flatten(node.props.style) ?? {};
    return style.borderColor !== 'transparent';
  };

  const sectionNamed = (name: string) => screen.getByLabelText(name);

  it('opens on the question, which is the one field it cannot do without', async () => {
    await open();
    await compose();

    // Lit, so it is where the eye lands and where the caret belongs.
    expect(opacityOf(sectionNamed('When to ask'))).toBeLessThan(1);
  });

  it('lights the section that was touched', async () => {
    await open();
    await compose();

    await fireEvent(sectionNamed('When to ask'), 'touchStart');

    expect(opacityOf(sectionNamed('When to ask'))).toBe(1);
  });

  it('moves the light rather than lighting two at once', async () => {
    await open();
    await compose();

    await fireEvent(sectionNamed('When to ask'), 'touchStart');
    await fireEvent(sectionNamed('Your question'), 'touchStart');

    expect(inHand(sectionNamed('Your question'))).toBe(true);
    expect(inHand(sectionNamed('When to ask'))).toBe(false);
  });

  it('recedes a section without hiding what it already holds', async () => {
    await open();
    await compose();
    await fireEvent(sectionNamed('When to ask'), 'touchStart');

    // Dimmed, not collapsed: a form that hides an answered field to keep
    // itself tidy is a form you cannot check before saving.
    expect(screen.getByLabelText('At a time')).toBeOnTheScreen();
    expect(screen.getByLabelText('By routine')).toBeOnTheScreen();
  });

  it('moves the light on to the answer once the filing is done', async () => {
    await open();
    await compose();
    await fileForm();

    // A heading and a label is a finished answer, and what follows it is the
    // step nobody scrolls to on their own.
    expect(opacityOf(sectionNamed('Response format'))).toBe(1);
  });

  it('opens on the question even when it opens already filed', async () => {
    // The category survives a save on purpose — questions arrive in runs — and
    // a heading with no labels under it counts as filed on its own, so the next
    // form is filed before it has been asked anything. Being filed is not what
    // moves the light; becoming filed is.
    actions.addTag('Filing', 'box', '#111');
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Did you walk today?',
    );
    await waitFor(() => expect(screen.getByLabelText('Category Filing')).toBeOnTheScreen());
    await fireEvent.press(screen.getByLabelText('Category Filing'));
    await pickTime();
    await fireEvent.press(screen.getByLabelText('Add Question'));
    await waitFor(() => expect(getState().asks).toHaveLength(1));
    await compose();

    // Reachable, so not dimmed — but not the one in hand either.
    expect(inHand(sectionNamed('Response format'))).toBe(false);
  });

  it('keeps a section it has already passed at full strength', async () => {
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Did you walk today?',
    );

    // Filing heads the form and is never dimmed — see RULES.md §10 — while
    // what is still waiting on it stays dimmed.
    expect(screen.getByTestId('filing-lane')).toBeOnTheScreen();
    expect(opacityOf(sectionNamed('When to ask'))).toBeLessThan(1);
  });

  it('comes back to the question once one is saved', async () => {
    // Something has to raise the question or the form will not save, and a
    // routine is the shortest way to say so.
    const work = actions.addRoutine('Workday')!;
    actions.addBreakSlot('09:00', 0, 'Deep work', work.id, 'focus');
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Did you walk today?',
    );
    await fireEvent(sectionNamed('When to ask'), 'touchStart');
    await fireEvent.press(screen.getByLabelText('By routine'));
    await fireEvent.press(screen.getByLabelText('Routine Workday'));
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => expect(getState().asks).toHaveLength(1));
    await compose();

    // Whatever is written next starts at the top, not wherever the last one
    // happened to finish. Read off which section holds the border rather than
    // which are dimmed: the category is kept between questions on purpose —
    // they arrive in runs — so the filing above is legitimately answered
    // already, and nothing under it is waiting on anything.
    expect(inHand(sectionNamed('When to ask'))).toBe(false);
  });
});

/**
 * Which kind of question this is, asked under the question itself.
 *
 * The dial still names the two kinds as a way in, so the mode is usually
 * settled before the form is read — but it was settled at a door, out of sight
 * of the thing it describes, and could not be changed without starting again.
 * Asked under the question, it is answered next to what it is about and before
 * anything below depends on it: the formats are the starting question's, and
 * the follow-ups hang off it.
 */
describe('choosing between a simple and a detailed question', () => {
  it('asks under the question, not only at the door', async () => {
    await open();
    await compose('Detailed');

    expect(screen.getByLabelText('Make this a simple question')).toBeOnTheScreen();
    expect(screen.getByLabelText('Make this a detailed question')).toBeOnTheScreen();
  });

  it('arrives set to whichever way in was taken', async () => {
    await open();
    await compose('Detailed');

    expect(
      screen.getByLabelText('Make this a detailed question').props.accessibilityState.checked,
    ).toBe(true);
    expect(
      screen.getByLabelText('Make this a simple question').props.accessibilityState.checked,
    ).toBe(false);
  });

  it('can be changed after the question is written', async () => {
    await open();
    await compose();
    await askSomething();

    // A simple question, then not: the choice was made at a door, and going
    // back through it meant starting again.
    expect(screen.getByPlaceholderText(/Title for your question/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Make this a detailed question'));

    expect(screen.getByPlaceholderText(/Name this detailed question/)).toBeOnTheScreen();
  });

  it('keeps the box a name once it is detailed, and asks the question below', async () => {
    await open();
    await compose('Detailed');
    await askSomething('Work reflection');

    // One box cannot be both the row a journal of forty questions is read by
    // and the sentence the reader is shown at six in the evening. The name
    // stays at the top; the sentence is written at the head of the flow.
    expect(screen.getByPlaceholderText(/Name this detailed question/)).toBeOnTheScreen();
    expect(screen.getByText(/The box above names this set of questions/)).toBeOnTheScreen();
    expect(screen.getByLabelText('The question this flow starts with')).toBeOnTheScreen();
  });

  it('still builds the kind the dial asked for', async () => {
    await open();
    await compose('Detailed');
    await askSomething();

    // The mode came from the dial, so the branches are here without the form
    // having offered a switch.
    expect(screen.getByLabelText('If they say Yes')).toBeOnTheScreen();
  });

  it('comes back when editing a question that already exists', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk('Did you go to the gym?', '09:00', 'idea')!;
    actions.updateAsk(ask.id, { categoryId: health.id });

    await open();
    await openGroup('Health');
    await fireEvent.press(screen.getByText('Did you go to the gym?'));

    // A saved question is the only place left to change your mind.
    expect(screen.getByLabelText('Make this a detailed question')).toBeOnTheScreen();
  });

  it('turns a saved simple question into a detailed one', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk('Did you go to the gym?', '09:00', 'idea')!;
    actions.updateAsk(ask.id, { categoryId: health.id });

    await open();
    await openGroup('Health');
    await fireEvent.press(screen.getByText('Did you go to the gym?'));
    await fireEvent.press(screen.getByLabelText('Make this a detailed question'));

    await waitFor(() =>
      expect(getState().asks.find((a) => a.id === ask.id)?.flowMode).toBe('flow'),
    );
  });
});

/**
 * Tags wear a hash; the headings above them do not.
 *
 * The two are told apart on every screen by being drawn differently, and the
 * hash is part of that: "#gym" is a label you put on something, "Health" is
 * the drawer it goes in.
 */
describe('how a tag is written', () => {
  it('writes a tag with a hash in front of it', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('gym', 'tag', '#222', health.id);
    await open();

    expect(screen.getByText('#gym')).toBeOnTheScreen();
  });

  it('leaves the heading above it alone', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('gym', 'tag', '#222', health.id);
    await open();

    // A category is the drawer, not a label — hashing both would flatten the
    // one distinction the filing rests on.
    expect(screen.getByText('Health')).toBeOnTheScreen();
    expect(screen.queryByText('#Health')).not.toBeOnTheScreen();
  });

  it('leaves All alone, which is not a tag at all', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('gym', 'tag', '#222', health.id);
    await open();

    expect(screen.queryByText('#All')).not.toBeOnTheScreen();
  });

  it('says the plain word to a screen reader', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('gym', 'tag', '#222', health.id);
    await open();

    // "hash gym" read aloud is worse than "gym"; the hash is how the label is
    // drawn, not part of its name.
    expect(screen.getByLabelText('Show tag gym')).toBeOnTheScreen();
  });
});

/**
 * A heading is set as it was typed.
 *
 * `type.eyebrow` uppercases, which is right for a label the app wrote —
 * CATEGORIES, TAGS — and wrong for one the user did. A journal that shouts
 * "HEALTH" back at someone who wrote "Health" is correcting them.
 */
describe('how a category heading is set', () => {
  /**
   * The heading on the group, not the chip of the same name in the filter
   * strip above it — the word appears twice on this page.
   */
  const headingFor = async (label: string) => {
    const health = actions.addTag(label, 'box', '#111')!;
    const ask = actions.addAsk('Did you walk today?', '09:00', 'idea')!;
    actions.updateAsk(ask.id, { categoryId: health.id });
    await open();
    const group = screen.getByLabelText(`${label}, 1 question`);
    return within(group).getByText(label);
  };

  it('leaves the word alone rather than putting it in capitals', async () => {
    const heading = await headingFor('Health');
    const style = StyleSheet.flatten(heading.props.style) ?? {};

    expect(style.textTransform).not.toBe('uppercase');
  });

  it('keeps the capitals on the app own labels above it', async () => {
    await headingFor('Health');

    // Categories and Tags name the two rows and are the app's words, not
    // anybody's filing — so the style sets them in capitals.
    const rowLabel = screen.getByText('Categories');
    const style = StyleSheet.flatten(rowLabel.props.style) ?? {};
    expect(style.textTransform).toBe('uppercase');
  });

  it('counts the questions beside the heading, not inside it', async () => {
    const heading = await headingFor('Health');

    // The count used to be two spaces and a number appended inside the
    // heading's own Text, which set it in the heading's colour and made it
    // read as part of the word.
    expect(heading.props.children).toBe('Health');
    const group = screen.getByLabelText('Health, 1 question');
    expect(within(group).getByText('1')).toBeOnTheScreen();
  });
});

/**
 * Filing is what the form asks for, not what it offers.
 *
 * A question saved under nothing is one nobody meets again: the page lists
 * questions under their headings, and an unfiled one has no heading to be
 * under. So the form asks for a heading and a label before it will save.
 */
describe('filing a new question', () => {
  const withFiling = () => {
    const box = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Sleep', 'tag', '#222', box.id);
    return box;
  };

  const typeQuestion = async () => {
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Did you walk today?',
    );
  };

  it('names each line rather than heading both at once', async () => {
    withFiling();
    await open();
    await compose();

    // One title over the pair had to name two things — "category & tags" —
    // and then neither line was labelled. (The filter rails above the list
    // say Categories too; this is the picker's own.)
    expect(within(screen.getByTestId('filing-lane')).getByText('Categories')).toBeOnTheScreen();
    expect(screen.queryByText('CATEGORY & TAGS')).not.toBeOnTheScreen();
    expect(screen.queryByText('Optional')).not.toBeOnTheScreen();
  });

  it('opens with the rows already showing, since they have to be answered', async () => {
    withFiling();
    await open();
    await compose();

    // A required step folded away is one the reader finds by being refused.
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
  });

  it('asks for a category before it will save', async () => {
    withFiling();
    await open();
    await compose();
    await typeQuestion();

    expect(screen.getByText('Pick a category')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Add Question'));
    expect(getState().asks).toHaveLength(0);
  });

  it('does not ask for a tag, which is a refinement rather than a step', async () => {
    withFiling();
    await open();
    await compose();
    await typeQuestion();
    await fireEvent.press(screen.getByLabelText('Category Health'));
    await pickTime();

    // A category is the shelf and is genuinely required. A label is a finer
    // word for a shelf already chosen — and demanding one made the commonest
    // question in the journal, one that belongs under Health and needs no more
    // than that, impossible to write without inventing a label for it.
    expect(screen.queryByText('Pick a tag')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const [ask] = getState().asks;
      expect(ask.categoryId).toBeTruthy();
      expect(ask.tagIds ?? []).toEqual([]);
    });
  });

  it('saves once both are chosen', async () => {
    withFiling();
    await open();
    await compose();
    await typeQuestion();
    await fireEvent.press(screen.getByLabelText('Category Health'));
    await fireEvent.press(screen.getByLabelText('Tag Sleep'));
    await pickTime();

    await fireEvent.press(screen.getByLabelText('Add Question'));
    await waitFor(() => expect(getState().asks).toHaveLength(1));
  });

  it('does not demand a tag a heading does not have', async () => {
    // Tags are made outside this form, so requiring one here would be a door
    // with no handle: the question could not be saved and the form could not
    // make the tag.
    actions.addTag('Health', 'box', '#111');
    await open();
    await compose();
    await typeQuestion();
    await fireEvent.press(screen.getByLabelText('Category Health'));

    // One sentence for an empty lane now: a heading with nothing under it
    // falls back to every label there is, so the only way to see this is a
    // journal holding no labels at all — which is this one.
    expect(screen.getAllByText(/No tags yet/).length).toBeGreaterThan(0);
    await pickTime();
    await fireEvent.press(screen.getByLabelText('Add Question'));
    await waitFor(() => expect(getState().asks).toHaveLength(1));
  });

  it('puts the tags beside the heading once it is answered', async () => {
    withFiling();
    await open();
    await compose();
    await typeQuestion();

    expect(within(screen.getByTestId('filing-lane')).getByText('Categories')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Category Health'));

    // One line: the heading as its pill, and its tags on the rest of the same
    // row rather than on a second one under it. See RULES.md §10.
    const lane = within(screen.getByTestId('filing-lane'));
    expect(lane.getByLabelText('Clear the category Health')).toBeOnTheScreen();
    expect(lane.getByLabelText('Tag Sleep')).toBeOnTheScreen();
    // The one "Tags" is the filter rail's, above the list — none on the form.
    expect(screen.getAllByText('Tags')).toHaveLength(1);
  });

  it('makes nothing, here or in the drawer', async () => {
    withFiling();
    await open();
    await compose();

    // Headings and labels are made in Tags, and reached from the + on the
    // filter strip — never mid-question.
    expect(screen.queryByLabelText('Make a new category')).not.toBeOnTheScreen();
    expect(screen.queryByText('+ New Category')).not.toBeOnTheScreen();
    expect(screen.queryByText('+ Add Tag')).not.toBeOnTheScreen();
  });
});

/**
 * What the form asks, and where it asks it.
 *
 * The two scales are part of how a question is answered, so they belong with
 * the formats rather than under a heading of their own at the foot of the
 * page — that put "how is this answered" in two places a screen apart. And
 * filing is asked once, at the top, never again inside a flow.
 */
describe('where the form asks each thing', () => {
  const withFiling = () => {
    const box = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Sleep', 'tag', '#222', box.id);
  };

  it('offers the scales beside the answer formats', async () => {
    withFiling();
    await open();
    await compose();
    await askSomething();

    expect(screen.getByLabelText('Mood scale')).toBeOnTheScreen();
    expect(screen.getByLabelText('Energy scale')).toBeOnTheScreen();
  });

  it('no longer keeps a section of its own for them', async () => {
    withFiling();
    await open();
    await compose();

    expect(screen.queryByText('ADDITIONAL RATINGS & ASPECTS')).not.toBeOnTheScreen();
  });

  it('offers them on a detailed question too', async () => {
    withFiling();
    await open();
    await compose('Detailed');
    await askSomething();

    expect(screen.getByLabelText('Mood scale')).toBeOnTheScreen();
    expect(screen.getByLabelText('Energy scale')).toBeOnTheScreen();
  });

  it('saves a question carrying a scale', async () => {
    withFiling();
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Did you walk today?',
    );
    await fireEvent.press(screen.getByLabelText('Mood scale'));
    await fileForm();
    await pickTime();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() =>
      expect(getState().asks.find((a) => a.question === 'Did you walk today?')?.withEmotion).toBe(
        true,
      ),
    );
  });

  it('asks for filing once, at the top, and never inside a flow', async () => {
    withFiling();
    await open();
    await compose('Detailed');
    await askSomething();
    await fireEvent.press(screen.getByLabelText('Category Health'));
    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say Yes'));

    // One category row on the page — the one at the title. A sub-question is
    // part of the question above it and is filed with it.
    expect(screen.getAllByLabelText('Category Health')).toHaveLength(1);
    expect(screen.getAllByLabelText('Tag Sleep')).toHaveLength(1);
  });
});

/**
 * When a question is asked, offered as the day already runs.
 *
 * Most questions belong to a moment that already exists — the morning nudge,
 * the end of a block, another question asked just before. That used to be a
 * dropdown behind a link, under a second dropdown for the clock.
 */
describe('the row of times a question can be asked at', () => {
  it('offers the moments the day already has, and the clock last', async () => {
    const work = actions.addRoutine('Workday')!;
    actions.addBreakSlot('09:00', 0, 'Deep work', work.id, 'focus');
    await open();
    await compose();
    await fireEvent(screen.getByLabelText('When to ask'), 'touchStart');

    // Every moment the day has, with the hour it happens at.
    expect(screen.getByLabelText('Ask at Deep work, 09:00')).toBeOnTheScreen();
    expect(screen.getAllByLabelText(/^Ask at /).length).toBeGreaterThan(1);
    expect(screen.getByLabelText('Add a custom time')).toBeOnTheScreen();

    // And no dropdown, in either direction.
    expect(screen.queryByText('Hang it off something instead →')).not.toBeOnTheScreen();
    expect(screen.queryByText('Relative to')).not.toBeOnTheScreen();
  });

  it('hangs the question off the moment that was tapped', async () => {
    const work = actions.addRoutine('Workday')!;
    const block = actions.addBreakSlot('09:00', 0, 'Deep work', work.id, 'focus')!;
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Did you walk today?',
    );
    await fireEvent.press(screen.getByLabelText('Ask at Deep work, 09:00'));
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.question === 'Did you walk today?')!;
      // Hung off the block, not copied off it: it moves when the block moves.
      expect(ask.anchor).toMatchObject({ kind: 'break', ref: block.id, offset: 0 });
    });
  });

  it('takes a clock time from the picker the phone provides', async () => {
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Did you walk today?',
    );
    await pickTime();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.question === 'Did you walk today?')!;
      expect(ask.anchor).toBeUndefined();
      expect(ask.time).toBe('20:00');
    });
  });

  it('offers the parts of the day, which is what the day is divided by', async () => {
    actions.addDayPart('Second lunch', '13:30');
    await open();
    await compose();
    await fireEvent(screen.getByLabelText('When to ask'), 'touchStart');

    // The hours set under Edit Timeline, every one of them — they are the
    // frame the rest of the day is described against.
    expect(screen.getByLabelText('Ask at Second lunch, 13:30')).toBeOnTheScreen();
    expect(screen.getByLabelText('Ask at Afternoon, 16:00')).toBeOnTheScreen();
  });

  it('hangs the question off the part, so it moves when the part is retimed', async () => {
    const part = actions.addDayPart('Second lunch', '13:30')!;
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'What did you eat?',
    );
    await fireEvent.press(screen.getByLabelText('Ask at Second lunch, 13:30'));
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.question === 'What did you eat?')!;
      expect(ask.anchor).toMatchObject({ kind: 'part', ref: part.id, offset: 0 });
      expect(ask.time).toBe('13:30');
    });

    // Retiming the part moves the question with it. Everything that reads a
    // schedule — the check-in queue, the notification scheduler — resolves
    // through `askTime`; the hour stored on the question is the fallback it
    // would drop back to if the part were deleted.
    actions.setSlotTime(part.id, '14:15');
    const moved = getState().asks.find((a) => a.question === 'What did you eat?')!;
    expect(askTime(getState(), moved)).toBe('14:15');
  });

  it('offers no loose triggers, since a trigger belongs to a routine', async () => {
    actions.addTrigger('At 09:00', { kind: 'time', time: '09:00' }, []);
    await open();
    await compose();
    await fireEvent(screen.getByLabelText('When to ask'), 'touchStart');

    // Not a fourth kind of question, and not a second answer to "at a time"
    // either: a trigger is one of the moments a routine is made of, so it is
    // reached by picking the routine that holds it.
    expect(screen.queryByLabelText('By trigger')).not.toBeOnTheScreen();
    expect(screen.queryByText('Triggered by')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Triggered by At 09:00')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('By routine')).toBeOnTheScreen();
  });
});

/**
 * Which of a routine's blocks a question belongs to.
 *
 * A routine is a switch over several moments rather than a moment itself, so
 * "what did you eat" put on Meals was being asked at every block Meals had.
 */
describe('picking the blocks inside a routine', () => {
  const meals = () => {
    const routine = actions.addRoutine('Meals')!;
    const lunch = actions.addBreakSlot('12:00', 0, 'Lunch', routine.id, 'break')!;
    const dinner = actions.addBreakSlot('19:00', 0, 'Dinner', routine.id, 'break')!;
    return { routine, lunch, dinner };
  };

  const chooseMeals = async () => {
    await open();
    await compose();
    await askSomething('What did you eat?');
    await fireEvent(screen.getByLabelText('When to ask'), 'touchStart');
    await fireEvent.press(screen.getByLabelText('By routine'));
    await fireEvent.press(screen.getByLabelText('Routine Meals'));
  };

  it('shows the blocks the routine is made of', async () => {
    meals();
    await chooseMeals();

    expect(screen.getByLabelText('Block Lunch, 12:00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Block Dinner, 19:00')).toBeOnTheScreen();
    // Every block is a choice of its own, and the one it opens on.
    expect(screen.getByLabelText('Every block').props.accessibilityState?.checked).toBe(true);
  });

  it('asks only at the block that was picked', async () => {
    const { lunch, dinner } = meals();
    await chooseMeals();
    await fireEvent.press(screen.getByLabelText('Block Lunch, 12:00'));
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => expect(getState().asks).toHaveLength(1));
    const ask = getState().asks[0];
    const slots = getState().breaks.slots;
    expect(slots.find((s) => s.id === lunch.id)?.askIds).toContain(ask.id);
    expect(slots.find((s) => s.id === dinner.id)?.askIds ?? []).not.toContain(ask.id);
  });

  it('still puts it on all of them when none is singled out', async () => {
    const { lunch, dinner } = meals();
    await chooseMeals();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => expect(getState().asks).toHaveLength(1));
    const ask = getState().asks[0];
    for (const slot of [lunch, dinner]) {
      expect(getState().breaks.slots.find((s) => s.id === slot.id)?.askIds).toContain(ask.id);
    }
  });
});

/**
 * The heading, once it is answered, is one pill and a way back.
 *
 * A list only has to be a list while you are choosing from it: after that it
 * is eleven headings you did not pick taking half the row from the labels,
 * which are the part still being chosen.
 */
describe('the filing row once a heading is chosen', () => {
  const withFiling = () => {
    const box = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Sleep', 'tag', '#222', box.id);
    actions.addTag('Work', 'box', '#333');
  };

  it('drops the other headings and keeps a way back to them', async () => {
    withFiling();
    await open();
    await compose();
    await waitFor(() => expect(screen.getByLabelText('Category Work')).toBeOnTheScreen());

    await fireEvent.press(screen.getByLabelText('Category Health'));

    // One pill, and the labels under that heading beside it.
    expect(screen.queryByLabelText('Category Work')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tag Sleep')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Clear the category Health'));

    expect(screen.getByLabelText('Category Work')).toBeOnTheScreen();
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
  });

  it('takes the labels with the heading, since a label outlives nothing', async () => {
    withFiling();
    await open();
    await compose();
    await waitFor(() => expect(screen.getByLabelText('Category Health')).toBeOnTheScreen());
    await fireEvent.press(screen.getByLabelText('Category Health'));
    await fireEvent.press(screen.getByLabelText('Tag Sleep'));
    await fireEvent.press(screen.getByLabelText('Clear the category Health'));
    await fireEvent.press(screen.getByLabelText('Category Health'));

    expect(screen.getByLabelText('Tag Sleep').props.accessibilityState?.checked).toBe(false);
  });

  it('offers no way to make or unmake a label', async () => {
    withFiling();
    await open();
    await compose();
    await waitFor(() => expect(screen.getByLabelText('Category Health')).toBeOnTheScreen());
    await fireEvent.press(screen.getByLabelText('Category Health'));

    // The ⋮ used to open the whole manager over the question being written,
    // which put "rename this heading everywhere" one slip from "file it here".
    expect(screen.queryByLabelText('Manage tags')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Manage categories')).not.toBeOnTheScreen();
  });

  /**
   * The labels that are on, beside the heading rather than only inside the
   * row they were picked from.
   *
   * That row scrolls, so the answer could be off the end of it: a question
   * filed under three labels looked exactly like one filed under none until
   * you dragged the row back to check. The line holding the heading was empty
   * from the pill to the edge of the card, and an answer is the right kind of
   * thing to put there.
   */
  it('shows the labels that are on beside the heading', async () => {
    withFiling();
    await open();
    await compose();
    await waitFor(() => expect(screen.getByLabelText('Category Health')).toBeOnTheScreen());
    await fireEvent.press(screen.getByLabelText('Category Health'));

    // Nothing to say while nothing is on.
    expect(screen.queryByLabelText('Filed under Sleep')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    // Said once beside the heading, and once in the row it was picked from:
    // the answer, and the control it came off.
    expect(screen.getByLabelText('Tag Sleep')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tag Sleep').props.accessibilityState?.checked).toBe(true);
  });

  it('leaves the space beside the heading to the labels themselves', async () => {
    withFiling();
    await open();
    await compose();
    await waitFor(() => expect(screen.getByLabelText('Category Health')).toBeOnTheScreen());
    await fireEvent.press(screen.getByLabelText('Category Health'));

    // It used to read "pick a tag below" — an instruction pointing at the
    // words on its own line, taking the first inch of a row that is already a
    // horizontal scroller. The line is named TAGS beside the heading; what
    // goes in it is the answer, and until there is one there is nothing to
    // draw.
    expect(screen.queryByText('pick a tag below')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Tag Sleep')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    expect(screen.getByLabelText('Tag Sleep').props.accessibilityState?.checked).toBe(true);
  });

  it('says a read-only row has none rather than leaving it blank', async () => {
    const box = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Sleep', 'tag', '#222', box.id);
    const ask = actions.addAsk('How did you sleep?', '07:00', 'sleep')!;
    actions.updateAsk(ask.id, { categoryId: box.id });

    await open();
    await fireEvent.press(screen.getByLabelText('Health, 1 question'));
    await fireEvent.press(screen.getByLabelText(/^How did you sleep\?\./));

    // Behind Edit there is nothing to pick from, so an empty line here is a
    // fact about the question rather than a control waiting to be used.
    expect(screen.getByText('no tags')).toBeOnTheScreen();
  });

  it('drops one from beside the heading when it is turned off', async () => {
    withFiling();
    await open();
    await compose();
    await waitFor(() => expect(screen.getByLabelText('Category Health')).toBeOnTheScreen());
    await fireEvent.press(screen.getByLabelText('Category Health'));
    await fireEvent.press(screen.getByLabelText('Tag Sleep'));
    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    expect(screen.getByLabelText('Tag Sleep').props.accessibilityState?.checked).toBe(false);
  });

  it('says what a saved question is filed under without opening it for editing', async () => {
    const box = actions.addTag('Health', 'box', '#111')!;
    const tag = actions.addTag('Sleep', 'tag', '#222', box.id)!;
    const ask = actions.addAsk('How did you sleep?', '07:00', 'sleep')!;
    actions.updateAsk(ask.id, { categoryId: box.id, tagIds: [tag.id] });

    await open();
    await fireEvent.press(screen.getByLabelText('Health, 1 question'));
    await fireEvent.press(screen.getByLabelText(/^How did you sleep\?\./));

    // The row is opened to be read far more often than to be changed, and
    // this is the reading: the labels are on the card, not behind a scroll.
    expect(screen.getByLabelText('Filed under Sleep')).toBeOnTheScreen();
  });
});

/**
 * How a question is answered is a question about the question.
 *
 * The formats used to be offered over an empty box, which asks you to decide
 * the shape of a sentence you have not written yet — and the branches under
 * them read the first answer, so an empty form drew lanes off a question that
 * did not exist.
 */
describe('what the form asks for first', () => {
  it('waits for the question before asking how it is answered', async () => {
    await open();
    await compose('Detailed');

    expect(screen.queryByLabelText('First answer: Yes / No')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Add a follow-up to If they say Yes')).not.toBeOnTheScreen();
    expect(screen.getByText(/Name the question above/)).toBeOnTheScreen();

    await askSomething();

    expect(screen.getByLabelText('First answer: Yes / No')).toBeOnTheScreen();
    expect(screen.getByLabelText('Add a follow-up to If they say Yes')).toBeOnTheScreen();
  });

  it('waits on a simple question too', async () => {
    await open();
    await compose();

    expect(screen.queryByLabelText('Answer format: Text / Voice')).not.toBeOnTheScreen();
    await askSomething();
    expect(screen.getByLabelText('Answer format: Text / Voice')).toBeOnTheScreen();
  });

  it('calls the first one the starting question and the rest follow-ups', async () => {
    await open();
    await compose('Detailed');
    await askSomething();

    // The one in the box at the top is the question; everything hung under a
    // branch is a follow-up to it, and the builder says so rather than calling
    // both of them "question" and leaving the number to carry the difference.
    expect(screen.getByText('HOW THE STARTING QUESTION IS ANSWERED')).toBeOnTheScreen();
    expect(screen.getByText(/\+ Add follow-up 1\.1/)).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say Yes'));
    expect(screen.getByText('Untitled follow-up')).toBeOnTheScreen();
    expect(screen.getByText('1 follow-up')).toBeOnTheScreen();
    expect(screen.getByLabelText('Follow-up 2.1 wording')).toBeOnTheScreen();
  });
});

/**
 * The same chips in the same order, in both kinds of question.
 *
 * The order is the order they are reached for, and a form that lists them one
 * way on a simple question and another on a detailed one is a row you have to
 * read twice.
 */
describe('the row of answer formats', () => {
  /** The labelled chips of a row, in the order they are drawn. */
  const orderIn = (row: ReturnType<typeof screen.getByLabelText>) =>
    row.children
      .map((child) => (typeof child === 'string' ? null : child.props.accessibilityLabel))
      .filter(Boolean);

  it('runs from the answer most questions want to the one that branches', async () => {
    await open();
    await compose('Detailed');
    await askSomething();

    // Words first, then the countable answers, ending on Custom Choices so the
    // chip and the choices it opens are side by side. Energy is a pinned aspect,
    // not another way to format the answer.
    expect(orderIn(screen.getByLabelText('First answer: Text / Voice').parent!)).toEqual([
      'First answer: Text / Voice',
      'First answer: Rating (1-5)',
      'First answer: Yes / No',
      'First answer: Custom Choices',
    ]);
  });

  it('reads the same way on a simple question', async () => {
    await open();
    await compose();
    await askSomething();

    // The same chips in a different order between the two modes would be a
    // row you have to read twice.
    expect(orderIn(screen.getByLabelText('Answer format: Text / Voice').parent!)).toEqual([
      'Answer format: Text / Voice',
      'Answer format: Rating (1–5)',
      'Answer format: Yes / No',
      'Answer format: Custom Choices',
    ]);
  });

  it('keeps the two scales in a block of their own, under the formats', async () => {
    await open();
    await compose();
    await askSomething();

    // Still on the page, still additive — and each drawn as the row of faces it
    // will actually be answered by, rather than named as a control the writer
    // has to remember.
    expect(screen.getByText(/ALSO PINNED TO THE ANSWER/)).toBeOnTheScreen();
    // One face each says which scale it is; five in a row was the busiest
    // thing on the form — the owner's call, 30 Sep.
    const mood = within(screen.getByLabelText('Mood scale'));
    expect(mood.getByText('😄')).toBeOnTheScreen();
    expect(mood.queryByText('😢')).not.toBeOnTheScreen();
    // The faces say it; the two ends are not spelled out in grey beside the
    // name as well — the owner's call, 30 Sep.
    expect(mood.queryByText(/→/)).not.toBeOnTheScreen();
    const energy = within(screen.getByLabelText('Energy scale'));
    expect(energy.getByText('🦍')).toBeOnTheScreen();
    expect(energy.queryByText('🙈')).not.toBeOnTheScreen();
    expect(energy.queryByText(/→/)).not.toBeOnTheScreen();

    // And the row is the switch: nothing else has to be found to attach it.
    expect(screen.getByLabelText('Mood scale').props.accessibilityState.checked).toBe(false);
    await fireEvent.press(screen.getByLabelText('Mood scale'));
    expect(screen.getByLabelText('Mood scale').props.accessibilityState.checked).toBe(true);

    // And out of the formats above them.
    expect(orderIn(screen.getByLabelText('Answer format: Text / Voice').parent!)).not.toContain(
      'Mood scale',
    );
  });
});

/**
 * What a choice is answered with, and how many of them.
 *
 * A check-in arrives while you are doing something else, and is answered
 * half-looking. Three same-shaped pills of grey text have to be read to be
 * used; a face is recognised instead — the same reason the two scales are
 * faces rather than numbers.
 *
 * And "how many" was never asked. Choices have always taken as many as you
 * tapped, which is right for "what was in it" and wrong for "which meal was
 * this" — so the writer says which, and the row says so when it is answered.
 */
describe('the icons on a choice, and how many may be picked', () => {
  const withChoices = async () => {
    await open();
    await compose();
    await askSomething();
    await fireEvent.press(screen.getByLabelText('Answer format: Custom Choices'));
    await fireEvent.changeText(screen.getByLabelText('Add a choice option'), 'Ate out');
    await fireEvent.press(screen.getByLabelText('Add this choice'));
  };

  it('puts an icon on a choice, and saves it against the words', async () => {
    await withChoices();

    // The empty slot is the way in: a choice with no icon still has somewhere
    // to press, or nothing on screen says an icon is on offer.
    await fireEvent.press(screen.getByLabelText('Put an icon on Ate out'));
    await fireEvent.press(screen.getByLabelText('Icon 🍕 for Ate out'));

    await pickTime();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.options?.includes('Ate out'))!;
      // Keyed by the label rather than folded into it: `followUpMap` is keyed
      // by that label and `FlowStep.condition` matches it, so an icon must not
      // be able to rename a choice out from under its branch.
      expect(ask.optionEmoji).toEqual({ 'Ate out': '🍕' });
      expect(ask.options).toEqual(['Ate out']);
    });
  });

  it('takes an icon off again', async () => {
    await withChoices();
    await fireEvent.press(screen.getByLabelText('Put an icon on Ate out'));
    await fireEvent.press(screen.getByLabelText('Icon 🍕 for Ate out'));

    await fireEvent.press(screen.getByLabelText('Change the icon on Ate out'));
    await fireEvent.press(screen.getByLabelText('No icon on Ate out'));

    await pickTime();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.options?.includes('Ate out'))!;
      // Absent, not an empty map: the two read the same on screen and
      // differently to anything counting keys.
      expect(ask.optionEmoji).toBeUndefined();
    });
  });

  it('leaves an answer able to carry several, which is what it always did', async () => {
    await withChoices();
    await pickTime();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.options?.includes('Ate out'))!;
      // Absent is `many`. Storing it would mean every question written before
      // the setting existed disagreed with every one written after.
      expect(ask.choiceMode).toBeUndefined();
    });
  });

  it('narrows it to one where the writer says so', async () => {
    await withChoices();
    await fireEvent.press(screen.getByLabelText('Answers may carry just one'));

    await pickTime();
    await fileForm();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => {
      const ask = getState().asks.find((a) => a.options?.includes('Ate out'))!;
      expect(ask.choiceMode).toBe('one');
    });
  });

  it('asks neither question until there are choices for it to be about', async () => {
    await open();
    await compose();
    await askSomething();

    // A limit on a question with no choices is a setting about nothing.
    expect(screen.queryByText(/HOW MANY MAY BE PICKED/)).not.toBeOnTheScreen();
  });
});

/**
 * The choices a question offers, written where they are chosen.
 *
 * Picking Custom Choices used to open a titled block below the formats — its
 * own heading, its own list, its own input row — which put the three words you
 * wanted to type below the fold under a title repeating the chip you had just
 * pressed. The list belongs to that chip, so it is written in the row the chip
 * is in.
 */
describe('writing the custom choices', () => {
  const pickChoices = async () => {
    await open();
    await compose('Detailed');
    await askSomething();
    await fireEvent.press(screen.getByLabelText('First answer: Custom Choices'));
  };

  it('puts the field in the row with the formats, not in a block below them', async () => {
    await pickChoices();

    const row = screen.getByLabelText('First answer: Yes / No').parent!;
    expect(within(row).getByLabelText('Add a choice option')).toBeOnTheScreen();
    expect(screen.queryByText(/CUSTOM CHOICE OPTIONS/)).not.toBeOnTheScreen();
  });

  it('writes one, and puts it in the same row', async () => {
    await pickChoices();
    await fireEvent.changeText(screen.getByLabelText('Add a choice option'), 'Ate Out');
    await fireEvent.press(screen.getByLabelText('Add this choice'));

    const row = screen.getByLabelText('First answer: Yes / No').parent!;
    expect(within(row).getByText('Ate Out')).toBeOnTheScreen();
    // And it comes off the same way it went on.
    expect(screen.getByLabelText('Remove the choice Ate Out')).toBeOnTheScreen();
  });

  it('offers nothing to add until Custom Choices is the answer', async () => {
    await open();
    await compose('Detailed');

    expect(screen.queryByLabelText('Add a choice option')).not.toBeOnTheScreen();
  });
});

/**
 * A block can be prepared for as well as followed.
 *
 * "Ask me ten minutes before lunch" is a real thing to want of something on
 * the clock. A fence has nothing to count back from, so it is not offered
 * there.
 */
describe('asking around a block', () => {
  const workday = () => {
    const work = actions.addRoutine('Workday')!;
    actions.addBreakSlot('09:00', 0, 'Deep work', work.id, 'focus');
    return work;
  };

  const chooseRoutine = async () => {
    await fireEvent.press(screen.getByLabelText('By routine'));
    await fireEvent.press(screen.getByLabelText('Routine Workday'));
  };

  it('offers both sides of the block', async () => {
    workday();
    await open();
    await compose();
    await chooseRoutine();

    expect(screen.getByLabelText('Before')).toBeOnTheScreen();
    expect(screen.getByLabelText('After')).toBeOnTheScreen();
  });

  it('saves a lag before the block as a negative', async () => {
    workday();
    const box = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Sleep', 'tag', '#222', box.id);
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'Ready to start?',
    );
    await chooseRoutine();
    await fireEvent.press(screen.getByLabelText('Before'));
    await fireEvent.press(screen.getByLabelText('10 min'));
    await fireEvent.press(screen.getByLabelText('Category Health'));
    await fireEvent.press(screen.getByLabelText('Tag Sleep'));
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() =>
      expect(getState().asks.find((a) => a.question === 'Ready to start?')?.blockAfter).toBe(-10),
    );
  });

  it('does not offer Before on a place, which cannot be seen coming', async () => {
    actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();
    await compose();
    await fireEvent.press(screen.getByLabelText('At a place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));

    expect(screen.queryByLabelText('Before')).not.toBeOnTheScreen();
    // The lag itself is still there — it just only counts forwards.
    expect(screen.getByLabelText('10 min')).toBeOnTheScreen();
  });
});

/**
 * What hangs off a saved question, said once each.
 *
 * The place and the crossing that fires there are one fact; a trigger label
 * that ends with the place name repeated it on the next line. And everything
 * attached wears one shape, so the row reads as a list rather than a pile.
 */
describe('what a saved question says it is attached to', () => {
  const gymQuestion = async (after: number, on: 'arrive' | 'leave' = 'leave') => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const workout = actions.addTag('Workout', 'tag', '#222', health.id)!;
    const gym = actions.addPlace('Club Studio', '', 51.5, -0.1, 150, 'gym');
    const ask = actions.addAsk('Did you go to the gym today?', '20:00', 'idea')!;
    actions.updateAsk(ask.id, {
      categoryId: health.id,
      tagIds: [workout.id],
      placeId: gym.id,
    });
    actions.addTrigger(
      `${after} min after leaving Club Studio`,
      { kind: 'place', placeId: gym.id, on, after },
      [ask.id],
      {},
    );
    await open();
    await openGroup('Health');
    return { ask, gym };
  };

  it('folds the crossing into the place rather than repeating its name', async () => {
    await gymQuestion(10);

    expect(screen.getByText('Club Studio · 10m after leaving')).toBeOnTheScreen();
    // The trigger's own label ends with the place, and would have said it twice.
    expect(screen.queryByText('10 min after leaving Club Studio')).not.toBeOnTheScreen();
  });

  it('says the crossing without a wait when there is none', async () => {
    await gymQuestion(0, 'arrive');

    expect(screen.getByText('Club Studio · on arriving')).toBeOnTheScreen();
  });

  it('shows a bolt rather than the words "triggered by"', async () => {
    await gymQuestion(10);

    expect(screen.queryByText(/triggered by/)).not.toBeOnTheScreen();
    expect(screen.getByText('⚡')).toBeOnTheScreen();
  });

  it('keeps the heading bare and hashes only the labels', async () => {
    await gymQuestion(10);

    // "Health" itself is on the page three times over — the filter chip, the
    // group heading and this row — so what is checked is the hash, which only
    // a label may wear.
    const row = within(screen.getByTestId('attached'));
    expect(row.getByText('Health')).toBeOnTheScreen();
    expect(row.getByText('#workout')).toBeOnTheScreen();
    expect(row.queryByText('#Health')).not.toBeOnTheScreen();
  });

  it('draws a moment as a chip and a label as a word', async () => {
    await gymQuestion(10);

    // A tag is never ringed. The hash is what says "tag" and it says it in one
    // character; a pill around it is a second mark for the same thing, and it
    // makes a word you are only reading look like a control. The place is a
    // bounded thing — a fence, a moment — and keeps its pill.
    const row = within(screen.getByTestId('attached'));
    const shapeOf = (text: string) =>
      StyleSheet.flatten(row.getByText(text).parent?.props.style) ?? {};
    const place = shapeOf('Club Studio · 10m after leaving');
    const tag = shapeOf('#workout');

    expect(place.borderWidth).toBeGreaterThan(0);
    expect(tag.borderWidth).toBeUndefined();
    expect(tag.borderRadius).toBeUndefined();

    // Still sitting level with the chips it shares the row with.
    expect(tag.paddingVertical).toBe(place.paddingVertical);
  });

  it('draws the heading solid in its own colour, and the label as a word', async () => {
    await gymQuestion(10);

    // Categories are solid, tags are words, on every screen — RULES.md §10.
    // The fill is what tells the heading from the label beside it, and it is
    // not a ring: a ring on this row still means a moment, a thing that fires.
    const row = within(screen.getByTestId('attached'));
    const shapeOf = (text: string) =>
      StyleSheet.flatten(row.getByText(text).parent?.props.style) ?? {};

    expect(shapeOf('Health').backgroundColor).toBe('#111');
    expect(shapeOf('Health').borderWidth).toBeFalsy();
    expect(shapeOf('#workout').backgroundColor).toBeUndefined();
    // Level with the label beside it, rather than each of them lining up with
    // a different neighbour.
    expect(shapeOf('Health').paddingVertical).toBe(shapeOf('#workout').paddingVertical);
  });
});

/**
 * Energy is a pinned aspect, not an answer format.
 *
 * The answer-format slider used to offer it a second time, making one meaning
 * look like two separate answers. The scale remains pinned to the question.
 */
describe('energy stays out of the answer-format slider', () => {
  it('keeps the pinned scale without offering a duplicate format choice', async () => {
    await open();
    await compose();
    await askSomething();

    expect(screen.queryByLabelText('Answer format: Energy (1–5)')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Energy scale')).toBeOnTheScreen();
  });
});

/**
 * A question filed at a place, with no fence to raise it there.
 *
 * Filing and raising are two decisions — `Ask.placeId` puts a question at a
 * place, a trigger watches the geofence — and the row read the first as the
 * second. So a question merely filed at the gym lost its hour from the line
 * and its time picker from the editor, and sat there saying "every day" with
 * nothing on it naming a moment at all. `fenceStrayPlaces` repairs the
 * journals where that state came from being written; this is what the row owes
 * the state itself.
 */
describe('a question filed at a place that no fence raises', () => {
  const filedAtTheGym = async (time: string) => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const gym = actions.addPlace('Club Studio', '', 51.5, -0.1, 150, 'gym');
    const ask = actions.addAsk('How was your workout?', time, 'idea')!;
    actions.updateAsk(ask.id, { categoryId: health.id, placeId: gym.id });
    await open();
    await openGroup('Health');
    return { ask, gym };
  };

  it('still says the hour that is the only thing asking it', async () => {
    await filedAtTheGym('09:00');

    // The place is on the row, in its chip. What the line is for is when.
    expect(screen.getByText('09:00 · every day')).toBeOnTheScreen();
  });

  it('does not draw the bolt, since nothing is carrying it', async () => {
    await filedAtTheGym('09:00');

    expect(screen.queryByText('⚡')).not.toBeOnTheScreen();
  });

  it('keeps the place in the chip without a crossing it has not got', async () => {
    await filedAtTheGym('09:00');

    const row = within(screen.getByTestId('attached'));
    expect(row.getByText('Club Studio')).toBeOnTheScreen();
  });

  it('offers the hour for changing, rather than hiding the field', async () => {
    const { ask } = await filedAtTheGym('09:00');
    await fireEvent.press(screen.getByLabelText(new RegExp(`^${ask.question}`)));

    // Hidden, the one control that could give this question a moment was the
    // one the row refused to show.
    expect(screen.getByLabelText(/^Asked at\. 09:00\./)).toBeOnTheScreen();
  });
});

/**
 * The routine, said once.
 *
 * A question hung on a routine with no clock of its own reads "with each Meals
 * block" — and then wore a chip saying Meals directly underneath, which is one
 * fact twice on a row whose whole job is to be read at a glance.
 */
describe('a question raised by a routine', () => {
  /** A question with no hour of its own, hung on a routine's blocks. */
  const hungOnRoutine = async () => {
    const meals = actions.addRoutine('Meals')!;
    actions.addBreakSlot('12:00', 0, 'Lunch', meals.id, 'break');
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk('What did you have?', '20:00', 'meal')!;
    actions.updateAsk(ask.id, { categoryId: health.id });
    actions.setAskRaising(ask.id, { routineId: meals.id });
    await open();
    await openGroup('Health');
    return { ask, meals };
  };

  it('names it in the line as a hashtag, and not again in a chip', async () => {
    await hungOnRoutine();

    // The hash is what says "this is the thing raising it" at a glance,
    // rather than the routine's name run into the sentence as prose.
    expect(screen.getByText(/with each #meals/)).toBeOnTheScreen();
    // The chip row is where it was being repeated.
    const row = within(screen.getByTestId('attached'));
    expect(row.queryByText('Meals')).not.toBeOnTheScreen();
  });

  it('reads it out as a word, since a hash is spoken "number sign"', async () => {
    await hungOnRoutine();

    expect(screen.getByLabelText(/with each Meals ·/)).toBeOnTheScreen();
  });

  it('keeps the heading and the labels, which the line never said', async () => {
    await hungOnRoutine();

    const row = within(screen.getByTestId('attached'));
    expect(row.getByText('Health')).toBeOnTheScreen();
  });

  it('keeps the chip when the line is an hour rather than a block', async () => {
    // A question can sit in a routine and still be asked at an hour of its
    // own. The line then says the hour, and the chip is the only thing that
    // says which routine it belongs to.
    const meals = actions.addRoutine('Meals')!;
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk('What did you have?', '20:00', 'meal')!;
    actions.updateAsk(ask.id, { categoryId: health.id });
    actions.setAskRaising(ask.id, { routineId: meals.id, keepClock: true });
    await open();
    await openGroup('Health');

    const row = within(screen.getByTestId('attached'));
    expect(row.getByText('Meals')).toBeOnTheScreen();
  });
});

/**
 * A tag is its icon and its hashed word, and a heading its icon and its bare
 * word — wherever either is met.
 *
 * Tags went without icons for a while, on the grounds that the hash already
 * said what they were. But an icon is chosen for a label on the Tags screen,
 * and a label that showed it in one place and dropped it in the next was two
 * different-looking things with one name. The hash still says "tag"; the icon
 * says which one, at a glance.
 */
describe('how a tag is drawn', () => {
  const filed = () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Sleep', 'tag', '#222', health.id);
    const ask = actions.addAsk('Did you sleep well?', '09:00', 'idea')!;
    actions.updateAsk(ask.id, { categoryId: health.id });
    return health;
  };

  /** Every icon drawn inside a node, however deep. */
  const glyphsIn = (node: ReturnType<typeof screen.getByTestId>) =>
    within(node).queryAllByTestId('tag-glyph', { includeHiddenElements: true });

  it('gives a tag chip its icon, beside its hash', async () => {
    filed();
    await open();

    const chip = screen.getByLabelText('Show tag Sleep');
    expect(glyphsIn(chip)).toHaveLength(1);
    expect(within(chip).getByText('#sleep')).toBeOnTheScreen();
  });

  it('keeps the icon on the heading, which wears no hash', async () => {
    filed();
    await open();

    const heading = screen.getByLabelText('Health, 1 question');
    expect(glyphsIn(heading).length).toBeGreaterThan(0);
  });
});

/**
 * Silencing a question is editing it, not skimming past it.
 *
 * The switch used to sit on every closed row, at the edge of a card whose text
 * you were reading down, a thumb's width from the chevron that opens it. It is
 * behind the same tap as the rest of the editing now — and because `enabled`
 * decides whether a question is ever raised or scheduled at all, the row says
 * in words what the switch used to say by its position.
 */
describe('the on/off switch on a question row', () => {
  const workout = () => actions.addAsk('How was your workout?', '20:00', 'task')!;
  const row = () => screen.getByLabelText(/^How was your workout\?\./);

  it('keeps it out of a closed row', async () => {
    workout();
    await open();

    expect(row()).toBeOnTheScreen();
    expect(screen.queryByRole('switch')).not.toBeOnTheScreen();
  });

  it('offers it once the row is open', async () => {
    workout();
    await open();
    await fireEvent.press(row());

    expect(screen.getByRole('switch')).toBeOnTheScreen();
  });

  it('still silences the question from inside the open row', async () => {
    const ask = workout();
    await open();
    await fireEvent.press(row());
    await fireEvent(screen.getByRole('switch'), 'valueChange', false);

    expect(getState().asks.find((a) => a.id === ask.id)?.enabled).toBe(false);
  });

  it('says a closed question is off, since the switch no longer can', async () => {
    const ask = workout();
    actions.updateAsk(ask.id, { enabled: false });
    await open();

    // Off would otherwise read exactly like a question about to arrive, with
    // an hour beside it the app has no intention of keeping.
    expect(screen.getByLabelText(/^How was your workout\?\. Off · /)).toBeOnTheScreen();
  });

  it('says nothing of the sort about one that is on', async () => {
    workout();
    await open();

    expect(screen.queryByLabelText(/Off · /)).not.toBeOnTheScreen();
  });
});

/**
 * Seeing how a question is put, from its row.
 *
 * The row says when a question is asked and what files it; how it is *put* —
 * which answer shapes, what opens on a Yes — was only ever found out by
 * waiting to be asked. Each row carries the way to see it, shut as well as
 * open, and hands over its own question rather than whichever one is open.
 */
describe('previewing a question from its row', () => {
  it('is offered on every row, and shows that row’s question', async () => {
    actions.addAsk('Did you walk today?', '09:00', 'idea');
    const workout = actions.addAsk('How was your workout?', '20:00', 'task')!;
    const onPreview = jest.fn();
    await render(<QuestionsScreen onBack={() => {}} onPreview={onPreview} />);

    expect(screen.getAllByLabelText(/^Preview how it is asked: /)).toHaveLength(2);
    await fireEvent.press(screen.getByLabelText('Preview how it is asked: How was your workout?'));

    expect(onPreview).toHaveBeenCalledWith(expect.objectContaining({ id: workout.id }));
    // A look, not an edit: the row it sits on stays shut.
    expect(screen.queryByRole('switch')).not.toBeOnTheScreen();
  });
});

/**
 * A follow-up is two decisions, and the builder names both.
 *
 * What is asked, and what may be said back. Only the second carried a label,
 * which left the box above it reading as the heading's own text field rather
 * than as the question — and "answer format" described the chips under it
 * without saying they were the response being chosen.
 */
describe('what the follow-up builder calls its two fields', () => {
  const firstStep = async () => {
    await open();
    await compose('Detailed');
    await askSomething();
    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say Yes'));
  };

  it('names the wording and the response on the step being edited', async () => {
    await firstStep();

    expect(screen.getByText('QUESTION ASK')).toBeOnTheScreen();
    expect(screen.getByText('TYPE OF RESPONSE')).toBeOnTheScreen();
    expect(screen.queryByText('ANSWER FORMAT')).not.toBeOnTheScreen();
  });

  it('keeps the starting question’s own heading distinct from them', async () => {
    await firstStep();

    // The box at the top is the question; a step hung under a branch is a
    // follow-up to it, and the two are not labelled the same thing.
    expect(screen.getByText('HOW THE STARTING QUESTION IS ANSWERED')).toBeOnTheScreen();
  });

  it('says it once, not once per step', async () => {
    await firstStep();
    await fireEvent.press(screen.getByLabelText('Add a follow-up to If they say Yes'));

    // Only the active step is being decided; a label over every closed one is
    // the builder repeating itself down the page.
    expect(screen.getAllByText('QUESTION ASK')).toHaveLength(1);
    expect(screen.getAllByText('TYPE OF RESPONSE')).toHaveLength(1);
  });
});

/**
 * The blocks are askable again after the question is saved.
 *
 * The new-question form asks which of a routine's moments a question belongs
 * to, and the row that edits it did not — it printed "10:00 – 16:00 · 3
 * blocks" and left the three unnamed. So "what did you eat", put on Meals and
 * then wanted at lunch only, had no way back to the choice that made it.
 */
describe('picking a routine’s blocks on a saved question', () => {
  const mealsWithBlocks = () => {
    const meals = actions.addRoutine('Meals')!;
    const breakfast = actions.addBreakSlot('08:00', 0, 'Breakfast', meals.id, 'break');
    const lunch = actions.addBreakSlot('13:00', 0, 'Lunch', meals.id, 'break');
    const dinner = actions.addBreakSlot('19:00', 0, 'Dinner', meals.id, 'break');
    return { meals, breakfast, lunch, dinner };
  };

  /** A question on the whole routine, the way the form leaves one. */
  const onWholeRoutine = () => {
    const { meals, ...blocks } = mealsWithBlocks();
    const ask = actions.addAsk('What did you eat?', '13:00', 'meal')!;
    actions.setAskRaising(ask.id, { routineId: meals.id });
    actions.setAskOnRoutineBlocks(ask.id, meals.id);
    return { ask, meals, ...blocks };
  };

  const openRaisedBy = async () => {
    await open();
    await fireEvent.press(screen.getByLabelText(/^What did you eat\?\./));
    await viaMenu('Edit What did you eat?', 'Edit');
  };

  const blocksOf = (askId: string) =>
    getState()
      .breaks.slots.filter((s) => (s.askIds ?? []).includes(askId))
      .map((s) => s.label)
      .sort();

  it('names the blocks instead of only counting them', async () => {
    onWholeRoutine();
    await openRaisedBy();

    expect(screen.queryByText('08:00 – 19:00 · 3 blocks')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Block Breakfast, 08:00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Block Lunch, 13:00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Block Dinner, 19:00')).toBeOnTheScreen();
  });

  it('reads a question on the whole routine as every block', async () => {
    onWholeRoutine();
    await openRaisedBy();

    // Not three chips that are all on, which would look like a narrowing.
    expect(screen.getByLabelText('Every block')).toBeOnTheScreen();
    expect(screen.getByLabelText('Every block').props.accessibilityState.checked).toBe(true);
    expect(screen.getByLabelText('Block Lunch, 13:00').props.accessibilityState.checked).toBe(
      false,
    );
  });

  it('narrows it to the one block that was picked', async () => {
    const { ask } = onWholeRoutine();
    await openRaisedBy();

    await fireEvent.press(screen.getByLabelText('Block Lunch, 13:00'));

    expect(blocksOf(ask.id)).toEqual(['Lunch']);
  });

  it('puts it back on all of them when every block is chosen again', async () => {
    const { ask, lunch } = onWholeRoutine();
    actions.setAskOnRoutineBlocks(ask.id, getState().routines[0].id, [lunch.id]);
    await openRaisedBy();

    await fireEvent.press(screen.getByLabelText('Every block'));

    expect(blocksOf(ask.id)).toEqual(['Breakfast', 'Dinner', 'Lunch']);
  });

  it('returns to every block rather than leaving it on none', async () => {
    const { ask, lunch } = onWholeRoutine();
    actions.setAskOnRoutineBlocks(ask.id, getState().routines[0].id, [lunch.id]);
    await openRaisedBy();

    // Turning the last one off would otherwise be a question on a routine and
    // on no moment of it — never asked, with nothing on screen saying why.
    await fireEvent.press(screen.getByLabelText('Block Lunch, 13:00'));

    expect(blocksOf(ask.id)).toEqual(['Breakfast', 'Dinner', 'Lunch']);
  });
});

/**
 * The composer asks for the heading, then the labels — not both at once.
 *
 * A tag means something different under each category, so the labels cannot
 * be answered until the heading is. They used to be on offer from the start,
 * on a row of their own, which was every label in the journal before anything
 * said which part of a life they were being read against. See RULES.md §10.
 */
describe('the composer asks for the heading, then the labels', () => {
  const filing = () => {
    const box = actions.addTag('Filing', 'box', '#111')!;
    actions.addTag('Bits', 'tag', '#222', box.id);
    return box;
  };

  it('offers no label before the heading is picked', async () => {
    filing();
    await open();
    await compose();

    expect(screen.getByLabelText('Category Filing')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Bits')).not.toBeOnTheScreen();
  });

  it('keeps offering the heading’s own labels once it is picked', async () => {
    filing();
    await open();
    await compose();

    await fireEvent.press(screen.getByLabelText('Category Filing'));

    expect(screen.getByLabelText('Tag Bits')).toBeOnTheScreen();
  });

  it('takes the labels away again when the heading is let go', async () => {
    filing();
    await open();
    await compose();
    await fireEvent.press(screen.getByLabelText('Category Filing'));
    await fireEvent.press(screen.getByLabelText('Clear the category Filing'));

    expect(screen.queryByLabelText('Tag Bits')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Category Filing')).toBeOnTheScreen();
  });

  it('asks a saved question filed nowhere for its heading first, too', async () => {
    filing();
    const ask = actions.addAsk('How was your workout?', '20:00', 'task')!;
    await open();
    await fireEvent.press(screen.getByLabelText(/^How was your workout\?\./));
    await viaMenu('Edit How was your workout?', 'Edit');

    expect(screen.getByLabelText('Category Filing')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Bits')).not.toBeOnTheScreen();
    expect(getState().asks.find((a) => a.id === ask.id)?.categoryId).toBeUndefined();
  });

  it('fades the rest of the form until the heading and a label are chosen', async () => {
    filing();
    await open();
    await compose();
    const rest = () => screen.getByTestId('after-filing');

    expect(rest()).toHaveStyle({ opacity: opacity.waiting });

    await fireEvent.press(screen.getByLabelText('Category Filing'));
    await fireEvent.press(screen.getByLabelText('Tag Bits'));

    expect(rest()).not.toHaveStyle({ opacity: opacity.waiting });
  });
});

/**
 * The blocks the app ships with are offered like any other routine.
 *
 * A morning break, lunch, an afternoon one — they belong to no routine, and
 * everything that offers a routine offers `state.routines`, so a question
 * could be hung off Work but not off lunch. The Triggers screen has always
 * adopted them on sight; this page does too, so what the list holds does not
 * depend on which screen was opened first.
 */
describe('the breaks, among the routines', () => {
  const breaks = () => {
    actions.setBreaks({
      enabled: true,
      days: [1, 2, 3, 4, 5],
      slots: [
        { id: 'morning', time: '11:00', minutes: 0, label: 'Morning break', kind: 'break' },
        { id: 'lunch', time: '13:00', minutes: 0, label: 'Lunch', kind: 'break' },
      ],
    });
  };

  const byRoutine = async () => {
    await compose();
    await askSomething();
    await fireEvent.press(screen.getByLabelText('By routine'));
  };

  it('offers them as a routine rather than leaving them off the list', async () => {
    breaks();
    await open();
    await byRoutine();

    expect(screen.getByLabelText('Routine My day')).toBeOnTheScreen();
  });

  it('keeps the blocks, so lunch can be picked out of them', async () => {
    breaks();
    await open();
    await byRoutine();
    await fireEvent.press(screen.getByLabelText('Routine My day'));

    expect(screen.getByLabelText('Block Morning break, 11:00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Block Lunch, 13:00')).toBeOnTheScreen();
  });

  it('adopts them once and leaves no orphans behind', async () => {
    breaks();
    await open();
    await byRoutine();

    expect(getState().breaks.slots.every((s) => !!s.routineId)).toBe(true);
    expect(getState().routines.filter((r) => r.label === 'My day')).toHaveLength(1);
  });

  it('carries the days the breaks ran on into the routine', async () => {
    breaks();
    await open();
    await byRoutine();

    // Weekdays, not every day: adopting them must not quietly start asking on
    // a Sunday, which is a day the user had already said no to.
    expect(getState().routines.find((r) => r.label === 'My day')?.days).toEqual([1, 2, 3, 4, 5]);
  });
});

/**
 * The heading, then its labels beside it, on one line.
 *
 * While no heading is chosen the whole line is the list of headings, so it is
 * never a half-width scroller at the moment it is the question being asked.
 * Once one is, it shrinks to its pill and the labels take the rest of the row.
 */
describe('the shape of category and tags', () => {
  const vocabulary = () => {
    const health = actions.addTag('Health', 'box', '#059669')!;
    actions.addTag('Sleep', 'tag', '#6366f1', health.id);
    return health;
  };

  it('offers the headings, and no way to change them', async () => {
    vocabulary();
    await open();
    await compose();

    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Manage categories')).not.toBeOnTheScreen();
  });

  it('puts the chosen heading first, with its labels beside it', async () => {
    vocabulary();
    await open();
    await compose();
    await fireEvent.press(screen.getByLabelText('Category Health'));

    // The heading is settled as its pill; the labels arrive after it.
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tag Sleep')).toBeOnTheScreen();
  });

  it('lets the heading go, and the labels with it', async () => {
    vocabulary();
    await open();
    await compose();
    await fireEvent.press(screen.getByLabelText('Category Health'));
    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    await fireEvent.press(screen.getByLabelText('Clear the category Health'));

    // A label outliving its heading is an orphan, so it comes off with it —
    // and with no heading there are no labels on offer at all.
    expect(screen.queryByLabelText('Tag Sleep')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
  });
});

/**
 * When the question being written would actually be asked, said outright.
 *
 * Every control under "when to ask" is legible on its own and the answer they
 * add up to is not: a block at 19:30, "after", "15 min" is three settings
 * anybody can read and an hour nobody works out in their head while writing a
 * question. It is in the same place whichever kind was picked, because every
 * kind has an answer to "so when?".
 */
describe('the hour the form promises', () => {
  const whenToAsk = async () => {
    await compose();
    await askSomething();
    await fireEvent(screen.getByLabelText('When to ask'), 'touchStart');
  };

  it('says nothing until there is a time to say', async () => {
    await open();
    await whenToAsk();

    // Nothing picked is not an hour, and inventing one would be a promise the
    // form has not been given the parts to keep.
    expect(screen.queryByText(/^at \d\d:\d\d/)).not.toBeOnTheScreen();
  });

  it('says the hour a plain time lands on', async () => {
    await open();
    await whenToAsk();
    await pickTime();

    expect(screen.getByText('THIS QUESTION WILL BE ASKED')).toBeOnTheScreen();

    expect(screen.getByText(/^at \d\d:\d\d$/)).toBeOnTheScreen();
  });

  it('reads the hour off the thing a question hangs on', async () => {
    actions.addAsk('How did you sleep?', '07:30', 'sleep');
    await open();
    await whenToAsk();

    await fireEvent.press(screen.getByLabelText('Ask at How did you sleep?, 07:30'));

    expect(screen.getByText('at 07:30')).toBeOnTheScreen();
  });

  it('gives an hour for each block of a routine', async () => {
    const evening = actions.addRoutine('Evening')!;
    actions.addBreakSlot('19:30', 0, 'Dinner', evening.id, 'break');
    actions.addBreakSlot('22:00', 0, 'Wind down', evening.id, 'personal');
    await open();
    await whenToAsk();
    await fireEvent.press(screen.getByLabelText('By routine'));
    await fireEvent.press(screen.getByLabelText('Routine Evening'));

    // Every hour it lands on, not a count of them — the count is the thing the
    // reader would have to expand in their head all over again.
    expect(screen.getByText('at 19:30, 22:00')).toBeOnTheScreen();
  });

  it('says a routine with no blocks is asked never', async () => {
    actions.addRoutine('Empty');
    await open();
    await whenToAsk();
    await fireEvent.press(screen.getByLabelText('By routine'));
    await fireEvent.press(screen.getByLabelText('Routine Empty'));

    expect(screen.getByText(/^never — /)).toBeOnTheScreen();
  });

  it('words it for a place, which has no hour to give', async () => {
    actions.addPlace('Gym', '12 High Street', 51.5, -0.1, 150, 'gym');
    await open();
    await whenToAsk();
    await fireEvent.press(screen.getByLabelText('At a place'));
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));

    expect(screen.getByText('as you arrive at Gym')).toBeOnTheScreen();
  });
});

/**
 * One shape for one decision: which side of a moment, and how far from it.
 *
 * "At a time" asked it with a dropdown and "by routine" with a row of chips —
 * two controls for the same question, and the dropdown hid the choice of side
 * entirely behind a phrase like "at the same time".
 */
describe('how long after, in both kinds', () => {
  const whenToAsk = async () => {
    await compose();
    await askSomething();
    await fireEvent(screen.getByLabelText('When to ask'), 'touchStart');
  };

  it('offers before and after on a time, the way a routine does', async () => {
    actions.addAsk('How did you sleep?', '07:30', 'sleep');
    await open();
    await whenToAsk();

    await fireEvent.press(screen.getByLabelText('Ask at How did you sleep?, 07:30'));

    expect(screen.getByLabelText('When to ask, around the time chosen')).toBeOnTheScreen();
    expect(screen.getByLabelText('Before')).toBeOnTheScreen();
    expect(screen.getByLabelText('After')).toBeOnTheScreen();
    expect(screen.getByLabelText('Right after')).toBeOnTheScreen();
  });

  it('counts forward from it', async () => {
    actions.addAsk('How did you sleep?', '07:30', 'sleep');
    await open();
    await whenToAsk();
    await fireEvent.press(screen.getByLabelText('Ask at How did you sleep?, 07:30'));

    await fireEvent.press(screen.getByLabelText('15 min'));

    expect(screen.getByText('at 07:45')).toBeOnTheScreen();
  });

  it('counts back from it, which the dropdown could not say', async () => {
    actions.addAsk('How did you sleep?', '07:30', 'sleep');
    await open();
    await whenToAsk();
    await fireEvent.press(screen.getByLabelText('Ask at How did you sleep?, 07:30'));

    await fireEvent.press(screen.getByLabelText('Before'));
    await fireEvent.press(screen.getByLabelText('15 min'));

    expect(screen.getByText('at 07:15')).toBeOnTheScreen();
  });

  it('asks nothing of a time that hangs off nothing', async () => {
    await open();
    await whenToAsk();
    await pickTime();

    // A custom hour is the moment; there is nothing to be early or late for.
    expect(screen.queryByLabelText('When to ask, around the time chosen')).not.toBeOnTheScreen();
  });
});

/**
 * The two filter rails, drawn the way categories and tags are drawn anywhere.
 *
 * The lit chip was a solid accent pill, which made the filter the loudest
 * thing on a screen whose whole job is to list the questions it filters — "All
 * 19" in blue over the row it was narrowing. Now a chosen category is solid in
 * its *own* colour, as it is on every screen, and a chosen tag is its own ink
 * with nothing behind it. If this stops holding, the rail teaches a different
 * look for "Health" and "#sleep" from the rows it filters. See RULES.md §10.
 */
describe('the filter rails', () => {
  const shapeOf = (label: string) =>
    StyleSheet.flatten(screen.getByLabelText(label).props.style) ?? {};
  const inkOf = (label: string, word: string) =>
    StyleSheet.flatten(within(screen.getByLabelText(label)).getByText(word).props.style) ?? {};

  beforeEach(async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addTag('Sleep', 'tag', '#222', health.id);
    actions.addAsk('How did you sleep?', '07:30', 'idea');
    await open();
  });

  it('fills nothing that is not a chosen category', () => {
    for (const label of ['Show All', 'Show Health', 'Show tag Sleep']) {
      expect(shapeOf(label).backgroundColor).toBe('transparent');
    }
    // All has no colour of its own, so it is full ink when on.
    expect(inkOf('Show All', 'All').color).toBe(color.ink);
  });

  it('fills a chosen category solid in its own colour, its name in white', async () => {
    await fireEvent.press(screen.getByLabelText('Show Health'));

    expect(shapeOf('Show Health').backgroundColor).toBe('#111');
    expect(inkOf('Show Health', 'Health').color).toBe(color.onAccent);
  });

  it('never fills a chosen tag, which says it is on in its own ink', async () => {
    await fireEvent.press(screen.getByLabelText('Show Health'));
    await fireEvent.press(screen.getByLabelText('Show tag Sleep'));

    expect(shapeOf('Show tag Sleep').backgroundColor).toBe('transparent');
    expect(inkOf('Show tag Sleep', '#sleep').color).toBe('#222');
  });
});

/**
 * How long a place is timed for, asked beside the question that waits on it.
 *
 * It was asked twice on the Triggers screen — once while naming the place,
 * once per saved row — and neither is the moment it means anything, for the
 * same reason the radius was moved here before it: standing in a doorway
 * giving somewhere a name, there is nothing yet to time it *for*. The stay
 * exists so that a question can be asked after it.
 */
describe('how long a place is timed for', () => {
  const atGym = async () => {
    const place = actions.addPlace('Gym', '', 51.5, -0.1, 150, 'gym');
    await open();
    await compose();
    await fireEvent.press(screen.getByLabelText('At a place'));
    return place;
  };

  const saved = (id: string) => getState().places.find((p) => p.id === id);

  /** The gym chosen, and After stay — the one crossing that counts from the stay. */
  const afterStay = async () => {
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));
    await fireEvent.press(screen.getByLabelText('After my time there'));
  };

  it('stays out of the way until a place is actually chosen', async () => {
    await atGym();

    // Six chips under every place in the list would be six times the height
    // for five answers nobody is giving.
    expect(screen.queryByLabelText('Spend 45m at Gym')).not.toBeOnTheScreen();
  });

  it('asks for the stay only under After stay, the crossing that counts from it', async () => {
    await atGym();
    await fireEvent.press(screen.getByLabelText('Raised at Gym, within 150 metres'));

    // Arrive is the default, and a stay means nothing to it — two rows of
    // times with no way to tell them apart was the owner's question, 30 Sep.
    expect(screen.queryByLabelText('How long I mean to stay at Gym')).not.toBeOnTheScreen();
    expect(screen.getByText('Ask')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('After my time there'));
    expect(screen.getByLabelText('How long I mean to stay at Gym')).toBeOnTheScreen();
    expect(screen.getByText('Stay')).toBeOnTheScreen();
  });

  it('offers the strip under the place this question is raised at', async () => {
    const place = await atGym();

    await afterStay();

    expect(screen.getByLabelText('How long I mean to stay at Gym')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Spend 45m at Gym'));
    expect(saved(place.id)?.stayMinutes).toBe(45);
  });

  it('takes a stay the strip cannot say', async () => {
    const place = await atGym();
    await afterStay();

    await fireEvent.changeText(screen.getByLabelText('Minutes to spend at Gym'), '40');

    expect(saved(place.id)?.stayMinutes).toBe(40);
  });

  it('pulls a typed stay into range once the field is left', async () => {
    const place = await atGym();
    await afterStay();
    const field = screen.getByLabelText('Minutes to spend at Gym');

    // Two minutes is under the floor a fence can resolve. Taken as typed and
    // settled up on the way out, rather than fighting the thumb mid-number.
    await fireEvent.changeText(field, '2');
    expect(saved(place.id)?.stayMinutes).toBe(2);

    await fireEvent(field, 'endEditing');
    expect(saved(place.id)?.stayMinutes).toBe(5);
  });

  it('turns the timer off again', async () => {
    const place = await atGym();
    await afterStay();

    await fireEvent.press(screen.getByLabelText('Spend 30m at Gym'));
    await fireEvent.press(screen.getByLabelText('Do not time how long I spend at Gym'));

    expect(saved(place.id)?.stayMinutes).toBeUndefined();
  });

  it('leaves the radius alone, which is the other number on this row', async () => {
    const place = await atGym();
    await afterStay();

    await fireEvent.press(screen.getByLabelText('Spend 1h at Gym'));

    expect(saved(place.id)).toMatchObject({ stayMinutes: 60, radius: 150 });
  });
});

/**
 * Which list an answer lands in, and who decides.
 *
 * Nobody, now. `Ask.type` is what `fileEntry` reads when an answer is filed,
 * and the form does not ask for it: the seven kinds are the app's own
 * vocabulary and the headings on the filing picker are the reader's, and
 * asking for both is the same question twice in two different words. Every
 * answer to a written question becomes an idea, and which drawer it belongs in
 * is said by the heading it is filed under.
 *
 * Worth pinning because this was once a state whose setter nothing called —
 * which is how every question came to file as an idea without anyone having
 * decided it. It is decided now, and said out loud.
 */
describe('what a question files its answers as', () => {
  it('does not ask, because the heading below already does', async () => {
    await open();
    await compose();

    expect(screen.queryByText('Files as')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText(/Answers file as/)).not.toBeOnTheScreen();
  });

  it('files a new question as an idea, which is the one kind a written answer is', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    await open();
    await compose();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/Title for your question|Name this detailed question/),
      'What did you have for lunch?',
    );
    await fireEvent.press(screen.getByLabelText(`Category ${health.label}`));
    await pickTime();
    await fireEvent.press(screen.getByLabelText('Add Question'));

    await waitFor(() => expect(getState().asks).toHaveLength(1));
    expect(getState().asks[0].type).toBe('idea');
  });

  it('offers nothing to change it with on a question already written', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk('What did you have for lunch?', '12:00', 'idea')!;
    actions.updateAsk(ask.id, { categoryId: health.id });
    await open();
    await openGroup('Health');
    await fireEvent.press(screen.getByText('What did you have for lunch?'));
    await viaMenu('Edit What did you have for lunch?', 'Edit');

    expect(screen.queryByLabelText(/File answers as/)).not.toBeOnTheScreen();
  });
});

/**
 * Two lines under a shut question, and always the same two.
 *
 * What raises it, then where it files. They shared one wrapping row, so the
 * break fell wherever the words ran out — a place, a heading and a tag came
 * out two-and-one on a narrow phone and three-in-a-line on a wide one. Legible
 * either way and never twice the same, which is what makes a list of them hard
 * to read down: the eye has to find the heading again on every row.
 */
describe('how a shut question lays out what it is attached to', () => {
  const gymQuestion = async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const workout = actions.addTag('Workout', 'tag', '#222', health.id)!;
    const gym = actions.addPlace('Club Studio', '', 51.5, -0.1, 150, 'gym');
    const ask = actions.addAsk('Did you go to the gym today?', '20:00', 'idea')!;
    actions.updateAsk(ask.id, {
      categoryId: health.id,
      tagIds: [workout.id],
      placeId: gym.id,
    });
    await open();
    await openGroup('Health');
  };

  const moments = () => within(screen.getByTestId('attached-moments'));
  const filing = () => within(screen.getByTestId('attached-filing'));

  it('puts what raises it on the first line', async () => {
    await gymQuestion();

    // A place is a moment — something that fires — and the line above the
    // chips is about the same thing, so the two agree.
    expect(moments().getByText(/Club Studio/)).toBeOnTheScreen();
    expect(filing().queryByText(/Club Studio/)).not.toBeOnTheScreen();
  });

  it('puts the heading and its labels together on the second', async () => {
    await gymQuestion();

    expect(filing().getByText('Health')).toBeOnTheScreen();
    expect(filing().getByText('#workout')).toBeOnTheScreen();
    expect(moments().queryByText('Health')).not.toBeOnTheScreen();
  });

  it('draws no empty line for a question with nothing raising it', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk('How did you sleep?', '07:30', 'idea')!;
    actions.updateAsk(ask.id, { categoryId: health.id });
    await open();
    await openGroup('Health');

    expect(screen.queryByTestId('attached-moments')).not.toBeOnTheScreen();
    expect(screen.getByTestId('attached-filing')).toBeOnTheScreen();
  });
});
