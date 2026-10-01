import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { InterviewScreen } from '../InterviewScreen';
import { actions, getState, unloadStore } from '../../store';
import type { Template } from '../../types';

/**
 * A template, run as a conversation.
 *
 * Two things are worth pinning here and they are both about failure. The model
 * decides what to ask next and tidies the answers at the end, and neither is
 * allowed to be load-bearing: an interview has to be finishable on a phone with
 * no signal, because that is where ideas happen. So the spine is the fallback
 * for the first and the raw answers are the fallback for the second.
 */

const mockNextQuestion = jest.fn();
const mockComposeEntry = jest.fn();
const mockSay = jest.fn();
const mockCaptureEntryLocation = jest.fn();

jest.mock('../../ai', () => ({
  isApiConfigured: true,
  nextQuestion: (...args: unknown[]) => mockNextQuestion(...args),
  composeEntry: (...args: unknown[]) => mockComposeEntry(...args),
  speakQuestion: jest.fn(),
}));

jest.mock('../../speech', () => ({
  say: (...args: unknown[]) => mockSay(...args),
  hush: jest.fn(),
}));

jest.mock('../../lib/entryLocation', () => {
  const actual = jest.requireActual('../../lib/entryLocation');
  return {
    ...actual,
    captureEntryLocation: (...args: unknown[]) => mockCaptureEntryLocation(...args),
  };
});

/** The microphone is its own tested thing; here it only has to not explode. */
jest.mock('../../components/MicButton', () => ({
  MicButton: () => null,
}));

/**
 * The listener, reduced to the one thing this screen cares about.
 *
 * Whether it hears anything is `Listener`'s own test. What is being tested
 * here is what the run does with what it heard — so the real one is replaced
 * by a button that reports a fixed answer, and the tests press it.
 */
const mockHeard: ((text: string | null) => void)[] = [];
jest.mock('../../components/Listener', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  const react = jest.requireActual('react');
  return {
    Listener: ({ onHeard }: { onHeard: (text: string | null) => void }) => {
      mockHeard.push(onHeard);
      return react.createElement(
        Pressable,
        { accessibilityRole: 'button', accessibilityLabel: 'Listening', onPress: () => {} },
        react.createElement(Text, null, 'Listening'),
      );
    },
  };
});

beforeEach(() => {
  unloadStore();
  mockHeard.length = 0;
  mockNextQuestion.mockReset();
  mockComposeEntry.mockReset().mockResolvedValue(null);
  mockSay.mockReset().mockResolvedValue('spoke');
  mockCaptureEntryLocation.mockReset().mockResolvedValue(null);
});

const IDEA: Template = {
  id: 't1',
  label: 'New idea',
  questions: ['What is the idea about?', 'What should we call it?'],
};

const open = (template: Template = IDEA, onDone = jest.fn()) => {
  render(<InterviewScreen template={template} onDone={onDone} />);
  return { onDone };
};

/** Types an answer and presses Next. */
const reply = async (said: string) => {
  await fireEvent.changeText(screen.getByLabelText('Answer this question'), said);
  await fireEvent.press(screen.getByLabelText('Next'));
};

describe('running a template', () => {
  it('opens with the template’s own first question, and reads it out', async () => {
    open();

    await waitFor(() => expect(screen.getByText('What is the idea about?')).toBeOnTheScreen());
    expect(mockSay).toHaveBeenCalledWith('What is the idea about?', 'alloy');
  });

  it('keeps what was said above the question being asked now', async () => {
    mockNextQuestion.mockResolvedValue({ question: 'What should we call it?', done: false });
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await reply('A journal that asks better questions');

    // The answer stays on screen. The next question is asked in the light of
    // it, and so is answered in the light of it.
    await waitFor(() => expect(screen.getByText('What should we call it?')).toBeOnTheScreen());
    expect(screen.getByText('A journal that asks better questions')).toBeOnTheScreen();
  });

  it('asks the model’s own question when it has one to add', async () => {
    mockNextQuestion.mockResolvedValue({ question: 'Better than what?', done: false });
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await reply('A journal');

    // The whole reason this is not a form with two boxes on it.
    await waitFor(() => expect(screen.getByText('Better than what?')).toBeOnTheScreen());
  });
});

