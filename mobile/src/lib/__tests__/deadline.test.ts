import {
  END_OF_DAY,
  byUrgency,
  dayLabel,
  dueAt,
  dueLabel,
  dueTone,
  earlyAt,
  earlyLabel,
  hasHour,
  nextDue,
  nextDueAhead,
  overdueBy,
  owedLabel,
  remindAt,
  splitDue,
} from '../deadline';
import { clockLabel } from '../date';
import type { Task } from '../../types';

/**
 * When a thing is owed, and how that reads.
 *
 * Every judgement here is made in three places at once — the row in the list,
 * the notification, and the chip on the composer — so it lives in one pure
 * function each. Two screens disagreeing about whether a task is overdue is
 * the app telling you two different things about one task.
 */

const NOW = new Date('2026-09-15T14:30:00').getTime();
const at = (iso: string) => new Date(iso).getTime();

describe('a day and an hour as one moment', () => {
  it('lands at the end of the day when no hour was given', () => {
    expect(splitDue(dueAt('2026-09-18')).time).toBe(END_OF_DAY);
  });

  it('keeps the hour that was given', () => {
    expect(splitDue(dueAt('2026-09-18', '09:15'))).toEqual({
      date: '2026-09-18',
      time: '09:15',
    });
  });
});

describe('how a deadline stands against the clock', () => {
  it('tells apart the four states a list has to draw differently', () => {
    expect(dueTone(at('2026-09-15T09:00:00'), NOW)).toBe('overdue');
    expect(dueTone(at('2026-09-15T18:00:00'), NOW)).toBe('today');
    expect(dueTone(at('2026-09-17T09:00:00'), NOW)).toBe('soon');
    expect(dueTone(at('2026-09-30T09:00:00'), NOW)).toBe('later');
  });

  it('counts a deadline earlier today as overdue, not as today', () => {
    // "Due today" on something you have already missed is the app being
    // polite about a fact it knows.
    expect(dueTone(at('2026-09-15T14:29:00'), NOW)).toBe('overdue');
  });
});

describe('saying a deadline out loud', () => {
  it('is relative while relative is the clearer of the two', () => {
    // The hour is said the way the dial that sets it says it, because that
    // dial carries an AM/PM switch — see `clockLabel`.
    expect(dueLabel(at('2026-09-15T17:00:00'), NOW)).toBe('Today · 5:00 PM');
    expect(dueLabel(at('2026-09-16T09:00:00'), NOW)).toBe('Tomorrow · 9:00 AM');
    expect(dueLabel(at('2026-09-18T09:00:00'), NOW)).toBe('Fri · 9:00 AM');
  });

  it('goes absolute once the day of the week stops meaning anything', () => {
    expect(dueLabel(at('2026-10-02T09:00:00'), NOW)).toBe('2 Oct · 9:00 AM');
  });

  it('leaves out an hour nobody chose', () => {
    // Everything would otherwise read 6:00 PM, which implies a decision that
    // was the app's.
    expect(dueLabel(dueAt('2026-09-16'), NOW)).toBe('Tomorrow');
  });

  it('says how late rather than when, once it is late', () => {
    expect(dueLabel(at('2026-09-15T12:30:00'), NOW)).toBe('2 hrs late');
    expect(dueLabel(at('2026-09-13T12:30:00'), NOW)).toBe('2 days late');
  });
});

describe('how late something is', () => {
  it('uses the coarsest unit that still says something', () => {
    expect(overdueBy(at('2026-09-15T14:20:00'), NOW)).toBe('10 mins');
    expect(overdueBy(at('2026-09-15T11:30:00'), NOW)).toBe('3 hrs');
    expect(overdueBy(at('2026-09-14T11:30:00'), NOW)).toBe('1 day');
  });

  it('has nothing to say about something not yet late', () => {
    expect(overdueBy(at('2026-09-16T11:30:00'), NOW)).toBe('');
  });
});

