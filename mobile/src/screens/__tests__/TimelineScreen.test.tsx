import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { TimelineScreen } from '../TimelineScreen';
import { actions, getState, unloadStore } from '../../store';
import { dayKey } from '../../lib/date';

/**
 * Correcting a record from the list it is read in.
 *
 * The sheet that edits and deletes has been reachable by pressing anywhere on
 * a row for a while, and nothing on the row said so. A tap target nobody can
 * see is a feature only its author knows about: a record you cannot see any
 * way to change is one you assume cannot be changed.
 */
beforeEach(() => {
  unloadStore();
});

const open = () => render(<TimelineScreen />);

describe('changing an entry from the timeline', () => {
  /** Presses the row, which is how a row is picked up. */
  const pick = async (label: RegExp) => fireEvent.press(await screen.findByLabelText(label));

  it('shows no way in until a row is picked up', async () => {
    actions.addIdea('A journal that asks better questions');
    await open();

    // A ✎ on every row is a column of the same glyph down the side of a day.
    // Repeated eight times it stops being a control and becomes a texture.
    await screen.findByLabelText(/^Idea at/);
    expect(screen.queryByLabelText('Edit or delete this idea')).not.toBeOnTheScreen();
  });

  it('opens it out of the row, under the words it belongs to', async () => {
    actions.addIdea('A journal that asks better questions');
    await open();

    await pick(/^Idea at/);

    // A named button rather than a glyph: there is room for one here, and
    // "Edit" needs no learning.
    expect(screen.getByText('Edit')).toBeOnTheScreen();
  });

  it('draws it on the row that was pressed, and no other', async () => {
    actions.addIdea('The first one');
    actions.addIdea('The second one');
    await open();

    await pick(/^Idea at .*The second one/);

    expect(screen.getAllByLabelText('Edit or delete this idea')).toHaveLength(1);
  });

  it('puts a row down when it is pressed again', async () => {
    actions.addIdea('A journal that asks better questions');
    await open();

    await pick(/^Idea at/);
    await fireEvent.press(await screen.findByLabelText(/^Idea at/));

    expect(screen.queryByLabelText('Edit or delete this idea')).not.toBeOnTheScreen();
  });

  it('opens the sheet on it, with the words ready to rewrite', async () => {
    actions.addIdea('A journal that asks better questions');
    await open();
    await pick(/^Idea at/);

    await fireEvent.press(screen.getByLabelText('Edit or delete this idea'));

    expect(
      await screen.findByDisplayValue('A journal that asks better questions'),
    ).toBeOnTheScreen();
  });

  it('writes the correction back to the record', async () => {
    actions.addIdea('A jrnal that asks');
    await open();
    await pick(/^Idea at/);
    await fireEvent.press(screen.getByLabelText('Edit or delete this idea'));

    await fireEvent.changeText(
      await screen.findByDisplayValue('A jrnal that asks'),
      'A journal that asks',
    );
    await fireEvent.press(screen.getByText('Save changes'));

    await waitFor(() => expect(getState().ideas[0].text).toBe('A journal that asks'));
  });

  it('offers the same way in on a night, which edits its note', async () => {
    actions.logSleep(8.3, 1, dayKey());
    await open();
    await pick(/^Sleep at/);

    // A night has no sentence to rewrite; what it has is a note about why the
    // hours were what they were — see `Night.aside`.
    await fireEvent.press(screen.getByLabelText('Edit or delete this sleep'));

    expect(await screen.findByLabelText('A note on this night')).toBeOnTheScreen();
  });

  it('offers it on a day’s moods, which are words like any other', async () => {
    actions.addEmotions(['calm', 'tired'], dayKey());
    await open();
    await pick(/^Emotion at/);

    await fireEvent.press(screen.getByLabelText('Edit or delete this emotion'));

    expect(await screen.findByDisplayValue('calm · tired')).toBeOnTheScreen();
  });
});

/**
 * The app's word for a record, off the row.
 *
 * It was drawn in grey directly over the reader's own heading — "IDEA" under
 * Health, under Emotion, under Meals — and the two rarely agree, because the
 * kind says which of seven lists a record lives in and the heading says what
 * the reader decided it was about. Two vocabularies stacked, and the top one
 * is the one they chose.
 */
