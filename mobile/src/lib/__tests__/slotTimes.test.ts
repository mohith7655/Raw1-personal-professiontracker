import { checkPoints, dayParts, slotAtTime, slotOf, slotSeenId, slotStarts } from '../prompts';
import { anchorExists, askTime } from '../asks';
import { fromMinutes, minutesOfDay } from '../date';
import { actions, answeredOn, getState, unloadStore } from '../../store';
import { DEFAULT_SLOT_TIMES, MAX_DAY_PARTS } from '../../types';
import { dayKey } from '../date';

/**
 * When each part of the day begins, as the reader set it.
 *
 * The five parts used to be fixed in the code — morning at four, midday at
 * eleven — which is a claim about the reader's day rather than a fact about
 * it. They are what a check-in is scheduled against, so moving one moves when
 * that check-in is due and which part of the rail an entry sits under, not
 * merely where a tick is drawn.
 */
beforeEach(() => {
  unloadStore();
});

const at = (time: string) => new Date(`2026-09-03T${time}:00`);

describe('the hours a day is divided at', () => {
  it('starts on the hours the app assumed before anyone could say otherwise', () => {
    const starts = slotStarts(getState());
    expect(Object.fromEntries(starts.map(([slot, min]) => [slot, min]))).toEqual({
      morning: 4 * 60,
      midday: 11 * 60,
      afternoon: 16 * 60,
      evening: 19 * 60,
      night: 22 * 60,
    });
  });

  it('reads a journal written before any of this exactly as it did', () => {
    // Nothing is migrated: absent means the hours above.
    expect(getState().slotTimes).toBeUndefined();
    expect(slotOf(at('09:00'), getState())).toBe('morning');
    expect(slotOf(at('12:00'), getState())).toBe('midday');
    expect(slotOf(at('23:00'), getState())).toBe('night');
  });

  it('puts the small hours in the night before, not in a morning yet to start', () => {
    // The last slot of a day is the one that crosses midnight.
    expect(slotOf(at('01:00'), getState())).toBe('night');
  });

  it('moves the part of the day when its hour is moved', () => {
    actions.setSlotTime('morning', '06:00');

    // 05:00 was morning and is now still the night before it.
    expect(slotOf(at('05:00'), getState())).toBe('night');
    expect(slotOf(at('06:30'), getState())).toBe('morning');
  });

  it('moves one hour without touching the other four', () => {
    actions.setSlotTime('evening', '18:00');

    // The first edit writes the whole list out — see `dayParts` — so what is
    // checked is the hour that moved and the four that did not, rather than
    // the shape it happens to be stored in.
    expect(slotOf(at('18:30'), getState())).toBe('evening');
    // Midday still begins where it did.
    expect(slotOf(at('12:00'), getState())).toBe('midday');
  });

  it('files an entry under the part of the day the reader says it falls in', () => {
    expect(slotAtTime('05:00', getState())).toBe('morning');
    actions.setSlotTime('morning', '06:00');
    expect(slotAtTime('05:00', getState())).toBe('night');
  });

  it('reads the hours in order however they were set', () => {
    // Nothing stops someone putting a later part earlier, and the lookup reads
    // them in order rather than answering nonsense.
    actions.setSlotTime('midday', '03:00');
    const starts = slotStarts(getState());
    expect(starts.map(([, min]) => min)).toEqual([...starts.map(([, min]) => min)].sort((a, b) => a - b));
    expect(slotOf(at('03:30'), getState())).toBe('midday');
  });

  it('draws the rail on the hours that were set', () => {
    actions.setSlotTime('morning', '06:00');

    const rail = checkPoints(getState(), at('12:00'));
    const morning = rail.find((point) => point.key === 'slot:morning')!;
    expect(morning.time).toBe('06:00');
  });

  it('keeps the defaults available for anything that has no journal to read', () => {
    expect(DEFAULT_SLOT_TIMES.morning).toBe('04:00');
    expect(slotOf(at('09:00'))).toBe('morning');
  });
});

/**
 * The parts of the day, once they are the reader's to shape.
 *
 * Five was never right, only what the app shipped with — somebody who works
 * nights has no use for those words in that order. So they can be renamed,
 * added to and removed, and the ids they are filed against stay put.
 */
