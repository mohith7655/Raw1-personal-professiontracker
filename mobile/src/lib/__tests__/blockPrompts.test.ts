import { blockPrompts, checkPoints, pendingPrompts } from '../prompts';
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

/**
 * An hour after the blocks below, on today — so a question they raise is due,
 * and one marked answered today is marked on the day they are asked about.
 */
const EVENING = new Date();
EVENING.setHours(20, 0, 0, 0);

/** A block inside a routine, as the Triggers screen makes one. */
const blockIn = (routineId: string, label: string, time = '19:00') =>
  actions.addBreakSlot(time, 0, label, routineId, 'focus');

describe('blockPrompts', () => {
  it('raises nothing for a block that was given no questions', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');

    // Still just a nudge, which is what every block written before this was.
    expect(blockPrompts(getState(), dinner.id, EVENING)).toEqual([]);
  });

  it('names the block, so the check-in says why it is being asked', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    const ask = actions.addAsk('What did you have for dinner?', '19:00', 'meal')!;
    actions.toggleAskOnBlock(dinner.id, ask.id);

    const raised = blockPrompts(getState(), dinner.id, EVENING);
    expect(raised).toHaveLength(1);
    expect(raised[0].hint).toBe('Raised by Dinner.');
  });

  it('raises a question of your own', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    const ask = actions.addAsk('Did you cook?', '19:00', 'meal');
    actions.toggleAskOnBlock(dinner.id, ask.id);

    expect(blockPrompts(getState(), dinner.id, EVENING)).toHaveLength(1);
  });

  it('files the answer under the routine that owns the block', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    const ask = actions.addAsk('What did you have for dinner?', '19:00', 'meal')!;
    actions.toggleAskOnBlock(dinner.id, ask.id);

    // The routine reaches the answer through the block, the same way it does
    // through a trigger — see `Prompt.routineId`.
    expect(blockPrompts(getState(), dinner.id, EVENING)[0].routineId).toBe(meals.id);
  });

  it('goes quiet with the routine it belongs to', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    actions.toggleAskOnBlock(dinner.id, 'meal:dinner');
    actions.updateRoutine(meals.id, { enabled: false });

    // The switch is over everything the routine does. A block that still asked
    // would be the switch not working.
    expect(blockPrompts(getState(), dinner.id, EVENING)).toEqual([]);
  });

  it('does not ask again what the day already answered', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    const ask = actions.addAsk('What did you have for dinner?', '19:00', 'meal')!;
    actions.toggleAskOnBlock(dinner.id, ask.id);
    const raised = blockPrompts(getState(), dinner.id, EVENING);
    expect(raised).toHaveLength(1);

    actions.markAnswered(raised[0].id);
    expect(blockPrompts(getState(), dinner.id, EVENING)).toEqual([]);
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

/**
 * The lag a question carries into the blocks of its routine.
 *
 * A routine has no time of its own — its blocks are its times — so a lag on a
 * question raised by one is counted from each block, and the same lag holds at
 * every one of them. The moment a block starts is rarely the moment worth
 * asking about it: "how is the focus going" on the stroke of nine is a question
 * about sitting down, and twenty minutes in it is a question about the work.
 */
describe('a lag after each block', () => {
  /** The clock, on the day the block runs, as `blockPrompts` reads it. */
  const at = (time: string) => new Date(`2026-09-02T${time}:00`);

  it('holds the question back until its lag is up', () => {
    const work = actions.addRoutine('Workday')!;
    const focus = blockIn(work.id, 'Deep work', '09:00');
    const ask = actions.addAsk('How is the focus going?', '09:00', 'idea', undefined, {
      blockAfter: 20,
    })!;
    actions.toggleAskOnBlock(focus.id, ask.id);

    // On the stroke of nine this is a question about sitting down, so it is
    // not asked yet.
    expect(blockPrompts(getState(), focus.id, at('09:00'))).toEqual([]);
    expect(blockPrompts(getState(), focus.id, at('09:19'))).toEqual([]);
    expect(blockPrompts(getState(), focus.id, at('09:20'))).toHaveLength(1);
  });

  it('keeps asking for the rest of the day once the lag is up', () => {
    const work = actions.addRoutine('Workday')!;
    const focus = blockIn(work.id, 'Deep work', '09:00');
    const ask = actions.addAsk('How is the focus going?', '09:00', 'idea', undefined, {
      blockAfter: 20,
    })!;
    actions.toggleAskOnBlock(focus.id, ask.id);

    // Held back, not dropped: a nudge opened late must still find the question
    // waiting rather than have missed it by minutes.
    expect(blockPrompts(getState(), focus.id, at('17:00'))).toHaveLength(1);
  });

  it('applies the same lag at every block of the routine', () => {
    const work = actions.addRoutine('Workday')!;
    const morning = blockIn(work.id, 'Morning', '09:00');
    const afternoon = blockIn(work.id, 'Afternoon', '14:00');
    const ask = actions.addAsk('How is the focus going?', '09:00', 'idea', undefined, {
      blockAfter: 15,
    })!;
    actions.setAskOnRoutineBlocks(ask.id, work.id);

    // Each block is late by its own fifteen minutes rather than sharing one
    // clock: a lag that held at nine but not at two is a rule nobody can keep.
    expect(blockPrompts(getState(), morning.id, at('09:15'))).toHaveLength(1);
    expect(blockPrompts(getState(), afternoon.id, at('09:15'))).toEqual([]);
    expect(blockPrompts(getState(), afternoon.id, at('14:15'))).toHaveLength(1);
  });

  it('says how far into the block it is being asked', () => {
    const work = actions.addRoutine('Workday')!;
    const focus = blockIn(work.id, 'Deep work', '09:00');
    const ask = actions.addAsk('How is the focus going?', '09:00', 'idea', undefined, {
      blockAfter: 20,
    })!;
    actions.toggleAskOnBlock(focus.id, ask.id);

    expect(blockPrompts(getState(), focus.id, at('09:20'))[0].hint).toBe(
      'Raised by Deep work. 20 min in.',
    );
  });

  it('asks with the block when there is no lag', () => {
    const work = actions.addRoutine('Workday')!;
    const focus = blockIn(work.id, 'Deep work', '09:00');
    const ask = actions.addAsk('How is the focus going?', '09:00', 'idea')!;
    actions.toggleAskOnBlock(focus.id, ask.id);

    // Absent and zero are the same thing, and neither delays anything.
    const raised = blockPrompts(getState(), focus.id, at('09:00'));
    expect(raised).toHaveLength(1);
    expect(raised[0].hint).toBe('Raised by Deep work.');
  });

  it('still waits for the block to start when there is no lag', () => {
    // No lag was read as no wait at all, so "Did you stop for lunch properly?"
    // was in a check-in opened at a quarter to nine, four hours before the
    // Lunch block it is about.
    const work = actions.addRoutine('Workday')!;
    const lunch = blockIn(work.id, 'Lunch', '13:00');
    const ask = actions.addAsk('Did you stop for lunch properly?', '13:00', 'emotion')!;
    actions.toggleAskOnBlock(lunch.id, ask.id);

    expect(blockPrompts(getState(), lunch.id, at('08:45'))).toEqual([]);
    expect(blockPrompts(getState(), lunch.id, at('12:59'))).toEqual([]);
    expect(blockPrompts(getState(), lunch.id, at('13:00'))).toHaveLength(1);
  });
});

/**
 * Putting a question on a routine puts it on the whole of the routine.
 *
 * A routine's blocks are its times, so the only honest reading of "ask this
 * during my workday" is asking it at each of them.
 */
describe('setAskOnRoutineBlocks', () => {
  it('puts the question on every block of the routine', () => {
    const work = actions.addRoutine('Workday')!;
    const morning = blockIn(work.id, 'Morning', '09:00');
    const afternoon = blockIn(work.id, 'Afternoon', '14:00');
    const ask = actions.addAsk('How is the focus going?', '09:00', 'idea')!;

    actions.setAskOnRoutineBlocks(ask.id, work.id);

    const slots = getState().breaks.slots;
    expect(slots.find((s) => s.id === morning.id)?.askIds).toEqual([ask.id]);
    expect(slots.find((s) => s.id === afternoon.id)?.askIds).toEqual([ask.id]);
  });

  it('leaves the blocks of other routines alone', () => {
    const work = actions.addRoutine('Workday')!;
    const weekend = actions.addRoutine('Weekend')!;
    const workBlock = blockIn(work.id, 'Morning', '09:00');
    const weekendBlock = blockIn(weekend.id, 'Lie-in', '10:00');
    const ask = actions.addAsk('How is the focus going?', '09:00', 'idea')!;

    actions.setAskOnRoutineBlocks(ask.id, work.id);

    const slots = getState().breaks.slots;
    expect(slots.find((s) => s.id === workBlock.id)?.askIds).toEqual([ask.id]);
    expect(slots.find((s) => s.id === weekendBlock.id)?.askIds).toBeUndefined();
  });

  it('takes the question off the routine it left', () => {
    const work = actions.addRoutine('Workday')!;
    const weekend = actions.addRoutine('Weekend')!;
    const workBlock = blockIn(work.id, 'Morning', '09:00');
    const weekendBlock = blockIn(weekend.id, 'Lie-in', '10:00');
    const ask = actions.addAsk('How is the focus going?', '09:00', 'idea')!;

    actions.setAskOnRoutineBlocks(ask.id, work.id);
    actions.setAskOnRoutineBlocks(ask.id, weekend.id);

    // Moved, not copied: a question asked by both routines is the bug this
    // assignment exists to stop.
    const slots = getState().breaks.slots;
    expect(slots.find((s) => s.id === workBlock.id)?.askIds).toBeUndefined();
    expect(slots.find((s) => s.id === weekendBlock.id)?.askIds).toEqual([ask.id]);
  });

  it('takes the question off every block when no routine is given', () => {
    const work = actions.addRoutine('Workday')!;
    const morning = blockIn(work.id, 'Morning', '09:00');
    const ask = actions.addAsk('How is the focus going?', '09:00', 'idea')!;

    actions.setAskOnRoutineBlocks(ask.id, work.id);
    actions.setAskOnRoutineBlocks(ask.id, undefined);

    expect(getState().breaks.slots.find((s) => s.id === morning.id)?.askIds).toBeUndefined();
  });

  it('leaves other questions on the block untouched', () => {
    const work = actions.addRoutine('Workday')!;
    const morning = blockIn(work.id, 'Morning', '09:00');
    const kept = actions.addAsk('Did you sleep well?', '09:00', 'idea')!;
    const ask = actions.addAsk('How is the focus going?', '09:00', 'idea')!;
    actions.toggleAskOnBlock(morning.id, kept.id);

    actions.setAskOnRoutineBlocks(ask.id, work.id);
    actions.setAskOnRoutineBlocks(ask.id, undefined);

    expect(getState().breaks.slots.find((s) => s.id === morning.id)?.askIds).toEqual([kept.id]);
  });

  it('is idempotent, so saving the same question twice asks it once', () => {
    const work = actions.addRoutine('Workday')!;
    const morning = blockIn(work.id, 'Morning', '09:00');
    const ask = actions.addAsk('How is the focus going?', '09:00', 'idea')!;

    actions.setAskOnRoutineBlocks(ask.id, work.id);
    actions.setAskOnRoutineBlocks(ask.id, work.id);

    expect(getState().breaks.slots.find((s) => s.id === morning.id)?.askIds).toEqual([ask.id]);
  });
});

/**
 * A lag on either side of the block.
 *
 * A block is on the clock, so it can be prepared for as well as followed:
 * "ask me ten minutes before lunch" is a real thing to want. Negative is
 * before, positive is after, and zero is with the block.
 */
describe('a lag before the block', () => {
  const at = (time: string) => new Date(`2026-09-03T${time}:00`);

  it('asks ahead of the block rather than after it', () => {
    const meals = actions.addRoutine('Meals')!;
    const lunch = blockIn(meals.id, 'Lunch', '13:00');
    const ask = actions.addAsk('What are you having?', '13:00', 'meal', undefined, {
      blockAfter: -10,
    })!;
    actions.toggleAskOnBlock(lunch.id, ask.id);

    expect(blockPrompts(getState(), lunch.id, at('12:49'))).toEqual([]);
    expect(blockPrompts(getState(), lunch.id, at('12:50'))).toHaveLength(1);
  });

  it('is still there once the block itself comes round', () => {
    const meals = actions.addRoutine('Meals')!;
    const lunch = blockIn(meals.id, 'Lunch', '13:00');
    const ask = actions.addAsk('What are you having?', '13:00', 'meal', undefined, {
      blockAfter: -10,
    })!;
    actions.toggleAskOnBlock(lunch.id, ask.id);

    // Asking early does not mean expiring early.
    expect(blockPrompts(getState(), lunch.id, at('13:30'))).toHaveLength(1);
  });

  it('says it is asking ahead, not how far in', () => {
    const meals = actions.addRoutine('Meals')!;
    const lunch = blockIn(meals.id, 'Lunch', '13:00');
    const ask = actions.addAsk('What are you having?', '13:00', 'meal', undefined, {
      blockAfter: -10,
    })!;
    actions.toggleAskOnBlock(lunch.id, ask.id);

    expect(blockPrompts(getState(), lunch.id, at('12:50'))[0].hint).toBe(
      'Raised by Lunch. 10 min before.',
    );
  });

  it('keeps before and after apart on the same routine', () => {
    const meals = actions.addRoutine('Meals')!;
    const lunch = blockIn(meals.id, 'Lunch', '13:00');
    const ahead = actions.addAsk('What are you having?', '13:00', 'meal', undefined, {
      blockAfter: -10,
    })!;
    const behind = actions.addAsk('How was it?', '13:00', 'meal', undefined, {
      blockAfter: 30,
    })!;
    actions.toggleAskOnBlock(lunch.id, ahead.id);
    actions.toggleAskOnBlock(lunch.id, behind.id);

    expect(blockPrompts(getState(), lunch.id, at('12:50'))).toHaveLength(1);
    expect(blockPrompts(getState(), lunch.id, at('13:30'))).toHaveLength(2);
  });
});

/**
 * A detailed question arriving to be answered.
 *
 * Its `question` is the name the journal lists it under and its
 * `startQuestion` is the sentence it opens with — see `askText`. Everything
 * that puts a question in front of the reader has to show the second, or the
 * check-in hands them a filing label and asks them to answer it.
 */
describe('what the reader is shown', () => {
  it('asks the starting question, not the name it is filed under', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    const ask = actions.addAsk('Dinner review', '19:00', 'meal', undefined, {
      flowMode: 'flow',
      startQuestion: 'What did you have for dinner?',
    })!;
    actions.toggleAskOnBlock(dinner.id, ask.id);

    expect(blockPrompts(getState(), dinner.id, EVENING)[0].question).toBe(
      'What did you have for dinner?',
    );
  });

  it('falls back to the name where a detailed question has no starting one', () => {
    // Every question written before the two were told apart, which must still
    // ask something rather than arrive blank.
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    const ask = actions.addAsk('What did you have for dinner?', '19:00', 'meal', undefined, {
      flowMode: 'flow',
    })!;
    actions.toggleAskOnBlock(dinner.id, ask.id);

    expect(blockPrompts(getState(), dinner.id, EVENING)[0].question).toBe(
      'What did you have for dinner?',
    );
  });

  it('ignores a starting question left behind by a question that is simple now', () => {
    const meals = actions.addRoutine('Meals')!;
    const dinner = blockIn(meals.id, 'Dinner');
    const ask = actions.addAsk('Did you cook?', '19:00', 'meal', undefined, {
      flowMode: 'flow',
      startQuestion: 'What did you have for dinner?',
    })!;
    actions.toggleAskOnBlock(dinner.id, ask.id);
    actions.updateAsk(ask.id, { flowMode: 'simple' });

    // The text is kept rather than cleared on the way past — switching back
    // and forth while writing should not cost you the sentence you typed —
    // but a simple question is its own name and asks that.
    expect(blockPrompts(getState(), dinner.id, EVENING)[0].question).toBe('Did you cook?');
  });
});

