import { buildTimeline, isNilAnswer, newestFirst, type TimelineEvent } from '../timeline';
import { actions, answeredOn, getState, unloadStore } from '../../store';

/**
 * What the timeline leaves out.
 *
 * The check-in offers "Nothing", "Nobody" and "None" as one-tap answers, and a
 * yes/no question answered No writes the word through. All of them are stored;
 * none of them is a row worth drawing. The store is a module singleton, so
 * each case starts from an empty journal.
 */
beforeEach(() => {
  unloadStore();
});

const titles = () => buildTimeline(getState()).map((event) => event.title);

describe('isNilAnswer', () => {
  it('reads every word the check-in writes for "nothing happened"', () => {
    // The four `NO_ANSWER` buttons, plus the No a yes/no question files.
    expect(['Nothing', 'Nobody', 'None', 'No'].map(isNilAnswer)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    // Case and stray punctuation are not the difference between an answer and
    // a nil one — someone typing "nothing." meant the button.
    expect(isNilAnswer('  nothing.  ')).toBe(true);
    expect(isNilAnswer(undefined)).toBe(true);
  });

  it('keeps an answer that only starts with a nil word', () => {
    // `CheckIn` joins the parts of a composite answer with " · ", so this is
    // what a No plus a sentence actually looks like. There is something in it.
    expect(isNilAnswer('No · but I walked instead')).toBe(false);
    expect(isNilAnswer('Nothing much, then a long call')).toBe(false);
    expect(isNilAnswer('Nobody Wilson')).toBe(false);
  });
});

describe('buildTimeline', () => {
  it('leaves nil answers off the day', () => {
    actions.addIdea('Nothing');
    actions.addTask('nothing');
    actions.addMeal('None', 'lunch');
    actions.addPerson('Nobody');

    expect(titles()).toEqual([]);
  });

  it('still draws the answers with something in them', () => {
    actions.addIdea('Nothing');
    actions.addIdea('Ship the filter bar');
    actions.addPerson('Nobody');
    actions.addPerson('Priya');

    expect(titles().sort()).toEqual(['Met Priya', 'Ship the filter bar']);
  });

  it('does not touch what the day is recorded as having answered', () => {
    const today = new Date().toISOString().slice(0, 10);
    actions.addIdea('Nothing');
    actions.markAnsweredOn(today, 'idea');

    // The row is gone from the timeline and the mark is not: hiding a nil
    // answer must not make the question come due again, and must not cost the
    // day its count.
    expect(titles()).toEqual([]);
    expect(answeredOn(getState(), today)).toContain('idea');
  });

  it('keeps a night, which has no nil answer to give', () => {
    actions.logSleep(7.5, 1.5);

    expect(titles()).toEqual(['7.5h slept']);
  });
});

/**
 * The one list that runs the other way.
 *
 * A day is drawn forwards and read backwards, and both orders are wanted at
 * once — the rail down the side of the timeline is a picture of the day as it
 * happened, and the entries listed beside it are what you opened the app to
 * read. The thing you came back for is the one you just wrote.
 */
describe('newestFirst', () => {
  const at = (time: string, title: string): TimelineEvent => ({
    id: title,
    rowId: title,
    date: '2026-09-07',
    time,
    domain: 'personal',
    kind: 'Idea',
    title,
  });

  it('puts the latest entry at the top and the day below it', () => {
    const read = newestFirst([at('05:39', 'Slept'), at('12:05', 'Long day'), at('15:09', 'Energy')]);
    expect(read.map((e) => e.title)).toEqual(['Energy', 'Long day', 'Slept']);
  });

  it('still leads with what carries a day rather than a minute', () => {
    // A mood has no clock. It is not the oldest thing that happened — it is a
    // fact about the whole day, and reading its blank time as midnight would
    // bury at the end the one row that heads the list.
    const read = newestFirst([at('12:05', 'Long day'), at('', 'Mood'), at('15:09', 'Energy')]);
    expect(read.map((e) => e.title)).toEqual(['Mood', 'Energy', 'Long day']);
  });

  it('leaves the caller’s own list in the order it was promised', () => {
    // `buildTimeline` hands the same array to the rail, which draws the day
    // forwards, and to this list, which reads it backwards. Sorting in place
    // would have the second reader silently reorder the first one's day.
    const forwards = [at('05:39', 'Slept'), at('15:09', 'Energy')];
    newestFirst(forwards);
    expect(forwards.map((e) => e.title)).toEqual(['Slept', 'Energy']);
  });

  it('keeps whole days together, newest day first', () => {
    // The screen hands it one day at a time, which is the input on which a
    // time-only comparison looks right and is wrong: given two days it would
    // deal them together into one run of descending clock times.
    const yesterday = { ...at('15:09', 'Yesterday evening'), date: '2026-09-06' };
    const read = newestFirst([yesterday, at('05:39', 'This morning')]);

    expect(read.map((e) => e.title)).toEqual(['This morning', 'Yesterday evening']);
  });
});
