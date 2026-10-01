import { pendingPrompts } from '../prompts';
import { clockRaised } from '../askClock';
import { actions, getState, unloadStore } from '../../store';

/**
 * Whether a question is raised by the clock, and when that answer changes.
 *
 * `Ask.noClock` records that nothing on the clock raises a question — a
 * routine's blocks do, or a fence, or a trigger — and that the hour stored
 * against it is only the fallback it drops back to if that thing is deleted.
 * Without it the fallback was a second, silent schedule: a question asked ten
 * minutes after a nine o'clock block *also* arrived at eight in the evening,
 * every day, at an hour nobody picked.
 *
 * The flag was written once, when a question was created, and never again.
 * So the bug survived every route into the same state that was not the
 * new-question form: put an existing question on a routine and it kept its
 * daily eight o'clock; give a routine-raised question a real time and it was
 * skipped for ever, silently, because the flag still said it had no clock.
 *
 * These are about the second half of that — the edits — because the first half
 * was never the problem.
 */
beforeEach(() => {
  unloadStore();
});

const at = (hhmm: string) => new Date(`2026-09-07T${hhmm}:00`);

/**
 * Whether the clock raises this question by 23:59 — the clock, not a block.
 *
 * The check-in queue holds both, and one question reaches it once either way,
 * so it is told apart by what the prompt says brought it. This used to count
 * any prompt at all, and passed on a routine question only because the block
 * never raised it either — the silence `blocksRaising` fixed.
 */
const raisedByClock = (id: string) =>
  pendingPrompts(getState(), at('23:59')).some(
    (p) => p.id === `ask:${id}` && (p.hint ?? '').startsWith('You asked to be asked at'),
  );

/** Whether a block of a routine raises it by 23:59. */
const raisedByBlock = (id: string) =>
  pendingPrompts(getState(), at('23:59')).some(
    (p) => p.id === `ask:${id}` && (p.hint ?? '').startsWith('Raised by'),
  );

describe('a question moved onto a routine', () => {
  it('stops being raised by the clock', () => {
    // Written as a plain timed question, then moved onto a routine later —
    // which is the ordinary way a journal grows, and the way that broke.
    const ask = actions.addAsk('How is the focus going?', '20:00', 'idea');
    const work = actions.addRoutine('Workday')!;
    actions.addBreakSlot('09:00', 0, 'Deep work', work.id, 'focus');

    expect(raisedByClock(ask.id)).toBe(true);

    actions.setAskRaising(ask.id, { routineId: work.id });

    // The block raises it now. Left as it was, it arrived twice: once at nine
    // from the block, and once at eight in the evening from a clock nobody set.
    expect(getState().asks[0].noClock).toBe(true);
    expect(raisedByClock(ask.id)).toBe(false);
    expect(clockRaised(getState().asks[0])).toBe(false);
    // And the block really does raise it, though nothing wrote it onto the
    // block: a routine none of whose blocks lists a question is on all of them.
    expect(raisedByBlock(ask.id)).toBe(true);
  });

  it('keeps a clock time the reader actually chose', () => {
    // A question can sit in a routine and still be asked at an hour of its
    // own. Only the fallback is dropped, never a real answer.
    const ask = actions.addAsk('Ready for the day?', '07:30', 'idea');
    const work = actions.addRoutine('Workday')!;

    actions.setAskRaising(ask.id, { routineId: work.id, keepClock: true });

    expect(getState().asks[0].noClock).toBeUndefined();
    expect(raisedByClock(ask.id)).toBe(true);
  });
});

describe('a question given a time', () => {
  it('is raised by the clock again', () => {
    // The silent half of the bug: this question was skipped by both the
    // scheduler and the check-in queue, so the time picked here did nothing
    // and nothing on screen said why.
    const work = actions.addRoutine('Workday')!;
    const ask = actions.addAsk('How did that go?', '20:00', 'idea', undefined, {
      noClock: true,
    });
    actions.updateAsk(ask.id, { routineId: work.id });
    expect(raisedByClock(ask.id)).toBe(false);

    actions.setAskTime(ask.id, '16:45');

    expect(getState().asks[0].noClock).toBeUndefined();
    expect(getState().asks[0].time).toBe('16:45');
    expect(raisedByClock(ask.id)).toBe(true);
  });
});

describe('a question taken off a routine', () => {
  it('goes back to its own clock', () => {
    const work = actions.addRoutine('Workday')!;
    const ask = actions.addAsk('How did that go?', '20:00', 'idea', undefined, {
      noClock: true,
    });
    actions.updateAsk(ask.id, { routineId: work.id });

    actions.setAskRaising(ask.id, { routineId: undefined });

    // Nothing raises it any more, so its fallback hour is all it has — and a
    // question that fires at a fallback beats one that never fires at all.
    expect(getState().asks[0].noClock).toBeUndefined();
    expect(raisedByClock(ask.id)).toBe(true);
  });
});

describe('a question moved onto a place', () => {
  it('stops being raised by the clock', () => {
    const ask = actions.addAsk('How was the session?', '20:00', 'idea');
    expect(raisedByClock(ask.id)).toBe(true);

    actions.setAskRaising(ask.id, { placeRaised: true });

    expect(getState().asks[0].noClock).toBe(true);
    expect(raisedByClock(ask.id)).toBe(false);
  });
});

describe('an anchored question', () => {
  it('always keeps its clock, because an anchor resolves to one', () => {
    const work = actions.addRoutine('Workday')!;
    const lunch = actions.addBreakSlot('13:00', 0, 'Lunch', work.id, 'break');
    const ask = actions.addAsk('What did you eat?', '13:30', 'meal', {
      kind: 'break',
      ref: lunch.id,
      offset: 30,
    });

    actions.setAskRaising(ask.id, { routineId: work.id });

    // "Thirty minutes after lunch" is a clock time — it just is not one typed
    // into a field. Silencing it would leave the question with no time at all.
    expect(getState().asks[0].noClock).toBeUndefined();
    expect(raisedByClock(ask.id)).toBe(true);
  });
});