describe('when the model cannot be reached', () => {
  it('carries on down the template’s own questions', async () => {
    // `null` is the proxy being unreachable — deliberately not the same as an
    // interview that finished, or a run would file half an idea and call it
    // complete.
    mockNextQuestion.mockResolvedValue(null);
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await reply('A journal');

    await waitFor(() => expect(screen.getByText('What should we call it?')).toBeOnTheScreen());
  });

  /**
   * The counter says how far down the template the run has got, and it is set
   * a render before the next question is chosen. What has actually been asked
   * is the turns — so they decide, and a question with the person's own answer
   * sitting above it is never asked twice.
   */
  it('never asks again what has already been answered', async () => {
    mockNextQuestion.mockResolvedValue(null);
    render(<InterviewScreen template={IDEA} onDone={jest.fn()} />);
    await waitFor(() => screen.getByText('What is the idea about?'));

    await fireEvent.changeText(screen.getByLabelText('Answer this question'), 'nothing');
    await fireEvent.press(screen.getByLabelText('Next'));

    await waitFor(() => expect(screen.getByText('What should we call it?')).toBeOnTheScreen());
    expect(screen.queryAllByText('What is the idea about?')).toHaveLength(1);
  });

  it('files the answers as they were given when there is nothing to tidy them', async () => {
    mockNextQuestion.mockResolvedValue(null);
    mockComposeEntry.mockResolvedValue(null);
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await reply('A journal');
    await waitFor(() => screen.getByText('What should we call it?'));
    await reply('Horizon');

    // A compose that fails costs the tidying, never the interview: the words
    // were still said, and they are still here.
    await waitFor(() => expect(screen.getByText(/^WHAT YOU SAID, AS ONE /)).toBeOnTheScreen());
    const body = screen.getByPlaceholderText('What it was about');
    expect(body.props.value).toContain('A journal');
    expect(body.props.value).toContain('Horizon');
  });

  it('files the lines added under what was said, as the entry’s checklist', async () => {
    mockNextQuestion.mockResolvedValue(null);
    mockComposeEntry.mockResolvedValue(null);
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));
    await reply('A journal');
    await reply('Horizon');
    await waitFor(() => screen.getByText(/^WHAT YOU SAID, AS ONE /));

    await fireEvent.press(screen.getByLabelText('Add checklist item'));
    await fireEvent.changeText(screen.getByLabelText('Checklist item'), 'Sketch the home screen');
    // Pressed and left blank: nothing to file.
    await fireEvent.press(screen.getByLabelText('Add checklist item'));
    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    await waitFor(() => expect(getState().ideas).toHaveLength(1));
    expect(getState().ideas[0].checklist).toEqual([
      { id: expect.any(String), text: 'Sketch the home screen', checked: false },
    ]);
  });

  it('still shows the question when it cannot be spoken', async () => {
    mockSay.mockResolvedValue('no-voice');
    open();

    // Silence is silence and nothing more — an interview that stopped because
    // the voice failed would be the app losing an idea over a codec.
    await waitFor(() => expect(screen.getByText('What is the idea about?')).toBeOnTheScreen());
  });

  it('says which half is missing rather than going quietly mute', async () => {
    mockSay.mockResolvedValue('no-voice');
    open();

    // A mute question looks exactly like one read out with the volume down,
    // and both look like the feature being broken. Neither is.
    await waitFor(() => expect(screen.getByText(/voice could not be reached/i)).toBeOnTheScreen());
  });

  it('says something different when the build has no server at all', async () => {
    mockSay.mockResolvedValue('no-server');
    open();

    await waitFor(() => expect(screen.getByText(/No voice on this build/)).toBeOnTheScreen());
  });

  it('offers the question again, which is also how the voice is tested', async () => {
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));
    expect(mockSay).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByLabelText('Read this question out'));

    // The commonest thing to want of a spoken interview — the phone was in a
    // pocket, someone talked over it — and the way to find out whether the
    // voice works at all without starting a run to hear it.
    await waitFor(() => expect(mockSay).toHaveBeenCalledTimes(2));
    expect(mockSay).toHaveBeenLastCalledWith('What is the idea about?', 'alloy');
  });
});

describe('ending an interview', () => {
  it('files what was said, under the labels chosen for it', async () => {
    mockNextQuestion.mockResolvedValue({ question: '', done: true });
    mockComposeEntry.mockResolvedValue({ title: 'Horizon', text: 'A journal that asks.' });
    const health = actions.addTag('Health', 'box', '#111')!;
    const { onDone } = open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await reply('A journal that asks');
    await waitFor(() => screen.getByText(/^WHAT YOU SAID, AS ONE /));

    await fireEvent.press(screen.getByLabelText('Category Health'));
    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    const [filed] = getState().ideas;
    expect(filed.text).toContain('Horizon');
    expect(filed.tagIds).toEqual([health.id]);
    expect(onDone).toHaveBeenCalled();
  });

  it('lets you stop early and keep what you have', async () => {
    mockComposeEntry.mockResolvedValue(null);
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await fireEvent.changeText(
      screen.getByLabelText('Answer this question'),
      'Half an idea',
    );
    await fireEvent.press(screen.getByLabelText('Stop here and file what has been said'));

    // Leaving by the back arrow throws an interview away; three questions in,
    // that is worth more than a discard.
    await waitFor(() => expect(screen.getByText(/^WHAT YOU SAID, AS ONE /)).toBeOnTheScreen());
    expect(screen.getByPlaceholderText('What it was about').props.value).toContain('Half an idea');
  });

  it('files nothing from an interview nobody answered', async () => {
    mockNextQuestion.mockResolvedValue({ question: '', done: true });
    const { onDone } = open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await fireEvent.press(screen.getByLabelText('Stop here and file what has been said'));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(getState().ideas).toHaveLength(0);
  });

  it('closes a template that has no questions rather than asking nothing', async () => {
    const { onDone } = open({ ...IDEA, questions: [] });

    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });
});

/**
 * The one thing that has to terminate.
 *
 * A model that keeps rewording the same question is an interview with no end,
 * and the person holding the phone has no way out but to force-quit.
 */
