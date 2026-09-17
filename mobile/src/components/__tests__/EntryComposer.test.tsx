import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

/** The notification scheduler is a phone; the deadline it is handed is not. */
const mockArmDeadline = jest.fn(async (_record: unknown) => {});
const mockHereNow = jest.fn<Promise<{ latitude: number; longitude: number } | null>, []>(
  async () => null,
);
const mockNameOf = jest.fn<Promise<string | null>, [{ latitude: number; longitude: number }]>(
  async () => null,
);
jest.mock('../../notify', () => ({
  armDeadline: (record: unknown) => mockArmDeadline(record),
  cancelDeadline: async () => {},
  resyncAll: async () => {},
}));

jest.mock('../../places', () => ({
  hereNow: () => mockHereNow(),
  nameOf: (at: { latitude: number; longitude: number }) => mockNameOf(at),
}));

jest.mock('../Listener', () => {
  const React = jest.requireActual('react');
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    Listener: ({ onHeard }: { onHeard: (text: string | null) => void }) =>
      React.createElement(
        Pressable,
        { accessibilityLabel: 'Finish listening', onPress: () => onHeard('A spoken note') },
        React.createElement(Text, null, 'Listening'),
      ),
  };
});

jest.mock('../ConversationSheet', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return { ConversationSheet: ({ children }: { children: React.ReactNode }) => React.createElement(View, null, children) };
});

import { EntryComposer } from '../EntryComposer';
import { actions, getState, unloadStore } from '../../store';
import { dueTone, splitDue } from '../../lib/deadline';

/**
 * The sheet that writes an entry down, with everything it might carry.
 *
 * What matters here is that nothing is decided for the person: a note with no
 * deadline files without one, an hour nobody chose is never invented, and the
 * kind it lands under is theirs to change to the last moment.
 */

beforeEach(async () => {
  mockArmDeadline.mockClear();
  mockHereNow.mockResolvedValue(null);
  mockNameOf.mockResolvedValue(null);
  await unloadStore();
});

const type = async (label: string, words: string) =>
  fireEvent.changeText(screen.getByLabelText(label), words);

/**
 * Opens the deadline sheet, does something in it, and confirms.
 *
 * Every deadline in the app is set through one sheet now — the composer's own,
 * each task row's, the assistant's review and the edit sheet all open it — so
 * every test that sets one goes through the same three steps. See `DueSheet`.
 */
const inDueSheet = async (openLabel: string | RegExp, ...taps: (string | RegExp)[]) => {
  await fireEvent.press(await screen.findByLabelText(openLabel));
  for (const tap of taps) await fireEvent.press(await screen.findByLabelText(tap));
  await fireEvent.press(screen.getByLabelText('Set the deadline'));
};

describe('writing something down', () => {
  it('files an idea with nothing but its words', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', 'Ask Priya about the rota');
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().ideas[0]?.text).toBe('Ask Priya about the rota'));
    // Nothing was chosen, so nothing was invented — and the fields are absent
    // rather than present-and-empty, which is what a record written before any
    // of this existed looks like. See `dated` in the store.
    expect(getState().ideas[0]).not.toHaveProperty('due');
    expect(getState().ideas[0]).not.toHaveProperty('priority');
    // Still offered to the scheduler, which arms nothing for an undated one.
    expect(mockArmDeadline.mock.calls[0][0]).not.toHaveProperty('due');
  });

  it('keeps the memo apart from the title', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', 'Rota');
    await type('Memo', 'Priya is away the week after next');
    await fireEvent.press(screen.getByLabelText('Save it'));

    // The title is the entry; the memo is what was added under it — the same
    // split every other capture in the app makes. See `Idea.aside`.
    await waitFor(() => expect(getState().ideas[0]?.text).toBe('Rota'));
    expect(getState().ideas[0].aside).toBe('Priya is away the week after next');
  });

  it('files the memo alone when that is all there is', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    await type('Memo', 'Something I thought of');
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().ideas[0]?.text).toBe('Something I thought of'));
    expect(getState().ideas[0].aside).toBeUndefined();
  });

  it('writes nothing when there is nothing to write', async () => {
    const onClose = jest.fn();
    await render(<EntryComposer onClose={onClose} />);

    await fireEvent.press(screen.getByLabelText('Save it'));

    expect(getState().ideas).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('lands in whichever bucket was chosen, changeable to the last moment', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', 'Send the deck');
    await fireEvent.press(screen.getByLabelText('File as Task'));
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks[0]?.text).toBe('Send the deck'));
    expect(getState().ideas).toHaveLength(0);
  });

  it('opens on the kind it was asked for', async () => {
    await render(<EntryComposer kind="task" onClose={() => {}} />);

    await type('Title', 'Book the car in');
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks[0]?.text).toBe('Book the car in'));
  });

  it('starts from the words it was seeded with', async () => {
    // "Make a task from this", off a meeting or an idea.
    await render(
      <EntryComposer kind="task" seed={{ title: 'Send Priya the deck' }} onClose={() => {}} />,
    );

    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks[0]?.text).toBe('Send Priya the deck'));
  });
});

