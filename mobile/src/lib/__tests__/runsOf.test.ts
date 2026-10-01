import { runsOf } from '../mentions';

/**
 * Names, lit up inside the words they were written in.
 *
 * A record of a meeting is mostly prose about people, and the people in it were
 * invisible: "the meeting was with the social media team, which included Juan,
 * Nikhil, Priyanshu and Harsh" is four people written down with nothing on the
 * page saying so. The row grew chips for them; this is the other half.
 *
 * Matched against a list the caller supplies rather than guessed at here — the
 * guessing lives in `namesIn`, and it requires a cue word in front of every
 * name for the good reason that a capitalised word is not a name.
 */

/** Just the names a split found, in order. */
const found = (text: string, names: string[]) =>
  runsOf(text, names)
    .filter((run) => run.name)
    .map((run) => run.name);

/** The text put back together, which must never change. */
const whole = (text: string, names: string[]) =>
  runsOf(text, names)
    .map((run) => run.text)
    .join('');

describe('splitting an entry around the names in it', () => {
  it('finds each name where it was written', () => {
    const text = 'The meeting was with the team, which included Juan, Nikhil and Harsh.';

    expect(found(text, ['Juan', 'Nikhil', 'Harsh'])).toEqual(['Juan', 'Nikhil', 'Harsh']);
  });

  it('gives back every character it was given', () => {
    // The split is for drawing. Losing or duplicating a word would rewrite the
    // record on its way to the screen.
    const text = 'Priyanshu is gonna look into AI tools for organizing the video.';

    expect(whole(text, ['Priyanshu'])).toBe(text);
  });

  it('matches however the sentence happened to capitalise it', () => {
    const runs = runsOf('priyanshu is gonna look into it', ['Priyanshu']);

    // Case-insensitive to match, and the tag's own spelling to draw: the name
    // on the page is the one the tag was made with.
    expect(runs[0]).toEqual({ text: 'Priyanshu', name: 'Priyanshu' });
  });

  it('takes the longest name where one contains another', () => {
    expect(found('Sent it to Mohith Kumar', ['Mohith', 'Mohith Kumar'])).toEqual([
      'Mohith Kumar',
    ]);
  });

  it('will not light a name inside a longer word', () => {
    expect(found('Juanita asked about it', ['Juan'])).toEqual([]);
    expect(found('The harshest review yet', ['Harsh'])).toEqual([]);
  });

  it('says the same person every time they are named', () => {
    expect(found('Ask Priya, then email Priya again', ['Priya'])).toEqual(['Priya', 'Priya']);
  });

  it('leaves a line with nobody in it whole', () => {
    expect(runsOf('Nothing about anyone here', ['Priya'])).toEqual([
      { text: 'Nothing about anyone here' },
    ]);
  });

  it('does nothing at all when there are no names to look for', () => {
    expect(runsOf('Some words', [])).toEqual([{ text: 'Some words' }]);
  });

  it('refuses a name too short to match safely', () => {
    // "AI" turns up inside ordinary words and as an abbreviation far more often
    // than it turns up as somebody's name, and a page where half the prose is
    // lit is a page where none of it reads.
    expect(found('Looking into AI tools', ['AI'])).toEqual([]);
  });

  it('takes a hash written in front of a name into the name, so it is drawn once', () => {
    // Tagged from inside the words — see `hashtags`. The row draws every name
    // with a hash of its own, and "#juan" would otherwise read "##Juan".
    expect(runsOf('met #juan about it', ['Juan'])).toEqual([
      { text: 'met ' },
      { text: 'Juan', name: 'Juan' },
      { text: ' about it' },
    ]);
  });

  it('takes a name with punctuation in it at face value', () => {
    // Escaped rather than treated as a pattern: a name is a name, and "O'Brien"
    // must not become a regex somebody did not write.
    expect(found("Spoke to O'Brien about it", ["O'Brien"])).toEqual(["O'Brien"]);
    expect(found('Asked Dr. Aziz', ['Dr. Aziz'])).toEqual(['Dr. Aziz']);
  });
});
