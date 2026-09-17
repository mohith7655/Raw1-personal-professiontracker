import {
  agreed,
  asKind,
  asking,
  blocking,
  countLine,
  dueSpoken,
  entriesOf,
  fileSorted,
  owedAt,
  owedDeadlines,
  refused,
  reviewed,
  sortedOf,
  toggleTag,
  withCategory,
  withTags,
  filingSaid,
  withFilingSaid,
  without,
  worthSorting,
  type Sorted,
} from '../sorted';
import type { Segment } from '../segment';
import type { Tag } from '../../types';
import { actions, getState, unloadStore } from '../../store';

/**
 * A whole spoken update, reviewed and filed as the several things it was.
 *
 * What is under test is mostly what is *not* asked. The per-kind intake asks a
 * meeting who it was with and a task when it is owed, because it was started by
 * somebody saying one word. A paragraph that already said both has answered
 * them, and asking anyway is the app not listening — which is the failure this
 * whole module exists to end. So: the filing is asked once for all of them, a
 * deadline is asked for only where one was promised and not given, and nothing
 * else is asked at all.
 */

const NOW = new Date('2026-09-16T14:30:00');
const at = (iso: string) => new Date(iso).getTime();

let seq = 0;
const seg = (over: Partial<Segment> & { text: string }): Segment => ({
  id: `s${(seq += 1)}`,
  type: 'idea',
  ...over,
});

/** The paragraph from the bug this replaced, as the sorter comes back with it. */
const UPDATE = (): Sorted =>
  sortedOf([
    seg({ type: 'meeting', text: 'Caught up with Raman', with: 'Raman', setting: 'work' }),
    seg({ type: 'task', text: 'Update the UI and the idea section', due: at('2026-09-16T17:30:00') }),
    seg({ type: 'reference', text: 'The IR time queue app' }),
  ]);

describe('telling an update from an instruction', () => {
  it('sorts a paragraph', () => {
    expect(
      worthSorting(
        'I just had a meeting with Raman and he asked me to update the UI and the idea section, deadline is three hours from now',
      ),
    ).toBe(true);
  });

  it('leaves one line to the acts that already handle it', () => {
    // "Remind me to call the dentist" is an instruction, and a sorter handed
    // one would file it as an idea.
    expect(worthSorting('remind me to call the dentist')).toBe(false);
    expect(worthSorting('log a meeting')).toBe(false);
  });

  it('never sorts a question about the journal', () => {
    expect(
      worthSorting('what have I got left to do today and how many steps have I done so far'),
    ).toBe(false);
    expect(worthSorting('how much water have I had today, and how did I sleep last night')).toBe(
      false,
    );
  });

  it('never sorts an instruction about the records themselves', () => {
    // "Remove all the tasks which are due, every single one is completed" was
    // sorted into an idea and a task. Somebody asking the journal to clear
    // itself out got two more rows in it — the worst way to be misunderstood,
    // because the thing they wanted gone grew.
    expect(
      worthSorting(
        'Remove all the tasks which are due. Every single task is completed, remove all of them.',
      ),
    ).toBe(false);
    expect(worthSorting('delete all the entries from yesterday, none of them are any use')).toBe(
      false,
    );
    expect(worthSorting('mark all the tasks as complete, I finished every one of them today')).toBe(
      false,
    );
  });

  it('still sorts an update that merely contains those words', () => {
    // The verb and the noun both have to be there. "Clear the media files" is
    // a task, and this is a person describing an afternoon.
    expect(
      worthSorting(
        'I met Nikhil and my task would be to clear the media files off the shared drive before Friday',
      ),
    ).toBe(true);
  });

  it('leaves the instructions that have acts of their own', () => {
    expect(
      worthSorting('tick off the dentist thing and the one about the car, both of those are done'),
    ).toBe(false);
    expect(worthSorting('ask me my questions for today, I want to go through all of them')).toBe(
      false,
    );
  });
});

