import { buildTimeline } from '../timeline';
import { actions, getState, unloadStore } from '../../store';
import { dayKey } from '../date';

/**
 * Correcting and removing a record after it is written.
 *
 * The journal could be written into from six places and edited from none, so
 * everything in it was permanent the moment it landed — a meal typed with a
 * typo, an idea worth sharpening, and above all a transcript that came back as
 * a sentence nobody said, which is the failure this app already spends a page
 * of prompt guarding against. A record you cannot correct is one you stop
 * trusting.
 *
 * Driven through `buildTimeline` rather than the lists directly, because the
 * timeline is where these actions are reached from and `rowId` is the part
 * that has to survive the trip: sleep and mood have no record of their own, so
 * their row id is the date their list is keyed by.
 */
beforeEach(() => {
  unloadStore();
});

const rowFor = (kind: string) => buildTimeline(getState()).find((e) => e.kind === kind)!;

describe('editing a record', () => {
  it('rewrites a meal', () => {
    actions.addMeal('grian bowl');
    const row = rowFor('Meal');

    actions.editEntry('Meal', row.rowId, 'grain bowl and iced tea');

    expect(getState().meals[0].text).toBe('grain bowl and iced tea');
  });

  it('rewrites a meeting, which stores its words as a title', () => {
    actions.addMeeting('Sync with desgin');
    const row = rowFor('Meeting');

    actions.editEntry('Meeting', row.rowId, 'Sync with design');

    expect(getState().meetings[0].title).toBe('Sync with design');
  });

  it('re-reads the name when a person is rewritten', () => {
    // The note is the record and the name is only an index into it, so an
    // index still pointing at the old words would be the correction half done.
    actions.addPerson('met Prya from design at the meetup');
    const row = rowFor('Person');

    actions.editEntry('Person', row.rowId, 'met Priya from design at the meetup');

    expect(getState().people[0].note).toBe('met Priya from design at the meetup');
    expect(getState().people[0].name).toBe('Priya');
  });

  it('refuses to blank a record', () => {
    // Emptying the field is not a way to delete; there is a Delete for that,
    // and it asks twice.
    actions.addIdea('worth keeping');
    const row = rowFor('Idea');

    actions.editEntry('Idea', row.rowId, '   ');

    expect(getState().ideas[0].text).toBe('worth keeping');
  });
});

describe('removing a record', () => {
  it('drops the one row and leaves the rest of the day', () => {
    actions.addIdea('first');
    actions.addIdea('second');
    const gone = getState().ideas.find((i) => i.text === 'first')!;

    actions.removeEntry('Idea', gone.id);

    expect(getState().ideas.map((i) => i.text)).toEqual(['second']);
  });

  it('drops a night by the date its list is keyed by', () => {
    actions.logSleep(7, 2);
    const row = rowFor('Sleep');

    // Its `id` on the timeline is a synthetic "sleep-2026-09-07"; `rowId` is
    // the date, which is what `nights` is actually keyed by.
    expect(row.rowId).toBe(dayKey());
    actions.removeEntry('Sleep', row.rowId);

    expect(getState().nights).toEqual([]);
  });

  it('clears the day when a mood is removed', () => {
    // A day's moods are one row and one timeline entry, so removing the entry
    // removes the day's labels rather than picking one of them off.
    actions.toggleEmotion('CALM');
    actions.toggleEmotion('FOCUS');
    const row = rowFor('Emotion');

    actions.removeEntry('Emotion', row.rowId);

    expect(getState().emotions[dayKey()]).toBeUndefined();
    expect(buildTimeline(getState()).some((e) => e.kind === 'Emotion')).toBe(false);
  });
});

describe('settling what a record claims', () => {
  it('marks a meeting attended, and back again', () => {
    actions.addMeeting('Sync with design');
    const row = rowFor('Meeting');
    expect(row.closed).toBeFalsy();

    actions.toggleAttended(row.rowId);
    expect(getState().meetings[0].attended).toBe(true);

    actions.toggleAttended(row.rowId);
    expect(getState().meetings[0].attended).toBe(false);
  });

  it('marks a task done from the row it is shown on', () => {
    actions.addTask('send the deck');
    const row = rowFor('Task');

    actions.toggleTask(row.rowId);

    expect(getState().tasks[0].done).toBe(true);
    expect(rowFor('Task').closed).toBe(true);
  });
});
