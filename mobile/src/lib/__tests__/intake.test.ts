import {
  advanced,
  blocking,
  choose,
  dayOfWhen,
  entriesOf,
  fileIntake,
  finished,
  matchCategory,
  matchChoice,
  matchTags,
  minutesSaid,
  owedIn,
  saidNothing,
  skip,
  slotOf,
  slotsFor,
  splitTasks,
  startIntake,
  take,
  toggleTag,
  whenOfDay,
  withCategory,
  withTags,
  type Intake,
} from '../intake';
import { dueAt } from '../deadline';
import { actions, getState, unloadStore } from '../../store';
import type { Tag } from '../../types';

/**
 * The questions asked before anything is written down.
 *
 * Two things are under test and the second is the point of the first. One: a
 * meeting is asked about a meeting and a workout about a workout, so the
 * answers are worth having. Two: neither of them, nor anything else, can reach
 * the journal without a category and a tag on it — which is the only reason
 * any of it can be found again a month later.
 */

const tag = (id: string, label: string, parentId?: string): Tag => ({
  id,
  label,
  icon: parentId ? 'tag' : 'box',
  color: '#1d4ed8',
  kind: parentId ? 'tag' : 'category',
  ...(parentId ? { parentId } : {}),
});

const WORK = tag('c1', 'Work');
const HEALTH = tag('c2', 'Health');
const PRICING = tag('t1', 'Pricing', 'c1');
const HIRING = tag('t2', 'Hiring', 'c1');
const CARDIO = tag('t3', 'Cardio', 'c2');

const NOW = new Date('2026-09-15T14:30:00');

/** An intake walked to the end, answering every question along the way. */
const answerAll = (kind: Parameters<typeof startIntake>[0], said: string[]): Intake => {
  let intake = startIntake(kind, undefined, NOW);
  for (const words of said) intake = take(intake, words);
  return intake;
};

describe('which questions each kind is asked', () => {
  it('asks a meeting about the things a meeting has', () => {
    const asks = slotsFor('meeting').map((slot) => slot.id);
    expect(asks).toEqual(['subject', 'with', 'setting', 'tasks', 'category', 'tags']);
  });

  it('asks a workout about minutes, which no other kind is asked', () => {
    expect(slotsFor('workout').map((slot) => slot.id)).toContain('minutes');
    expect(slotsFor('meeting').map((slot) => slot.id)).not.toContain('minutes');
  });

  it('ends every single kind on the same two, without exception', () => {
    // The rule the whole module exists for. An entry with no heading is an
    // entry you will only ever find by scrolling.
    for (const kind of ['meeting', 'idea', 'task', 'workout', 'meal', 'person', 'note'] as const) {
      expect(slotsFor(kind).slice(-2).map((slot) => slot.id)).toEqual(['category', 'tags']);
      expect(slotsFor(kind).slice(-2).every((slot) => slot.required)).toBe(true);
    }
  });

  it('opens on the first question it does not already know the answer to', () => {
    // "Remind me to call the dentist" has answered "what needs doing" before
    // it was asked, and asking it anyway is the app not listening.
    const seeded = startIntake('task', { text: 'Call the dentist' }, NOW);
    expect(slotOf(seeded)?.id).toBe('when');
    expect(slotOf(startIntake('task', undefined, NOW))?.id).toBe('subject');
  });

  it('does not ask when a task is owed if the sentence already said', () => {
    const tomorrow = startIntake('task', { text: 'Call the dentist', on: '2026-09-16' }, NOW);
    expect(slotOf(tomorrow)?.id).toBe('category');
    expect(tomorrow.answers.said.when).toBe('tomorrow');
  });

  it('leaves the question standing for a day it cannot name back', () => {
    const later = startIntake('task', { text: 'Call the dentist', on: '2026-11-02' }, NOW);
    // Not one of the four it offers, so it asks rather than deciding.
    expect(later.answers.said.when).toBe('');
    expect(later.on).toBe('2026-11-02');
  });
});

