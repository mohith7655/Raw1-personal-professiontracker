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
    await fireEvent.press(screen.getByLabelText('Save changes'));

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
 * The page opens on the week, with its own controls on the week's line.
 *
 * A title row sat above it saying "Timeline" — which the lit tab already says
 * — with the calendar, Today and the ⋮ beside it: a band of the screen for
 * three small buttons. If this stops holding, the band comes back.
 */
describe('the top of the page', () => {
  it('has no title row, and keeps the calendar, Today and the menu', async () => {
    await render(<TimelineScreen />);

    expect(screen.queryByText('Timeline')).not.toBeOnTheScreen();
    expect(await screen.findByText('Last 7 days')).toBeOnTheScreen();
    expect(screen.getByLabelText('Open the calendar')).toBeOnTheScreen();
    expect(screen.getByLabelText('Previous week')).toBeOnTheScreen();
    expect(screen.getByLabelText('Back to today')).toBeOnTheScreen();
    expect(screen.getByLabelText('More options')).toBeOnTheScreen();
  });
});

describe('the entries filter', () => {
  it('keeps the date range and circular filter in one row', async () => {
    await render(<TimelineScreen />);

    for (const label of ['Today', 'Yesterday', 'Past 7d']) {
      expect(await screen.findByLabelText(`Show ${label}`)).toBeOnTheScreen();
    }
    expect(screen.getByLabelText('Show the filters')).toBeOnTheScreen();
    expect(screen.getByText(/\d+ Entries/)).toBeOnTheScreen();
  });

  it('keeps the filter rows away until they are asked for', async () => {
    await render(<TimelineScreen />);

    expect(screen.queryByText('Categories')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Show the filters'));

    expect(await screen.findByText('Categories')).toBeOnTheScreen();
    expect(screen.getByLabelText('Hide the filters')).toBeOnTheScreen();
  });

  it('shows the selected day or the rolling seven-day window', async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    actions.addIdea('Yesterday’s thought', dayKey(yesterday));
    actions.addIdea('Today’s thought');
    await render(<TimelineScreen />);

    await fireEvent.press(screen.getByLabelText('Show Yesterday'));
    expect(await screen.findByText('Yesterday’s thought')).toBeOnTheScreen();
    expect(screen.queryByText('Today’s thought')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Show Past 7d'));
    expect(await screen.findByText('Today’s thought')).toBeOnTheScreen();
    expect(screen.getByText('Yesterday’s thought')).toBeOnTheScreen();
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


/**
 * Who a row names, on the row.
 *
 * It sat in the third line of a detail people skim past, so scanning a week
 * for the afternoons involving Mohith meant reading every one of them. Drawn
 * in the heading's own colour, which is the whole of what "a Social person"
 * means here — the same name on a Professional entry is a Professional person.
 */
describe('the people on a row', () => {
  /** A meeting written the way a spoken one is, with somebody named. */
  const met = (who: string, category?: string) => {
    const filed = category ? [actions.addTag(category, 'box', '#111')!.id] : undefined;
    actions.saveSpoken(
      [
        {
          type: 'meeting',
          date: dayKey(),
          time: '09:30',
          text: 'Web app changes',
          note: `With ${who} · Work`,
        },
      ],
      filed,
    );
  };

  it('says the name on the row, not only inside the detail', async () => {
    met('mohith kumar');
    await open();

    // Bare and lower-case off a transcript, said back as a name.
    expect(await screen.findByLabelText('Person: Mohith Kumar')).toBeOnTheScreen();
  });

  it('names them by the heading the row is filed under', async () => {
    met('mohith kumar', 'Social');
    await open();

    // Who somebody is to you depends on which part of your life they turn up
    // in — the same name under Professional reads as a Professional person.
    expect(await screen.findByLabelText('Social person: Mohith Kumar')).toBeOnTheScreen();
  });

  it('draws nothing on a row that names nobody', async () => {
    met('nobody');
    await open();

    await waitFor(() => expect(screen.getByText('Web app changes')).toBeOnTheScreen());
    expect(screen.queryByLabelText(/^Person: /)).not.toBeOnTheScreen();
  });
});


/**
 * Names, lit up inside the words they were written in.
 *
 * A meeting's record is mostly prose about people, and the people in it were
 * invisible: "the meeting was with the team, which included Juan and Nikhil"
 * is two people written down with nothing on the page saying so. The chips at
 * the top of the row say *who*; this says *where*.
 */
describe('names inside an entry', () => {
  it('draws a name the row found as a label, in the words themselves', async () => {
    actions.saveSpoken([
      {
        type: 'meeting',
        date: dayKey(),
        time: '09:30',
        text: 'Caught up with Mohith about the rota',
        note: 'With mohith kumar · Work',
      },
    ]);
    await open();

    // Hashed, because that is what a label looks like everywhere else in the
    // app — the chip on the row, the picker, the filter that finds it again.
    expect(await screen.findByText('#Mohith')).toBeOnTheScreen();
  });

  it('lights a name once it has been made a tag', async () => {
    const work = actions.addTag('Professional', 'box', '#111')!;
    const juan = actions.addTag('Juan', 'tag', '#222', work.id)!;
    actions.saveSpoken(
      [
        {
          type: 'meeting',
          date: dayKey(),
          time: '13:25',
          text: 'The meeting was with the team, which included Juan and Harsh.',
        },
      ],
      [work.id, juan.id],
    );
    await open();

    // Juan is a tag, so Juan lights. Harsh is not, so Harsh stays prose —
    // the page does not guess at a capitalised word.
    expect(await screen.findByText('#Juan')).toBeOnTheScreen();
    expect(screen.queryByText('#Harsh')).not.toBeOnTheScreen();
  });

  it('leaves an entry that names nobody exactly as it was written', async () => {
    actions.addIdea('Reduce the file sizes on export');
    await open();

    expect(await screen.findByText('Reduce the file sizes on export')).toBeOnTheScreen();
  });
});

/**
 * Whether a row is yours.
 *
 * Three ways into the journal — typed, spoken, filed by a rule — and once the
 * words were on screen all three were the same grey row. "Did I write this, or
 * did the app?" is the question that decides whether an odd-looking entry is a
 * memory to trust or a rule to go and turn off, and the day could not answer
 * it. If this stopped holding, an automation's output would read as testimony.
 */
describe('who put a row in the journal', () => {
  it('marks something typed with the hand that wrote it', async () => {
    actions.addIdea('A journal that asks better questions');
    await open();

    expect(await screen.findByLabelText('Written by hand')).toBeOnTheScreen();
  });

  it('marks something spoken as the transcript it is', async () => {
    actions.saveSpoken([
      { type: 'idea', date: dayKey(), ts: Date.now(), text: 'Ship the rota before Friday' },
    ]);
    await open();

    expect(await screen.findByLabelText('Captured by voice')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Written by hand')).not.toBeOnTheScreen();
  });

  it('says so in the sheet as well, in words, where there is room for them', async () => {
    actions.addTask('Book the room');
    await open();

    await fireEvent.press(await screen.findByLabelText(/^Task at/));
    await fireEvent.press(await screen.findByLabelText('Edit or delete this task'));

    // The glyph on the row and the sentence in the sheet come off one helper,
    // so the two can never say different things about one entry.
    expect(await screen.findByText('Written by hand')).toBeOnTheScreen();
  });

  it('claims no author on a night, which nobody wrote', async () => {
    actions.logSleep(7, 2);
    await open();

    await screen.findByLabelText(/^Sleep at/);
    expect(screen.queryByLabelText('Written by hand')).not.toBeOnTheScreen();
  });
});

/**
 * Closing a claim from the row it is read on.
 *
 * Ticking a task off used to be three taps — press the row, press Edit, press
 * "Mark as done" — on a sheet whose real job is rewriting the words, and the
 * sheet closed itself on the way out. Meanwhile every row carried a coloured
 * dot that did nothing. The dot is the box now, and the three kinds that owe
 * something are the three that have one. If this stopped holding, the single
 * most frequent thing anybody does to a task would be buried in an editor
 * again.
 */
describe('finishing something from the timeline', () => {
  it('ticks a task off where it is read, without opening anything', async () => {
    actions.addTask('Draft the welcome message');
    await open();

    await fireEvent.press(await screen.findByLabelText('Mark as done'));

    await waitFor(() => expect(getState().tasks[0].done).toBe(true));
    // And the box says so on the way back, so the row can be read as finished
    // rather than only the journal.
    expect(await screen.findByLabelText('Mark as not done')).toBeOnTheScreen();
  });

  it('ticks it back on, which puts the words back', async () => {
    actions.addTask('Draft the welcome message');
    await open();

    await fireEvent.press(await screen.findByLabelText('Mark as done'));
    await fireEvent.press(await screen.findByLabelText('Mark as not done'));

    await waitFor(() => expect(getState().tasks[0].done).toBe(false));
  });

  it('strikes the words through once it is closed, and not before', async () => {
    const task = actions.addTask('Draft the welcome message');
    await open();

    const before = await screen.findByText('Draft the welcome message');
    expect(before).not.toHaveStyle({ textDecorationLine: 'line-through' });

    actions.toggleTask(task.id);

    await waitFor(() =>
      expect(screen.getByText('Draft the welcome message')).toHaveStyle({
        textDecorationLine: 'line-through',
      }),
    );
  });

  it('offers the same box on a meeting, which is turned up to', async () => {
    actions.addMeeting('Retro 14:45');
    await open();

    await fireEvent.press(await screen.findByLabelText('Mark as attended'));

    await waitFor(() => expect(getState().meetings[0].attended).toBe(true));
  });

  it('leaves the kinds that owe nothing with the dot they had', async () => {
    // A meal you ate is not a thing you can finish, and a box beside one is a
    // question with no answer.
    actions.addMeal('Grain bowl', 'lunch');
    await open();

    await screen.findByLabelText(/^Meal at/);
    expect(screen.queryByRole('checkbox')).not.toBeOnTheScreen();
  });

  it('no longer buries it in the sheet that rewrites the words', async () => {
    actions.addTask('Draft the welcome message');
    await open();

    await fireEvent.press(await screen.findByLabelText(/^Task at/));
    await fireEvent.press(await screen.findByLabelText('Edit or delete this task'));

    // The sheet is for correcting a record; the box is for finishing one.
    expect(await screen.findByLabelText('Entry wording')).toBeOnTheScreen();
    expect(screen.queryByText('Mark as done')).not.toBeOnTheScreen();
  });
});

/**
 * What belongs to the entry, and what belongs beside it.
 *
 * Two things on a row are not the entry: where you were, and the way to edit
 * it. Both had drifted into the middle of the words — the address sat at the
 * head of the row among the heading and the labels, which is the one line the
 * eye uses to work out what a row *is*, and it is long enough to push them
 * along and truncate itself doing it; the Edit pill sat under the prose, which
 * put a control inside the thing it acts on.
 */
describe('what sits around an entry rather than inside it', () => {
  const atThePlace = (text: string) => {
    const place = actions.addPlace('The office', '3300 Via Dolce', 33.9, -118.4, 120);
    const idea = actions.addIdea(text);
    actions.setEntryPlace('Idea', idea.id, place.id);
    return place;
  };

  it('prints where it happened under the words, not above them', async () => {
    atThePlace('Inspire the team to learn');
    await open();

    expect(await screen.findByLabelText('Map of The office')).toBeOnTheScreen();

    // Order, which is the whole of what moved: the entry first, the place
    // after it, the way a dateline reads.
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn.indexOf('Inspire the team to learn')).toBeLessThan(
      drawn.indexOf('The office'),
    );
  });

  it('keeps the heading line for what the row is filed under', async () => {
    const work = actions.addTag('Professional', 'box', '#111')!;
    const place = atThePlace('Inspire the team to learn');
    await open();

    // The labels lead, and the address no longer competes with them for the
    // line that says what kind of thing this is.
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn.indexOf(work.label)).toBeLessThan(drawn.indexOf(place.name));
  });

  /**
   * A face is answered with instead of a number so that a fortnight of them
   * can be read down a column. At the tail of the detail line there was no
   * column — the faces landed wherever that sentence ended, which is a
   * different indent on every row. The clock's margin is the one part of a row
   * that is at the same place on all of them.
   */
  it('draws how the night left you under its clock, not after its words', async () => {
    const date = dayKey();
    actions.logSleep(8.3, 1, date);
    actions.setNightFeel(date, { mood: 4, energy: 2 });
    await open();

    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn).toContain('🙂');
    expect(drawn).toContain('🐒');
    // Before the hours it is about, because the margin is drawn before the
    // body — which is what puts it under the clock rather than after the line.
    expect(drawn.indexOf('🙂')).toBeLessThan(drawn.indexOf('deep'));
  });

  it('puts the way in under the time, out of the prose', async () => {
    actions.addIdea('Inspire the team to learn');
    await open();

    await fireEvent.press(await screen.findByLabelText(/^Idea at/));

    // Still one row at a time, and still the same door — it has moved to the
    // margin the clock lives in, and lost its glyph to the 44 points there.
    const edit = screen.getByLabelText('Edit or delete this idea');
    expect(edit).toBeOnTheScreen();

    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn.indexOf('Edit')).toBeLessThan(drawn.indexOf('Inspire the team to learn'));
  });
});

/**
 * A missed question, opened from the list of what the day still owes.
 *
 * Only a slot used to carry its day and minute to the check-in, so a question
 * tapped in "Still unanswered" opened today's queue as it stood — on another
 * day, or at an hour its question was not in, a page about something else.
 * It goes as the inbox sends it now: the point's moment, and the question to
 * ask first — which is also what "When was this?" is set from.
 */
describe('answering a missed question from the day', () => {
  it('asks the question tapped, on its own day and minute', async () => {
    const ask = actions.addAsk('What did you have for breakfast?', '00:00', 'meal');
    const onCheckIn = jest.fn();
    await render(<TimelineScreen onCheckIn={onCheckIn} />);

    await fireEvent.press(
      await screen.findByLabelText(/^00:00, What did you have for breakfast\?\. 1 question, not answered\./),
    );
    await fireEvent.press(screen.getByLabelText('Answer: What did you have for breakfast?'));

    expect(onCheckIn).toHaveBeenCalledWith({ at: 0, date: dayKey() }, `ask:${ask.id}`);
  });
});
