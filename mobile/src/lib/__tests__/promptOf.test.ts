import { pendingPrompts, pointPromptId, promptOf, promptsFor } from '../prompts';
import { actions, getState, unloadStore } from '../../store';

/**
 * One question, put the same way whichever path asks it.
 *
 * The clock, a block, a trigger and a day being filled in each built the
 * prompt for themselves — four copies of which fields it carries — and the
 * copies agreed on leaving out the question's own follow-ups, so a question
 * written to ask "What did you do?" after a Yes never once asked it. The
 * Questions screen's preview reads the same builder: were a path to stop going
 * through it, the preview would show one question and the check-in ask
 * another.
 */
beforeEach(() => {
  unloadStore();
});

const MONDAY = '2026-09-07';

describe('a question as the check-in puts it', () => {
  it('is the same on the clock, on the day and in the preview, bar what raised it', () => {
    const ask = actions.addAsk('Did you train?', '07:00', 'idea', undefined, {
      responseFormats: ['yesno', 'rating'],
    });
    const state = getState();
    const previewed = promptOf(state, state.asks.find((a) => a.id === ask.id)!, MONDAY);

    const clock = pendingPrompts(state, new Date(`${MONDAY}T23:59:00`)).find(
      (p) => p.id === previewed.id,
    )!;
    const { hint, ...asked } = clock;

    expect(hint).toBe('You asked to be asked at 07:00.');
    expect(asked).toEqual(previewed);
    expect(promptsFor(state, MONDAY).find((p) => p.id === previewed.id)).toEqual(previewed);
  });

  it('carries the follow-ups the question was written with', () => {
    const ask = actions.addAsk('Did you train?', '07:00', 'idea', undefined, {
      responseFormat: 'yesno',
      followUpYes: 'What did you do?',
      followUpNo: 'What got in the way?',
    });

    const asked = promptOf(getState(), getState().asks.find((a) => a.id === ask.id)!);

    expect(asked.followUpYes).toBe('What did you do?');
    expect(asked.followUpNo).toBe('What got in the way?');
  });

  it('says the day and minute it was asked for, which a late answer files at', () => {
    const ask = actions.addAsk('What did you have for breakfast?', '08:45', 'meal');

    expect(promptOf(getState(), getState().asks.find((a) => a.id === ask.id)!, MONDAY).due).toEqual({
      date: MONDAY,
      time: '08:45',
    });
  });
});

describe('the prompt a point on the rail asks', () => {
  it('is the question, whichever of its blocks the point was drawn for', () => {
    // A question riding two blocks draws a point per block; either one asks
    // the same question, and the check-in looks it up by the question's id.
    expect(pointPromptId('ask:abc@lunch')).toBe('ask:abc');
    expect(pointPromptId('ask:abc')).toBe('ask:abc');
  });
});