describe('a model that will not stop', () => {
  it('ends rather than asking the same thing twice', async () => {
    mockNextQuestion.mockResolvedValue({ question: 'What is the idea about?', done: false });
    mockComposeEntry.mockResolvedValue(null);
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await reply('A journal');

    // A repeat is how a loop begins, and ending is the safe reading of it.
    await waitFor(() => expect(screen.getByText(/^WHAT YOU SAID, AS ONE /)).toBeOnTheScreen());
  });

  it('stops a few questions past the spine, whatever it keeps offering', async () => {
    let n = 0;
    mockNextQuestion.mockImplementation(async () => {
      n += 1;
      return { question: `And another thing, number ${n}?`, done: false };
    });
    mockComposeEntry.mockResolvedValue(null);
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    // Answer everything it puts up, and count how many times it puts one up.
    let answered = 0;
    for (let i = 0; i < 20; i++) {
      const box = screen.queryByLabelText('Answer this question');
      if (!box) break;
      await fireEvent.changeText(box, `answer ${i}`);
      await fireEvent.press(screen.getByLabelText('Next'));
      answered += 1;
      await waitFor(() => expect(screen.queryByText('Thinking of the next one…')).toBeNull());
    }

    // It ends, and it ends soon: two spine questions plus the three follow-ups
    // `EXTRA_QUESTIONS` allows, and then the rest of the spine. Left to itself
    // this model would have asked twenty.
    await waitFor(() => expect(screen.getByText(/^WHAT YOU SAID, AS ONE /)).toBeOnTheScreen());
    expect(answered).toBeLessThanOrEqual(IDEA.questions.length + 4);
  });
});

/**
 * A run with nothing to press.
 *
 * Reached by holding the microphone down on the dial, which is what somebody
 * does when their hands are busy — so the run has to carry itself: read the
 * question out, listen, and go on to the next one without being told to. The
 * two things worth pinning are that it never puts a keyboard in front of the
 * reader, and that a question nobody answered does not stop it.
 */
describe('a hands-free run', () => {
  const openFree = (template: Template = IDEA, onDone = jest.fn()) => {
    render(<InterviewScreen template={template} handsFree onDone={onDone} />);
    return { onDone };
  };

  /** Answers the turn currently being listened for. */
  const say = async (spoken: string | null) => {
    const turn = mockHeard[mockHeard.length - 1];
    await act(async () => turn(spoken));
  };

  it('offers the keyboard anyway, because hands do not stay busy', async () => {
    openFree();
    await waitFor(() => screen.getByText('What is the idea about?'));

    // It used to withhold it: the run was begun by holding a button, so the
    // hands were busy at that moment. That is not a promise they stay busy —
    // and a page listening at you with nowhere to type cannot be answered in a
    // quiet room, on a bad line, or when the voice cannot be reached at all.
    expect(screen.getByLabelText('Answer this question')).toBeOnTheScreen();
    expect(screen.getByLabelText('Next')).toBeOnTheScreen();
    expect(screen.getByText('Listening')).toBeOnTheScreen();
  });

  it('stands the listener down the moment somebody starts typing', async () => {
    openFree();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await fireEvent.changeText(screen.getByLabelText('Answer this question'), 'a shared deck');

    // A listener that submitted on silence while somebody was still typing
    // would file half a sentence as the whole answer.
    expect(screen.queryByText('Listening')).not.toBeOnTheScreen();
  });

  /**
   * The five seconds of quiet that end a turn are easy to spend reading the
   * question and reaching for the keyboard. The run used to take that silence
   * as the answer and move on underneath what was being typed, which threw the
   * draft away and left the question answered blank.
   */
  it('holds the question while somebody is typing, however quiet the room goes', async () => {
    mockNextQuestion.mockResolvedValue({ question: 'What should we call it?', done: false });
    openFree();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await fireEvent.changeText(screen.getByLabelText('Answer this question'), 'a shared deck');
    await say(null);

    expect(screen.getByText('What is the idea about?')).toBeOnTheScreen();
    expect(screen.queryByText('What should we call it?')).not.toBeOnTheScreen();
    expect(screen.getByDisplayValue('a shared deck')).toBeOnTheScreen();
  });

  /** What the room did say belongs in the answer being written, not lost. */
  it('folds what was heard into the half-typed answer rather than moving on', async () => {
    openFree();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await fireEvent.changeText(screen.getByLabelText('Answer this question'), 'a shared deck');
    await say('for the whole team');

    // Joined the way every other half-spoken draft in the app is — see `joinDraft`.
    expect(screen.getByDisplayValue('a shared deck. for the whole team')).toBeOnTheScreen();
    expect(screen.getByText('What is the idea about?')).toBeOnTheScreen();
  });

  it('listens only once the question has finished being read', async () => {
    // `say` resolves on the end of the clip, so a listener that mounted before
    // it would record the phone asking the question.
    let readOut: (how: string) => void = () => {};
    mockSay.mockReturnValue(new Promise((resolve) => (readOut = resolve)));
    openFree();
    await waitFor(() => screen.getByText('What is the idea about?'));

    expect(screen.queryByText('Listening')).not.toBeOnTheScreen();

    await act(async () => readOut('spoke'));

    expect(screen.getByText('Listening')).toBeOnTheScreen();
  });

  it('goes on to the next question on its own once an answer is given', async () => {
    mockNextQuestion.mockResolvedValue({ question: 'What should we call it?', done: false });
    openFree();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await say('A journal that asks better questions');

    await waitFor(() => expect(screen.getByText('What should we call it?')).toBeOnTheScreen());
    expect(screen.getByText('A journal that asks better questions')).toBeOnTheScreen();
  });

  /**
   * Every failure upstream — no proxy, no signal, a clip that would not
   * transcribe — arrives as the same silent turn. Moving on through them asked
   * the whole template in a few seconds and stacked five unanswered questions
   * up the screen, which is the opposite of a conversation.
   */
  it('keeps the question standing when the room said nothing', async () => {
    mockNextQuestion.mockResolvedValue(null);
    openFree();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await say(null);

    expect(screen.getByText('What is the idea about?')).toBeOnTheScreen();
    expect(screen.queryByText('What should we call it?')).not.toBeOnTheScreen();
    // And it is not listening at an empty room either — the microphone is the
    // way back in, and so is the keyboard.
    expect(screen.queryByText('Listening')).not.toBeOnTheScreen();
    expect(screen.getByLabelText('Answer this question')).toBeOnTheScreen();
  });

  it('files only what was actually answered', async () => {
    mockNextQuestion.mockResolvedValue(null);
    openFree();
    await waitFor(() => screen.getByText('What is the idea about?'));

    // One answered, one left unanswered and then stopped by hand: what is
    // filed is the question that got an answer, never the one that did not.
    await say('A journal that asks better questions');
    await waitFor(() => screen.getByText('What should we call it?'));
    await say(null);
    await fireEvent.press(screen.getByLabelText('Stop here and file what has been said'));

    await waitFor(() =>
      expect(screen.getByDisplayValue(/A journal that asks better questions/)).toBeOnTheScreen(),
    );
    expect(screen.queryByDisplayValue(/What should we call it\?/)).not.toBeOnTheScreen();
  });

  it('still lets you stop early and keep what was said', async () => {
    mockNextQuestion.mockResolvedValue({ question: 'What should we call it?', done: false });
    openFree();
    await waitFor(() => screen.getByText('What is the idea about?'));
    await say('A journal that asks better questions');
    await waitFor(() => screen.getByText('What should we call it?'));

    await fireEvent.press(screen.getByLabelText('Stop here and file what has been said'));

    await waitFor(() =>
      expect(screen.getByDisplayValue(/A journal that asks better questions/)).toBeOnTheScreen(),
    );
  });
});

