import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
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

beforeEach(() => {
  unloadStore();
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