describe('what a row calls itself', () => {
  it('names the heading and not the kind behind it', async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    actions.addIdea('How is the energy level?: 3★', undefined, [health.id]);
    await open();

    // Inside the row itself: "Idea" is also a kind filter up the page, and
    // "Health" a heading filter, so the whole screen is the wrong scope.
    const row = within(await screen.findByLabelText(/^Idea at/));

    // The reader's word for it, and only that. The record is still an Idea —
    // that is which list it lives in, not what it is about.
    expect(row.getByText('Health')).toBeOnTheScreen();
    expect(row.queryByText('Idea')).not.toBeOnTheScreen();
    expect(row.queryByText('IDEA')).not.toBeOnTheScreen();
  });

  it('keeps saying so when a task is still owed, which is a state not a name', async () => {
    actions.addTask('Cancel the unused subscription');
    await open();

    // Not a second name for the record: a claim about the future that nothing
    // else on the row makes.
    expect(await screen.findByText('Task · due')).toBeOnTheScreen();
  });

  it('drops it once the task is done', async () => {
    actions.addTask('Cancel the unused subscription');
    await open();
    await screen.findByText('Task · due');

    actions.toggleTask(getState().tasks[0].id);

    await waitFor(() => expect(screen.queryByText('Task · due')).not.toBeOnTheScreen());
  });
});

/**
 * The way out of the day, into one heading's whole record.
 *
 * The category chip narrows *this day*, which is what this screen is for. The
 * other question a heading exists to answer — what it has held all along — has
 * no day to be asked on, so it gets a page of its own and this is the door.
 */
describe('opening a heading’s whole record', () => {
  const health = () => actions.addTag('Health', 'box', '#111')!;

  /** The rows are shut until asked for — see "the window the entries run over". */
  const openFilters = async () =>
    fireEvent.press(await screen.findByLabelText('Show the filters'));

  it('offers nothing until a heading is picked', async () => {
    health();
    await render(<TimelineScreen onOpenCategory={() => {}} />);
    await openFilters();

    expect(screen.queryByLabelText(/^See everything filed under/)).not.toBeOnTheScreen();
  });

  it('opens the heading that is being filtered by', async () => {
    const tag = health();
    const onOpenCategory = jest.fn();
    await render(<TimelineScreen onOpenCategory={onOpenCategory} />);
    await openFilters();

    await fireEvent.press(await screen.findByLabelText(`Category ${tag.label}`));
    await fireEvent.press(screen.getByLabelText(`See everything filed under ${tag.label}`));

    expect(onOpenCategory).toHaveBeenCalledWith(tag.id);
  });

  it('stays out of the way where there is nowhere to go', async () => {
    const tag = health();
    await render(<TimelineScreen />);
    await openFilters();

    await fireEvent.press(await screen.findByLabelText(`Category ${tag.label}`));
    // A link to a screen the host has not wired up would be a dead end.
    expect(screen.queryByLabelText(/^See everything filed under/)).not.toBeOnTheScreen();
  });
});

/**
 * When, asked on the filter card.
 *
 * The three rows under it narrow the list by subject — a heading, a label, a
 * routine — and all three answer "which of these entries". This asks the prior
 * question, "which entries", which the card could not ask at all: the day
 * picker is at the top of the screen and reaches one day at a time.
 */