describe('shaping the parts of the day', () => {
  const at = (time: string) => new Date(`2026-09-03T${time}:00`);
  const labels = () => dayParts(getState()).map((p) => p.label);

  it('starts as the five, in clock order', () => {
    expect(labels()).toEqual(['Morning', 'Midday', 'Afternoon', 'Evening', 'Night']);
  });

  it('renames one without touching the rest', () => {
    actions.renameDayPart('morning', 'First thing');

    expect(labels()).toEqual(['First thing', 'Midday', 'Afternoon', 'Evening', 'Night']);
  });

  it('keeps what was already answered under a renamed part', () => {
    actions.markAnswered(slotSeenId('morning'));
    actions.renameDayPart('morning', 'First thing');

    // The id is what a check-in is filed against, and renaming never moves it.
    expect(answeredOn(getState(), dayKey())).toContain('slot:morning');
    expect(dayParts(getState())[0].id).toBe('morning');
  });

  it('adds one, and puts it where its hour says', () => {
    actions.addDayPart('Mid-afternoon', '14:30');

    expect(labels()).toEqual([
      'Morning',
      'Midday',
      'Mid-afternoon',
      'Afternoon',
      'Evening',
      'Night',
    ]);
  });

  it('divides the day by the part that was added', () => {
    const made = actions.addDayPart('Mid-afternoon', '14:30')!;

    expect(slotOf(at('14:00'), getState())).toBe('midday');
    expect(slotOf(at('15:00'), getState())).toBe(made.id);
  });

  it('gives a new part an id of its own, not its name', () => {
    const one = actions.addDayPart('Break', '10:00')!;
    const two = actions.addDayPart('Break', '15:00')!;

    // Two parts may share a name; renaming one must never move the other's
    // answered check-ins onto it.
    expect(one.id).not.toBe(two.id);
  });

  it('refuses to add past what the rail can hold', () => {
    for (let i = 0; i < 10; i += 1) actions.addDayPart(`Part ${i}`, '12:00');

    expect(dayParts(getState())).toHaveLength(MAX_DAY_PARTS);
  });

  it('refuses a part with no name', () => {
    expect(actions.addDayPart('   ', '12:00')).toBeNull();
    expect(dayParts(getState())).toHaveLength(5);
  });

  it('removes one', () => {
    actions.removeDayPart('midday');

    expect(labels()).toEqual(['Morning', 'Afternoon', 'Evening', 'Night']);
  });

  it('never removes the last one', () => {
    for (const id of ['morning', 'midday', 'afternoon', 'evening']) actions.removeDayPart(id);
    actions.removeDayPart('night');

    // A day divided into nothing has no rail to draw and no check-in to open.
    expect(dayParts(getState())).toHaveLength(1);
  });

  it('leaves a renamed part still drawn on the rail', () => {
    actions.renameDayPart('morning', 'First thing');

    const rail = checkPoints(getState(), at('12:00'));
    expect(rail.find((p) => p.key === 'slot:morning')?.label).toBe('First thing');
  });
});

/**
 * A question can be hung off a part of the day.
 *
 * The parts are the frame the rest of the day is described against — "after
 * lunch", "in the evening" — so a question that belongs to one should say so
 * rather than copying the hour it happens to start at today. Retiming the part
 * then moves the question with it, which is the whole point of hanging one
 * thing off another.
 */
describe('a question hung off a part of the day', () => {
  it('is asked at the hour of that part, and moves when the hour does', () => {
    const part = dayParts(getState()).find((p) => p.label === 'Midday')!;
    const ask = actions.addAsk('What did you eat?', '20:00', 'idea');
    actions.updateAsk(ask.id, { anchor: { kind: 'part', ref: part.id, offset: 30 } });

    expect(askTime(getState(), getState().asks[0])).toBe(fromMinutes(minutesOfDay(part.time) + 30));

    actions.setSlotTime(part.id, '13:00');
    expect(askTime(getState(), getState().asks[0])).toBe('13:30');
  });

  it('stands still at the hour it last had once the part is gone', () => {
    const made = actions.addDayPart('Second lunch', '13:30')!;
    const ask = actions.addAsk('What did you eat?', '20:00', 'idea');
    actions.updateAsk(ask.id, { anchor: { kind: 'part', ref: made.id, offset: 0 } });
    expect(askTime(getState(), getState().asks[0])).toBe('13:30');

    actions.removeDayPart(made.id);

    // The anchor points at nothing, so the question falls back to its own
    // stored hour — which `settleAsks` has been keeping in step with the part
    // all along. Deleting a part of the day leaves the questions hung off it
    // where they were, rather than sending them back to an hour they were
    // moved off weeks ago.
    expect(anchorExists(getState(), getState().asks[0].anchor!)).toBe(false);
    expect(askTime(getState(), getState().asks[0])).toBe('13:30');
  });
});
