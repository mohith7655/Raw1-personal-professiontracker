import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Said } from '../../speech';

/**
 * The conversation, not the microphone.
 *
 * What is under test is the loop: that it opens by saying something, that a
 * pause does not end it, and that a question the day is waiting on is filed
 * and marked exactly as the check-in sheet would have done it.
 *
 * The recorder and the speaker are a phone, so both are stood in for. The
 * listener is a button here: mounting it is what opens the microphone in the
 * real one, and pressing it is the nearest thing to having spoken.
 */
const mockSay = jest.fn<Promise<Said>, [string, string]>(async () => 'spoke');
const mockHush = jest.fn();
const mockAssistantTurn = jest.fn(async (_input: unknown) => null as unknown);

jest.mock('../../speech', () => ({
  say: (text: string, voice: string) => mockSay(text, voice),
  hush: () => mockHush(),
}));

/** What the sorter comes back with, when a test wants it to find something. */
const mockSegment = jest.fn(async (_text: string) => [] as unknown[]);

jest.mock('../../ai', () => ({
  isApiConfigured: true,
  assistantTurn: (input: unknown) => mockAssistantTurn(input),
  segmentSaid: (text: string) => mockSegment(text),
}));

/** What the stand-in listener hands back when it is pressed. */
const mockHeard: { words: string | null } = { words: null };

jest.mock('../../components/Listener', () => {
  const { Pressable, Text } = require('react-native');
  return {
    Listener: ({ onHeard }: { onHeard: (text: string | null) => void }) => (
      <Pressable accessibilityLabel="listening" onPress={() => onHeard(mockHeard.words)}>
        <Text>listening</Text>
      </Pressable>
    ),
  };
});

import { AssistantScreen } from '../AssistantScreen';
import { actions, getState, unloadStore } from '../../store';

beforeEach(async () => {
  mockSay.mockClear();
  mockSay.mockResolvedValue('spoke');
  mockHush.mockClear();
  mockAssistantTurn.mockReset();
  mockAssistantTurn.mockResolvedValue(null);
  mockHeard.words = null;
  mockSegment.mockReset();
  mockSegment.mockResolvedValue([]);
  await unloadStore();
});

/** Stands in for having spoken — or, with null, for a pause. */
const answer = async (text: string | null) => {
  mockHeard.words = text;
  await fireEvent.press(await screen.findByLabelText('listening'));
};

/** The typed way in, which is the same turn by another door. */
const type = async (words: string) => {
  await fireEvent.changeText(screen.getByLabelText('Say something to the assistant'), words);
  await fireEvent.press(screen.getByLabelText('Send'));
};

describe('opening the conversation', () => {
  it('says something first, rather than waiting to be spoken to', async () => {
    await render(<AssistantScreen onDone={() => {}} />);

    await waitFor(() => expect(mockSay).toHaveBeenCalled());
    expect(mockSay.mock.calls[0][0]).toBe('What do you need?');
    expect(await screen.findByText('What do you need?')).toBeOnTheScreen();
  });

  it('opens the microphone once it has finished talking, not during', async () => {
    await render(<AssistantScreen onDone={() => {}} />);

    // `say` resolves on the end of the clip for exactly this: a recorder
    // started while the phone is still talking records the phone talking.
    expect(await screen.findByLabelText('listening')).toBeOnTheScreen();
  });

  it('says so when it could not be read out, instead of going quietly mute', async () => {
    mockSay.mockResolvedValue('no-voice');
    await render(<AssistantScreen onDone={() => {}} />);

    // A mute assistant and a broken one look identical from the sofa.
    expect(await screen.findByText(/voice could not be reached/i)).toBeOnTheScreen();
  });
});

