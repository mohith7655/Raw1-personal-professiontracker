import { peopleNamed as peopleInIntake, startIntake, take } from '../intake';
import { peopleNamed as peopleInSorted, sortedOf } from '../sorted';
import type { Segment } from '../segment';

/**
 * Who a run has named, for the filing question to offer as labels.
 *
 * The app is *told* who was there — "Who was it with?" is a question with a
 * list of people for an answer, and a spoken paragraph says it just as plainly
 * — and all it ever did with them was write them into a line of prose. Nothing
 * in the journal could be filtered by a name, so finding everything involving
 * Mohith meant reading a month of meetings.
 *
 * Two readings because there are two ways a name arrives: the answer to a
 * direct question, which *is* the names, and prose, where a name needs a cue
 * word in front of it to be told apart from a product.
 */

const NOW = new Date('2026-09-16T14:30:00');

/** A meeting intake, answered down to the question after `with`. */
const meetingWith = (subject: string, who: string) =>
  take(take(startIntake('meeting', undefined, NOW), subject), who);

describe('the people an intake named', () => {
  it('reads the answer to the question that asked', () => {
    // Bare, and lower-case off a transcript. This is the whole case the old
    // reader could not see: no cue word in front of it and no capitals.
    expect(peopleInIntake(meetingWith('Web app changes', 'mohith kumar'))).toEqual([
      'Mohith Kumar',
    ]);
  });

  it('reads several, however they were said', () => {
    expect(peopleInIntake(meetingWith('Q4 pricing', 'Priya and Ravi'))).toEqual([
      'Priya',
      'Ravi',
    ]);
  });

  it('reads a name out of the rest of what was said, where it is cued', () => {
    // A person named in the agenda is as much a person as one named at the
    // question that asked — but prose needs the cue, or every capitalised
    // product name in it becomes somebody.
    const intake = meetingWith('Pricing, with Ravi sitting in', 'nobody');

    expect(peopleInIntake(intake)).toEqual(['Ravi']);
  });

  it('reads the tasks it left as well', () => {
    let intake = meetingWith('Web app changes', 'mohith kumar');
    // "Was that work or personal", then the tasks.
    intake = take(intake, 'work');
    intake = take(intake, 'follow up with Nikhil');

    expect(peopleInIntake(intake)).toEqual(['Mohith Kumar', 'Nikhil']);
  });

  it('says each person once, however many times they came up', () => {
    let intake = meetingWith('Rota', 'Priya');
    intake = take(intake, 'work');
    intake = take(intake, 'send Priya the deck');

    expect(peopleInIntake(intake)).toEqual(['Priya']);
  });

  it('names nobody where nobody was named', () => {
    expect(peopleInIntake(meetingWith('Web app changes', 'nobody'))).toEqual([]);
    expect(peopleInIntake(startIntake('idea', undefined, NOW))).toEqual([]);
  });
});

describe('the people a sorted paragraph named', () => {
  const seg = (item: Partial<Segment>): Segment =>
    ({ id: 'x', type: 'idea', text: '', ...item }) as Segment;

  it('reads a meeting’s own "who", which is bare', () => {
    const sorted = sortedOf([
      seg({ type: 'meeting', text: 'Web app changes', with: 'mohith kumar' }),
    ]);

    expect(peopleInSorted(sorted)).toEqual(['Mohith Kumar']);
  });

  it('reads the names in the words, where they are cued', () => {
    // "I had a meeting with Mohith about the web app changes" — the sentence
    // says who was there as plainly as the question does.
    const sorted = sortedOf([seg({ type: 'meeting', text: 'Caught up with Mohith about pricing' })]);

    expect(peopleInSorted(sorted)).toEqual(['Mohith']);
  });

  it('gathers them across the whole batch, once each', () => {
    const sorted = sortedOf([
      seg({ id: 'a', type: 'meeting', text: 'Pricing', with: 'Priya' }),
      seg({ id: 'b', type: 'task', text: 'Send Priya the deck' }),
      seg({ id: 'c', type: 'task', text: 'Ask Ravi about the rota' }),
    ]);

    expect(peopleInSorted(sorted)).toEqual(['Priya', 'Ravi']);
  });

  it('does not read a product as a person', () => {
    // The whole reason prose needs a cue and a capital: "the IR time queue
    // app" and "send it to Google" are not people.
    const sorted = sortedOf([
      seg({ type: 'idea', text: 'The IR time queue app' }),
      seg({ type: 'task', text: 'Send it to Google' }),
    ]);

    expect(peopleInSorted(sorted)).toEqual([]);
  });
});
