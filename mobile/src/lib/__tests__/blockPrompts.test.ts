import { blockPrompts } from '../prompts';
import { actions, getState, unloadStore } from '../../store';
import { BLOCK_VERB } from '../../types';

/**
 * A block of a routine that asks something.
 *
 * A block was a nudge and nothing more: "Dinner" at seven said "time to stop"
 * and recorded nothing, so a routine of meal blocks reminded you to eat and
 * never asked what you ate. It raises questions now, the same way a trigger
 * does — the only difference is which row of the journal holds the ids.
 */
beforeEach(() => {
  unloadStore();
});

/** A block inside a routine, as the Triggers screen makes one. */
const blockIn = (routineId: string, label: string, time = '19:00') =>
  actions.addBreakSlot(time, 0, label, routineId, 'focus');

describe('blockPrompts', () => {
  it('raises nothing for a block that was given no questions', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');

    // Still just a nudge, which is what every block written before this was.
    expect(blockPrompts(getState(), dinner.id)).toEqual([]);
  });

  it('names the block, so the check-in says why it is being asked', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    const ask = actions.addAsk('What did you have for dinner?', '19:00', 'meal')!;
    actions.toggleAskOnBlock(dinner.id, ask.id);

    const raised = blockPrompts(getState(), dinner.id);
    expect(raised).toHaveLength(1);
    expect(raised[0].hint).toBe('Raised by Dinner.');
  });

  it('raises a question of your own', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    const ask = actions.addAsk('Did you cook?', '19:00', 'meal');
    actions.toggleAskOnBlock(dinner.id, ask.id);

    expect(blockPrompts(getState(), dinner.id)).toHaveLength(1);
  });

  it('files the answer under the routine that owns the block', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    const ask = actions.addAsk('What did you have for dinner?', '19:00', 'meal')!;
    actions.toggleAskOnBlock(dinner.id, ask.id);

    // The routine reaches the answer through the block, the same way it does
    // through a trigger — see `Prompt.routineId`.
    expect(blockPrompts(getState(), dinner.id)[0].routineId).toBe(meals.id);
  });

  it('goes quiet with the routine it belongs to', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    actions.toggleAskOnBlock(dinner.id, 'meal:dinner');
    actions.updateRoutine(meals.id, { enabled: false });

    // The switch is over everything the routine does. A block that still asked
    // would be the switch not working.
    expect(blockPrompts(getState(), dinner.id)).toEqual([]);
  });

  it('does not ask again what the day already answered', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    const ask = actions.addAsk('What did you have for dinner?', '19:00', 'meal')!;
    actions.toggleAskOnBlock(dinner.id, ask.id);
    const raised = blockPrompts(getState(), dinner.id);
    expect(raised).toHaveLength(1);

    actions.markAnswered(raised[0].id);
    expect(blockPrompts(getState(), dinner.id)).toEqual([]);
  });

  it('drops the list rather than storing it empty', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    actions.toggleAskOnBlock(dinner.id, 'meal:dinner');
    actions.toggleAskOnBlock(dinner.id, 'meal:dinner');

    // So a block asking nothing looks like every block written before blocks
    // could ask anything.
    const slot = getState().breaks.slots.find((s) => s.id === dinner.id);
    expect(slot?.askIds).toBeUndefined();
  });

  it('says nothing about a block that no longer exists', () => {
    expect(blockPrompts(getState(), 'gone')).toEqual([]);
  });
});

describe('what the block reminder says', () => {
  /**
   * `syncBreaks` needs a notifications runtime, so the wording rule is checked
   * here against the same inputs it reads rather than by scheduling one: the
   * question on the block when there is one, the words for its kind when not.
   */
  const bodyOf = (slotId: string) => {
    const state = getState();
    const slot = state.breaks.slots.find((s) => s.id === slotId)!;
    const asked = slot.askIds
      ?.map((id) => {
        const own = state.asks.find((a) => a.id === id);
        return own && own.enabled ? own.question : '';
      })
      .filter(Boolean);
    return asked?.length ? asked.join(' · ') : BLOCK_VERB[slot.kind ?? 'break'].start;
  };

  it('says the question, so the nudge is the thing it wants', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    const ask = actions.addAsk('What did you have for dinner?', '19:00', 'meal')!;
    actions.toggleAskOnBlock(dinner.id, ask.id);

    expect(bodyOf(dinner.id)).toBe('What did you have for dinner?');
  });

  it('falls back to the words for its kind when it asks nothing', () => {
    const meals = actions.addRoutine('Meals')!;
    const focus = blockIn(meals.id, 'Deep work');

    // Still just a nudge, and it should still read like one.
    expect(bodyOf(focus.id)).toBe(BLOCK_VERB.focus.start);
  });

  it('skips a question that was deleted after the block pointed at it', () => {
    const meals = actions.addRoutine('Meals')!;
    const block = blockIn(meals.id, 'Check');
    const ask = actions.addAsk('Did you cook?', '19:00', 'meal');
    actions.toggleAskOnBlock(block.id, ask.id);
    actions.removeAsk(ask.id);

    // A dangling id must not put "undefined" into a notification.
    expect(bodyOf(block.id)).toBe(BLOCK_VERB.focus.start);
  });
});