describe('a pause in the conversation', () => {
  it('does not take silence for goodbye', async () => {
    const onDone = jest.fn();
    await render(<AssistantScreen onDone={onDone} />);

    // This used to close the screen outright — five seconds after it opened,
    // every time somebody took a moment to think of what to ask.
    await answer(null);

    expect(onDone).not.toHaveBeenCalled();
  });

  it('leaves both ways back in when the ear closes', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);

    // Both ways of answering, on one row — see `TalkField`. The microphone
    // used to be a 64-point circle above the field with "Tap to talk" under
    // it; idle carries no caption now, because the microphone is its own
    // invitation and the caption was costing the conversation a third of the
    // screen. What has to survive is that neither way in goes missing when
    // the ear closes on silence.
    expect(await screen.findByLabelText('Talk to the assistant')).toBeOnTheScreen();
    expect(screen.getByLabelText('Say something to the assistant')).toBeOnTheScreen();
    expect(screen.queryByText('Tap to talk')).not.toBeOnTheScreen();
  });

  it('reopens the microphone on request', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);

    await fireEvent.press(await screen.findByLabelText('Talk to the assistant'));

    expect(await screen.findByLabelText('listening')).toBeOnTheScreen();
  });
});

describe('a whole update, sorted rather than interrogated', () => {
  /** The paragraph that used to become one wrong task and five questions. */
  const UPDATE =
    'I just had a meeting with Raman and he asked me to update the UI and the idea section, the deadline is three hours from now, and the reference is the IR time queue app';

  /** What was actually said to it, verbatim from the run that went wrong. */
  const REAL =
    'Basically, I just had a meeting with the web dev and all of us discussed working on the font change. ' +
    'So my task would be working with Nikhil on finding the media files where the font is not Google Poppins. ' +
    'And the second task would be working on the journal app, mostly making the changes on the UI/UX of the app. ' +
    'And the deadline would be at 5 a.m. today. ' +
    'And also file both of these tasks under the category of professional and tag would be work.';

  const found = () => [
    { id: 'a', type: 'meeting', text: 'Caught up with Raman', with: 'Raman', setting: 'work' },
    { id: 'b', type: 'task', text: 'Update the UI and the idea section', due: Date.now() + 3 * 3_600_000 },
    { id: 'c', type: 'reference', text: 'The IR time queue app' },
  ];

  it('says what it found, and asks nothing the paragraph already answered', async () => {
    actions.addTag('Work', 'box', '#111');
    mockSegment.mockResolvedValue(found());

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type(UPDATE);

    // One line back, not a march of questions. Who the meeting was with and
    // when the task is owed were both said, so neither is asked.
    expect(
      await screen.findByText('I got 1 meeting, 1 task and 1 reference. Shall I file that?'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Who was it with?')).not.toBeOnTheScreen();
    expect(screen.queryByText('When is it owed?')).not.toBeOnTheScreen();
    expect(getState().tasks).toHaveLength(0);
  });

  it('shows every part back as a row that can be corrected', async () => {
    mockSegment.mockResolvedValue(found());

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type(UPDATE);

    // The review the voice cannot give you: a sentence says "one meeting, one
    // task and a reference"; these are the things you can actually check.
    expect(await screen.findByText('Caught up with Raman')).toBeOnTheScreen();
    expect(screen.getByText('Update the UI and the idea section')).toBeOnTheScreen();
    expect(screen.getByText('The IR time queue app')).toBeOnTheScreen();
    // And the one mistake worth catching is one tap away from fixed.
    expect(
      screen.getByLabelText('The IR time queue app as Task'),
    ).toBeOnTheScreen();
  });

  it('files all of it under one category and one tag', async () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const app = actions.addTag('App', 'tag', '#111', work.id)!;
    mockSegment.mockResolvedValue(found());

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type(UPDATE);

    await answer('yes');
    expect(await screen.findByText('Which category does all this go under?')).toBeOnTheScreen();
    await answer('work');
    expect(await screen.findByText('And which tags?')).toBeOnTheScreen();
    await answer('app');

    await waitFor(() => expect(getState().meetings).toHaveLength(1));
    // Three records, one filing — which is the only thing in the journal
    // saying they came out of the same afternoon.
    expect(getState().meetings[0]).toMatchObject({
      title: 'Caught up with Raman',
      tagIds: [work.id, app.id],
    });
    expect(getState().tasks[0]).toMatchObject({ tagIds: [work.id, app.id] });
    expect(getState().ideas[0].text).toBe('Reference · The IR time queue app');
    // The deadline they said once, on the task, never asked for again.
    expect(getState().tasks[0].due).toBeDefined();
  });

  it('asks about a deadline that was promised and not pinned down', async () => {
    actions.addTag('Work', 'box', '#111');
    mockSegment.mockResolvedValue([
      { id: 'a', type: 'task', text: 'Chase the invoice', dueSaid: true },
    ]);

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type(UPDATE);
    await answer('yes');

    // The one follow-up worth having: an undated task somebody believes they
    // dated is the bad case.
    expect(await screen.findByText('When is "Chase the invoice" owed?')).toBeOnTheScreen();
    await answer('tomorrow');
    expect(await screen.findByText('Which category does all this go under?')).toBeOnTheScreen();
  });

  it('drops the whole batch rather than filing part of it', async () => {
    mockSegment.mockResolvedValue(found());

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type(UPDATE);

    await fireEvent.press(await screen.findByLabelText('Drop all of this'));

    await waitFor(() => expect(screen.getByText(/Dropped it/)).toBeOnTheScreen());
    expect(getState().meetings).toHaveLength(0);
    expect(getState().tasks).toHaveLength(0);
  });

  it('leaves a one-line instruction to the acts that already handle it', async () => {
    actions.addTag('Work', 'box', '#111');

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type('remind me to call the dentist');

    // Too short to be an update, so the sorter is never asked.
    expect(mockSegment).not.toHaveBeenCalled();
    expect(await screen.findByText('When is it owed?')).toBeOnTheScreen();
  });

  it('sorts it on the device when the sorter cannot be reached', async () => {
    actions.addTag('Work', 'box', '#111');
    // No signal, no key, or the endpoint is not deployed yet. This used to
    // fall through to the turn-by-turn conversation, which asks for the first
    // task's name, then its deadline, then the second task's name — the exact
    // loop the sorter exists to end, one dropped request away the whole time.
    mockSegment.mockResolvedValue([]);

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type(REAL);

    await waitFor(() => expect(mockSegment).toHaveBeenCalled());
    expect(
      await screen.findByText('I got 1 meeting and 2 tasks. Shall I file that?'),
    ).toBeOnTheScreen();
    // And never the model's own question about naming the first task.
    expect(mockAssistantTurn).not.toHaveBeenCalled();
  });

  it('does not ask for a category the paragraph already named', async () => {
    const pro = actions.addTag('Professional', 'box', '#111')!;
    const work = actions.addTag('Work', 'tag', '#111', pro.id)!;
    mockSegment.mockResolvedValue([]);

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type(REAL);
    await answer('yes');

    // "Under the category of professional and tag would be work" is an answer
    // to the last two questions, given before they were asked.
    await waitFor(() => expect(getState().tasks.length).toBeGreaterThan(0));
    expect(screen.queryByText('Which category does all this go under?')).not.toBeOnTheScreen();
    expect(getState().tasks[0].tagIds).toEqual([pro.id, work.id]);
  });

  it('files both tasks, not just the first one', async () => {
    const pro = actions.addTag('Professional', 'box', '#111')!;
    actions.addTag('Work', 'tag', '#111', pro.id);
    mockSegment.mockResolvedValue([]);

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type(REAL);
    await answer('yes');

    // It used to file one task and stop, because the conversation only ever
    // held one act at a time.
    await waitFor(() => expect(getState().tasks).toHaveLength(2));
    expect(getState().meetings).toHaveLength(1);
  });

  it('still offers to file once every question has been answered by tapping', async () => {
    // The panel was drawn only while it had something to ask, and `asking`
    // works the question out from the content — so tapping the last tag
    // answered the last question, the question vanished, and the panel took
    // the File it button down with it. The batch sat fully answered and
    // unwritten, and the screen looked like it had simply forgotten.
    const pro = actions.addTag('Professional', 'box', '#111')!;
    actions.addTag('Work', 'tag', '#111', pro.id);
    mockSegment.mockResolvedValue(found());

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type(UPDATE);

    await fireEvent.press(await screen.findByLabelText('That is right'));
    await fireEvent.press(await screen.findByLabelText('Category Professional'));
    await fireEvent.press(await screen.findByLabelText('Tag Work'));

    const file = await screen.findByLabelText('File all of it');
    expect(file).toBeOnTheScreen();
    await fireEvent.press(file);

    await waitFor(() => expect(getState().meetings).toHaveLength(1));
    expect(getState().tasks).toHaveLength(1);
  });

  it('ends the batch when the last row is taken out of it', async () => {
    mockSegment.mockResolvedValue(found());

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type(UPDATE);

    // Rather than leaving an empty panel with a File it button that cannot
    // fire: a list nobody wants any of is a list that is finished.
    for (const text of [
      'Caught up with Raman',
      'Update the UI and the idea section',
      'The IR time queue app',
    ]) {
      await fireEvent.press(await screen.findByLabelText(`Drop ${text}`));
    }

    expect(await screen.findByText(/Nothing left to file/i)).toBeOnTheScreen();
    expect(screen.queryByText('WHAT I HEARD')).not.toBeOnTheScreen();
    expect(getState().meetings).toHaveLength(0);
  });

  it('never files an instruction to clear the journal out', async () => {
    actions.addTag('Work', 'box', '#111');
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type('Remove all the tasks which are due. Every single task is completed, remove all of them.');

    expect(mockSegment).not.toHaveBeenCalled();
    expect(screen.queryByText('WHAT I HEARD')).not.toBeOnTheScreen();
    await waitFor(() => expect(getState().ideas).toHaveLength(0));
    expect(getState().tasks).toHaveLength(0);
  });

  it('shows what was answered, not just what was asked', async () => {
    const pro = actions.addTag('Professional', 'box', '#111')!;
    actions.addTag('Work', 'tag', '#111', pro.id);
    mockSegment.mockResolvedValue(found());

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type(UPDATE);
    await answer('yes');

    // The answers were invisible in the transcript, which read as the app
    // filing things nobody had answered: a question, then a receipt.
    expect(await screen.findByText('yes')).toBeOnTheScreen();
  });
});

describe('the slash menu', () => {
  /** Types into the field without sending it, which is what opens the menu. */
  const typing = async (words: string) =>
    fireEvent.changeText(screen.getByLabelText('Say something to the assistant'), words);

  it('offers what there is the moment a slash is typed', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await typing('/');

    // The list is also the answer to "what can this actually do", which used
    // to be a sentence the assistant recited when it was confused.
    expect(await screen.findByLabelText(/^Meeting\./)).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Task\./)).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Workout\./)).toBeOnTheScreen();
  });

  it('narrows as more is typed, and says so when nothing matches', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await typing('/wor');

    expect(await screen.findByLabelText(/^Workout\./)).toBeOnTheScreen();
    expect(screen.queryByLabelText(/^Meeting\./)).not.toBeOnTheScreen();

    await typing('/zzz');
    expect(await screen.findByText(/No command by that name/i)).toBeOnTheScreen();
  });

  it('starts the kind that was picked, without going near the matcher', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await typing('/meeting');
    await fireEvent.press(await screen.findByLabelText(/^Meeting\./));

    expect(await screen.findByText('What was the meeting about?')).toBeOnTheScreen();
    // A command is a decision already made; it does not go through the model.
    expect(mockAssistantTurn).not.toHaveBeenCalled();
  });

  it('takes the first row on return, so the whole word never has to be typed', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await typing('/wor');
    await fireEvent.press(screen.getByLabelText('Send'));

    expect(await screen.findByText('What did you do?')).toBeOnTheScreen();
  });

  it('leaves a sentence that merely starts with a slash alone', async () => {
    actions.addTag('Work', 'box', '#111');
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await typing('/task list for Priya');

    // A space means they went back to writing prose.
    expect(screen.queryByLabelText(/^Task\./)).not.toBeOnTheScreen();
  });

  it('offers the filing only once something is being filed', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await typing('/');
    expect(screen.queryByLabelText(/^Category\./)).not.toBeOnTheScreen();

    await typing('/idea');
    await fireEvent.press(await screen.findByLabelText(/^Idea\./));
    await answer('A shared deck template');
    await typing('/');

    expect(await screen.findByLabelText(/^Category\./)).toBeOnTheScreen();
    // And the kinds are gone, because starting one now would throw this away.
    expect(screen.queryByLabelText(/^Meeting\./)).not.toBeOnTheScreen();
  });

  it('jumps straight to a question, including one already answered', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await typing('/task');
    await fireEvent.press(await screen.findByLabelText(/^Task\./));
    await answer('Call the dentist');
    await answer('tomorrow');

    expect(await screen.findByText('Which category does it go under?')).toBeOnTheScreen();

    await typing('/deadline');
    await fireEvent.press(await screen.findByLabelText(/^Deadline\./));

    // Back to a question that was answered — the person named it. Asked a
    // second time, so the transcript holds it twice.
    await waitFor(() => expect(screen.getAllByText('When is it owed?')).toHaveLength(2));
    expect(screen.getByLabelText('Next week')).toBeOnTheScreen();
  });

  it('drops what is in progress when asked to', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await typing('/idea');
    await fireEvent.press(await screen.findByLabelText(/^Idea\./));
    await answer('A shared deck template');

    await typing('/drop');
    await fireEvent.press(await screen.findByLabelText(/^Drop it\./));

    await waitFor(() => expect(screen.getByText(/Dropped it/)).toBeOnTheScreen());
    expect(getState().ideas).toHaveLength(0);
  });
});