describe('what it asks, and what it does not', () => {
  it('shows the list back before it asks anything', () => {
    expect(asking(UPDATE())).toEqual({ of: 'review' });
  });

  it('asks nothing a paragraph already answered', () => {
    // Who the meeting was with, and when the task is owed, were both said.
    // The intake would ask both; this asks neither.
    const looked = reviewed(UPDATE());
    expect(asking(looked)).toEqual({ of: 'category' });
  });

  it('asks the filing once, for all of them together', () => {
    let sorted = reviewed(UPDATE());
    sorted = withCategory(sorted, 'c1');
    expect(asking(sorted)).toEqual({ of: 'tags' });
    sorted = withTags(sorted, ['t1']);
    expect(asking(sorted)).toBeNull();
  });

  it('asks about a deadline that was promised and not given', () => {
    const sorted = reviewed(
      sortedOf([seg({ type: 'task', text: 'Chase the invoice', dueSaid: true })]),
    );
    expect(asking(sorted)).toMatchObject({ of: 'due' });
  });

  it('does not ask about a task nobody mentioned a deadline for', () => {
    // Asking is exactly the interrogation this replaced. An undated task is
    // an ordinary thing.
    const sorted = reviewed(sortedOf([seg({ type: 'task', text: 'Read the spec' })]));
    expect(owedDeadlines(sorted)).toEqual([]);
    expect(asking(sorted)).toEqual({ of: 'category' });
  });

  it('stops asking about a deadline once it has been answered either way', () => {
    const sorted = reviewed(
      sortedOf([seg({ id: 'x', type: 'task', text: 'Chase the invoice', dueSaid: true })]),
    );
    expect(owedDeadlines(owedAt(sorted, 'x', {}))).toEqual([]);
    expect(
      owedDeadlines(owedAt(sorted, 'x', { due: at('2026-09-18T18:00:00'), timed: false })),
    ).toEqual([]);
  });
});

describe('correcting what it heard', () => {
  it('takes one out that was never there', () => {
    const sorted = UPDATE();
    const id = sorted.items[1].id;
    expect(without(sorted, id).items.map((i) => i.text)).toEqual([
      'Caught up with Raman',
      'The IR time queue app',
    ]);
  });

  it('files one as something else, and drops the deadline with the task-ness', () => {
    const sorted = UPDATE();
    const task = sorted.items[1].id;
    const moved = asKind(sorted, task, 'idea');

    expect(moved.items[1].type).toBe('idea');
    // A reminder about a record nobody reconsidered is worse than no reminder.
    expect(moved.items[1].due).toBeUndefined();
  });

  it('keeps the deadline when it is still a task', () => {
    const sorted = UPDATE();
    const task = sorted.items[1].id;
    expect(asKind(sorted, task, 'task').items[1].due).toBe(at('2026-09-16T17:30:00'));
  });

  it('drops the labels when the heading under them changes', () => {
    let sorted = withTags(withCategory(UPDATE(), 'c1'), ['t1']);
    sorted = withCategory(sorted, 'c2');
    expect(sorted.tagIds).toEqual([]);
  });

  it('takes a label off again', () => {
    const sorted = withTags(withCategory(UPDATE(), 'c1'), ['t1', 't2']);
    expect(toggleTag(sorted, 't1').tagIds).toEqual(['t2']);
  });
});

describe('answering the review out loud', () => {
  it('knows a yes from a no', () => {
    expect(agreed('yes')).toBe(true);
    expect(agreed("that's it")).toBe(true);
    expect(refused('no')).toBe(true);
    expect(refused('start again')).toBe(true);
    // Neither, which is a sentence rather than an answer.
    expect(agreed('the second one is wrong')).toBe(false);
    expect(refused('the second one is wrong')).toBe(false);
  });
});

describe('reading a deadline out of a short answer', () => {
  /** The moment, for the cases that are only about the arithmetic. */
  const owed = (said: string) => dueSpoken(said, NOW)?.due;

  it('measures a stretch of time from now', () => {
    // The number arrives through a transcript, so it is as likely to be a
    // word as a digit — somebody saying "three" transcribes as "three".
    expect(owed('in three hours')).toBe(at('2026-09-16T17:30:00'));
    expect(owed('in 20 minutes')).toBe(at('2026-09-16T14:50:00'));
    expect(owed('in forty five minutes')).toBe(at('2026-09-16T15:15:00'));
    expect(owed('in half an hour')).toBe(at('2026-09-16T15:00:00'));
    expect(owed('in an hour')).toBe(at('2026-09-16T15:30:00'));
  });

  it('takes the days and hours people give to a direct question', () => {
    expect(owed('tomorrow at 9:15')).toBe(at('2026-09-17T09:15:00'));
    expect(owed('tomorrow')).toBe(at('2026-09-17T18:00:00'));
    expect(owed('by 4pm')).toBe(at('2026-09-16T16:00:00'));
    // Six in the morning has gone by half past two, so they meant tomorrow's.
    expect(owed('6am')).toBe(at('2026-09-17T06:00:00'));
  });

  it('says whether an hour was part of what was said', () => {
    // "Tomorrow" has to resolve to a moment for anything to be scheduled
    // against it, and the moment is six in the evening — which nobody said.
    // Reading it back as "Tomorrow · 18:00" would be the app quoting itself.
    expect(dueSpoken('tomorrow', NOW)).toEqual({
      due: at('2026-09-17T18:00:00'),
      timed: false,
    });
    expect(dueSpoken('tomorrow at 9:15', NOW)).toEqual({
      due: at('2026-09-17T09:15:00'),
      timed: true,
    });
    // A stretch from now names a moment as squarely as a clock time does.
    expect(dueSpoken('in three hours', NOW)).toEqual({
      due: at('2026-09-16T17:30:00'),
      timed: true,
    });
  });

  it('has nothing to give for a refusal, or for a sentence it cannot read', () => {
    expect(dueSpoken('no deadline', NOW)).toBeUndefined();
    expect(dueSpoken('whenever really', NOW)).toBeUndefined();
  });
});

