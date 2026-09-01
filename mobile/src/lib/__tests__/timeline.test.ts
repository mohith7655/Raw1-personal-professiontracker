import { buildTimeline, isNilAnswer } from '../timeline';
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