describe('what it does with what it is told', () => {
  it('asks about a task rather than filing it on the strength of one sentence', async () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const pricing = actions.addTag('Pricing', 'tag', '#111', work.id)!;

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type('remind me to call the dentist');

    // It heard the words and wrote nothing. A task with no heading and no
    // label is a line of text in a list nobody can filter.
    expect(await screen.findByText('When is it owed?')).toBeOnTheScreen();
    expect(getState().tasks).toHaveLength(0);

    await answer('tomorrow');
    expect(await screen.findByText('Which category does it go under?')).toBeOnTheScreen();
    expect(getState().tasks).toHaveLength(0);

    await answer('work');
    expect(await screen.findByText('And which tags?')).toBeOnTheScreen();
    await answer('pricing');

    await waitFor(() => expect(getState().tasks).toHaveLength(1));
    expect(getState().tasks[0]).toMatchObject({
      text: 'Call the dentist',
      // The heading rides in with the labels as one flat list — see `lib/filing`.
      tagIds: [work.id, pricing.id],
    });
    // The receipt is the journal's claim, separate from the assistant's
    // sentence about it.
    expect(await screen.findByText('Task · Call the dentist')).toBeOnTheScreen();
  });

  it('asks a meeting the questions a meeting has, and files what they raised', async () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const pricing = actions.addTag('Pricing', 'tag', '#111', work.id)!;

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type('log a meeting');

    expect(await screen.findByText('What was the meeting about?')).toBeOnTheScreen();
    await answer('Q4 pricing');
    expect(await screen.findByText('Who was it with?')).toBeOnTheScreen();
    await answer('Priya and Ravi');
    expect(await screen.findByText('Was that work, or a personal catch-up?')).toBeOnTheScreen();
    await answer('work');
    expect(await screen.findByText('Anything to do off the back of it?')).toBeOnTheScreen();
    await answer('send the deck, then book the follow-up');
    await answer('work');
    await answer('pricing');

    await waitFor(() => expect(getState().meetings).toHaveLength(1));
    expect(getState().meetings[0]).toMatchObject({
      title: 'Q4 pricing',
      note: 'With Priya and Ravi · Work',
      tagIds: [work.id, pricing.id],
    });
    // The things it left you owing, wearing the same filing as the meeting.
    expect(getState().tasks.map((task) => task.text).sort()).toEqual([
      'Book the follow-up',
      'Send the deck',
    ]);
    expect(getState().tasks.every((task) => task.tagIds?.[0] === work.id)).toBe(true);
  });

  it('offers to make a label it was told about and does not have', async () => {
    actions.addTag('Work', 'box', '#111');

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type('make a new entry');

    await answer('Ravi is moving to Leeds');
    await answer('work');
    expect(await screen.findByText('And which tags?')).toBeOnTheScreen();
    await answer('relocations');

    // Offered rather than made: a misheard word becoming a permanent tag that
    // nobody ever saw is how a vocabulary fills with rubbish.
    const offer = await screen.findByLabelText('Make the tag relocations and add it');
    expect(getState().tags).toHaveLength(1);

    await fireEvent.press(offer);
    await waitFor(() => expect(getState().tags).toHaveLength(2));
    // Made under the heading it is being filed against, in its colour.
    expect(getState().tags[1]).toMatchObject({ label: 'relocations', kind: 'tag' });
  });

  it('will not file an entry that has not been filed anywhere', async () => {
    actions.addTag('Work', 'box', '#111');

    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type('make a new entry');
    await answer('Ravi is moving to Leeds');

    // The category question, asked and not answered with a category.
    expect(await screen.findByText('Which category does it go under?')).toBeOnTheScreen();
    await answer('the usual one');

    // Asked again rather than guessed at, and still nothing written.
    expect(await screen.findByText(/It needs a category/)).toBeOnTheScreen();
    expect(getState().ideas).toHaveLength(0);
  });

  it('drops a half-answered entry rather than filing part of one', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type('log an idea');
    await answer('A shared deck template');

    await fireEvent.press(await screen.findByLabelText('Drop this entry'));

    await waitFor(() => expect(screen.getByText(/Dropped it/)).toBeOnTheScreen());
    expect(getState().ideas).toHaveLength(0);
  });

  it('reads the day’s numbers back without writing anything', async () => {
    actions.addWater(1500);
    await render(<AssistantScreen onDone={() => {}} />);
    await answer(null);
    await type('how much water have I had today');

    await waitFor(() => expect(screen.getByText(/1\.5 litres/)).toBeOnTheScreen());
    expect(getState().tasks).toHaveLength(0);
    expect(getState().ideas).toHaveLength(0);
  });

  it('ends when it is told it is finished', async () => {
    const onDone = jest.fn();
    await render(<AssistantScreen onDone={onDone} />);
    await answer(null);
    await type('that is all thanks');

    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });
});