describe('moving through the questions', () => {
  it('will not move past a question it cannot do without', () => {
    const opened = startIntake('meeting', undefined, NOW);
    const shrugged = take(opened, 'no idea');

    // "No idea" is words, so it is taken — it is an answer about a meeting.
    expect(shrugged.at).toBe(1);
    // Nothing at all is not.
    expect(take(opened, '').at).toBe(0);
    expect(take(opened, 'nothing').at).toBe(0);
  });

  it('moves past an optional one that was waved away, and does not re-ask it', () => {
    let intake = take(startIntake('meeting', undefined, NOW), 'Q4 pricing');
    intake = take(intake, 'no');

    expect(slotOf(intake)?.id).toBe('setting');
    // Waved away is recorded as waved away, not as unasked.
    expect(intake.answers.said.with).toBe('');
  });

  it('asks a choice again rather than guessing which was meant', () => {
    let intake = take(startIntake('meeting', undefined, NOW), 'Q4 pricing');
    intake = take(intake, 'Priya and Ravi');
    const puzzled = take(intake, 'it was a work catch-up with a friend');

    // Both answers in one sentence is not an answer.
    expect(puzzled.at).toBe(intake.at);
    expect(take(intake, 'work').answers.said.setting).toBe('work');
  });

  it('skips a question it can do without', () => {
    const intake = take(startIntake('meeting', undefined, NOW), 'Q4 pricing');
    expect(slotOf(intake)?.id).toBe('with');
    expect(slotOf(skip(intake))?.id).toBe('setting');
  });

  it('will not skip the filing, or the entry itself', () => {
    // A skip that could step over the filing is a second door to the thing
    // this module exists to shut, and hiding the button is not shutting it.
    const opened = startIntake('meal', undefined, NOW);
    expect(slotOf(skip(opened))?.id).toBe('subject');

    const filing = take(opened, 'Grain bowl');
    expect(slotOf(filing)?.id).toBe('category');
    expect(slotOf(skip(skip(skip(filing))))?.id).toBe('category');
    expect(finished(skip(filing))).toBe(false);
  });
});

describe('what is not allowed through', () => {
  it('refuses an entry with no category', () => {
    let intake = take(startIntake('note', undefined, NOW), 'Ravi is moving to Leeds');
    intake = withTags(intake, ['t1']);

    expect(blocking(intake)).toMatch(/category/i);
    expect(fileIntake(intake, NOW)).toBeNull();
  });

  it('refuses an entry with no tags', () => {
    let intake = take(startIntake('note', undefined, NOW), 'Ravi is moving to Leeds');
    intake = withCategory(intake, 'c1');

    expect(blocking(intake)).toMatch(/tag/i);
    expect(fileIntake(intake, NOW)).toBeNull();
  });

  it('refuses one that has been filed and then unfiled again', () => {
    // The picker can take a category back off after the question about it was
    // answered, so the guard runs on the way out as well as at each question.
    let intake = take(startIntake('note', undefined, NOW), 'Ravi is moving to Leeds');
    intake = withTags(withCategory(intake, 'c1'), ['t1']);
    expect(blocking(intake)).toBeNull();

    expect(blocking(withCategory(intake, undefined))).toMatch(/category/i);
  });

  it('lets one through once it has both', () => {
    let intake = take(startIntake('note', undefined, NOW), 'Ravi is moving to Leeds');
    intake = withTags(withCategory(intake, 'c1'), ['t1']);

    expect(blocking(intake)).toBeNull();
    expect(finished(advanced(intake))).toBe(true);
  });
});