describe('the two ways in', () => {
  it('opens on fields to type in, with an assistant-style talk control', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    // Picking a kind used to drop straight into a full-screen recorder that
    // was already listening, and the only way to write a sentence was to talk,
    // stop, and take the "type it instead" door out of a screen you did not
    // want.
    expect(screen.getByLabelText('Title')).toBeOnTheScreen();
    expect(screen.getByLabelText('Memo')).toBeOnTheScreen();
    expect(screen.getByLabelText('Talk to add to this entry')).toBeOnTheScreen();
  });

  it('keeps a door to the recorder that splits a whole spoken day', async () => {
    const onSpeakAll = jest.fn();
    await render(<EntryComposer onClose={() => {}} onSpeakAll={onSpeakAll} />);

    await fireEvent.press(screen.getByLabelText('Say it all out loud instead'));

    expect(onSpeakAll).toHaveBeenCalled();
  });

  it('saves the current location with the entry', async () => {
    mockHereNow.mockResolvedValue({ latitude: 12.9716, longitude: 77.5946 });
    mockNameOf.mockResolvedValue('1 MG Road, Bengaluru');
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', 'Coffee with Priya');
    await fireEvent.press(screen.getByLabelText('Save current location'));
    expect(await screen.findByText('1 MG Road, Bengaluru')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().ideas).toHaveLength(1));
    expect(getState().places[0]).toMatchObject({
      name: '1 MG Road, Bengaluru',
      latitude: 12.9716,
      longitude: 77.5946,
    });
    expect(getState().ideas[0].placeId).toBe(getState().places[0].id);
  });

  it('opens as a compact sheet with a way out', async () => {
    const onClose = jest.fn();
    await render(<EntryComposer onClose={onClose} />);

    await fireEvent.press(screen.getByLabelText('Close'));

    expect(onClose).toHaveBeenCalled();
  });

  it('writes the kinds that are words, and no others', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    for (const kind of ['Idea', 'Task', 'Meeting', 'Meal', 'Person']) {
      expect(screen.getByLabelText(`File as ${kind}`)).toBeOnTheScreen();
    }
    // Mood is a row of faces and sleep is a pair of hours off a watch; neither
    // has a sentence in it, so neither belongs in a sheet of text fields.
    expect(screen.queryByLabelText('File as Mood')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('File as Sleep')).not.toBeOnTheScreen();
  });

  it('files a meal where meals live', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', 'Grain bowl');
    await fireEvent.press(screen.getByLabelText('File as Meal'));
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().meals[0]?.text).toBe('Grain bowl'));
  });
});