/**
 * A block that is a stretch rather than a moment.
 *
 * "Work time" runs 07:30 to 16:30 and has two edges, and the two sides of the
 * lag are about the two of them: after the day's work is ten past five, before
 * it is twenty past seven. Counted off the start, an "after" landed inside the
 * block it was written to follow — on a nine-hour block, eight and a half
 * hours early.
 */
describe('a lag around a block with an end time', () => {
  const at = (time: string) => new Date(`2026-09-03T${time}:00`);

  /** A working day, as the Triggers screen saves one with both times. */
  const workday = (blockAfter: number) => {
    const work = actions.addRoutine('Work')!;
    const block = actions.addBreakSlot('07:30', 0, 'RAI', work.id, 'focus');
    actions.updateBreakSlot(block.id, { endTime: '16:30', hasEndTime: true });
    const ask = actions.addAsk('How did the day go?', '20:00', 'idea', undefined, {
      blockAfter,
      noClock: true,
    })!;
    actions.toggleAskOnBlock(block.id, ask.id);
    return { work, block, ask };
  };

  it('holds an "after" back until the block has ended', () => {
    const { block } = workday(10);

    expect(blockPrompts(getState(), block.id, at('07:40'))).toEqual([]);
    expect(blockPrompts(getState(), block.id, at('16:39'))).toEqual([]);
    expect(blockPrompts(getState(), block.id, at('16:40'))).toHaveLength(1);
  });

  it('counts a "before" from the start, which is the edge being anticipated', () => {
    const { block } = workday(-10);

    expect(blockPrompts(getState(), block.id, at('07:19'))).toEqual([]);
    expect(blockPrompts(getState(), block.id, at('07:20'))).toHaveLength(1);
  });

  it('says it is asking after the block, not how far into it', () => {
    const { block } = workday(10);

    // "10 min in" of a question asked after five o'clock is the old
    // arithmetic's mistake, printed.
    expect(blockPrompts(getState(), block.id, at('16:40'))[0].hint).toBe(
      'Raised by RAI. 10 min after.',
    );
  });

  it('asks with the block when no lag was picked', () => {
    const { block } = workday(0);

    // Zero has no sign and cannot say which edge it means; it is stored as no
    // lag at all, and that has always meant when the block comes round.
    expect(blockPrompts(getState(), block.id, at('07:30'))).toHaveLength(1);
  });
});

