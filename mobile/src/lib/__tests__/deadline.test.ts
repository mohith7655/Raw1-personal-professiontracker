import {
  END_OF_DAY,
  byUrgency,
  dueAt,
  dueLabel,
  dueTone,
  overdueBy,
  remindAt,
  splitDue,
} from '../deadline';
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
    expect(dueLabel(at('2026-09-15T17:00:00'), NOW)).toBe('Today · 17:00');
    expect(dueLabel(at('2026-09-16T09:00:00'), NOW)).toBe('Tomorrow · 09:00');
    expect(dueLabel(at('2026-09-18T09:00:00'), NOW)).toBe('Fri · 09:00');
  });

  it('goes absolute once the day of the week stops meaning anything', () => {
    expect(dueLabel(at('2026-10-02T09:00:00'), NOW)).toBe('2 Oct · 09:00');
  });

  it('leaves out an hour nobody chose', () => {
    // Everything would otherwise read 18:00, which implies a decision that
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