describe('the tasks it leaves you owing', () => {
  /** Opens the list and writes one row into it. */
  const owe = async (words: string) => {
    await fireEvent.press(screen.getByLabelText('Add the tasks it leaves'));
    await fireEvent.press(await screen.findByLabelText('Add a task'));
    const fields = screen.getAllByLabelText('What needs doing');
    await fireEvent.changeText(fields[fields.length - 1], words);
  };

  it('writes them beside the entry, wearing its filing', async () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const rota = actions.addTag('Rota', 'tag', '#111', work.id)!;
    await render(<EntryComposer kind="meeting" onClose={() => {}} />);

    await type('Title', 'Rota review');
    await fireEvent.press(await screen.findByLabelText('Category Work'));
    await fireEvent.press(await screen.findByLabelText('Tag Rota'));

    await owe('Send Priya the draft');
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().meetings[0]?.title).toBe('Rota review'));
    // The only thing saying where the task came from is the filing it shares
    // with the meeting above it — there is no column naming the parent.
    expect(getState().tasks[0]).toMatchObject({
      text: 'Send Priya the draft',
      tagIds: [work.id, rota.id],
    });
  });

  it('names the entry they came out of', async () => {
    await render(<EntryComposer kind="meeting" onClose={() => {}} />);

    await type('Title', 'Rota review');
    await owe('Send Priya the draft');
    await fireEvent.press(screen.getByLabelText('Save it'));

    // So the day can draw them together, rather than leaving a reader to infer
    // it from a category two unrelated afternoons would share.
    await waitFor(() => expect(getState().tasks).toHaveLength(1));
    expect(getState().tasks[0].fromId).toBe(getState().meetings[0].id);
  });

  it('gives each one a deadline of its own, not the entry’s', async () => {
    await render(<EntryComposer kind="idea" onClose={() => {}} />);

    await type('Title', 'A shared deck template');
    await owe('Draft it');
    await inDueSheet('Set a deadline for this task', 'Due Tomorrow');
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks[0]?.due).toBeDefined());
    // A meeting on Tuesday can leave you owing something by Friday.
    expect(dueTone(getState().tasks[0].due!)).toBe('soon');
    expect(getState().ideas[0]).not.toHaveProperty('due');
    expect(mockArmDeadline).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Draft it' }),
    );
  });

  it('opens the same deadline sheet the entry above it does', async () => {
    await render(<EntryComposer kind="meeting" onClose={() => {}} />);

    await type('Title', 'Rota review');
    await owe('Call the agency');
    await fireEvent.press(screen.getByLabelText('Set a deadline for this task'));
    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));

    // A task a meeting left you owing is as likely to want an hour, a head
    // start and a repeat as any other, so it gets the whole control rather
    // than the two chips it used to have. The rows below the day appear with
    // the day, because there is no hour to be early to without one.
    expect(await screen.findByLabelText('All day')).toBeOnTheScreen();
    expect(screen.getByLabelText('Does not repeat')).toBeOnTheScreen();
  });

  it('lands undated when no deadline was chosen for it', async () => {
    await render(<EntryComposer kind="meeting" onClose={() => {}} />);

    await type('Title', 'Rota review');
    await owe('Call the agency');
    await fireEvent.press(screen.getByLabelText('Save it'));

    // Nothing was chosen, so nothing was invented — a thing to do is not a
    // thing owed by a date somebody never gave.
    await waitFor(() => expect(getState().tasks).toHaveLength(1));
    expect(getState().tasks[0]).not.toHaveProperty('due');
  });

  it('gives the deadline back when it is taken off again', async () => {
    await render(<EntryComposer kind="idea" onClose={() => {}} />);

    await type('Title', 'A shared deck template');
    await owe('Draft it');
    await inDueSheet('Set a deadline for this task', 'Due Tomorrow');
    await inDueSheet(/^Due Tomorrow — change it/, /^Clear the deadline/);
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks).toHaveLength(1));
    expect(getState().tasks[0]).not.toHaveProperty('due');
  });

  it('leaves out the rows nobody typed in', async () => {
    await render(<EntryComposer kind="idea" onClose={() => {}} />);

    await type('Title', 'A shared deck template');
    await fireEvent.press(screen.getByLabelText('Add the tasks it leaves'));
    await fireEvent.press(await screen.findByLabelText('Add a task'));
    await fireEvent.press(screen.getByLabelText('Add a task'));
    await fireEvent.press(screen.getByLabelText('Save it'));

    // An empty row is a draft, not a task.
    await waitFor(() => expect(getState().ideas).toHaveLength(1));
    expect(getState().tasks).toHaveLength(0);
  });

  it('does not offer them on a task, which would be a project', async () => {
    await render(<EntryComposer kind="task" onClose={() => {}} />);

    expect(screen.queryByLabelText('Add the tasks it leaves')).not.toBeOnTheScreen();
    // And it appears the moment the kind becomes one that can carry them.
    await fireEvent.press(screen.getByLabelText('File as Meeting'));
    expect(await screen.findByLabelText('Add the tasks it leaves')).toBeOnTheScreen();
  });

  it('says how many are attached, and opens the list again', async () => {
    await render(<EntryComposer kind="person" onClose={() => {}} />);

    await type('Title', 'Met Priya at the conference');
    await owe('Send her the paper');
    // Closed again, the count is the only thing still saying they exist.
    await fireEvent.press(screen.getByLabelText('Add the tasks it leaves'));
    await fireEvent.press(await screen.findByLabelText('1 task — open the list'));

    expect(await screen.findByDisplayValue('Send her the paper')).toBeOnTheScreen();
  });
});

