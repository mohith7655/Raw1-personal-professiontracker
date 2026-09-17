import { namesSaid } from '../people';

/**
 * The people in a direct answer about people.
 *
 * `namesIn` reads names out of prose and needs a cue word in front of each one,
 * because a capitalised word in a sentence is as likely to be a product as a
 * person. None of that applies to the answer to "Who was it with?" — the answer
 * *is* the names, so requiring a cue inside it would find nobody at all, and
 * requiring capitals would find nobody either: this arrives through a
 * transcript, and a transcript of a name is as likely to be "mohith kumar" as
 * "Mohith Kumar".
 */
describe('names given as the answer', () => {
  it('takes one name, however it was transcribed', () => {
    expect(namesSaid('mohith kumar')).toEqual(['Mohith Kumar']);
    expect(namesSaid('Mohith Kumar')).toEqual(['Mohith Kumar']);
  });

  it('takes a list, however it was joined', () => {
    expect(namesSaid('Priya and Ravi')).toEqual(['Priya', 'Ravi']);
    expect(namesSaid('Priya, Ravi, Sam')).toEqual(['Priya', 'Ravi', 'Sam']);
    expect(namesSaid('priya & ravi')).toEqual(['Priya', 'Ravi']);
  });

  it('keeps a title with the name it belongs to', () => {
    expect(namesSaid('Dr Aziz')).toEqual(['Dr Aziz']);
  });

  it('says the same person once', () => {
    expect(namesSaid('Priya and priya')).toEqual(['Priya']);
  });

  it('stops at a handful, because a longer list was a description', () => {
    const said = 'Priya, Ravi, Sam, Nikhil, Aziz, Mohith, Anita, Dev';
    expect(namesSaid(said, 3)).toEqual(['Priya', 'Ravi', 'Sam']);
    expect(namesSaid(said)).toHaveLength(6);
  });

  it('wants more than an initial to call something a name', () => {
    expect(namesSaid('a, b, c')).toEqual([]);
  });
});

describe('answers that name nobody', () => {
  it('takes the empty answer as empty', () => {
    for (const said of ['', '   ', 'nobody', 'No one.', 'just me', 'none', 'n/a']) {
      expect(namesSaid(said)).toEqual([]);
    }
  });

  it('refuses a description of who was there', () => {
    // Three words is the ceiling, and a word that is never a name rules out
    // the run it is in.
    expect(namesSaid('the whole design team')).toEqual([]);
    expect(namesSaid('a few people from work')).toEqual([]);
    expect(namesSaid('everyone')).toEqual([]);
  });

  it('refuses the things that are not people', () => {
    expect(namesSaid('Google')).toEqual([]);
    expect(namesSaid('Monday')).toEqual([]);
  });

  it('keeps the people out of a mixed answer', () => {
    // "nobody from design, just Priya" is still Priya — the nil check is
    // against the whole reply rather than a word inside it.
    expect(namesSaid('nobody from design, Priya')).toEqual(['Priya']);
  });
});
