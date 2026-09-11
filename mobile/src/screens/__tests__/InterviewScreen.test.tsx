import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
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
});

const IDEA: Template = {
  id: 't1',
  label: 'New idea',
  type: 'idea',
  voice: 'alloy',
  questions: ['What is the idea about?', 'What should we call it?'],
};

const open = (template: Template = IDEA, onDone = jest.fn()) => {
  render(<InterviewScreen template={template} onDone={onDone} />);
  return { onDone };
};

/** Types an answer and presses Next. */
const reply = async (said: string) => {
  await fireEvent.changeText(screen.getByPlaceholderText('Say it or type it'), said);
  await fireEvent.press(screen.getByLabelText('Answer, and hear the next question'));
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
    await waitFor(() => expect(screen.getByText('FILE IT UNDER')).toBeOnTheScreen());
    const body = screen.getByPlaceholderText('What it was about');
    expect(body.props.value).toContain('A journal');
    expect(body.props.value).toContain('Horizon');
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
    await waitFor(() => expect(screen.getByText(/no voice endpoint yet/)).toBeOnTheScreen());
  });

  it('says something different when the build has no server at all', async () => {
    mockSay.mockResolvedValue('no-server');
    open();

    await waitFor(() => expect(screen.getByText(/No server set for this build/)).toBeOnTheScreen());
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
    await waitFor(() => screen.getByText('FILE IT UNDER'));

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
      screen.getByPlaceholderText('Say it or type it'),
      'Half an idea',
    );
    await fireEvent.press(screen.getByLabelText('Stop here and file what has been said'));

    // Leaving by the back arrow throws an interview away; three questions in,
    // that is worth more than a discard.
    await waitFor(() => expect(screen.getByText('FILE IT UNDER')).toBeOnTheScreen());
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
    await waitFor(() => expect(screen.getByText('FILE IT UNDER')).toBeOnTheScreen());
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
      const box = screen.queryByPlaceholderText('Say it or type it');
      if (!box) break;
      await fireEvent.changeText(box, `answer ${i}`);
      await fireEvent.press(screen.getByLabelText('Answer, and hear the next question'));
      answered += 1;
      await waitFor(() => expect(screen.queryByText('Thinking of the next one…')).toBeNull());
    }

    // It ends, and it ends soon: two spine questions plus the three follow-ups
    // `EXTRA_QUESTIONS` allows, and then the rest of the spine. Left to itself
    // this model would have asked twenty.
    await waitFor(() => expect(screen.getByText('FILE IT UNDER')).toBeOnTheScreen());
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

  it('never offers a keyboard, because there is no free hand to use one', async () => {
    openFree();
    await waitFor(() => screen.getByText('What is the idea about?'));

    expect(screen.queryByPlaceholderText('Say it or type it')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Answer, and hear the next question')).not.toBeOnTheScreen();
    expect(screen.getByText('Listening')).toBeOnTheScreen();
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

  it('leaves a question nobody answered blank and asks the next one', async () => {
    mockNextQuestion.mockResolvedValue(null);
    openFree();
    await waitFor(() => screen.getByText('What is the idea about?'));

    // Five seconds of nothing. The run must not stall waiting to be told again.
    await say(null);

    await waitFor(() => expect(screen.getByText('What should we call it?')).toBeOnTheScreen());
  });

  it('files only what was actually answered', async () => {
    mockNextQuestion.mockResolvedValue(null);
    openFree();
    await waitFor(() => screen.getByText('What is the idea about?'));

    await say(null);
    await waitFor(() => screen.getByText('What should we call it?'));
    await say('Horizon');

    // The blank turn is what let the model see the question went unanswered;
    // it has no business in the entry that gets filed.
    await waitFor(() => expect(screen.getByDisplayValue(/Horizon/)).toBeOnTheScreen());
    expect(screen.queryByDisplayValue(/What is the idea about\?/)).not.toBeOnTheScreen();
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
    await waitFor(() => screen.getByText('FILE IT UNDER'));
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

  it('keeps the note whichever kind the template files as', async () => {
    // A template files as whatever it was set to, and a note that survives on
    // an Idea and vanishes on a Task would be a field that works or not
    // depending on a setting made weeks earlier.
    const TASKS: Template = { ...IDEA, type: 'task' };
    mockNextQuestion.mockResolvedValue({ question: '', done: true });
    render(<InterviewScreen template={TASKS} onDone={jest.fn()} />);
    await waitFor(() => screen.getByText('What is the idea about?'));
    await reply('A journal that asks');
    await waitFor(() => screen.getByText('FILE IT UNDER'));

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
    await waitFor(() => screen.getByText('FILE IT UNDER'));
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
    await waitFor(() => screen.getByText('FILE IT UNDER'));
    await fireEvent.press(screen.getByLabelText('Save as Idea'));

    const { text } = getState().ideas[0];
    expect(text).toContain('What is the idea about?');
    expect(text).not.toContain('What should we call it?');
  });
});