/**
 * The line you did not say out loud.
 *
 * The entry above it is the model's write-up of the conversation, and typing
 * into that box rewrites the record of what was said. A note is something
 * added afterwards, and the point of keeping it in its own field is that a
 * reader coming back in a month can still tell which half was spoken.
 */
describe('a note added at the end', () => {
  const NOTE = 'A note to add — left out of the entry if empty';

  /** Runs the interview to the point where it is asking to be filed. */
  const toFiling = async (said = 'A journal that asks') => {
    mockNextQuestion.mockResolvedValue({ question: '', done: true });
    const opened = open();
    await waitFor(() => screen.getByText('What is the idea about?'));
    await reply(said);
    await waitFor(() => screen.getByText(/^WHAT YOU SAID, AS ONE /));
    return opened;
  };

  beforeEach(() => {
    mockComposeEntry.mockResolvedValue({ title: 'Horizon', text: 'A journal that asks.' });
  });

  it('offers the box beside the entry, not inside it', async () => {
    await toFiling();

    expect(screen.getByText('ANYTHING YOU DIDN’T SAY')).toBeOnTheScreen();
    expect(screen.getByPlaceholderText(NOTE)).toBeOnTheScreen();
  });

  it('files the note as its own field, leaving the entry as it was said', async () => {
    await toFiling();

    await fireEvent.changeText(screen.getByPlaceholderText(NOTE), 'Ask Priya about the deck');
    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    const [filed] = getState().ideas;
    // Apart, and stays apart: the entry is the record of what was said, and a
    // line typed afterwards is an annotation on that record. Run together, a
    // month later there is no telling which half was spoken.
    expect(filed.aside).toBe('Ask Priya about the deck');
    expect(filed.text).not.toContain('Ask Priya');
    expect(filed.text).toContain('A journal that asks');
  });

  it('leaves the field off entirely when the box was left alone', async () => {
    await toFiling();

    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    const [filed] = getState().ideas;
    // Absent rather than empty, so an unannotated record looks exactly like
    // every record filed before the field existed.
    expect(filed.aside).toBeUndefined();
    expect(filed.text).toContain('Horizon');
  });

  it('treats a box holding only spaces as one left alone', async () => {
    await toFiling();

    await fireEvent.changeText(screen.getByPlaceholderText(NOTE), '   ');
    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    expect(getState().ideas[0].aside).toBeUndefined();
  });

  it('files as the kind its filing names, with no record type to set', async () => {
    // A template has no kind of its own: "Work · #meetings" is a meeting.
    const work = actions.addTag('Work', 'box', '#111', undefined, 'category')!;
    const meetings = actions.addTag('Meetings', 'tag', '#222', work.id, 'tag')!;
    mockNextQuestion.mockResolvedValue({ question: '', done: true });
    render(<InterviewScreen template={IDEA} tagIds={[work.id, meetings.id]} onDone={jest.fn()} />);
    await waitFor(() => screen.getByText('What is the idea about?'));
    await reply('The launch review');
    await waitFor(() => screen.getByText('WHAT YOU SAID, AS ONE MEETING'));

    await fireEvent.press(screen.getByLabelText('Save as Meeting'));

    await waitFor(() => expect(getState().meetings).toHaveLength(1));
    expect(getState().meetings[0].tagIds).toEqual(expect.arrayContaining([work.id, meetings.id]));
  });

  it('keeps the note whichever kind the run files as', async () => {
    // A run files as whatever opened it said, or as its filing reads, and a
    // note that survives on an Idea and vanishes on a Task would be a field
    // that works or not depending on which door the run came in by.
    mockNextQuestion.mockResolvedValue({ question: '', done: true });
    render(<InterviewScreen template={IDEA} kind="task" onDone={jest.fn()} />);
    await waitFor(() => screen.getByText('What is the idea about?'));
    await reply('A journal that asks');
    await waitFor(() => screen.getByText(/^WHAT YOU SAID, AS ONE /));

    await fireEvent.changeText(screen.getByPlaceholderText(NOTE), 'Ask Priya');
    await fireEvent.press(screen.getByLabelText('Save as Task'));

    expect(getState().tasks[0].aside).toBe('Ask Priya');
  });

  it('keeps the note off an entry that had nothing to file', async () => {
    // Nothing in the entry is nothing to file, whatever is in the note: a
    // record that is only an afterthought is not the interview being saved.
    // The entry has to be emptied by hand to get here — it is built from the
    // questions now, so a model that returned nothing no longer empties it.
    await toFiling();

    await fireEvent.changeText(screen.getByPlaceholderText('What it was about'), '');
    await fireEvent.changeText(screen.getByPlaceholderText(NOTE), 'Ask Priya');
    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    expect(getState().ideas).toHaveLength(0);
  });
});