describe('hearing a category and a tag', () => {
  it('takes the heading however it was said', () => {
    expect(matchCategory([WORK, HEALTH], 'work')?.id).toBe('c1');
    expect(matchCategory([WORK, HEALTH], 'file it under Work please')?.id).toBe('c1');
    expect(matchCategory([WORK, HEALTH], 'health')?.id).toBe('c2');
  });

  it('asks again rather than picking between two it heard', () => {
    expect(matchCategory([WORK, HEALTH], 'work and health')).toBeNull();
    expect(matchCategory([WORK, HEALTH], 'the usual one')).toBeNull();
    expect(matchCategory([WORK, HEALTH], 'no')).toBeNull();
  });

  it('takes a list of labels, and says which words were not labels', () => {
    const { hit, missed } = matchTags([PRICING, HIRING, CARDIO], 'pricing and hiring and sprint');

    expect(hit.map((t) => t.id)).toEqual(['t1', 't2']);
    // Handed back rather than made: a misheard word becoming a permanent tag
    // that nobody saw is how a vocabulary fills with rubbish.
    expect(missed).toEqual(['sprint']);
  });

  it('hears a hashed label, and a plural of one', () => {
    expect(matchTags([PRICING], '#pricing').hit.map((t) => t.id)).toEqual(['t1']);
    expect(matchTags([CARDIO], 'cardios').hit.map((t) => t.id)).toEqual(['t3']);
  });

  it('is not fooled by the words people wrap a label in', () => {
    const { hit, missed } = matchTags([PRICING], 'put the pricing tag on it');
    expect(hit.map((t) => t.id)).toEqual(['t1']);
    expect(missed).toEqual([]);
  });

  it('does not offer a whole sentence as a label to make', () => {
    // Somebody answering the labels question with a sentence has not named a
    // label, and a tag called "the pricing one went on a bit" helps nobody.
    const { hit, missed } = matchTags([CARDIO], 'the meeting sort of went on a bit honestly');
    expect(hit).toEqual([]);
    expect(missed).toEqual([]);
  });
});

describe('reading the rest of an answer', () => {
  it('knows the ways of saying no', () => {
    expect(saidNothing('no')).toBe(true);
    expect(saidNothing('nothing really')).toBe(true);
    expect(saidNothing('  ')).toBe(true);
    // A sentence with "no" inside it is an answer, not a refusal.
    expect(saidNothing('no follow-up needed, Priya is doing it')).toBe(false);
  });

  it('splits a list of things to do on the strong separators only', () => {
    expect(splitTasks('send the deck, book a room, then email Priya')).toEqual([
      'Send the deck',
      'Book a room',
      'Email Priya',
    ]);
  });

  it('leaves a bare "and" alone, because it cannot tell which one it is', () => {
    // "Call Bob and Sue" is one thing and "send the deck and book a room" is
    // two, and nothing in a transcript tells them apart. One task with the
    // right words beats two with the wrong ones.
    expect(splitTasks('call Bob and Sue')).toEqual(['Call Bob and Sue']);
  });

  it('has nothing to do when nothing was said', () => {
    expect(splitTasks('no')).toEqual([]);
    expect(splitTasks('')).toEqual([]);
  });

  it('reads minutes however they were given', () => {
    expect(minutesSaid('45')).toBe(45);
    expect(minutesSaid('about 40 minutes')).toBe(40);
    expect(minutesSaid('an hour')).toBe(60);
    expect(minutesSaid('half an hour')).toBe(30);
    expect(minutesSaid('an hour and a half')).toBe(90);
    expect(minutesSaid('forty five')).toBe(45);
    expect(minutesSaid('ages')).toBeUndefined();
  });

  it('matches one named answer, and only one', () => {
    const options = [
      { value: 'a', label: 'A', said: ['work'] },
      { value: 'b', label: 'B', said: ['personal'] },
    ];
    expect(matchChoice(options, 'it was work')).toBe('a');
    expect(matchChoice(options, 'work and personal')).toBeNull();
    expect(matchChoice(options, 'neither really')).toBeNull();
  });

  it('turns the four deadlines into days, and back', () => {
    expect(dayOfWhen('today', NOW)).toBe('2026-09-15');
    expect(dayOfWhen('tomorrow', NOW)).toBe('2026-09-16');
    expect(dayOfWhen('week', NOW)).toBe('2026-09-22');
    expect(dayOfWhen('', NOW)).toBeUndefined();

    expect(whenOfDay('2026-09-16', NOW)).toBe('tomorrow');
    expect(whenOfDay('2026-11-02', NOW)).toBeUndefined();
  });
});