/**
 * Pointing at the thing, rather than saying its name.
 *
 * Talking is the way in and it is not the only one anybody has. The kinds were
 * reachable by saying "log a meeting", or by typing `/meeting` into a menu you
 * have to already know exists — which made the one decision the assistant
 * never has to guess at the one thing you could not simply point at.
 */
describe('choosing what to log by tapping', () => {
  it('offers the kinds with nothing in progress', async () => {
    await render(<AssistantScreen onDone={() => {}} />);

    expect(await screen.findByLabelText('Log a meeting')).toBeOnTheScreen();
    expect(screen.getByLabelText('Log a task')).toBeOnTheScreen();
    // "an idea" and "an entry", by a vowel test rather than a special case —
    // a list of exceptions is one somebody adds a kind without updating.
    expect(screen.getByLabelText('Log an idea')).toBeOnTheScreen();
    expect(screen.getByLabelText('Log an entry')).toBeOnTheScreen();
  });

  it('starts the run, and asks its first question', async () => {
    await render(<AssistantScreen onDone={() => {}} />);

    await fireEvent.press(await screen.findByLabelText('Log a meeting'));

    // Exactly what saying "log a meeting" does — see `startIntake`.
    expect(await screen.findByText('What was the meeting about?')).toBeOnTheScreen();
    expect(screen.getByText(/Meeting · 1 of/)).toBeOnTheScreen();
  });

  it('takes them away once something is being taken down', async () => {
    await render(<AssistantScreen onDone={() => {}} />);
    await fireEvent.press(await screen.findByLabelText('Log a meeting'));

    // Starting a meal halfway through a meeting throws the meeting away —
    // the same rule the slash menu follows.
    await waitFor(() => expect(screen.queryByLabelText('Log a meal')).not.toBeOnTheScreen());
  });
});