describe('what it will not file', () => {
  it('refuses the whole batch without a category', () => {
    expect(blocking(withTags(UPDATE(), ['t1']))).toMatch(/category/i);
  });

  it('refuses it without a tag', () => {
    expect(blocking(withCategory(UPDATE(), 'c1'))).toMatch(/tag/i);
  });

  it('lets it through with both', () => {
    expect(blocking(withTags(withCategory(UPDATE(), 'c1'), ['t1']))).toBeNull();
  });
});

describe('what a sorted update becomes', () => {
  it('turns each part into the record it is', () => {
    const entries = entriesOf(reviewed(UPDATE()), NOW);

    expect(entries[0]).toMatchObject({
      type: 'meeting',
      text: 'Caught up with Raman',
      note: 'With Raman · Work',
    });
    expect(entries[1]).toMatchObject({ type: 'task', text: 'Update the UI and the idea section' });
    // A reference has no record of its own, so it lands as an idea with the
    // word kept in front — see `SegmentKind`.
    expect(entries[2]).toMatchObject({ type: 'idea', text: 'Reference · The IR time queue app' });
  });

  it('says how many of each it found, the way a person says it', () => {
    expect(countLine(UPDATE().items)).toBe('1 meeting, 1 task and 1 reference');
    expect(countLine([seg({ type: 'task', text: 'a' }), seg({ type: 'task', text: 'b' })])).toBe(
      '2 tasks',
    );
  });
});

