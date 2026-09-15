import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

/** The notification scheduler is a phone; the deadline it is handed is not. */
const mockArmDeadline = jest.fn(async (_record: unknown) => {});
jest.mock('../../notify', () => ({
  armDeadline: (record: unknown) => mockArmDeadline(record),
  cancelDeadline: async () => {},
  resyncAll: async () => {},
}));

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
  await unloadStore();
});

const type = async (label: string, words: string) =>
  fireEvent.changeText(screen.getByLabelText(label), words);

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
  it('opens on a field to type in, with the microphone beside it', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    // Picking a kind used to drop straight into a full-screen recorder that
    // was already listening, and the only way to write a sentence was to talk,
    // stop, and take the "type it instead" door out of a screen you did not
    // want.
    expect(screen.getByLabelText('Title')).toBeOnTheScreen();
    expect(screen.getByLabelText('Memo')).toBeOnTheScreen();
    expect(screen.getByLabelText('Record an entry')).toBeOnTheScreen();
  });

  it('keeps a door to the recorder that splits a whole spoken day', async () => {
    const onSpeakAll = jest.fn();
    await render(<EntryComposer onClose={() => {}} onSpeakAll={onSpeakAll} />);

    await fireEvent.press(screen.getByLabelText('Say it all out loud instead'));

    expect(onSpeakAll).toHaveBeenCalled();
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
    await fireEvent.press(screen.getByLabelText('File it under a label'));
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
    await fireEvent.press(screen.getByLabelText('Set a day for this task'));
    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks[0]?.due).toBeDefined());
    // A meeting on Tuesday can leave you owing something by Friday.
    expect(dueTone(getState().tasks[0].due!)).toBe('soon');
    expect(getState().ideas[0]).not.toHaveProperty('due');
    expect(mockArmDeadline).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Draft it' }),
    );
  });

  it('offers an hour of its own beside the day', async () => {
    await render(<EntryComposer kind="meeting" onClose={() => {}} />);

    await type('Title', 'Rota review');
    await owe('Call the agency');

    // Both halves of a deadline, per row. The picker behind the hour is the
    // platform's own dialog, so what it writes back is `TimeField`'s test.
    expect(screen.getByLabelText('Set a day for this task')).toBeOnTheScreen();
    expect(screen.getByLabelText('Set an hour for this task')).toBeOnTheScreen();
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
    await fireEvent.press(screen.getByLabelText('Set a day for this task'));
    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));
    await fireEvent.press(await screen.findByLabelText("Clear this task's deadline"));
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

describe('the slash menu', () => {
  it('offers the sheet’s own controls the moment a slash is typed', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', '/');

    // The four round buttons under the fields are glyphs you have to already
    // know. This is the list that says what they are.
    expect(await screen.findByLabelText(/^Day\./)).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Category\./)).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Priority\./)).toBeOnTheScreen();
  });

  it('works in the memo as well as the title', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    await fireEvent(screen.getByLabelText('Memo'), 'focus');
    await type('Memo', '/pri');

    expect(await screen.findByLabelText(/^Priority\./)).toBeOnTheScreen();
    expect(screen.queryByLabelText(/^Day\./)).not.toBeOnTheScreen();
  });

  it('opens the panel that was picked, and takes the slash back out', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', '/date');
    await fireEvent.press(await screen.findByLabelText(/^Day\./));

    expect(await screen.findByLabelText('Due Tomorrow')).toBeOnTheScreen();
    // The slash was an instruction, not something to file.
    expect(screen.getByLabelText('Title').props.value).toBe('');
  });

  it('changes which bucket it files as', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', '/meeting');
    await fireEvent.press(await screen.findByLabelText(/^File as Meeting\./));
    await type('Title', 'Rota review');
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().meetings[0]?.title).toBe('Rota review'));
  });

  it('keeps the task list off a kind that cannot carry one', async () => {
    await render(<EntryComposer kind="task" onClose={() => {}} />);

    await type('Title', '/');
    // A task holding tasks is a project, which this sheet is not for.
    expect(screen.queryByLabelText(/^Tasks it leaves\./)).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('File as Meeting'));
    await type('Title', '/');
    expect(await screen.findByLabelText(/^Tasks it leaves\./)).toBeOnTheScreen();
  });

  it('leaves a title that merely starts with a slash alone', async () => {
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', '/w reduce the file sizes');

    expect(screen.queryByLabelText(/^Day\./)).not.toBeOnTheScreen();
  });
});

describe('what it can carry', () => {
  it('takes a deadline, and hands it to the scheduler', async () => {
    await render(<EntryComposer kind="task" onClose={() => {}} />);

    await type('Title', 'File the return');
    await fireEvent.press(screen.getByLabelText('Set a day'));
    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks[0]?.due).toBeDefined());
    const due = getState().tasks[0].due!;
    expect(dueTone(due)).toBe('soon');
    // An hour nobody chose is never printed back at them, so it lands at the
    // end of the day rather than at the minute the sheet happened to open.
    expect(splitDue(due).time).toBe('18:00');
    expect(mockArmDeadline).toHaveBeenCalledWith(expect.objectContaining({ due }));
  });

  it('takes a priority, and only when one was picked', async () => {
    await render(<EntryComposer kind="task" onClose={() => {}} />);

    await type('Title', 'Renew the passport');
    await fireEvent.press(screen.getByLabelText('Set a priority'));
    await fireEvent.press(await screen.findByLabelText('High priority'));
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks[0]?.priority).toBe('high'));
  });

  it('asks for the heading first, and offers the labels only once there is one', async () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const rota = actions.addTag('Rota', 'tag', '#111', work.id)!;
    await render(<EntryComposer onClose={() => {}} />);

    await type('Title', 'The rota');
    await fireEvent.press(screen.getByLabelText('File it under a label'));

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
    await fireEvent.press(screen.getByLabelText('File it under a label'));
    await fireEvent.press(await screen.findByLabelText('Category Work'));
    await fireEvent.press(await screen.findByLabelText('Tag Rota'));

    // A label was only ever offered because of the heading it sits under, so
    // clearing the heading clears them — the same rule the picker follows.
    await fireEvent.press(await screen.findByLabelText('Clear the category Work and its tags'));

    expect(screen.queryByLabelText('Remove Rota')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Save it'));
    await waitFor(() => expect(getState().ideas[0]?.text).toBe('The rota'));
    expect(getState().ideas[0]).not.toHaveProperty('tagIds');
  });

  it('says back only what was actually chosen', async () => {
    await render(<EntryComposer kind="task" onClose={() => {}} />);

    // A row of empty chips is a form describing its own schema.
    expect(screen.queryByLabelText(/^Clear the deadline/)).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Set a priority'));
    await fireEvent.press(await screen.findByLabelText('Low priority'));

    expect(await screen.findByLabelText('Clear the priority, Low')).toBeOnTheScreen();
  });

  it('lets a choice be taken back', async () => {
    await render(<EntryComposer kind="task" onClose={() => {}} />);

    await type('Title', 'Something');
    await fireEvent.press(screen.getByLabelText('Set a day'));
    await fireEvent.press(await screen.findByLabelText('Due Today'));
    await fireEvent.press(await screen.findByLabelText(/^Clear the deadline/));
    await fireEvent.press(screen.getByLabelText('Save it'));

    await waitFor(() => expect(getState().tasks).toHaveLength(1));
    expect(getState().tasks[0].due).toBeUndefined();
  });
});