/**
 * The entry keeps the questions that produced it.
 *
 * A template is its questions. Filed as the model's paragraph, three answers
 * run together and it stops being possible to tell which question each one was
 * answering — somebody who wrote "What inspired it?" wants the answer to that
 * six months later, not to reverse-engineer it out of a summary.
 */
describe('what a run files', () => {
  const toFiling = async () => {
    mockNextQuestion.mockResolvedValue({ question: 'What should we call it?', done: false });
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));
    await reply('A journal that asks better questions');
    await waitFor(() => screen.getByText('What should we call it?'));
    mockNextQuestion.mockResolvedValue({ question: '', done: true });
    await reply('Horizon');
    await waitFor(() => screen.getByText(/^WHAT YOU SAID, AS ONE /));
  };

  it('names every question above the answer it got', async () => {
    mockComposeEntry.mockResolvedValue({ title: 'Horizon', text: 'A tidy paragraph.' });
    await toFiling();

    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    const { text } = getState().ideas[0];
    expect(text).toContain('What is the idea about?');
    expect(text).toContain('A journal that asks better questions');
    expect(text).toContain('What should we call it?');
    expect(text).toContain('Horizon');
    // Each question above its own answer, in the order they were asked.
    expect(text.indexOf('What is the idea about?')).toBeLessThan(
      text.indexOf('A journal that asks better questions'),
    );
    expect(text.indexOf('A journal that asks better questions')).toBeLessThan(
      text.indexOf('What should we call it?'),
    );
  });

  it('does not file the model’s paragraph in place of them', async () => {
    mockComposeEntry.mockResolvedValue({ title: 'Horizon', text: 'A tidy paragraph.' });
    await toFiling();

    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    expect(getState().ideas[0].text).not.toContain('A tidy paragraph.');
  });

  it('still takes the name the model gave it', async () => {
    // The compose call earns its keep on the title: nothing else here names
    // the entry, and a list of questions makes a poor heading for itself.
    mockComposeEntry.mockResolvedValue({ title: 'Horizon', text: 'A tidy paragraph.' });
    await toFiling();

    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    expect(getState().ideas[0].text.startsWith('Horizon')).toBe(true);
  });

  it('files the questions even when there is no model to tidy them', async () => {
    mockComposeEntry.mockResolvedValue(null);
    await toFiling();

    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    expect(getState().ideas[0].text).toContain('What should we call it?');
  });

  it('leaves out a question nobody answered', async () => {
    // A heading over an empty space is worse than no heading: it reads as an
    // answer that went missing rather than one that was never given.
    mockComposeEntry.mockResolvedValue({ title: 'Horizon', text: '' });
    mockNextQuestion.mockResolvedValue({ question: 'What should we call it?', done: false });
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));
    await reply('A journal that asks better questions');
    await waitFor(() => screen.getByText('What should we call it?'));

    // Stopped on the second question without answering it.
    await fireEvent.press(screen.getByLabelText('Stop here and file what has been said'));
    await waitFor(() => screen.getByText(/^WHAT YOU SAID, AS ONE /));
    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    const { text } = getState().ideas[0];
    expect(text).toContain('What is the idea about?');
    expect(text).not.toContain('What should we call it?');
  });
});