/**
 * A question raised by something other than the clock.
 *
 * Its stored hour is `FALLBACK_TIME` — kept so the question still has one if
 * whatever raises it is deleted — and was never chosen by anybody. Left in the
 * clock-driven queue it was a second, silent schedule: a question set for ten
 * minutes after a nine o'clock block also arrived at eight every evening.
 */
describe('a question with no clock of its own', () => {
  const at = (time: string) => new Date(`2026-09-03T${time}:00`);

  /** As the composer saves one: a fallback hour, and `noClock` set. */
  const raisedByRoutine = (blockAfter?: number) => {
    const work = actions.addRoutine('Workday')!;
    const block = actions.addBreakSlot('09:00', 0, 'Deep work', work.id, 'focus');
    const ask = actions.addAsk('How was your work today?', '20:00', 'idea', undefined, {
      blockAfter,
      noClock: true,
    })!;
    actions.updateAsk(ask.id, { routineId: work.id });
    actions.setAskOnRoutineBlocks(ask.id, work.id);
    return { work, block, ask };
  };

  it('is not asked at the hour nobody picked', () => {
    // A routine with no blocks raises nothing at all, so if this question is
    // ever asked it can only be the fallback hour doing it. That is exactly
    // the bug: "10 minutes after each Workday block" arrived at 20:00.
    const work = actions.addRoutine('Workday')!;
    const ask = actions.addAsk('How was your work today?', '20:00', 'idea', undefined, {
      blockAfter: 10,
      noClock: true,
    })!;
    actions.updateAsk(ask.id, { routineId: work.id });

    expect(pendingPrompts(getState(), at('20:30')).map((p) => p.question)).not.toContain(
      'How was your work today?',
    );
  });

  it('is asked once its block has come round', () => {
    raisedByRoutine(10);

    expect(pendingPrompts(getState(), at('09:05')).map((p) => p.question)).not.toContain(
      'How was your work today?',
    );
    expect(pendingPrompts(getState(), at('09:10')).map((p) => p.question)).toContain(
      'How was your work today?',
    );
  });

  it('shows up in the app whether or not a notification arrived', () => {
    raisedByRoutine(10);

    // The queue reads the blocks directly rather than trusting that a nudge
    // was seen.
    expect(pendingPrompts(getState(), at('15:00')).map((p) => p.question)).toContain(
      'How was your work today?',
    );
  });

  it('is one question, not two, when its block and its clock agree', () => {
    const { ask } = raisedByRoutine(0);
    const queue = pendingPrompts(getState(), at('12:00'));

    expect(queue.filter((p) => p.id === `ask:${ask.id}`)).toHaveLength(1);
  });

  it('leaves a question that does carry a clock alone', () => {
    actions.addAsk('Did you sleep well?', '07:00', 'idea');

    // Absent `noClock` means an hour somebody chose, and it still stands.
    expect(pendingPrompts(getState(), at('08:00')).map((p) => p.question)).toContain(
      'Did you sleep well?',
    );
  });

  it('is not asked before its block on a day the routine does not run', () => {
    const { work } = raisedByRoutine(10);
    actions.updateRoutine(work.id, { days: [0] });

    // 2026-09-03 is a Thursday; the routine runs Sundays only.
    expect(pendingPrompts(getState(), at('15:00')).map((p) => p.question)).not.toContain(
      'How was your work today?',
    );
  });
});

