import { inbox } from '../inbox';
import { dayKey } from '../date';
import { actions, getState, unloadStore } from '../../store';

/**
 * Which day the bell is about.
 *
 * It used to reach back a week, and a week of missed hours reads as a backlog
 * rather than as a prompt — yesterday's four check-ins sat above today's two on
 * a list that is read top down. Now the list is today, and the two kinds that
 * are never dated today are carried onto it rather than dropped: a task written
 * on Monday and still open is a thing waiting now, and it has nowhere else to
 * be seen.
 *
 * Counts are never asserted outright: what is on the list depends on the hour
 * the suite runs. These are about the day each row is filed under.
 */

beforeEach(() => {
  unloadStore();
});

const daysBack = (n: number) => {
  const at = new Date();
  at.setDate(at.getDate() - n);
  return dayKey(at);
};

/**
 * Dates the journal well before today.
 *
 * The list never reaches back past the first thing written in it — otherwise a
 * fresh install opens on days the app was never there for — so a test about
 * reaching back has to give it something to reach back to.
 */
const anchor = () => actions.addMeal('Anchor', undefined, daysBack(5));

describe('the day the bell is about', () => {
  it('files every row under today, however far back the journal goes', () => {
    anchor();
    // A row that is on the list whatever the hour, so the assertion below is
    // about the dates rather than about when the suite happened to run. It is
    // also the row most likely to carry an older date: it was written on one.
    actions.addTask('Post the letter', daysBack(1));

    const items = inbox(getState());

    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.date === dayKey())).toBe(true);
  });

  it('never sends a check-in back to a day that has finished', () => {
    anchor();

    // The one row that reopens something. Yesterday's missed hours used to be
    // listed and used to reopen yesterday; answering them is archaeology, and
    // the day rail already carries the mark.
    for (const item of inbox(getState())) {
      if (item.target) expect(item.target.date).toBe(dayKey());
    }
  });
});

/**
 * Every row is a way back in, so a row that opens nothing is worse than no row
 * at all: it wears a count, it cannot be answered, and pressing it closes the
 * sheet and leaves you where you were.
 */
describe('rows that could never be answered', () => {
  it('leaves out a check-in with nothing to ask', () => {
    anchor();

    // The app's own hours ask nothing — `slotQuestions` is empty by
    // construction — so a missed morning has no question standing open.
    expect(inbox(getState()).some((item) => item.kind === 'check-in')).toBe(false);
  });

  it('lists the hour once a question of the user’s own stands on it', () => {
    anchor();
    // Due at midnight, so it is behind whatever hour the suite runs at.
    actions.addAsk('How did the morning go?', '00:01', 'idea');

    const rows = inbox(getState());

    expect(rows.some((item) => item.title === 'How did the morning go?')).toBe(true);
    // And it says what it will ask, because the row is the question.
    expect(rows.find((item) => item.title === 'How did the morning go?')?.detail).toBe(
      'How did the morning go?',
    );
  });
});

describe('the kinds that are never dated today', () => {
  it('carries an open task from an earlier day onto today', () => {
    anchor();
    actions.addTask('Post the letter', daysBack(1));

    const task = inbox(getState()).find((item) => item.title === 'Post the letter');

    expect(task).toBeDefined();
    expect(task?.date).toBe(dayKey());
    // Its real age is said on its own line rather than by a heading for a day
    // that has finished.
    expect(task?.detail).toMatch(/still open/);
  });

  it('gives a carried-over task no hour, so it settles under the day it interrupts', () => {
    anchor();
    actions.addTask('Post the letter', daysBack(1));

    const items = inbox(getState());
    const task = items.find((item) => item.title === 'Post the letter');

    // The hour it was written is not an hour of today, and the sort puts the
    // clockless rows last for exactly that reason.
    expect(task?.time).toBeUndefined();
    expect(items[items.length - 1]?.title).toBe('Post the letter');
  });

  it('still drops a task older than the window', () => {
    anchor();
    actions.addTask('Ancient errand', daysBack(30));

    expect(inbox(getState()).some((item) => item.title === 'Ancient errand')).toBe(false);
  });
});
