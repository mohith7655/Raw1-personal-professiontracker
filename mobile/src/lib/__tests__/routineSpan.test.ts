import { blocksOf, routineSpan } from '../routines';
import { actions, getState, unloadStore } from '../../store';

/**
 * When a routine runs, read off the blocks that are its times.
 *
 * A routine is a switch over the blocks beneath it and carries no clock of its
 * own, so "when does Workday run" is only answerable by looking at them. The
 * composer shows this the moment a routine is chosen: a question put on one is
 * raised by each of its blocks, so its hours are what is actually being picked.
 */
beforeEach(() => {
  unloadStore();
});

/** A block inside a routine, as the Triggers screen makes one. */
const blockIn = (routineId: string, label: string, time: string) =>
  actions.addBreakSlot(time, 0, label, routineId, 'focus');

describe('routineSpan', () => {
  it('says nothing for a routine with no blocks', () => {
    const work = actions.addRoutine('Workday')!;

    // Not a zero-length span at midnight: a routine with nothing under it does
    // not run from 00:00 to 00:00, it does not run.
    expect(routineSpan(getState(), work.id)).toBeNull();
  });

  it('runs from its earliest block to its latest', () => {
    const work = actions.addRoutine('Workday')!;
    const morning = blockIn(work.id, 'Morning', '09:00');
    blockIn(work.id, 'Afternoon', '14:00');
    actions.updateBreakSlot(morning.id, { hasEndTime: true, endTime: '11:00' });

    const span = routineSpan(getState(), work.id)!;
    expect(span.start).toBe('09:00');
    expect(span.end).toBe('14:00');
    expect(span.blocks).toBe(2);
  });

  it('reads a block with an end time as the stretch it is', () => {
    const work = actions.addRoutine('Workday')!;
    const block = blockIn(work.id, 'Deep work', '09:00');
    actions.updateBreakSlot(block.id, { hasEndTime: true, endTime: '17:30' });

    const span = routineSpan(getState(), work.id)!;
    expect(span.start).toBe('09:00');
    expect(span.end).toBe('17:30');
  });

  it('reads a block with no end time as one moment', () => {
    const meals = actions.addRoutine('Meals')!;
    blockIn(meals.id, 'Dinner', '19:00');

    // The dashboard's schedule invents a length so a block has a bar worth
    // looking at. This answers "when would I be asked", and the honest answer
    // for a point in the day is that one moment.
    const span = routineSpan(getState(), meals.id)!;
    expect(span.start).toBe('19:00');
    expect(span.end).toBe('19:00');
    expect(span.startMin).toBe(span.endMin);
  });

  it('never reads back a span running backwards', () => {
    const sleep = actions.addRoutine('Sleep')!;
    const block = blockIn(sleep.id, 'Asleep', '22:30');
    actions.updateBreakSlot(block.id, { hasEndTime: true, endTime: '06:30' });

    // A block crossing midnight is not a mistake, and saying it ends before it
    // begins would be untrue about a schedule that is fine.
    const span = routineSpan(getState(), sleep.id)!;
    expect(span.endMin).toBeGreaterThanOrEqual(span.startMin);
  });

  it('reads only its own blocks', () => {
    const work = actions.addRoutine('Workday')!;
    const weekend = actions.addRoutine('Weekend')!;
    blockIn(work.id, 'Morning', '09:00');
    blockIn(weekend.id, 'Lie-in', '11:00');

    expect(routineSpan(getState(), work.id)!.end).toBe('09:00');
    expect(blocksOf(getState(), work.id)).toHaveLength(1);
  });
});
