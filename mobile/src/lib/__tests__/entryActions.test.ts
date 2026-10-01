import { buildTimeline } from '../timeline';
import { actions, applyPulled, getState, unloadStore } from '../../store';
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

describe('the properties inside a journal object', () => {
  it('saves its note, labels, and checkable lines without changing its words', () => {
    actions.addIdea('Draft the launch plan');
    const work = actions.addTag('Work', 'box', '#111')!;
    const launch = actions.addTag('Launch', 'tag', '#222', work.id)!;
    const row = rowFor('Idea');

    actions.setEntryAside('Idea', row.rowId, 'Start with the audience.');
    actions.setEntryTagIds('Idea', row.rowId, [work.id, launch.id]);
    actions.setEntryChecklist('Idea', row.rowId, [
      { id: 'audience', text: 'Define the audience', checked: true },
      { id: 'brief', text: 'Write the brief', checked: false },
    ]);

    const idea = getState().ideas[0];
    expect(idea.text).toBe('Draft the launch plan');
    expect(idea.aside).toBe('Start with the audience.');
    expect(idea.tagIds).toEqual([work.id, launch.id]);
    expect(idea.checklist).toEqual([
      { id: 'audience', text: 'Define the audience', checked: true },
      { id: 'brief', text: 'Write the brief', checked: false },
    ]);
    expect(rowFor('Idea').checklist).toHaveLength(2);
  });

  it('clears empty object fields instead of storing empty placeholders', () => {
    actions.addTask('Send the deck');
    const row = rowFor('Task');

    actions.setEntryAside('Task', row.rowId, '   ');
    actions.setEntryTagIds('Task', row.rowId, []);
    actions.setEntryChecklist('Task', row.rowId, [{ id: 'blank', text: '   ', checked: false }]);

    expect(getState().tasks[0]).not.toHaveProperty('aside');
    expect(getState().tasks[0]).not.toHaveProperty('tagIds');
    expect(getState().tasks[0]).not.toHaveProperty('checklist');
  });

  it('moves an object through the same date and time the timeline reads', () => {
    actions.addTask('Send the deck');
    const row = rowFor('Task');

    actions.setEntryWhen('Task', row.rowId, '2026-10-01', '09:15');

    expect(rowFor('Task')).toEqual(
      expect.objectContaining({ date: '2026-10-01', time: '09:15' }),
    );

    actions.setEntryWhen('Task', row.rowId, 'not-a-day', '99:99');
    expect(rowFor('Task')).toEqual(
      expect.objectContaining({ date: '2026-10-01', time: '09:15' }),
    );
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

/**
 * A note on a night, reached the way the sheet reaches it.
 *
 * Sleep is the one kind with no words of its own — the row is hours and two
 * scales — so the sheet gives it a box of its own rather than the entry field
 * the other five edit. The part worth pinning here is the id: a night has no
 * record of its own and is keyed by its date, so writing the note through
 * `rowId` is what makes it land on the right night.
 */
describe('a note on a night', () => {
  it('files manual and imported sleep under Health / Sleep by default', () => {
    const health = actions.addTag('Health', 'heart', '#00a878', undefined, 'category')!;
    const sleep = actions.addTag('Sleep', 'tag', '#38a7a0', health.id, 'tag')!;

    actions.logSleep(8.3, 1, '2026-09-10');
    actions.importNights([
      {
        date: '2026-09-11',
        total: 7.5,
        deep: 1.2,
        bed: '22:00',
        wake: '05:30',
        source: 'health',
      },
    ]);

    expect(getState().nights.find((night) => night.date === '2026-09-10')?.feel?.tagIds).toEqual([
      health.id,
      sleep.id,
    ]);
    expect(getState().nights.find((night) => night.date === '2026-09-11')?.feel?.tagIds).toEqual([
      health.id,
      sleep.id,
    ]);
  });

  it('rewrites a saved Work filing to Health / Sleep and keeps the night scores', () => {
    const health = actions.addTag('Health', 'heart', '#00a878', undefined, 'category')!;
    const sleep = actions.addTag('Sleep', 'tag', '#38a7a0', health.id, 'tag')!;
    const work = actions.addTag('Work', 'box', '#222', undefined, 'category')!;
    const deepWork = actions.addTag('Deep work', 'tag', '#333', work.id, 'tag')!;

    applyPulled({
      ...getState(),
      nights: [
        {
          date: '2026-09-10',
          total: 8.3,
          deep: 1,
          bed: '22:00',
          wake: '06:18',
          feel: { mood: 2, energy: 3, tagIds: [work.id, deepWork.id] },
        },
      ],
    });

    expect(getState().nights[0].feel).toEqual({
      mood: 2,
      energy: 3,
      tagIds: [health.id, sleep.id],
    });
  });

  it('keeps the fixed sleep filing when a caller tries to replace it', () => {
    const health = actions.addTag('Health', 'heart', '#00a878', undefined, 'category')!;
    const sleep = actions.addTag('Sleep', 'tag', '#38a7a0', health.id, 'tag')!;
    const work = actions.addTag('Work', 'box', '#222', undefined, 'category')!;
    const deepWork = actions.addTag('Deep work', 'tag', '#333', work.id, 'tag')!;
    actions.logSleep(8.3, 1, '2026-09-10');

    actions.setNightFeel('2026-09-10', { tagIds: [work.id, deepWork.id] });

    expect(getState().nights[0].feel?.tagIds).toEqual([health.id, sleep.id]);
  });

  it('files against the date the row is keyed by', () => {
    actions.logSleep(8.3, 1, '2026-09-10');
    const row = rowFor('Sleep');

    // `rowId`, exactly as the sheet passes it. `id` is a synthetic
    // `sleep-2026-09-10` and would land nowhere.
    actions.setNightAside(row.rowId, 'Cat woke me at four');

    expect(getState().nights[0].aside).toBe('Cat woke me at four');
    expect(rowFor('Sleep').aside).toBe('Cat woke me at four');
  });

  it('does nothing at all for a night that is not there', () => {
    actions.setNightAside('2026-01-01', 'A night nobody slept');

    expect(getState().nights).toHaveLength(0);
  });

  it('leaves the hours and the feeling exactly as they were', () => {
    actions.logSleep(8.3, 1, '2026-09-10');
    const row = rowFor('Sleep');
    actions.setNightFeel(row.rowId, { mood: 4, energy: 2 });

    actions.setNightAside(row.rowId, 'Cat woke me at four');

    const night = getState().nights[0];
    expect(night.total).toBe(8.3);
    expect(night.feel).toEqual({ mood: 4, energy: 2 });
  });
});

/**
 * A day's moods, rewritten.
 *
 * The one kind besides sleep that could not be corrected, on the reasoning
 * that it is a set of labels rather than a sentence. But labels are words, and
 * a mood filed by a mis-tap is exactly the kind of thing somebody comes back
 * to fix — the row draws them joined, so it takes them back the same way.
 */
describe('editing a day’s moods', () => {
  it('rewrites the labels the row is drawn from', () => {
    actions.addEmotions(['calm', 'tired'], dayKey());
    const row = rowFor('Emotion');

    actions.editEntry('Emotion', row.rowId, 'calm · rested');

    expect(getState().emotions[row.rowId]).toEqual(['calm', 'rested']);
  });

  it('keeps the list unique, the way both ways of adding one do', () => {
    actions.addEmotions(['calm'], dayKey());
    const row = rowFor('Emotion');

    actions.editEntry('Emotion', row.rowId, 'calm · calm · tired');

    expect(getState().emotions[row.rowId]).toEqual(['calm', 'tired']);
  });

  it('drops the empties a stray separator leaves behind', () => {
    actions.addEmotions(['calm'], dayKey());
    const row = rowFor('Emotion');

    actions.editEntry('Emotion', row.rowId, 'calm ·  · tired ·');

    expect(getState().emotions[row.rowId]).toEqual(['calm', 'tired']);
  });

  it('leaves a night alone, which has no sentence to rewrite', () => {
    actions.logSleep(8.3, 1, dayKey());
    const row = rowFor('Sleep');

    actions.editEntry('Sleep', row.rowId, 'nonsense');

    // The hours are a measurement. What can be said about a night is said in
    // its note — see `setNightAside`.
    expect(getState().nights[0].total).toBe(8.3);
    expect(getState().nights[0].aside).toBeUndefined();
  });
});
