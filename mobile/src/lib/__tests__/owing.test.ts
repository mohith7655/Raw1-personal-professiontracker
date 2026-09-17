import { actions, getState, unloadStore } from '../../store';
import { dueAt, nextDueAhead } from '../deadline';

/**
 * What the journal does with a deadline once it has one.
 *
 * The sheet that collects a deadline is `DueSheet` and is tested where it is
 * used. This is the half underneath: what a record keeps, what changing it
 * takes back off, and what happens to a repeating task when it is ticked.
 *
 * Kept apart from `deadline.test` because none of it is pure — every case here
 * is about the store, and the questions are about what survives a write.
 */
beforeEach(() => {
  unloadStore();
});

describe('what a record keeps of its deadline', () => {
  it('carries the hour, the head start and the repeat with the day', () => {
    const task = actions.addTask('Standup', undefined, undefined, undefined, undefined, {
      due: dueAt('2026-09-18', '09:00'),
      timed: true,
      early: 10,
      repeat: 'weekdays',
      priority: 'high',
    });

    expect(getState().tasks[0]).toMatchObject({
      id: task.id,
      due: dueAt('2026-09-18', '09:00'),
      timed: true,
      early: 10,
      repeat: 'weekdays',
      priority: 'high',
    });
  });

  it('writes none of it on an entry that was given none', () => {
    // Absent rather than present-and-empty, so a record written with no
    // deadline is byte-for-byte what one written before any of this existed
    // looks like. The journal is stored as JSON that people can read.
    actions.addIdea('A shared deck template');
    const idea = getState().ideas[0];

    for (const field of ['due', 'timed', 'early', 'repeat', 'priority', 'remindId', 'earlyId']) {
      expect(idea).not.toHaveProperty(field);
    }
  });

  it('gives an idea the same deadline a task can have', () => {
    // An idea with a deadline is an ordinary thing to want, and having to
    // first decide it was "really a task" in order to give it one is the app
    // asking you to file before you have finished thinking.
    const idea = actions.addIdea('Draft the pricing note', undefined, undefined, undefined, undefined, {
      due: dueAt('2026-09-18'),
      timed: false,
    });

    expect(getState().ideas.find((row) => row.id === idea.id)?.due).toBe(dueAt('2026-09-18'));
  });
});

describe('changing a deadline after the fact', () => {
  it('replaces the whole of it rather than merging over the old one', () => {
    const task = actions.addTask('Send the deck', undefined, undefined, undefined, undefined, {
      due: dueAt('2026-09-18', '09:00'),
      timed: true,
      early: 60,
      repeat: 'weekly',
    });

    // Moved to a plain day. The head start was measured against nine in the
    // morning and the hour is gone, so it goes with it — a merge would leave
    // an alert an hour before a deadline that no longer has an hour.
    actions.setDue(task.id, { due: dueAt('2026-09-20'), timed: false });

    const after = getState().tasks[0];
    expect(after.due).toBe(dueAt('2026-09-20'));
    expect(after.timed).toBe(false);
    expect(after).not.toHaveProperty('early');
    expect(after).not.toHaveProperty('repeat');
  });

  it('takes a deadline off entirely', () => {
    const task = actions.addTask('Send the deck', undefined, undefined, undefined, undefined, {
      due: dueAt('2026-09-18'),
      priority: 'high',
    });

    actions.setDue(task.id, {});

    expect(getState().tasks[0]).not.toHaveProperty('due');
    expect(getState().tasks[0]).not.toHaveProperty('priority');
    // And the words are untouched: this action is about what is owed.
    expect(getState().tasks[0].text).toBe('Send the deck');
  });

  it('works on an idea as well as a task, which is why it is one action', () => {
    const idea = actions.addIdea('Pricing note');

    actions.setDue(idea.id, { due: dueAt('2026-09-18'), timed: false });

    expect(getState().ideas[0].due).toBe(dueAt('2026-09-18'));
  });

  it('keeps the notification ids the scheduler hands back', () => {
    const task = actions.addTask('Send the deck', undefined, undefined, undefined, undefined, {
      due: dueAt('2026-09-18', '09:00'),
      timed: true,
      early: 30,
    });

    // Two notifications, two ids, and either can arrive on its own — the
    // early alert is armed before the deadline's own. See `armDeadline`.
    actions.attachDeadlineReminder(task.id, undefined, 'early-1');
    actions.attachDeadlineReminder(task.id, 'due-1');

    expect(getState().tasks[0]).toMatchObject({ remindId: 'due-1', earlyId: 'early-1' });
  });
});

describe('ticking off a task that repeats', () => {
  it('leaves the one that was done, and starts the next', () => {
    // Not a row that un-ticks itself: the one you did is a thing that
    // happened and stays done. What comes back is a new task on the next
    // date, which is the only shape that leaves a history of a daily habit.
    const task = actions.addTask('Standup', undefined, undefined, undefined, undefined, {
      due: dueAt('2026-09-18', '09:00'),
      timed: true,
      repeat: 'weekdays',
      early: 10,
    });

    const again = actions.toggleTask(task.id);

    expect(again).not.toBeNull();
    expect(getState().tasks).toHaveLength(2);
    expect(getState().tasks.find((t) => t.id === task.id)?.done).toBe(true);
    expect(again).toMatchObject({
      text: 'Standup',
      done: false,
      repeat: 'weekdays',
      timed: true,
      early: 10,
      due: nextDueAhead(dueAt('2026-09-18', '09:00'), 'weekdays'),
    });
  });

  it('gives the new one no notifications of its own yet', () => {
    // The old row's belong to the old row. Left on it they would be cancelled
    // twice and armed never — `settleTask` arms the new one.
    const task = actions.addTask('Standup', undefined, undefined, undefined, undefined, {
      due: dueAt('2026-09-18', '09:00'),
      timed: true,
      repeat: 'daily',
      remindId: 'due-1',
      earlyId: 'early-1',
    });

    const again = actions.toggleTask(task.id)!;

    expect(again).not.toHaveProperty('remindId');
    expect(again).not.toHaveProperty('earlyId');
  });

  it('mints nothing when a repeat is reopened', () => {
    // Otherwise correcting a mis-tap would leave a second copy behind.
    const task = actions.addTask('Standup', undefined, undefined, undefined, undefined, {
      due: dueAt('2026-09-18', '09:00'),
      repeat: 'daily',
    });
    actions.toggleTask(task.id);
    const count = getState().tasks.length;

    expect(actions.toggleTask(task.id)).toBeNull();
    expect(getState().tasks).toHaveLength(count);
  });

  it('mints nothing from a repeat with no deadline to move', () => {
    const task = actions.addTask('Standup', undefined, undefined, undefined, undefined, {
      repeat: 'daily',
    });

    expect(actions.toggleTask(task.id)).toBeNull();
    expect(getState().tasks).toHaveLength(1);
  });

  it('leaves an ordinary task exactly as it always was', () => {
    const task = actions.addTask('Send the deck');

    expect(actions.toggleTask(task.id)).toBeNull();
    expect(getState().tasks).toHaveLength(1);
    expect(getState().tasks[0].done).toBe(true);
  });
});
