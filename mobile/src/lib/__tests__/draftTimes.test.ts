import { draftTimes } from '../asks';
import { actions, getState, unloadStore } from '../../store';

/**
 * When a question being written would actually be asked.
 *
 * The form asks in pieces — an anchor and a lag, or a routine and which of its
 * blocks and how long after each — and every piece is legible while the answer
 * they add up to is not. "15 min, after, every block" is three correct
 * settings and no idea when the phone will buzz.
 */
beforeEach(() => {
  unloadStore();
});

describe('the hour a question in the form would fire at', () => {
  it('is the hour itself when nothing is hung off anything', () => {
    expect(draftTimes(getState(), { raisedBy: 'time', time: '08:30' })).toEqual(['08:30']);
  });

  it('adds the lag to whatever the question hangs off', () => {
    const first = actions.addAsk('How did you sleep?', '07:30', 'sleep')!;

    expect(
      draftTimes(getState(), {
        raisedBy: 'time',
        anchor: { kind: 'ask', ref: first.id, offset: 15 },
        time: '00:00',
      }),
    ).toEqual(['07:45']);
  });

  it('reads a negative lag as before it', () => {
    const first = actions.addAsk('How did you sleep?', '07:30', 'sleep')!;

    expect(
      draftTimes(getState(), {
        raisedBy: 'time',
        anchor: { kind: 'ask', ref: first.id, offset: -45 },
        time: '00:00',
      }),
    ).toEqual(['06:45']);
  });

  it('holds inside the day rather than wrapping round it', () => {
    // An hour before 00:30 is 23:30 the night before; wrapping would file it
    // at the far end of the same day, after the thing it comes before.
    const early = actions.addAsk('Awake?', '00:30', 'sleep')!;

    expect(
      draftTimes(getState(), {
        raisedBy: 'time',
        anchor: { kind: 'ask', ref: early.id, offset: -60 },
        time: '00:00',
      }),
    ).toEqual(['00:00']);
  });

  it('gives one hour per block of a routine, in order', () => {
    const evening = actions.addRoutine('Evening')!;
    actions.addBreakSlot('22:00', 0, 'Wind down', evening.id, 'personal');
    actions.addBreakSlot('19:30', 0, 'Dinner', evening.id, 'break');

    expect(
      draftTimes(getState(), { raisedBy: 'routine', routineId: evening.id, blockAfter: 15 }),
    ).toEqual(['19:45', '22:15']);
  });

  it('narrows to the blocks that were picked', () => {
    const evening = actions.addRoutine('Evening')!;
    const dinner = actions.addBreakSlot('19:30', 0, 'Dinner', evening.id, 'break');
    actions.addBreakSlot('22:00', 0, 'Wind down', evening.id, 'personal');

    expect(
      draftTimes(getState(), {
        raisedBy: 'routine',
        routineId: evening.id,
        blockIds: [dinner.id],
        blockAfter: 15,
      }),
    ).toEqual(['19:45']);
  });

  it('counts an "after" from the end of a block that is a stretch', () => {
    // The whole of the complaint: a working day of 07:30 - 16:30, "10 min
    // after", reading as 07:40 - a question about the day's work asked ten
    // minutes into it.
    const work = actions.addRoutine('Work')!;
    const day = actions.addBreakSlot('07:30', 0, 'RAI', work.id, 'focus');
    actions.updateBreakSlot(day.id, { endTime: '16:30', hasEndTime: true });

    expect(
      draftTimes(getState(), { raisedBy: 'routine', routineId: work.id, blockAfter: 10 }),
    ).toEqual(['16:40']);
  });

  it('counts a "before" from the start of the same block', () => {
    // The other edge, because that is what anticipating a period means.
    const work = actions.addRoutine('Work')!;
    const day = actions.addBreakSlot('07:30', 0, 'RAI', work.id, 'focus');
    actions.updateBreakSlot(day.id, { endTime: '16:30', hasEndTime: true });

    expect(
      draftTimes(getState(), { raisedBy: 'routine', routineId: work.id, blockAfter: -10 }),
    ).toEqual(['07:20']);
  });

  it('leaves a block with no end where it was, on either side', () => {
    // A moment has one edge, so nothing about it moved.
    const evening = actions.addRoutine('Evening')!;
    actions.addBreakSlot('19:30', 0, 'Dinner', evening.id, 'break');

    expect(
      draftTimes(getState(), { raisedBy: 'routine', routineId: evening.id, blockAfter: 10 }),
    ).toEqual(['19:40']);
    expect(
      draftTimes(getState(), { raisedBy: 'routine', routineId: evening.id, blockAfter: -10 }),
    ).toEqual(['19:20']);
  });

  it('asks when the block comes round where no lag was picked', () => {
    // Zero has no sign and so cannot say which edge it means. It is stored as
    // "no lag at all", and that has always meant the moment the block's own
    // nudge arrives at.
    const work = actions.addRoutine('Work')!;
    const day = actions.addBreakSlot('07:30', 0, 'RAI', work.id, 'focus');
    actions.updateBreakSlot(day.id, { endTime: '16:30', hasEndTime: true });

    expect(draftTimes(getState(), { raisedBy: 'routine', routineId: work.id })).toEqual(['07:30']);
  });

  it('orders every block by the hour it lands on, not by the block', () => {
    // Once an "after" counts from the end, a long block early in the day is
    // asked later than a short one after it.
    const work = actions.addRoutine('Work')!;
    const day = actions.addBreakSlot('07:30', 0, 'RAI', work.id, 'focus');
    actions.updateBreakSlot(day.id, { endTime: '16:30', hasEndTime: true });
    actions.addBreakSlot('12:00', 0, 'Lunch', work.id, 'break');

    expect(
      draftTimes(getState(), { raisedBy: 'routine', routineId: work.id, blockAfter: 10 }),
    ).toEqual(['12:10', '16:40']);
  });

  it('says nothing for a routine with no blocks, which fires never', () => {
    const empty = actions.addRoutine('Empty')!;

    expect(draftTimes(getState(), { raisedBy: 'routine', routineId: empty.id })).toEqual([]);
  });

  it('says nothing for a place, which fires when you cross the fence', () => {
    expect(draftTimes(getState(), { raisedBy: 'place', time: '08:30' })).toEqual([]);
  });

  it('says nothing where the thing it hangs off is gone', () => {
    expect(
      draftTimes(getState(), {
        raisedBy: 'time',
        anchor: { kind: 'ask', ref: 'deleted', offset: 15 },
        time: '00:00',
      }),
    ).toEqual([]);
  });
});