/**
 * An interview is a conversation read off a script.
 *
 * It was drawn as something else entirely: a single bordered card with the
 * question inside it and the answers stacked above in grey, under a header
 * that said nothing about how far through you were. The assistant — the same
 * act, improvised rather than scripted — was a column of lines under a big
 * microphone. Learning one taught you nothing about the other. One vocabulary
 * now, held in `Talk` so the two cannot drift apart again.
 */
describe('the shape of a run', () => {
  it('reads back as a conversation, question and answer alike', async () => {
    open();
    await waitFor(() => expect(screen.getByText('What is the idea about?')).toBeOnTheScreen());

    await reply('a shared deck template');

    // The answer stays on the page as a line of its own, rather than as grey
    // context above a card.
    expect(await screen.findByText('a shared deck template')).toBeOnTheScreen();
    expect(screen.getByText('What is the idea about?')).toBeOnTheScreen();
  });

  it('says how far through it is, which a voice cannot', async () => {
    open();
    await waitFor(() => expect(screen.getByText('What is the idea about?')).toBeOnTheScreen());

    expect(screen.getByText('1 of 2')).toBeOnTheScreen();
    await reply('a shared deck template');
    expect(await screen.findByText('2 of 2')).toBeOnTheScreen();
  });

  it('puts both ways of answering on one row, and gives the page to the talk', async () => {
    open();
    await waitFor(() => expect(screen.getByText('What is the idea about?')).toBeOnTheScreen());

    // The same arrangement the assistant has — see `TalkField`. The
    // microphone was a 64-point circle above the field with "Tap to talk"
    // under it, which on a phone pushed the questions and answers so far off
    // the top of the page. Both verbs are still here; what went is the
    // furniture around them.
    expect(screen.getByLabelText('Answer out loud')).toBeOnTheScreen();
    expect(screen.getByLabelText('Answer this question')).toBeOnTheScreen();
    expect(screen.queryByText('Tap to talk')).not.toBeOnTheScreen();

    // And the conversation, which is what the space was taken back for.
    expect(screen.getByText('What is the idea about?')).toBeOnTheScreen();
  });

  it('keeps only the microphone beside the field, and ends the tools below on the tick', async () => {
    open();
    await waitFor(() => expect(screen.getByText('What is the idea about?')).toBeOnTheScreen());

    // The owner's call: the tick moved down to where the filing card's Save
    // sits, at the end of the deadline, task and place — one tick, not two.
    const rowOf = (label: string) => {
      let at = screen.getByLabelText(label).parent;
      while (at && typeof at.type !== 'string') at = at.parent;
      return at!;
    };
    const fieldRow = rowOf('Answer this question');
    const toolsRow = rowOf('Next');

    expect(within(fieldRow).getByLabelText('Answer out loud')).toBeOnTheScreen();
    expect(within(fieldRow).queryByLabelText('Next')).not.toBeOnTheScreen();
    expect(within(toolsRow).getByLabelText('File this as a task')).toBeOnTheScreen();
    expect(screen.getAllByLabelText('Next')).toHaveLength(1);
  });

  it('still answers from the keyboard with the tick moved off the field', async () => {
    open();
    await waitFor(() => expect(screen.getByText('What is the idea about?')).toBeOnTheScreen());

    await fireEvent.changeText(screen.getByLabelText('Answer this question'), 'a shared deck template');
    await fireEvent(screen.getByLabelText('Answer this question'), 'submitEditing');

    expect(await screen.findByText('a shared deck template')).toBeOnTheScreen();
  });

  it('keeps the way to hear a question again, on the question', async () => {
    open();
    await waitFor(() => expect(screen.getByText('What is the idea about?')).toBeOnTheScreen());
    mockSay.mockClear();

    // The commonest thing to want of a spoken run — the phone was in a pocket,
    // somebody talked over it — and the way to find out if the voice works.
    await fireEvent.press(screen.getByLabelText('Read this question out'));

    expect(mockSay).toHaveBeenCalledWith('What is the idea about?', 'alloy');
  });
});


/**
 * Where it files, and when it is owed.
 *
 * A run of a template files a task or an idea like any other, and those carry
 * a deadline everywhere else in the app — the composer, the edit sheet, both
 * of the assistant's loops. This was the one way in that could not, so a task
 * spoken into a template landed undated and had to be found and dated again.
 */
