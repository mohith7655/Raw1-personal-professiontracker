import { personName } from '../people';

/**
 * Pulling a name out of a capture.
 *
 * A note is sentence-cased, so its first word is capitalised whatever it is —
 * which is how "Had a quick chat with Sarah during lunch" got filed as a
 * person called **Had**. Position cannot tell that apart from a note that
 * opens with the name itself, so the words themselves have to.
 */
describe('personName', () => {
  it('takes the name after the verb', () => {
    expect(personName('met Priya from design at the meetup')).toBe('Priya');
  });

  it('takes a first and last name', () => {
    expect(personName('met Priya Raman at the meetup')).toBe('Priya Raman');
  });

  it('takes a name the note opens with', () => {
    expect(personName('Priya from design, good to finally meet')).toBe('Priya');
  });

  it('does not read the opening verb as a name', () => {
    // The bug: this filed a person called "Had".
    expect(personName("Had a quick chat with Sarah during lunch; she's been good support")).toBe(
      'Sarah',
    );
  });

  it('does not read any sentence-opening word as a name', () => {
    expect(personName('Slept seven hours and woke up fine')).toBe('Someone');
    expect(personName('Worked on the proposal all morning')).toBe('Someone');
    expect(personName('Feeling productive today')).toBe('Someone');
  });

  it('finds the name inside a sentence that opens with a verb', () => {
    expect(personName('Caught up with Marco about the roadmap')).toBe('Marco');
  });

  it('says Someone rather than inventing one', () => {
    expect(personName('met a few people at the thing')).toBe('Someone');
  });
});
