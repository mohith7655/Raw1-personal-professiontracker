import { buildTimeline, isNilAnswer, nested, newestFirst, type TimelineEvent } from '../timeline';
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

/**
 * A night, and the half a watch cannot measure.
 *
 * The hours are the watch's account of the night. How it left you is
 * `Night.feel`, and why it went that way is `Night.aside` — and neither was
 * anywhere on the timeline, so a run of five-hour nights read identically
 * whether they wrecked you or not. That is the whole reason the two scales are
 * asked for, and the row was throwing the answer away.
 */
describe('what a night says on the timeline', () => {
  const night = () => buildTimeline(getState()).find((event) => event.kind === 'Sleep')!;

  const sleep = (date: string) => {
    actions.logSleep(8.3, 1, date);
    return date;
  };

  it('says the hours, as it always did', () => {
    sleep('2026-09-10');

    expect(night().title).toBe('8.3h slept');
    expect(night().detail).toMatch(/1h 00m deep/);
  });

  it('says how the night left you, once it has been said', () => {
    const date = sleep('2026-09-10');

    actions.setNightFeel(date, { mood: 4, energy: 2 });

    // The faces, not the words for them. Told apart without labels because
    // the two scales do not share a set of glyphs — mood is the faces, energy
    // is the monkeys — which is the pairing the check-in timeline has always
    // drawn beside the hours of this same night.
    expect(night().detail).toContain('🙂');
    expect(night().detail).toContain('🐒');
  });

  it('leaves a scale off rather than guessing at it', () => {
    const date = sleep('2026-09-10');

    actions.setNightFeel(date, { mood: 4 });

    // A night measured and never rated is a shorter line, not a line with a
    // gap in it — and certainly not one claiming an energy nobody gave.
    expect(night().detail).toContain('🙂');
    for (const monkey of ['🙈', '🐒', '🦧', '🐵', '🦍']) {
      expect(night().detail).not.toContain(monkey);
    }
  });

  it('carries the note written about it', () => {
    const date = sleep('2026-09-10');

    actions.setNightAside(date, 'Cat woke me at four');

    expect(night().aside).toBe('Cat woke me at four');
  });

  it('drops the note when it is emptied rather than storing a blank', () => {
    const date = sleep('2026-09-10');
    actions.setNightAside(date, 'Cat woke me at four');

    actions.setNightAside(date, '   ');

    expect(night().aside).toBeUndefined();
    expect(getState().nights[0].aside).toBeUndefined();
  });
});

/**
 * What survives a night being measured again.
 *
 * The watch corrects its own numbers and has nothing to say about how the
 * night felt or what was written about it. Both are answers somebody gave, and
 * the next sync must not wipe them.
 */
describe('a note on a night that gets re-measured', () => {
  const NIGHT = {
    date: '2026-09-10',
    total: 8.3,
    deep: 1,
    bed: '00:40',
    wake: '08:59',
    source: 'health' as const,
  };

  it('rides across a fresh read from the watch', () => {
    actions.importNights([NIGHT]);
    actions.setNightAside(NIGHT.date, 'Cat woke me at four');
    actions.setNightFeel(NIGHT.date, { mood: 2 });

    actions.importNights([{ ...NIGHT, total: 7.9, deep: 0.8 }]);

    const kept = getState().nights.find((n) => n.date === NIGHT.date)!;
    expect(kept.total).toBe(7.9);
    expect(kept.aside).toBe('Cat woke me at four');
    expect(kept.feel?.mood).toBe(2);
  });

  it('rides across the hours being corrected by hand', () => {
    actions.importNights([NIGHT]);
    actions.setNightAside(NIGHT.date, 'Cat woke me at four');

    actions.setNightHours(NIGHT.date, '01:00', '08:00');

    const kept = getState().nights.find((n) => n.date === NIGHT.date)!;
    expect(kept.bed).toBe('01:00');
    expect(kept.aside).toBe('Cat woke me at four');
  });
});



describe('what came out of a thing, drawn under the thing', () => {
  const row = (id: string, title: string, fromId?: string): TimelineEvent => ({
    id,
    rowId: id,
    date: '2026-09-16',
    time: '14:00',
    domain: 'professional',
    kind: fromId ? 'Task' : 'Meeting',
    title,
    ...(fromId ? { fromId } : {}),
  });

  it('lifts a task out of clock order and sets it under its meeting', () => {
    // In clock order the two calls a meeting left you owing land wherever
    // their own stamps put them, and the only hint that they are related is a
    // category two unrelated afternoons would share just as well.
    const out = nested([
      row('m1', 'Rota review'),
      row('x', 'Something else'),
      row('t1', 'Send the deck', 'm1'),
      row('t2', 'Book the room', 'm1'),
    ]);

    expect(out.map((e) => e.title)).toEqual([
      'Rota review',
      'Send the deck',
      'Book the room',
      'Something else',
    ]);
    expect(out.map((e) => e.under)).toEqual([undefined, true, true, undefined]);
  });

  it('leaves a child whose parent is not on this day where it was', () => {
    // Still owed; it has simply lost the note saying where it came from, which
    // is the failure this shape is built to fail with.
    const out = nested([row('x', 'Something else'), row('t1', 'Send the deck', 'gone')]);

    expect(out.map((e) => e.title)).toEqual(['Something else', 'Send the deck']);
    expect(out.every((e) => !e.under)).toBe(true);
  });

  it('gives back exactly what it was handed when nothing names a parent', () => {
    const plain = [row('m1', 'Rota review'), row('x', 'Something else')];
    expect(nested(plain)).toBe(plain);
  });

  it('never puts a row under itself', () => {
    const odd = { ...row('m1', 'Rota review'), fromId: 'm1' };
    expect(nested([odd]).map((e) => e.under)).toEqual([undefined]);
  });

  it('carries the link onto the rows the day is built from', () => {
    const meeting = actions.addMeeting('Rota review', '2026-09-16');
    actions.addTask('Send the deck', '2026-09-16', undefined, undefined, undefined, {
      fromId: meeting.id,
    });

    const day = buildTimeline(getState()).filter((e) => e.date === '2026-09-16');
    expect(day.find((e) => e.kind === 'Task')?.fromId).toBe(meeting.id);
    expect(nested(day).find((e) => e.kind === 'Task')?.under).toBe(true);
  });
});