describe('filing what a run produced', () => {
  const finish = async () => {
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));
    await reply('a shared deck template');
    await reply('so nobody rebuilds it');
    await waitFor(() => expect(screen.getByText(/^WHAT YOU SAID, AS ONE /)).toBeOnTheScreen());
  };

  it('asks both, beside each other', async () => {
    await finish();

    // The same question twice over: where does this go, and when is it owed.
    // Filing heads the page — see RULES.md §10 — and the deadline sits with
    // the other actions beside Save.
    expect(screen.getByText(/^WHAT YOU SAID, AS ONE /)).toBeOnTheScreen();
    expect(screen.getByTestId('filing-lane')).toBeOnTheScreen();
    expect(screen.getByLabelText('Set when this is owed')).toBeOnTheScreen();
  });

  it('files the deadline it was given, and dates the entry by it', async () => {
    await finish();

    await fireEvent.press(screen.getByLabelText('Set when this is owed'));
    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));
    await fireEvent.press(screen.getByLabelText('Set the deadline'));
    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    await waitFor(() => expect(getState().ideas).toHaveLength(1));
    expect(getState().ideas[0].due).toBeDefined();
    expect(getState().ideas[0].timed).toBe(false);
  });

  it('files without one when none was given', async () => {
    await finish();
    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    // Nothing was chosen, so nothing was invented.
    await waitFor(() => expect(getState().ideas).toHaveLength(1));
    expect(getState().ideas[0]).not.toHaveProperty('due');
  });

  /**
   * Tagging from inside the words — the owner's call. `#` in the entry offers
   * the journal's labels, a person among them; the one picked is written into
   * the words and put on the filing. Without it, tagging somebody meant
   * leaving the sentence that names them for the row above.
   */
  const typeInEntry = async (words: string) => {
    const entry = screen.getByDisplayValue(/a shared deck template/);
    await fireEvent(entry, 'focus');
    await fireEvent.changeText(entry, words);
  };

  it('offers the labels a # starts, and files under the one picked', async () => {
    const work = actions.addTag('Work', 'box', '#111', undefined, 'category')!;
    const priya = actions.addTag('Priya', 'tag', '#222', work.id, 'tag')!;
    await finish();

    await typeInEntry('a shared deck template, with #pri');
    await fireEvent.press(screen.getByLabelText('Tag it with Priya'));

    expect(screen.getByDisplayValue('a shared deck template, with #priya ')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Save as Idea'));
    await waitFor(() => expect(getState().ideas).toHaveLength(1));
    expect(getState().ideas[0].tagIds).toContain(priya.id);
  });

  it('opens the labels from the # inside the field, for a keyboard that hides it', async () => {
    const priya = actions.addTag('Priya', 'tag', '#222', undefined, 'tag')!;
    await finish();

    const entry = screen.getByDisplayValue(/a shared deck template/);
    await fireEvent(entry, 'selectionChange', {
      nativeEvent: { selection: { start: entry.props.value.length, end: entry.props.value.length } },
    });
    await fireEvent.press(screen.getByLabelText('Tag someone or something in What it was about'));
    await fireEvent.press(screen.getByLabelText('Tag it with Priya'));

    // Put in after the last word with a space before it, and the next word
    // typed after one more.
    expect(screen.getByDisplayValue(/a shared deck template/).props.value).toMatch(/rebuilds it #priya $/);
    await fireEvent.press(screen.getByLabelText('Save as Idea'));
    await waitFor(() => expect(getState().ideas).toHaveLength(1));
    expect(getState().ideas[0].tagIds).toContain(priya.id);
  });

  it('makes a label of somebody the journal has no tag for yet', async () => {
    await finish();

    await typeInEntry('a shared deck template, with #Juan');
    await fireEvent.press(screen.getByLabelText('Make a tag of Juan, and tag it'));

    const juan = getState().tags.find((tag) => tag.label === 'Juan');
    expect(juan).toBeDefined();
    await fireEvent.press(screen.getByLabelText('Save as Idea'));
    await waitFor(() => expect(getState().ideas).toHaveLength(1));
    expect(getState().ideas[0].tagIds).toContain(juan!.id);
  });

  it('closes the offer once the word after the hash has ended', async () => {
    actions.addTag('Priya', 'tag', '#222', undefined, 'tag');
    await finish();

    await typeInEntry('a shared deck template, with #pri and more');

    expect(screen.queryByLabelText('Tag it with Priya')).not.toBeOnTheScreen();
  });
});

/**
 * The four decisions, taken while the words are still being said.
 *
 * They were only ever asked at the end, on the card the run files from — and
 * "this is really a task, and it is due Friday" is a thought that arrives in
 * the middle of answering, not after the write-up. Held until then it was
 * usually lost, and the entry had to be found and dated again the next day.
 */