describe('the order a list of things owed is read in', () => {
  const task = (over: Partial<Task>): Task => ({
    id: over.id ?? 't',
    ts: NOW,
    text: over.text ?? 'x',
    done: false,
    ...over,
  });

  it('puts what is owed soonest first', () => {
    const sorted = [
      task({ id: 'later', due: at('2026-09-20T09:00:00') }),
      task({ id: 'now', due: at('2026-09-15T09:00:00') }),
    ].sort(byUrgency);

    expect(sorted.map((t) => t.id)).toEqual(['now', 'later']);
  });

  it('breaks a tie on how much it matters', () => {
    const due = at('2026-09-16T09:00:00');
    const sorted = [
      task({ id: 'low', due, priority: 'low' }),
      task({ id: 'high', due, priority: 'high' }),
    ].sort(byUrgency);

    expect(sorted.map((t) => t.id)).toEqual(['high', 'low']);
  });

  it('leaves the undated at the end, whatever their priority', () => {
    // An undated task is not urgent by virtue of having been typed recently,
    // and sorting it among the dated ones stops the list being a list of what
    // is next.
    const sorted = [
      task({ id: 'undated', priority: 'high' }),
      task({ id: 'dated', due: at('2026-09-30T09:00:00') }),
    ].sort(byUrgency);

    expect(sorted.map((t) => t.id)).toEqual(['dated', 'undated']);
  });
});

describe('when to announce a deadline', () => {
  it('announces it on the hour itself', () => {
    // Not "half an hour before": the app does not know how long the thing
    // takes, and a nudge at an hour nobody chose trains you to ignore the
    // ones at hours you did.
    const due = at('2026-09-16T09:00:00');
    expect(remindAt(due, NOW)?.getTime()).toBe(due);
  });

  it('arms nothing for a deadline already passed, or never set', () => {
    expect(remindAt(at('2026-09-15T09:00:00'), NOW)).toBeNull();
    expect(remindAt(undefined, NOW)).toBeNull();
  });
});

describe('whether the hour on a deadline is one somebody chose', () => {
  it('takes the record at its word where it says', () => {
    // Six in the evening, deliberately picked. The old rule could not hold
    // this: it read the clock back and called anything on `END_OF_DAY` an
    // hour nobody had given.
    expect(hasHour({ due: dueAt('2026-09-18', END_OF_DAY), timed: true })).toBe(true);
    expect(hasHour({ due: dueAt('2026-09-18', '09:15'), timed: false })).toBe(false);
  });

  it('falls back to the old reading for a record filed before the field', () => {
    expect(hasHour({ due: dueAt('2026-09-18') })).toBe(false);
    expect(hasHour({ due: dueAt('2026-09-18', '09:15') })).toBe(true);
  });

  it('is never true of something with no deadline at all', () => {
    expect(hasHour({})).toBe(false);
    expect(hasHour({ timed: true })).toBe(false);
  });

  it('is what keeps an invented hour out of the label', () => {
    const owed = { due: dueAt('2026-09-16'), timed: false };
    expect(owedLabel(owed, NOW)).toBe('Tomorrow');
    expect(owedLabel({ ...owed, timed: true }, NOW)).toBe('Tomorrow · 6:00 PM');
  });
});

describe('the head start on a deadline', () => {
  it('says each offset the way it reads on a row', () => {
    expect(earlyLabel(undefined)).toBe('No early alert');
    expect(earlyLabel(0)).toBe('No early alert');
    expect(earlyLabel(10)).toBe('10 mins before');
    expect(earlyLabel(60)).toBe('1 hour before');
    expect(earlyLabel(120)).toBe('2 hours before');
    expect(earlyLabel(1440)).toBe('A day before');
  });

  it('lands the asked-for number of minutes before the hour', () => {
    const due = at('2026-09-16T09:00:00');
    expect(earlyAt({ due, early: 30 }, NOW)?.getTime()).toBe(at('2026-09-16T08:30:00'));
  });

  it('arms nothing when none was asked for', () => {
    expect(earlyAt({ due: at('2026-09-16T09:00:00') }, NOW)).toBeNull();
    expect(earlyAt({ early: 30 }, NOW)).toBeNull();
  });

  it('arms nothing once the head start has already been eaten', () => {
    // A task due in ten minutes with an hour's warning on it has nothing left
    // to warn about, and firing both within a minute of each other is two
    // notifications saying one thing.
    expect(earlyAt({ due: at('2026-09-15T14:40:00'), early: 60 }, NOW)).toBeNull();
  });
});

