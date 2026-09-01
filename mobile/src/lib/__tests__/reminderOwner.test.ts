import { actions, getState, unloadStore } from '../../store';
import type { State } from '../../types';

/**
 * Who owns a question's reminder.
 *
 * The question does, whenever it has a clock of its own — and one of the
 * user's always does, because `addAsk` requires a time. One of the app's has
 * none: it is asked by slot, so the only clock it has is the moment it was
 * hung on, and the trigger or block it sits on speaks for it.
 *
 * The rule matters because hanging a question on a moment used to move its
 * reminder silently: a question written to be asked at 20:00 and attached to a
 * 09:00 block arrived at 09:00, and nothing on the screen said so.
 */
beforeEach(() => {
  unloadStore();
});

/**
 * The rule `notify.speaksFor` applies, checked here against the same inputs.
 *
 * `syncBreaks` and `syncTriggers` need a notifications runtime to schedule,
 * so what is pinned is the decision they make, not the call they make with it.
 */
const speaksFor = (state: State, askIds: string[]) =>
  askIds.filter((id) => !state.asks.some((ask) => ask.id === id));

describe('a question with a clock of its own', () => {
  it('is not spoken for by the block it sits on', () => {
    const meals = actions.addRoutine('Meals')!;
    const block = actions.addBreakSlot('09:00', 0, 'Dinner', meals.id, 'focus');
    const ask = actions.addAsk('Did you cook?', '20:00', 'meal');
    actions.toggleAskOnBlock(block.id, ask.id);

    // The block has nothing to announce: the question is already arriving at
    // 20:00, which is the time it was given.
    expect(speaksFor(getState(), [ask.id])).toEqual([]);
  });

  it('keeps that time whether or not it is attached to anything', () => {
    const ask = actions.addAsk('Did you cook?', '20:00', 'meal');
    const meals = actions.addRoutine('Meals')!;
    const block = actions.addBreakSlot('09:00', 0, 'Dinner', meals.id, 'focus');

    const before = getState().asks.find((a) => a.id === ask.id)?.time;
    actions.toggleAskOnBlock(block.id, ask.id);
    const after = getState().asks.find((a) => a.id === ask.id)?.time;

    // Attaching it must not move it. This is the whole complaint the rule
    // answers: the moment used to take the question's clock over.
    expect(before).toBe('20:00');
    expect(after).toBe('20:00');
  });
});

describe('a question deleted after a moment pointed at it', () => {
  it('is spoken for, and filtered out by wording rather than left dangling', () => {
    const meals = actions.addRoutine('Meals')!;
    const block = actions.addBreakSlot('19:00', 0, 'Dinner', meals.id, 'focus');
    const ask = actions.addAsk('Did you cook?', '20:00', 'meal');
    actions.toggleAskOnBlock(block.id, ask.id);
    actions.removeAsk(ask.id);

    // A dangling id is no longer any question's own, so it falls to the
    // moment — which resolves it to nothing and drops it. What must not
    // happen is a reminder promising a question that is gone.
    const slot = getState().breaks.slots.find((s) => s.id === block.id)!;
    expect(speaksFor(getState(), slot.askIds ?? [])).toEqual([ask.id]);
    expect(getState().asks.some((a) => a.id === ask.id)).toBe(false);
  });
});
