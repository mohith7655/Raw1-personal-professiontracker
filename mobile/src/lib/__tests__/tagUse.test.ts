import { questionCounts, usageLabel } from '../tagUse';
import { actions, getState, unloadStore } from '../../store';

/**
 * How many questions a tag is on.
 *
 * The number the chips and the manager both show. It has to read both halves
 * of the catalogue — the user's own questions and the app's — because a
 * heading can have either kind filed under it and a count that saw only one
 * would be wrong in a way nobody could see from the number.
 */
beforeEach(() => {
  unloadStore();
});

describe('questionCounts', () => {
  it('counts a question under the category it is filed in', () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk('How was your workout?', '20:00', 'task');
    actions.updateAsk(ask.id, { categoryId: health.id });

    expect(questionCounts(getState()).get(health.id)).toBe(1);
  });

  it('counts a question once, however many ways it names the same tag', () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk('How was your workout?', '20:00', 'task');
    // Filed under Health and also wearing Health: one question, not two.
    actions.updateAsk(ask.id, { categoryId: health.id, tagIds: [health.id, health.id] });

    expect(questionCounts(getState()).get(health.id)).toBe(1);
  });

  it('gives an unused tag no entry rather than a wrong one', () => {
    const spare = actions.addTag('Spare', 'box', '#111')!;

    // Absent, not zero — the callers default it, and a map full of zeroes
    // would make "never used" indistinguishable from "counted and found none".
    expect(questionCounts(getState()).has(spare.id)).toBe(false);
    expect(questionCounts(getState()).get(spare.id) ?? 0).toBe(0);
  });

  it('drops the count when the question filed there is deleted', () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const ask = actions.addAsk('How was your workout?', '20:00', 'task');
    actions.updateAsk(ask.id, { categoryId: health.id });
    expect(questionCounts(getState()).get(health.id)).toBe(1);

    actions.removeAsk(ask.id);
    expect(questionCounts(getState()).get(health.id) ?? 0).toBe(0);
  });
});

describe('usageLabel', () => {
  it('says nothing twice and counts in whole questions', () => {
    expect(usageLabel(0)).toBe('Not used yet');
    expect(usageLabel(1)).toBe('1 question');
    expect(usageLabel(4)).toBe('4 questions');
  });
});
