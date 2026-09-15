import { mentioned } from '../mentions';
import { namesIn } from '../people';
import { actions, dueFollowUps, getState, todayPeople, unloadStore } from '../../store';
import { dayKey } from '../date';

/**
 * Who the journal has been writing about, whether or not anybody logged them.
 *
 * The People section held one question's answers — "who did you meet", asked
 * once a day and almost never answered — so a month of it read as a column of
 * rows called "Nobody", each offering to remind you to follow Nobody up. The
 * names were in the meetings and the tasks the whole time.
 *
 * What is under test is mostly restraint. A capitalised word is not a name: a
 * sentence is sentence-cased, and product names sit capitalised in the middle
 * of one. Reading every capital as a person fills the list with software.
 */

beforeEach(async () => {
  await unloadStore();
});

describe('reading a name out of a line', () => {
  it('takes the name a cue word introduces', () => {
    expect(namesIn('Working with Nikhil on finding the media files')).toEqual(['Nikhil']);
    expect(namesIn('Send the deck to Priya')).toEqual(['Priya']);
    expect(namesIn('It was a meeting about web development with Mohit Kumar')).toEqual([
      'Mohit Kumar',
    ]);
    expect(namesIn('Call Dr Aziz about the referral')).toEqual(['Dr Aziz']);
  });

  it('takes more than one, in the order they were written', () => {
    expect(namesIn('A catch-up with Priya and a call with Ravi')).toEqual(['Priya', 'Ravi']);
  });

  it('counts somebody named twice in one line once', () => {
    expect(namesIn('Call Priya, then email Priya the notes')).toEqual(['Priya']);
  });

  it('will not read a capital as a person without a cue in front of it', () => {
    // A sentence is sentence-cased, so its first word is capitalised whatever
    // it is — and "Poppins" is a typeface.
    expect(namesIn('Priya sent the deck')).toEqual([]);
    expect(namesIn('Changing the UI/UX and the idea section')).toEqual([]);
  });

  it('refuses the capitalised things that are never people', () => {
    expect(namesIn('Make the font into Google Poppins')).toEqual([]);
    expect(namesIn('Send it to Slack')).toEqual([]);
    expect(namesIn('A meeting about Monday')).toEqual([]);
    expect(namesIn('Give it to me')).toEqual([]);
  });
});

describe('who the journal has named', () => {
  it('finds them across meetings, tasks and ideas alike', () => {
    actions.addMeeting('Rota review with Priya');
    actions.addTask('Send the deck to Ravi');
    actions.addIdea('A shared template, mentioned it to Nikhil');

    expect(mentioned(getState()).map((m) => m.name).sort()).toEqual([
      'Nikhil',
      'Priya',
      'Ravi',
    ]);
  });

  it('reads the body of a meeting as well as its title', () => {
    // "With Mohit Kumar · Work" is what the sorter writes into the note.
    actions.saveSpoken([
      {
        type: 'meeting',
        date: dayKey(),
        time: '14:00',
        text: 'Web development progress',
        note: 'With Mohit Kumar · Work',
      },
    ]);

    expect(mentioned(getState()).map((m) => m.name)).toEqual(['Mohit Kumar']);
  });

  it('leaves out somebody already on file', () => {
    // They have a row of their own above; offering to add them again is the
    // app failing to recognise its own records.
    actions.addPerson('Met Priya at the design meetup');
    actions.addTask('Send the deck to Priya');

    expect(mentioned(getState())).toEqual([]);
  });

  it('counts every line that names them, and quotes the most recent', () => {
    actions.addTask('Send the deck to Priya');
    actions.addTask('Book the room with Priya');

    const [priya] = mentioned(getState());
    expect(priya.times).toBe(2);
    expect(priya.name).toBe('Priya');
  });

  it('has nothing to say about a journal with no names in it', () => {
    actions.addTask('Change the UI and the idea section');
    expect(mentioned(getState())).toEqual([]);
  });
});

describe('nobody is not somebody', () => {
  it('arms no follow-up for a day that met nobody', () => {
    // "Nobody" is the check-in's one-tap answer, and it was minting a person
    // called Nobody with a nudge to chase them up in three days.
    const nobody = actions.addPerson('Nobody');

    expect(nobody.followUpAt).toBeNull();
    expect(dueFollowUps(getState())).toEqual([]);
  });

  it('keeps the record, and keeps it off the list', () => {
    actions.addPerson('Nobody');

    // What a day was asked and answered is worth keeping — it simply owes
    // nobody anything.
    expect(getState().people).toHaveLength(1);
    expect(todayPeople(getState())).toEqual([]);
  });

  it('still leaves a real one alone', () => {
    const priya = actions.addPerson('Met Priya at the design meetup');

    expect(priya.followUpAt).not.toBeNull();
    expect(todayPeople(getState()).map((p) => p.name)).toEqual(['Priya']);
  });

  it('drops a follow-up already armed on one, not only new ones', () => {
    // A fix that only helps journals started after it is not a fix.
    actions.addPerson('Met Priya');
    const stale = { ...getState().people[0], name: 'Nobody', note: 'Nobody', followUpAt: 1 };
    actions.saveSpoken([]);
    // Written straight in, the way a journal from before this carries it.
    getState().people[0] = stale;

    expect(dueFollowUps(getState()).map((p) => p.name)).not.toContain('Nobody');
  });
});