describe('a deadline that comes back round', () => {
  it('steps off the deadline rather than off now', () => {
    // A weekly thing ticked off two days late still comes back on its day.
    expect(nextDue(at('2026-09-14T09:00:00'), 'weekly')).toBe(at('2026-09-21T09:00:00'));
  });

  it('skips the weekend for a weekday repeat', () => {
    // Friday and Saturday both land on Monday: "every day" said about work
    // does not mean a standup on Sunday morning.
    expect(nextDue(at('2026-09-18T09:00:00'), 'weekdays')).toBe(at('2026-09-21T09:00:00'));
    expect(nextDue(at('2026-09-19T09:00:00'), 'weekdays')).toBe(at('2026-09-21T09:00:00'));
    expect(nextDue(at('2026-09-17T09:00:00'), 'weekdays')).toBe(at('2026-09-18T09:00:00'));
  });

  it('moves a month and a year by the calendar', () => {
    expect(nextDue(at('2026-09-30T09:00:00'), 'monthly')).toBe(at('2026-10-30T09:00:00'));
    expect(nextDue(at('2026-09-30T09:00:00'), 'yearly')).toBe(at('2027-09-30T09:00:00'));
  });

  it('steps a custom interval by its selected unit', () => {
    expect(nextDue(at('2026-09-14T09:00:00'), { every: 2, unit: 'week' })).toBe(
      at('2026-09-28T09:00:00'),
    );
    expect(nextDue(at('2026-09-30T09:00:00'), { every: 3, unit: 'month' })).toBe(
      at('2026-12-30T09:00:00'),
    );
  });

  it('skips past every occurrence the clock has already gone by', () => {
    // A daily thing ignored for a fortnight would otherwise come back due a
    // fortnight ago — a notification the OS refuses to schedule and a row
    // that opens already overdue.
    expect(nextDueAhead(at('2026-09-01T09:00:00'), 'daily', NOW)).toBe(
      at('2026-09-16T09:00:00'),
    );
  });
});

describe('the day on a due sheet', () => {
  it('says the two days people do not read as dates', () => {
    expect(dayLabel('2026-09-15', NOW)).toBe('Today');
    expect(dayLabel('2026-09-16', NOW)).toBe('Tomorrow');
  });

  it('spells the rest out, weekday and all', () => {
    expect(dayLabel('2026-09-18', NOW)).toBe('Fri, 18 Sep');
  });
});


/**
 * A stored hour, said the way the dial that set it says it.
 *
 * Display only: everything is stored and compared as 24-hour `HH:MM`, which is
 * what sorts and what the notification scheduler takes. This is the last step
 * before a time reaches a deadline's screen, where the picker behind it is a
 * clock face with an AM/PM switch on it.
 */
describe('an hour on a clock face', () => {
  it('says the halves of the day apart', () => {
    expect(clockLabel('09:00')).toBe('9:00 AM');
    expect(clockLabel('17:00')).toBe('5:00 PM');
    expect(clockLabel('21:30')).toBe('9:30 PM');
  });

  it('calls midnight and noon twelve, not nought', () => {
    // A dial has no zero on it.
    expect(clockLabel('00:00')).toBe('12:00 AM');
    expect(clockLabel('00:15')).toBe('12:15 AM');
    expect(clockLabel('12:00')).toBe('12:00 PM');
    expect(clockLabel('12:45')).toBe('12:45 PM');
  });

  it('keeps the minutes padded, because a clock does', () => {
    expect(clockLabel('07:05')).toBe('7:05 AM');
  });

  it('hands back anything that is not an hour untouched', () => {
    expect(clockLabel('')).toBe('');
    expect(clockLabel('nonsense')).toBe('nonsense');
  });
});