describe('what a finished intake becomes', () => {
  it('puts a meeting together out of its own answers', () => {
    let intake = answerAll('meeting', [
      'Q4 pricing',
      'Priya and Ravi',
      'work',
      'send the deck, book the follow-up',
    ]);
    intake = withTags(withCategory(intake, 'c1'), ['t1']);

    const [meeting, ...tasks] = entriesOf(intake, NOW);
    expect(meeting).toMatchObject({
      type: 'meeting',
      date: '2026-09-15',
      text: 'Q4 pricing',
      // Who it was with and what kind of meeting it was go in the body: the
      // title is what the row reads as in a list.
      note: 'With Priya and Ravi · Work',
    });
    expect(tasks.map((entry) => entry.text)).toEqual(['Send the deck', 'Book the follow-up']);
    expect(tasks.every((entry) => entry.type === 'task')).toBe(true);
  });

  it('keeps an idea and what it is for in one line', () => {
    // Four answers now: an idea is asked when it is owed too, because the
    // journal has always let one carry a deadline. See `SLOTS`.
    let intake = answerAll('idea', [
      'A shared deck template',
      'so nobody rebuilds it',
      'no',
      'no',
    ]);
    intake = withTags(withCategory(intake, 'c1'), ['t1']);

    expect(entriesOf(intake, NOW)[0]).toMatchObject({
      type: 'idea',
      text: 'A shared deck template — so nobody rebuilds it',
    });
  });

  it('writes a workout the way a workout at the gym is written', () => {
    let intake = answerAll('workout', ['Intervals', '40 minutes', 'good']);
    intake = withTags(withCategory(intake, 'c2'), ['t3']);

    expect(entriesOf(intake, NOW)[0]).toMatchObject({
      type: 'idea',
      text: 'Workout · Intervals · 40 mins · felt Good',
    });
  });

  it('files a task on the day it is owed rather than the day it was said', () => {
    let intake = answerAll('task', ['Call the dentist', 'tomorrow']);
    intake = withTags(withCategory(intake, 'c1'), ['t1']);

    expect(entriesOf(intake, NOW)[0]).toMatchObject({
      type: 'task',
      date: '2026-09-16',
      text: 'Call the dentist',
    });
  });

  it('has nothing to file without the entry itself', () => {
    expect(entriesOf(startIntake('note', undefined, NOW), NOW)).toEqual([]);
  });
});