describe('the window the entries run over', () => {
  const on = (label: string) =>
    screen.getByLabelText(`Show ${label}`).props.accessibilityState?.selected;

  const daysBack = (n: number) => {
    const at = new Date();
    at.setDate(at.getDate() - n);
    return dayKey(at);
  };

  it('offers the three windows, and the filter sign in place of the calendar', async () => {
    await render(<TimelineScreen />);

    for (const label of ['Today', 'Yesterday', 'Past 7 days']) {
      expect(await screen.findByLabelText(`Show ${label}`)).toBeOnTheScreen();
    }

    // The calendar that used to sit in this row was the one control on the
    // card not answering "which of these entries": it changed which *day* was
    // on screen, a question the week strip and the header already own. Nothing
    // was lost by its going — the same month sheet opens from the header and
    // from the menu beside it — and the sign that replaced it acts on the card
    // it sits in.
    expect(screen.queryByLabelText('Pick a day from the calendar')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Show the filters')).toBeOnTheScreen();
  });

  it('keeps the filter rows away until they are asked for', async () => {
    await render(<TimelineScreen />);

    // Shut to begin with: headings, tags and routines filled the card before
    // the day's own entries got a look in, on every day nobody was filtering.
    expect(await screen.findByLabelText('Show Today')).toBeOnTheScreen();
    expect(screen.queryByText('Tags')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Show the filters'));

    expect(await screen.findByText('Tags')).toBeOnTheScreen();
    expect(screen.getByLabelText('Hide the filters')).toBeOnTheScreen();
  });

  it('opens on today, which is where the day picker opens', async () => {
    await render(<TimelineScreen />);
    await screen.findByLabelText('Show Today');

    expect(on('Today')).toBe(true);
    expect(on('Past 7 days')).toBe(false);
  });

  it('moves the day picker rather than working around it', async () => {
    actions.addIdea('Yesterday’s thought', daysBack(1));
    actions.addIdea('Today’s thought');
    await render(<TimelineScreen />);

    await fireEvent.press(await screen.findByLabelText('Show Yesterday'));

    // The strip above and the list below must never disagree about the day.
    expect(await screen.findByText('Yesterday’s thought')).toBeOnTheScreen();
    expect(screen.queryByText('Today’s thought')).not.toBeOnTheScreen();
  });

  it('widens past a single day for the last seven', async () => {
    actions.addIdea('Four days ago', daysBack(4));
    actions.addIdea('Today’s thought');
    await render(<TimelineScreen />);

    // A day at a time, an entry from Saturday is simply not on the page.
    await screen.findByText('Today’s thought');
    expect(screen.queryByText('Four days ago')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Show Past 7 days'));

    expect(await screen.findByText('Four days ago')).toBeOnTheScreen();
    expect(screen.getByText('Today’s thought')).toBeOnTheScreen();
  });

  it('leaves what falls outside the seven days outside it', async () => {
    actions.addIdea('A fortnight ago', daysBack(14));
    await render(<TimelineScreen />);

    await fireEvent.press(await screen.findByLabelText('Show Past 7 days'));

    expect(screen.queryByText('A fortnight ago')).not.toBeOnTheScreen();
  });

  it('says which window the list is running over', async () => {
    await render(<TimelineScreen />);

    await fireEvent.press(await screen.findByLabelText('Show Past 7 days'));

    // Everything else on the page is still the one day, so a week of entries
    // under a header saying only "Entries" reads as one very busy day.
    expect(screen.getByText(/Entries · past 7 days/)).toBeOnTheScreen();
  });
});


describe('a meeting and what it left you owing', () => {
  const pick = async (label: RegExp) => fireEvent.press(await screen.findByLabelText(label));

  it('draws the task under the meeting it came out of', async () => {
    const meeting = actions.addMeeting('Rota review', dayKey());
    actions.addTask('Send Priya the draft', dayKey(), undefined, undefined, undefined, {
      fromId: meeting.id,
    });
    await open();

    expect(await screen.findByText('↳ from the entry above')).toBeOnTheScreen();
  });

  it('lets both of them be edited, however they were filed', async () => {
    // Filed by the assistant rather than typed, which is the same write —
    // `saveSpoken` and `addTask` make ordinary records.
    const meeting = actions.addMeeting('Rota review', dayKey());
    actions.addTask('Send Priya the draft', dayKey(), undefined, undefined, undefined, {
      fromId: meeting.id,
    });
    await open();

    await pick(/^Task at .*Send Priya the draft/);
    await fireEvent.press(await screen.findByLabelText('Edit or delete this task'));
    expect(await screen.findByDisplayValue('Send Priya the draft')).toBeOnTheScreen();
  });

  it('edits the meeting the same way', async () => {
    actions.addMeeting('Rota review', dayKey());
    await open();

    await pick(/^Meeting at .*Rota review/);
    await fireEvent.press(await screen.findByLabelText('Edit or delete this meeting'));
    expect(await screen.findByDisplayValue('Rota review')).toBeOnTheScreen();
  });
});