/**
 * The people a run named, offered as labels.
 *
 * "Who was it with?" is a question with a list of people for an answer, and
 * all the app ever did with them was write them into a line of prose — so
 * nothing in the journal could be filtered by a name.
 */
describe('tagging the people it was told about', () => {
  /** A meeting taken down as far as the filing, with somebody named. */
  const meetingWith = async (who: string) => {
    actions.addTag('Professional', 'box', '#111');
    await render(<AssistantScreen onDone={() => {}} />);
    await fireEvent.press(await screen.findByLabelText('Log a meeting'));
    await type('Web app changes');
    await type(who);
    await type('work');
    await type('no');
  };

  it('offers the name at the filing question', async () => {
    await meetingWith('mohith kumar');

    // Bare and lower-case off a transcript, said back as a name.
    expect(await screen.findByLabelText('Tag it with Mohith Kumar')).toBeOnTheScreen();
  });

  it('makes it a label under the heading, and puts it on', async () => {
    await meetingWith('mohith kumar');

    await fireEvent.press(await screen.findByLabelText('Category Professional'));
    await fireEvent.press(await screen.findByLabelText('Tag it with Mohith Kumar'));

    const made = getState().tags.find((tag) => tag.label === 'Mohith Kumar');
    const professional = getState().tags.find((tag) => tag.label === 'Professional')!;
    // Under the heading, not loose: a label only means anything inside its own
    // category, and one made under Professional is one the next meeting filed
    // there will be offered.
    expect(made?.parentId).toBe(professional.id);
    expect(made?.kind).toBe('tag');
  });

  it('stops offering one that is already on', async () => {
    await meetingWith('mohith kumar');
    await fireEvent.press(await screen.findByLabelText('Category Professional'));
    await fireEvent.press(await screen.findByLabelText('Tag it with Mohith Kumar'));

    // Putting an existing tag on is what the picker above is for; a second
    // control doing it would be the same word in two places.
    await waitFor(() =>
      expect(screen.queryByLabelText('Tag it with Mohith Kumar')).not.toBeOnTheScreen(),
    );
  });

  it('offers nobody where nobody was named', async () => {
    await meetingWith('nobody');

    expect(screen.queryByLabelText(/^Tag it with/)).not.toBeOnTheScreen();
  });
});