/**
 * The toolbox says what it does.
 *
 * Under the fields is a row of controls, and the thing that said what they
 * were was a menu you had to know to summon by typing a slash — a label hidden
 * behind a keyboard shortcut, which is a label most people never read. The
 * shortcut is gone and the words are on the buttons.
 */
describe('the toolbox', () => {
  it('names each of its controls on the control', async () => {
    await render(<EntryComposer kind="meeting" onClose={() => {}} />);

    expect(screen.getByText('When')).toBeOnTheScreen();
    expect(screen.queryByText('File')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Save current location')).toBeOnTheScreen();
    expect(screen.getByText('Tasks')).toBeOnTheScreen();
  });

  it('leaves a slash in the title alone, because it is just a slash', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', '/w reduce the file sizes');
    await fireEvent.press(screen.getByLabelText('Save it'));

    // It used to be swallowed as a command. Whatever somebody types is what
    // they meant to write down.
    await waitFor(() =>
      expect(getState().ideas[0]?.text).toBe('/w reduce the file sizes'),
    );
  });

  it('asks for a title rather than advertising a shortcut', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    expect(screen.getByPlaceholderText('Title')).toBeOnTheScreen();
  });
});

describe('what it can carry', () => {
  it('takes a deadline, and hands it to the scheduler', async () => {
    await render(<EntryComposer kind="task" onClose={() => {}} />);

    await type('Title', 'File the return');
    await inDueSheet('When it is owed', 'Due Tomorrow');
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks[0]?.due).toBeDefined());
    const due = getState().tasks[0].due!;
    expect(dueTone(due)).toBe('soon');
    // An hour nobody chose is never printed back at them, so it lands at the
    // end of the day rather than at the minute the sheet happened to open —
    // and `timed` is what says so out loud, rather than the app reading the
    // hour back and inferring it. See `hasHour`.
    expect(splitDue(due).time).toBe('18:00');
    expect(getState().tasks[0].timed).toBe(false);
    expect(mockArmDeadline).toHaveBeenCalledWith(expect.objectContaining({ due }));
  });

  it('takes an hour, an early alert and a repeat with it', async () => {
    await render(<EntryComposer kind="task" onClose={() => {}} />);

    await type('Title', 'Standup');
    await inDueSheet(
      'When it is owed',
      'Due Tomorrow',
      // The hour first: a head start has to have an hour to be early to.
      // Said the way the dial that sets it says it — see `clockLabel`.
      'Due at 9:00 AM',
      'No early alert',
      '10 mins before',
      'Does not repeat',
      'Every weekday',
    );
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks).toHaveLength(1));
    expect(getState().tasks[0]).toMatchObject({
      timed: true,
      early: 10,
      repeat: 'weekdays',
    });
    expect(splitDue(getState().tasks[0].due!).time).toBe('09:00');
  });

  it('takes a priority, and only when one was picked', async () => {
    await render(<EntryComposer kind="task" onClose={() => {}} />);

    await type('Title', 'Renew the passport');
    await inDueSheet('When it is owed', 'No priority', 'High priority');
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks[0]?.priority).toBe('high'));
  });

  it('asks for the heading first, and offers the labels only once there is one', async () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const rota = actions.addTag('Rota', 'tag', '#111', work.id)!;
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', 'The rota');

    // It was one grid holding the headings and every label in the journal
    // together, all the same shape. A tag means nothing until you know which
    // heading you are reading it against — two people can both have "Sleep",
    // one under Health and one under Work.
    expect(await screen.findByLabelText('Category Work')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Tag Rota')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Category Work'));
    await fireEvent.press(await screen.findByLabelText('Tag Rota'));
    await fireEvent.press(screen.getByLabelText('Save it'));

    // The heading among the labels as one flat list, which is how every
    // record in the journal carries its filing — see `lib/filing`.
    await waitFor(() => expect(getState().ideas[0]?.tagIds).toEqual([work.id, rota.id]));
  });

  it('takes the labels off with the heading they sat under', async () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    actions.addTag('Rota', 'tag', '#111', work.id);
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', 'The rota');
    await fireEvent.press(await screen.findByLabelText('Category Work'));
    await fireEvent.press(await screen.findByLabelText('Tag Rota'));

    // A label was only ever offered because of the heading it sits under, so
    // clearing the heading clears them — the picker's own ✕, because with the
    // no second summary chip repeats what the always-visible picker says.
    await fireEvent.press(await screen.findByLabelText('Clear the category Work'));

    // The labels go with it. This sheet asks for the heading first, so with
    // none there are no labels drawn at all — see `requireCategoryForTags`.
    expect(screen.queryByLabelText('Tag Rota')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Save it'));
    await waitFor(() => expect(getState().ideas[0]?.text).toBe('The rota'));
    expect(getState().ideas[0]).not.toHaveProperty('tagIds');
  });

  it('keeps filing visible without a duplicate File control', async () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    actions.addTag('Rota', 'tag', '#111', work.id);
    await render(<EntryComposer onClose={() => {}} />);

    await fireEvent.press(await screen.findByLabelText('Category Work'));

    // Open, the picker is the view: a summary chip saying the same word
    // directly above it is two ✕s that do the same thing with nothing to say
    // which is which.
    expect(screen.queryByLabelText('Clear the category Work and its tags')).not.toBeOnTheScreen();

    expect(screen.queryByLabelText('File it under a label')).not.toBeOnTheScreen();
  });

  it('says back only what was actually chosen', async () => {
    await render(<EntryComposer kind="task" onClose={() => {}} />);

    // A row of empty chips is a form describing its own schema.
    expect(screen.queryByLabelText(/priority — change it/)).not.toBeOnTheScreen();

    await inDueSheet('When it is owed', 'No priority', 'Low priority');

    expect(await screen.findByLabelText('Low priority — change it')).toBeOnTheScreen();
  });

  it('lets a choice be taken back', async () => {
    await render(<EntryComposer kind="task" onClose={() => {}} />);

    await type('Title', 'Something');
    await inDueSheet('When it is owed', 'Due Today');
    // Clearing lives inside the sheet, beside everything else it clears: a
    // chip that threw away an hour, a head start and a repeat on one tap is a
    // mistake nothing on this sheet could undo.
    await inDueSheet('When it is owed', /^Clear the deadline/);
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks).toHaveLength(1));
    expect(getState().tasks[0].due).toBeUndefined();
  });
});