describe('writing the whole update to the journal', () => {
  beforeEach(async () => {
    await unloadStore();
  });

  it('files every part of it, all under the one filing', () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const app = actions.addTag('App', 'tag', '#111', work.id)!;

    let sorted = reviewed(UPDATE());
    sorted = withTags(withCategory(sorted, work.id), [app.id]);
    const done = fileSorted(sorted, NOW);

    expect(done?.receipt).toBe('1 meeting, 1 task and 1 reference');
    // The shared filing is the only thing in the journal saying they came out
    // of the same afternoon — no record carries the id of what raised it.
    expect(getState().meetings[0].tagIds).toEqual([work.id, app.id]);
    expect(getState().tasks[0].tagIds).toEqual([work.id, app.id]);
    expect(getState().ideas[0].tagIds).toEqual([work.id, app.id]);
  });

  it('carries a deadline the paragraph gave onto the task itself', () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const app = actions.addTag('App', 'tag', '#111', work.id)!;

    let sorted = reviewed(UPDATE());
    sorted = withTags(withCategory(sorted, work.id), [app.id]);
    const done = fileSorted(sorted, NOW);

    expect(done?.dated).toBe(1);
    // The whole point: they said "three hours from now" once, and it is on
    // the task rather than being asked for again.
    expect(getState().tasks[0].due).toBe(at('2026-09-16T17:30:00'));
  });

  it('carries the whole deadline the review settled on, not just the day', () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const app = actions.addTag('App', 'tag', '#111', work.id)!;

    let sorted = reviewed(UPDATE());
    const task = sorted.items.find((item) => item.type === 'task')!;
    // What the sheet hands back — the same shape the composer writes. The
    // review is the one moment somebody is looking straight at a task and
    // thinking about when it is owed, and until now all it could hold was a
    // date. See `DueSheet`.
    sorted = owedAt(sorted, task.id, {
      due: at('2026-09-18T09:00:00'),
      timed: true,
      early: 30,
      repeat: 'weekdays',
      priority: 'high',
    });
    sorted = withTags(withCategory(sorted, work.id), [app.id]);
    fileSorted(sorted, NOW);

    expect(getState().tasks[0]).toMatchObject({
      due: at('2026-09-18T09:00:00'),
      timed: true,
      early: 30,
      repeat: 'weekdays',
      priority: 'high',
    });
  });

  it('files the dated and the undated in the order they were said', () => {
    // It used to be two writes — everything undated in a batch, then each
    // dated task on its own at the end — which reordered a paragraph's tasks
    // against the way it was spoken. One commit now, because `saveSpoken`
    // carries a deadline like any other field.
    const work = actions.addTag('Work', 'box', '#111')!;
    const app = actions.addTag('App', 'tag', '#111', work.id)!;

    let sorted = reviewed(
      sortedOf([
        seg({ id: 'a', type: 'task', text: 'Chase the invoice' }),
        seg({ id: 'b', type: 'task', text: 'Send the deck', due: at('2026-09-18T09:00:00') }),
        seg({ id: 'c', type: 'task', text: 'Book the room' }),
      ]),
    );
    sorted = withTags(withCategory(sorted, work.id), [app.id]);
    fileSorted(sorted, NOW);

    // Newest first in the store, so the list reads back reversed.
    expect(getState().tasks.map((t) => t.text)).toEqual([
      'Book the room',
      'Send the deck',
      'Chase the invoice',
    ]);
  });

  it('names the meeting on everything that came out of it', () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const app = actions.addTag('App', 'tag', '#111', work.id)!;

    let sorted = reviewed(UPDATE());
    sorted = withTags(withCategory(sorted, work.id), [app.id]);
    fileSorted(sorted, NOW);

    // A shared category says two records were filed the same way. It does not
    // say they came out of the same afternoon, which is what a reader looking
    // at a day actually wants to know.
    const meeting = getState().meetings[0];
    expect(getState().tasks[0].fromId).toBe(meeting.id);
    expect(getState().ideas[0].fromId).toBe(meeting.id);
    // And the meeting names nothing: the child points at the parent, so
    // deleting the parent leaves tasks pointing at nothing rather than a list
    // that has to be pruned by every delete in the app.
    expect(meeting).not.toHaveProperty('fromId');
  });

  it('leaves two tasks said together unrelated', () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const app = actions.addTag('App', 'tag', '#111', work.id)!;

    let batch = sortedOf([
      seg({ type: 'task', text: 'Send the deck' }),
      seg({ type: 'task', text: 'Book the room' }),
    ]);
    batch = withTags(withCategory(reviewed(batch), work.id), [app.id]);
    fileSorted(batch, NOW);

    // Inventing a parent would put one of them under the other on the day for
    // no reason anybody could see.
    expect(getState().tasks.every((task) => task.fromId === undefined)).toBe(true);
  });

  it('writes nothing at all when the filing is missing', () => {
    expect(fileSorted(reviewed(UPDATE()), NOW)).toBeNull();
    expect(getState().meetings).toHaveLength(0);
    expect(getState().tasks).toHaveLength(0);
    expect(getState().ideas).toHaveLength(0);
  });
});

describe('the filing the paragraph already gave', () => {
  const tag = (id: string, label: string, parentId?: string): Tag => ({
    id,
    label,
    icon: parentId ? 'tag' : 'box',
    color: '#111',
    kind: parentId ? 'tag' : 'category',
    ...(parentId ? { parentId } : {}),
  });

  const CATEGORIES = [tag('c1', 'Professional'), tag('c2', 'Personal')];
  const TAGS = [tag('t1', 'Work', 'c1'), tag('t2', 'Admin', 'c1')];

  it('takes a category and a tag straight out of what was said', () => {
    // "File both of these under the category of professional and tag would be
    // work" answers the last two questions before they are asked. Asking
    // anyway is the same failure as asking for a deadline they just gave.
    const filing = filingSaid(
      'And also file both of these tasks under the category of professional and tag would be work.',
      CATEGORIES,
      TAGS,
    );
    expect(filing.categoryId).toBe('c1');
    expect(filing.tagIds).toEqual(['t1']);
  });

  it('leaves the questions standing when nothing was said about filing', () => {
    const filing = filingSaid('I had a meeting with the web dev about the font change.', CATEGORIES, TAGS);
    expect(filing.categoryId).toBeUndefined();
    expect(filing.tagIds).toEqual([]);
  });

  it('will not invent a category somebody has not made', () => {
    const filing = filingSaid('file it under the category of engineering', CATEGORIES, TAGS);
    expect(filing.categoryId).toBeUndefined();
  });

  it('skips straight to the review when the paragraph filed itself', () => {
    const sorted = withFilingSaid(
      UPDATE(),
      filingSaid('under the category of professional, tag work', CATEGORIES, TAGS),
    );
    expect(asking(sorted)).toEqual({ of: 'review' });
    // And there is nothing left to ask once it has been looked at.
    expect(asking(reviewed(sorted))).toBeNull();
  });
});