/**
 * The flows somebody already wrote, where the talking happens.
 *
 * A template is a short interview — a fixed list of questions, read out in
 * order, whose answers become one entry — which is this screen with the
 * improvisation taken out. It lived on a settings page two taps off the
 * dashboard, so the flows a person had actually built were the hardest way in
 * to the thing they were built for.
 */
describe('running a saved flow from the assistant', () => {
  /** A template with its questions already written into it. */
  const template = (label: string, questions: string[]) => {
    const made = actions.addTemplate(label, 'idea', 'nova')!;
    for (const question of questions) actions.addTemplateQuestion(made.id, question);
    return made;
  };

  it('offers the ones that can be run', async () => {
    template('Meeting', ['What was it about?', 'Who was there?']);
    await render(<AssistantScreen onDone={() => {}} onRunTemplate={() => {}} />);

    expect(await screen.findByLabelText('Run Meeting, 2 questions')).toBeOnTheScreen();
  });

  it('leaves out one with nothing to ask', async () => {
    // The Templates screen greys its Run out for the same reason. A shortcut
    // rail is the wrong place for a button that does nothing.
    template('Half-written', []);
    await render(<AssistantScreen onDone={() => {}} onRunTemplate={() => {}} />);

    await waitFor(() => expect(screen.getByLabelText('Log a meeting')).toBeOnTheScreen());
    expect(screen.queryByLabelText(/^Run Half-written/)).not.toBeOnTheScreen();
  });

  it('hands the whole template up, filing and all', async () => {
    const made = template('Meeting', ['What was it about?']);
    const onRunTemplate = jest.fn();
    await render(<AssistantScreen onDone={() => {}} onRunTemplate={onRunTemplate} />);

    await fireEvent.press(await screen.findByLabelText('Run Meeting, 1 question'));

    // Run here rather than by this screen: the interview holds the microphone
    // and the speaker, and two voices asking questions of one room is not
    // something this screen can sort out from the inside.
    expect(onRunTemplate).toHaveBeenCalledWith(expect.objectContaining({ id: made.id }));
  });

  it('offers nothing where the host has nowhere to run one', async () => {
    template('Meeting', ['What was it about?']);
    await render(<AssistantScreen onDone={() => {}} />);

    await waitFor(() => expect(screen.getByLabelText('Log a meeting')).toBeOnTheScreen());
    expect(screen.queryByLabelText(/^Run Meeting/)).not.toBeOnTheScreen();
  });

  it('puts them away once something is being taken down', async () => {
    template('Meeting', ['What was it about?']);
    await render(<AssistantScreen onDone={() => {}} onRunTemplate={() => {}} />);

    await fireEvent.press(await screen.findByLabelText('Log a task'));

    await waitFor(() =>
      expect(screen.queryByLabelText(/^Run Meeting/)).not.toBeOnTheScreen(),
    );
  });
});