/**
 * Where a question a routine raises is drawn on the rail.
 *
 * It has no hour of its own — `Ask.time` holds `FALLBACK_TIME`, an hour nobody
 * chose — so one point per question put it at eight in the evening, on a rail
 * whose whole job is saying when things happen. The form promised "fifteen
 * minutes after each Work block" and the picture said 20:00.
 */
describe('a routine-raised question on the rail', () => {
  const on = (time: string) => new Date(`2026-09-02T${time}:00`);

  const workday = (blockAfter: number, end?: string) => {
    const work = actions.addRoutine('Work')!;
    const block = actions.addBreakSlot('09:00', 0, 'Deep work', work.id, 'focus');
    if (end) actions.updateBreakSlot(block.id, { endTime: end, hasEndTime: true });
    const ask = actions.addAsk('How was your work today?', '20:00', 'idea', undefined, {
      blockAfter,
      noClock: true,
    })!;
    actions.updateAsk(ask.id, { routineId: work.id });
    actions.setAskOnRoutineBlocks(ask.id, work.id);
    return { work, block, ask };
  };

  /** Every point the rail draws for one of the user's own questions. */
  const askPoints = (now: Date) =>
    checkPoints(getState(), now).filter((p) => p.kind === 'ask');

  it('sits at the minute the lag lands on, not at the hour it falls back to', () => {
    workday(15, '17:00');

    expect(askPoints(on('12:00')).map((p) => p.time)).toEqual(['17:15']);
  });

  it('takes one point per block it rides', () => {
    const { work, ask } = workday(0);
    actions.addBreakSlot('14:00', 0, 'Afternoon', work.id, 'focus');
    actions.setAskOnRoutineBlocks(ask.id, work.id);

    // One question on two blocks is two moments, and a rail that drew one of
    // them would be silent about the other.
    expect(askPoints(on('08:00')).map((p) => p.time)).toEqual(['09:00', '14:00']);
  });

  it('keys those moments apart, so opening one does not open both', () => {
    const { work, ask } = workday(0);
    actions.addBreakSlot('14:00', 0, 'Afternoon', work.id, 'focus');
    actions.setAskOnRoutineBlocks(ask.id, work.id);

    const keys = askPoints(on('08:00')).map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('draws nothing on a day its routine does not run', () => {
    const { work } = workday(15, '17:00');
    // 2026-09-02 is a Wednesday; this one runs Sundays only.
    actions.updateRoutine(work.id, { days: [0] });

    expect(askPoints(on('12:00'))).toEqual([]);
  });

  it('leaves a question that carries its own hour where it was put', () => {
    actions.addAsk('Did you sleep well?', '07:00', 'sleep');

    expect(askPoints(on('12:00')).map((p) => p.time)).toEqual(['07:00']);
  });

  it('draws no second mark for a question a trigger already raises', () => {
    const ask = actions.addAsk('What has to move today?', '20:00', 'task', undefined, {
      noClock: true,
    })!;
    actions.addTrigger('At 09:00', { kind: 'time', time: '09:00' }, [ask.id]);

    // The trigger has a point of its own. A second one at the fallback hour is
    // one question drawn twice, and once at an hour nobody chose.
    expect(askPoints(on('12:00'))).toEqual([]);
  });
});

/**
 * A question on a routine that none of its blocks lists.
 *
 * Which blocks raise a question is written on the blocks, and "none of them"
 * means "all of them" — the Questions row says "5 min after each #work" and
 * `askTimes` projects the hour that way. The asking read the blocks' own lists
 * alone, so a question put on a routine before its blocks were made (or whose
 * blocks were made again) was promised on every block and asked on none. If
 * this stopped holding, that silence would come back with nothing on screen to
 * explain it.
 */
describe('a question on a routine none of whose blocks lists it', () => {
  const at = (time: string) => new Date(`2026-09-02T${time}:00`);

  /** The routine first, its question second, its block last — the order that lost it. */
  const workFirstBlockLater = (blockAfter = 5) => {
    const work = actions.addRoutine('Work')!;
    const ask = actions.addAsk('How was your day?', '20:00', 'idea', undefined, { blockAfter })!;
    actions.setAskRaising(ask.id, { routineId: work.id });
    const block = blockIn(work.id, 'Work', '09:00');
    return { work, ask, block };
  };

  it('is asked by every block of the routine, once its lag is up', () => {
    const { block } = workFirstBlockLater();

    expect(getState().breaks.slots.find((s) => s.id === block.id)?.askIds).toBeUndefined();
    expect(blockPrompts(getState(), block.id, at('09:04'))).toEqual([]);
    expect(blockPrompts(getState(), block.id, at('09:05'))).toHaveLength(1);
  });

  it('reaches the check-in, which is what the notification opens', () => {
    const { ask } = workFirstBlockLater();

    const ids = pendingPrompts(getState(), at('09:30')).map((p) => p.id);
    expect(ids).toContain(`ask:${ask.id}`);
  });

  it('is drawn on the day’s rail at the minute it will be asked', () => {
    const { ask } = workFirstBlockLater();

    const point = checkPoints(getState(), at('08:00')).find((p) =>
      p.questions.some((q) => q.text === 'How was your day?'),
    );
    expect(point?.time).toBe('09:05');
    expect(point?.key).toContain(ask.id);
  });

  it('is not asked by a block of another routine', () => {
    workFirstBlockLater();
    const home = actions.addRoutine('Home')!;
    const evening = blockIn(home.id, 'Evening', '09:00');

    expect(blockPrompts(getState(), evening.id, at('09:30'))).toEqual([]);
  });

  it('keeps to the blocks it was narrowed to, where some list it', () => {
    const { work, ask } = workFirstBlockLater(0);
    const second = blockIn(work.id, 'Late shift', '14:00');
    const first = getState().breaks.slots.find((s) => s.routineId === work.id && s.id !== second.id)!;
    actions.setAskOnRoutineBlocks(ask.id, work.id, [first.id]);

    expect(blockPrompts(getState(), first.id, at('15:00'))).toHaveLength(1);
    expect(blockPrompts(getState(), second.id, at('15:00'))).toEqual([]);
  });
});