describe('writing it to the journal', () => {
  beforeEach(async () => {
    await unloadStore();
  });

  it('puts the same filing on the entry and on every task it raised', () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const pricing = actions.addTag('Pricing', 'tag', '#111', work.id)!;

    let intake = answerAll('meeting', ['Q4 pricing', 'Priya', 'work', 'send the deck']);
    intake = withTags(withCategory(intake, work.id), [pricing.id]);

    const receipt = fileIntake(intake, NOW);

    expect(receipt).toBe('Meeting · Q4 pricing (+1 task)');
    // The heading rides in with the labels as one flat list, which is how
    // every record in the journal carries its filing — see `lib/filing`.
    expect(getState().meetings[0].tagIds).toEqual([work.id, pricing.id]);
    expect(getState().tasks[0].tagIds).toEqual([work.id, pricing.id]);
  });

  it('writes the entry and its tasks in one go', () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const pricing = actions.addTag('Pricing', 'tag', '#111', work.id)!;

    let intake = answerAll('idea', [
      'A shared deck template',
      'no',
      'no',
      'draft it, ask Priya',
    ]);
    intake = withTags(withCategory(intake, work.id), [pricing.id]);
    fileIntake(intake, NOW);

    // One commit rather than three: each single-entry action reads the state
    // it was given, so three in a row would leave only the last standing.
    expect(getState().ideas).toHaveLength(1);
    expect(getState().tasks).toHaveLength(2);
  });

  it('carries a deadline set properly rather than picked from four words', () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const pricing = actions.addTag('Pricing', 'tag', '#111', work.id)!;

    let intake = answerAll('task', ['Send the deck']);
    // What the sheet hands back. "Today / Tomorrow / Next week / No deadline"
    // are the four answers somebody says out loud, and they were also the only
    // four the app could hold — so an entry taken down by conversation could
    // never be given an hour, an early alert or a repeat. See `owedIn`.
    intake = owedIn(intake, {
      due: dueAt('2026-09-18', '09:00'),
      timed: true,
      early: 30,
      repeat: 'weekdays',
    });
    intake = withTags(withCategory(intake, work.id), [pricing.id]);
    fileIntake(intake, NOW);

    expect(getState().tasks[0]).toMatchObject({
      text: 'Send the deck',
      due: dueAt('2026-09-18', '09:00'),
      timed: true,
      early: 30,
      repeat: 'weekdays',
    });
  });

  it('files it on the day it is owed, whichever way the day was given', () => {
    let intake = answerAll('task', ['Send the deck']);
    intake = owedIn(intake, { due: dueAt('2026-09-18', '09:00'), timed: true });

    expect(entriesOf(intake, NOW)[0]).toMatchObject({ type: 'task', date: '2026-09-18' });
  });

  it('lets an idea be owed by an hour, the way the composer always has', () => {
    const work = actions.addTag('Work', 'box', '#111')!;
    const pricing = actions.addTag('Pricing', 'tag', '#111', work.id)!;

    let intake = answerAll('idea', ['A shared deck template', 'so nobody rebuilds it']);
    intake = owedIn(intake, { due: dueAt('2026-09-18'), timed: false });
    intake = take(intake, 'no');
    intake = withTags(withCategory(intake, work.id), [pricing.id]);
    fileIntake(intake, NOW);

    expect(getState().ideas[0]).toMatchObject({
      due: dueAt('2026-09-18'),
      timed: false,
    });
  });

  it('takes "no deadline" as an answer, and moves past the question', () => {
    let intake = answerAll('task', ['Send the deck']);
    intake = owedIn(intake, {});

    // Answered, not skipped — the question does not come round again, and
    // nothing was invented to satisfy it.
    expect(entriesOf(intake, NOW)[0]).not.toHaveProperty('due');
    expect(slotOf(intake)?.id).toBe('category');
  });

  it('marks a day chosen from the four words as a day with no hour', () => {
    // "Tomorrow" has to resolve to a moment for anything to be scheduled
    // against it, and the moment is six in the evening — which nobody said.
    const intake = answerAll('task', ['Call the dentist', 'tomorrow']);

    expect(entriesOf(intake, NOW)[0]).toMatchObject({ timed: false });
  });

  it('writes nothing at all when the filing is missing', () => {
    const intake = take(startIntake('note', undefined, NOW), 'Ravi is moving to Leeds');

    expect(fileIntake(intake, NOW)).toBeNull();
    expect(getState().ideas).toHaveLength(0);
  });
});

describe('answering by tapping rather than by speaking', () => {
  it('takes a named answer straight, without matching it against speech', () => {
    let intake = take(startIntake('meeting', undefined, NOW), 'Q4 pricing');
    intake = take(intake, 'Priya');
    intake = choose(intake, 'personal');

    expect(intake.answers.said.setting).toBe('personal');
    expect(slotOf(intake)?.id).toBe('tasks');
  });

  it('leaves the conversation where it is while labels are being tapped', () => {
    // Speaking a label is an answer and the next question follows it; tapping
    // one is somebody working down a picker who may well take another.
    let intake = take(startIntake('meal', undefined, NOW), 'Grain bowl');
    intake = withCategory(intake, 'c1');

    expect(slotOf(intake)?.id).toBe('category');
    expect(slotOf(advanced(intake))?.id).toBe('tags');
  });

  it('drops the labels when the heading under them changes', () => {
    // A tag only means anything inside its own category — two people can both
    // have "Sleep", one under Health and one under Work.
    let intake = take(startIntake('meal', undefined, NOW), 'Grain bowl');
    intake = withTags(withCategory(intake, 'c1'), ['t1']);
    intake = withCategory(intake, 'c2');

    expect(intake.answers.tagIds).toEqual([]);
  });

  it('takes a label off again', () => {
    let intake = take(startIntake('meal', undefined, NOW), 'Grain bowl');
    intake = withTags(withCategory(intake, 'c1'), ['t1', 't2']);

    expect(toggleTag(intake, 't1').answers.tagIds).toEqual(['t2']);
    expect(toggleTag(toggleTag(intake, 't1'), 't1').answers.tagIds).toEqual(['t2', 't1']);
  });
});