describe('what it is going to be, decided mid-run', () => {
  it('keeps filing and location in the default view from the first question', async () => {
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    expect(screen.getByLabelText('Set when this is owed')).toBeOnTheScreen();
    expect(screen.getByLabelText('File this as a task')).toBeOnTheScreen();
    expect(screen.getByLabelText('Add a location')).toBeOnTheScreen();
    expect(screen.getByTestId('filing-lane')).toBeOnTheScreen();
    expect(screen.getByText('Categories')).toBeOnTheScreen();
    // On the title's line, inside the header that pulls the sheet closed,
    // rather than in a band of its own above it — the owner's call.
    const header = within(screen.getByHintText('Pull this header down to go back.'));
    expect(header.getByTestId('filing-lane')).toBeOnTheScreen();
    expect(header.getByText('New idea')).toBeOnTheScreen();

    // The line reads title, then filing; the deadline/task/place row starts
    // the section immediately below the reply field and its microphone.
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn.indexOf('"New idea"')).toBeLessThan(drawn.indexOf('filing-lane'));
    expect(drawn.indexOf('Answer this question')).toBeLessThan(drawn.indexOf('Set when this is owed'));
  });

  it('files as a task when the run turned out to be one', async () => {
    mockComposeEntry.mockResolvedValue({ title: 'Rebuild the deck', text: 'By Friday.' });
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await fireEvent.press(screen.getByLabelText('File this as a task'));
    await reply('a shared deck template');
    await reply('so nobody rebuilds it');

    // The card at the end agrees: a template written as an idea, filed as the
    // thing it turned into.
    await waitFor(() => expect(screen.getByLabelText('Save as Task')).toBeOnTheScreen());
    await fireEvent.press(screen.getByLabelText('Save as Task'));

    await waitFor(() => expect(getState().tasks).toHaveLength(1));
    expect(getState().ideas).toHaveLength(0);
  });

  it('carries a deadline set mid-answer all the way to the record', async () => {
    mockComposeEntry.mockResolvedValue(null);
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await fireEvent.press(screen.getByLabelText('Set when this is owed'));
    await fireEvent.press(await screen.findByLabelText('Due Tomorrow'));
    await fireEvent.press(screen.getByLabelText('Set the deadline'));

    // Said back on the chip, so the rest of the run knows it was heard.
    expect(screen.getByLabelText(/^Due .* — change it$/)).toBeOnTheScreen();

    await reply('a shared deck template');
    await reply('so nobody rebuilds it');
    await waitFor(() => screen.getByText(/^WHAT YOU SAID, AS ONE /));
    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    await waitFor(() => expect(getState().ideas).toHaveLength(1));
    expect(getState().ideas[0].due).toBeDefined();
  });

  it('files under a category chosen three questions before the end', async () => {
    mockComposeEntry.mockResolvedValue(null);
    const health = actions.addTag('Health', 'box', '#111')!;
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await fireEvent.press(await screen.findByLabelText('Category Health'));

    await reply('a shared deck template');
    await reply('so nobody rebuilds it');
    await waitFor(() => screen.getByText(/^WHAT YOU SAID, AS ONE /));
    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    await waitFor(() => expect(getState().ideas).toHaveLength(1));
    expect(getState().ideas[0].tagIds).toEqual([health.id]);
  });

  it('keeps selected tags visible and saves the location chosen while talking', async () => {
    mockNextQuestion.mockResolvedValue(null);
    const work = actions.addTag('Work', 'box', '#111')!;
    const plan = actions.addTag('Plan', 'tag', '#2563eb', work.id)!;
    const focus = actions.addTag('Focus', 'tag', '#2563eb', work.id)!;
    const office = actions.addPlace('Office', '1 MG Road', 12.9716, 77.5946, 150);
    mockCaptureEntryLocation.mockResolvedValue({
      latitude: 12.9716,
      longitude: 77.5946,
      address: '1 MG Road',
    });

    open({ ...IDEA, tagIds: [work.id, plan.id] });
    await waitFor(() => screen.getByText('What is the idea about?'));

    // The heading's tags arrive beside it once it is picked, every one of them
    // on offer — filing is not reduced to a count.
    expect(screen.queryByLabelText('Tag Plan')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Category Work'));
    expect(screen.getByLabelText('Tag Plan')).toBeOnTheScreen();
    expect(screen.getByLabelText('Tag Focus')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Add a location'));
    await fireEvent.press(screen.getByLabelText('Use your current location'));
    await waitFor(() =>
      expect(screen.getByLabelText('Location Office — change it')).toBeOnTheScreen(),
    );

    await reply('a shared deck template');
    await waitFor(() => screen.getByText('What should we call it?'));
    await reply('so nobody rebuilds it');
    await waitFor(() => screen.getByLabelText('Save as Idea'));
    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    await waitFor(() => expect(getState().ideas).toHaveLength(1));
    expect(getState().ideas[0].placeId).toBe(office.id);
  });

  it('does not offer a deadline to a kind that cannot owe one', async () => {
    render(<InterviewScreen template={IDEA} kind="meal" onDone={jest.fn()} />);
    await waitFor(() => screen.getByText('What is the idea about?'));

    // A meal is a thing that happened. A button that collected an hour and
    // then dropped it on the way out would be worse than no button.
    expect(screen.queryByLabelText('Set when this is owed')).toBeNull();

    await fireEvent.press(screen.getByLabelText('File this as a task'));

    // And it appears the moment there is something that can owe an hour,
    // which is also the plainest way to show what that button did.
    expect(screen.getByLabelText('Set when this is owed')).toBeOnTheScreen();
  });
});

/**
 * A page that grows with the conversation on it.
 *
 * One question used to hang off the header with four hundred empty pixels
 * between it and the thing you answer it with, which made a run that had
 * barely started look like a page that had failed to load.
 */
describe('how the page fills', () => {
  /** What the transcript's content container actually resolves to. */
  const shape = () =>
    StyleSheet.flatten(screen.getByTestId('interview-said').props.contentContainerStyle) ?? {};

  it('stands the conversation on the microphone and rises from it', async () => {
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));

    expect(shape().justifyContent).toBe('flex-end');
  });

  it('lets the filing card start at the top, because a form is not a conversation', async () => {
    mockComposeEntry.mockResolvedValue(null);
    open();
    await waitFor(() => screen.getByText('What is the idea about?'));
    await reply('a shared deck template');
    await reply('so nobody rebuilds it');
    await waitFor(() => screen.getByText(/^WHAT YOU SAID, AS ONE /));

    // A form that begins halfway down the page and climbs as it is filled in
    // is a form you cannot read.
    expect(shape().justifyContent).toBeUndefined();
  });
});
