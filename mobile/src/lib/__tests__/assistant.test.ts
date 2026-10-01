import {
  applyAct,
  briefOf,
  dayFor,
  dayOf,
  hoursSaid,
  sleepSaid,
  localPlan,
  matchTask,
  measureAsked,
  normalisePlan,
  saidList,
  saidMeasure,
  timeOf,
  waterSaid,
  type Act,
  type Brief,
  type Day,
} from '../assistant';
import { actions, getState, unloadStore } from '../../store';
import {
  DEFAULT_BREAKS,
  DEFAULT_DIAL,
  DEFAULT_GOALS,
  DEFAULT_REMINDERS,
  DEFAULT_SLEEP_SYNC,
  type State,
} from '../../types';

/**
 * The half of the assistant that decides, rather than the half that talks.
 *
 * A model with a pen in somebody's journal is a model that can invent a day
 * they did not have. It never gets one: it names an act, this is what checks
 * the act against what the act needs, and an act missing a piece becomes a
 * question back to the user rather than a guess on their behalf. Which makes
 * these the tests that matter — everything else is a microphone.
 */

const EMPTY: State = {
  nights: [],
  metrics: {},
  emotions: {},
  feels: {},
  meals: [],
  people: [],
  ideas: [],
  tasks: [],
  meetings: [],
  projects: [],
  reminders: DEFAULT_REMINDERS,
  goals: DEFAULT_GOALS,
  hydration: {},
  breaks: DEFAULT_BREAKS,
  asks: [],
  templates: [],
  dial: DEFAULT_DIAL,
  places: [],
  triggers: [],
  routines: [],
  tags: [],
  visits: [],
  trips: [],
  sleepSync: DEFAULT_SLEEP_SYNC,
  autoCheckIn: true,
  answered: {},
  skipped: {},
};

const brief = (over: Partial<Brief> = {}): Brief => ({
  now: '14:30',
  today: '2026-09-02',
  day: {},
  questions: [],
  tasks: [],
  kinds: ['idea', 'task'],
  logs: ['meeting', 'idea', 'task', 'workout', 'note'],
  ...over,
});

describe('checking what the model came back with', () => {
  it('keeps a plain sentence, with nothing done about it', () => {
    expect(normalisePlan({ say: 'Two things left today.', act: { kind: 'none' } })).toEqual({
      say: 'Two things left today.',
      act: { kind: 'none' },
    });
  });

  it('refuses a reply that says nothing', () => {
    // Nothing to speak is nothing to speak: the screen has its own words for
    // a turn it could not get an answer to.
    expect(normalisePlan({ say: '   ', act: { kind: 'none' } })).toBeNull();
    expect(normalisePlan(null)).toBeNull();
    expect(normalisePlan('sure')).toBeNull();
  });

  it('drops an act it does not recognise rather than guessing at it', () => {
    const plan = normalisePlan({ say: 'Done.', act: { kind: 'delete_everything' } });
    expect(plan?.act).toEqual({ kind: 'none' });
  });

  it('turns a task with no words in it into the questions that ask for them', () => {
    // It used to be dropped, on the reasoning that a task with no words is not
    // a task. It is not a task *yet* — and the first thing an intake asks is
    // what it should say, so there is somewhere for the sentence to go now.
    expect(normalisePlan({ say: 'Added.', act: { kind: 'task', text: '  ' } })?.act).toEqual({
      kind: 'log',
      type: 'task',
    });
  });

  it('takes every way the model says "write this down" as one act', () => {
    // The model has always answered "task" and "note"; both mean an entry, and
    // an entry is taken down rather than filed on the spot — see `lib/intake`.
    expect(normalisePlan({ say: 'Right.', act: { kind: 'task', text: 'Call Ravi' } })?.act).toEqual({
      kind: 'log',
      type: 'task',
      text: 'Call Ravi',
    });
  });

  it('will not write a standing question with no hour', () => {
    // An hour is what makes it a question rather than a note, and an app that
    // picks one has decided when to interrupt somebody on their behalf.
    const plan = normalisePlan({
      say: 'What time?',
      act: { kind: 'question', question: 'How is the knee?' },
    });
    expect(plan?.act).toEqual({ kind: 'none' });
  });

  it('takes a question that has everything it needs', () => {
    const plan = normalisePlan({
      say: 'I will ask you at eight.',
      act: { kind: 'question', question: 'How is the knee?', time: '20:00', type: 'idea' },
    });
    expect(plan?.act).toEqual({
      kind: 'question',
      question: 'How is the knee?',
      time: '20:00',
      type: 'idea',
    });
  });

  it('takes a note down as a kind the intake actually has questions for', () => {
    const plan = normalisePlan({
      say: 'Noted.',
      act: { kind: 'note', text: 'Ravi is moving to Leeds', type: 'nonsense' },
    });
    // An unknown kind is still something the person said, so it lands on the
    // plain entry rather than being thrown away.
    expect(plan?.act).toEqual({
      kind: 'log',
      type: 'note',
      text: 'Ravi is moving to Leeds',
    });
  });

  it('keeps the kind when the model named one the intake knows', () => {
    const plan = normalisePlan({
      say: 'Right, a meeting.',
      act: { kind: 'log', type: 'meeting' },
    });
    expect(plan?.act).toEqual({ kind: 'log', type: 'meeting' });
  });
});

describe('reading an hour out of what was said', () => {
  it('takes the ways people actually say one', () => {
    expect(timeOf('7pm')).toBe('19:00');
    expect(timeOf('7:30pm')).toBe('19:30');
    expect(timeOf('07:30')).toBe('07:30');
    expect(timeOf('12am')).toBe('00:00');
    expect(timeOf('12pm')).toBe('12:00');
  });

  it('refuses what is not an hour', () => {
    expect(timeOf('later')).toBeNull();
    expect(timeOf('25:00')).toBeNull();
    expect(timeOf('7:75')).toBeNull();
    expect(timeOf(undefined)).toBeNull();
  });
});

describe('what it says with no model to ask', () => {
  it('reads out the questions when asked to run them', () => {
    const plan = localPlan('ask me my pending questions', brief({
      questions: [{ id: 'q1', q: 'How did lunch go?' }],
    }));

    expect(plan.act).toEqual({ kind: 'questions' });
    expect(plan.say).toMatch(/1 question waiting/);
  });

  it('says so when nothing is waiting, rather than starting an empty run', () => {
    const plan = localPlan('ask me my questions', brief());

    expect(plan.act).toEqual({ kind: 'none' });
    expect(plan.say).toMatch(/up to date/);
  });

  it('reads the list back when asked what is on it', () => {
    const plan = localPlan('what are my tasks', brief({
      tasks: [
        { id: 't1', text: 'Call the dentist' },
        { id: 't2', text: 'Book the car in' },
      ],
    }));

    expect(plan.say).toContain('Call the dentist');
    expect(plan.say).toContain('Book the car in');
    expect(plan.act).toEqual({ kind: 'none' });
  });

  it('takes a task down, in the words it was said in', () => {
    const plan = localPlan('remind me to call Dr Aziz about the referral', brief());

    // Their capitals, not the matcher's: "Dr Aziz" is a name and "dr aziz"
    // is not.
    expect(plan.act).toMatchObject({
      kind: 'log',
      type: 'task',
      text: 'Call Dr Aziz about the referral',
    });
  });

  it('asks for the hour instead of picking one', () => {
    const plan = localPlan('ask me how the knee is', brief());

    expect(plan.act).toEqual({ kind: 'none' });
    expect(plan.say).toMatch(/what should i ask|what time/i);
  });

  it('builds the standing question once it has both halves', () => {
    const plan = localPlan('ask me at 7pm how the knee is', brief());

    expect(plan.act).toEqual({
      kind: 'question',
      question: 'How the knee is',
      time: '19:00',
      type: 'idea',
    });
  });

  it('knows when it is being dismissed', () => {
    expect(localPlan('that’s all thanks', brief()).act).toEqual({ kind: 'done' });
    expect(localPlan('stop', brief()).act).toEqual({ kind: 'done' });
    expect(localPlan('thanks', brief()).act).toEqual({ kind: 'done' });
    expect(localPlan('I am done', brief()).act).toEqual({ kind: 'done' });
  });

  it('does not say goodbye to a sentence that merely contains "done"', () => {
    // The bug this replaced: "strike that task off, it was done" ended the
    // conversation instead of ticking anything off.
    const plan = localPlan('hey strike off that task, it was done', brief());

    expect(plan.act.kind).toBe('complete');
  });

  it('ticks a task off however that was asked for', () => {
    for (const said of [
      'strike off the dentist task',
      'tick the dentist one off',
      'mark the dentist task as done',
      'cross that off, it is done',
    ]) {
      expect(localPlan(said, brief()).act.kind).toBe('complete');
    }
  });

  it('logs a night when it is told to, rather than reading one back', () => {
    // The sentence that exposed this: "log my sleep as 13 hours on yesterday"
    // matched the sleep *question* and came back "nothing has recorded that".
    const plan = localPlan('I want you to log my sleep as 13 hours on yesterday', brief());

    expect(plan.act).toMatchObject({ kind: 'sleep', hours: 13 });
    expect((plan.act as Extract<Act, { kind: 'sleep' }>).when).not.toBe(brief().today);
  });

  it('asks for the hours when it was told to log a night without them', () => {
    const plan = localPlan('log my sleep manually', brief());

    expect(plan.act).toEqual({ kind: 'none' });
    expect(plan.say).toBe('How many hours?');
  });

  it('does not tick something off when it was asked to make one', () => {
    // "Create a task to complete the report" has "task" and "complete" in it,
    // and is plainly not a request to tick anything off.
    const plan = localPlan('create a task to complete the report', brief());

    expect(plan.act).toMatchObject({ kind: 'log', type: 'task', text: 'Complete the report' });
  });

  it('takes a task said as "create a task stating..."', () => {
    const plan = localPlan('Create a task stating I have a meeting at 2am', brief());

    expect(plan.act).toMatchObject({ kind: 'log', type: 'task', text: 'I have a meeting at 2am' });
  });

  it('opens the task’s own questions when it was told nothing but the kind', () => {
    // It used to answer "What should the task say?" and leave the act empty,
    // which put the next sentence back through the whole matcher. The intake
    // asks that same question and is waiting for the answer to it.
    const plan = localPlan('create a task', brief());

    expect(plan.act).toEqual({ kind: 'log', type: 'task' });
  });

  it('opens the right questions for each kind it was asked to take down', () => {
    expect(localPlan('log a meeting', brief()).act).toEqual({ kind: 'log', type: 'meeting' });
    expect(localPlan('log my workout', brief()).act).toEqual({ kind: 'log', type: 'workout' });
    expect(localPlan('capture an idea', brief()).act).toEqual({ kind: 'log', type: 'idea' });
    expect(localPlan('make a new entry', brief()).act).toEqual({ kind: 'log', type: 'note' });
  });

  it('keeps the subject when the sentence already gave one', () => {
    expect(localPlan('log a meeting about the Q4 pricing', brief()).act).toEqual({
      kind: 'log',
      type: 'meeting',
      text: 'The Q4 pricing',
    });
  });

  it('does not open an intake for a question wearing the same nouns', () => {
    // "How long was my workout" and "log my workout" are the same two words
    // doing opposite jobs, and only the shape of the sentence tells them apart.
    expect(localPlan('how long was my workout today', brief()).act).toEqual({ kind: 'none' });
    expect(localPlan('what did I do at the gym', brief()).act).toEqual({ kind: 'none' });
  });

  it('logs a drink, and still answers a question about drinks', () => {
    expect(localPlan('log a glass of water', brief()).act).toEqual({
      kind: 'water',
      ml: 250,
      when: undefined,
    });
    expect(localPlan('add 500ml of water', brief()).act).toMatchObject({ kind: 'water', ml: 500 });
    // A question is still a question, even with "had" in it.
    expect(localPlan('how much water have I had today', brief()).act).toEqual({ kind: 'none' });
  });

  it('offers what it can do rather than inventing something', () => {
    const plan = localPlan('what is the capital of Peru', brief());

    expect(plan.act).toEqual({ kind: 'none' });
    expect(plan.say).toMatch(/tick one off/);
  });

  /**
   * The day's own numbers.
   *
   * "How many steps have I done today" used to fall all the way through to the
   * list of things this can do — which reads, to somebody who has just asked a
   * perfectly ordinary question about their own day, as the app refusing to
   * answer it.
   */
  it('answers a question about the day from the day', () => {
    const today: Day = { steps: 8420, stepGoal: 10000, water: 1500, waterGoal: 2500, sleep: 6.5 };

    expect(localPlan('how many steps did I take today', brief({ day: today })).say).toBe(
      '8,420 steps, of 10,000.',
    );
    expect(localPlan('how much water have I had', brief({ day: today })).say).toBe(
      '1.5 litres, of 2.5.',
    );
    expect(localPlan('how did I sleep', brief({ day: today })).say).toBe('6h 30m of sleep.');
  });

  it('asks nothing and writes nothing when it is only being asked a number', () => {
    const plan = localPlan('how many steps today', brief({ day: { steps: 100, stepGoal: 10000 } }));
    expect(plan.act).toEqual({ kind: 'none' });
  });

  it('says nothing was recorded rather than saying zero', () => {
    // Zero steps is a claim about somebody's morning. A phone with no watch
    // paired has not got one to make.
    const plan = localPlan('how many steps today', brief());

    expect(plan.say).toMatch(/nothing has recorded/i);
    expect(plan.say).not.toMatch(/\b0\b/);
  });

  it('reads the day back as a whole when that is what was asked', () => {
    const plan = localPlan('how am I doing today', brief({
      day: { steps: 8420, stepGoal: 10000, sleep: 7 },
    }));

    expect(plan.say).toContain('8,420 steps');
    expect(plan.say).toContain('7h 00m of sleep');
  });

  it('does not turn a refusal into a task', () => {
    // "I'm not going to do that task" is the sentence that would make a looser
    // matcher create a task called "do that task".
    const plan = localPlan('I am not doing that task today', brief({ tasks: [] }));
    expect(plan.act).toEqual({ kind: 'none' });
  });
});

describe('doing what was decided', () => {
  beforeEach(async () => {
    await unloadStore();
  });

  it('writes the standing question at the hour it was given', () => {
    applyAct({ kind: 'question', question: 'How is the knee?', time: '20:00', type: 'idea' });

    expect(getState().asks.at(-1)).toMatchObject({
      question: 'How is the knee?',
      time: '20:00',
      enabled: true,
    });
  });

  it('writes no entry at all — every one of those goes through the intake', () => {
    // The acts left here are a completion, two measurements and a standing
    // question, and none of them is a record anybody would look for by
    // category. Everything that is becomes a `log`, which is a conversation
    // rather than a write. See `lib/intake`.
    expect(applyAct({ kind: 'log', type: 'meeting' })).toBeNull();
    expect(getState().meetings).toHaveLength(0);
    expect(getState().ideas).toHaveLength(0);
    expect(getState().tasks).toHaveLength(0);
  });

  it('changes nothing for the acts that change nothing', () => {
    expect(applyAct({ kind: 'none' })).toBeNull();
    expect(applyAct({ kind: 'questions' })).toBeNull();
    expect(applyAct({ kind: 'done' })).toBeNull();
    expect(getState().tasks).toHaveLength(0);
  });

  it('ticks a task off by name', () => {
    actions.addTask('Call the dentist');
    actions.addTask('Book the car in');

    const applied = applyAct({ kind: 'complete', text: 'strike off the dentist one, it was done' });

    expect(applied).toEqual({ receipt: 'Done · Call the dentist' });
    expect(getState().tasks.find((t) => t.text === 'Call the dentist')?.done).toBe(true);
    expect(getState().tasks.find((t) => t.text === 'Book the car in')?.done).toBe(false);
  });

  it('ticks one off by the id the model was given', () => {
    actions.addTask('Call the dentist');
    const id = getState().tasks[0].id;

    applyAct({ kind: 'complete', id });

    expect(getState().tasks[0].done).toBe(true);
  });

  it('asks which one rather than ticking off a guess', () => {
    actions.addTask('Call the dentist');
    actions.addTask('Book the car in');

    const applied = applyAct({ kind: 'complete', text: 'strike that one off' });

    // Ticking off the wrong task is worse than asking: the record then says
    // you did something you did not do, and nothing afterwards reveals it.
    expect(applied).toEqual({
      // Newest first, which is the order the list is kept in.
      trouble: 'I could not tell which one. You have Book the car in, and Call the dentist.',
    });
    expect(getState().tasks.every((t) => !t.done)).toBe(true);
  });

  it('says so when there is nothing to tick off', () => {
    expect(applyAct({ kind: 'complete', text: 'tick that off' })).toEqual({
      trouble: 'Nothing is on your list to tick off.',
    });
  });

  it('logs a night by hand, on the day it ended', () => {
    const applied = applyAct({ kind: 'sleep', hours: 13, when: '2026-09-14' });

    expect(getState().nights).toContainEqual(
      expect.objectContaining({ date: '2026-09-14', total: 13, source: 'manual' }),
    );
    expect(applied).toEqual({ receipt: 'Sleep · 13h 00m on 2026-09-14' });
  });

  it('adds water to the day it was drunk on', () => {
    applyAct({ kind: 'water', ml: 500 });

    expect(Object.values(getState().hydration)[0]).toBe(500);
  });
});

/**
 * Which open task somebody meant.
 *
 * Deliberately shy — see `matchTask`. A wrong tick is a lie in the record that
 * nothing afterwards reveals, so a guess has to be clear or it is a question.
 */
describe('finding the task that was meant', () => {
  const open = [
    { id: 't1', text: 'Call the dentist about the referral' },
    { id: 't2', text: 'Book the car in for its service' },
  ];

  it('takes the one whose words were said', () => {
    expect(matchTask(open, 'tick off the dentist referral one')?.id).toBe('t1');
    expect(matchTask(open, 'book the car in for its service is done')?.id).toBe('t2');
  });

  it('refuses when the sentence names nothing in particular', () => {
    expect(matchTask(open, 'strike that off, it was done')).toBeNull();
  });

  it('takes the only one there is, since one thing is not an ambiguity', () => {
    expect(matchTask([open[0]], 'strike that off')?.id).toBe('t1');
  });

  it('refuses a task it only half recognises', () => {
    expect(matchTask(open, 'tick off the shopping')).toBeNull();
  });
});

describe('what the assistant is told about the journal', () => {
  it('carries what is outstanding, and not the journal', () => {
    const state: State = {
      ...EMPTY,
      tasks: [
        { id: 't1', ts: Date.now(), text: 'Call the dentist', done: false },
        { id: 't2', ts: Date.now(), text: 'Already done', done: true },
      ],
    };

    const out = briefOf(state, new Date('2026-09-02T14:30:00'));

    // A done task is not outstanding, and nothing else about the journal is
    // any of the model's business.
    expect(out.tasks).toEqual([{ id: 't1', text: 'Call the dentist' }]);
    expect(out.now).toBe('14:30');
    expect(Object.keys(out)).toEqual([
      'now',
      'today',
      'day',
      'questions',
      'tasks',
      'kinds',
      'logs',
    ]);
  });

  it('carries the day’s numbers, and leaves out the ones nothing recorded', () => {
    const state: State = {
      ...EMPTY,
      metrics: { '2026-09-02': { date: '2026-09-02', steps: 8420 } },
      hydration: { '2026-09-02': 1500 },
      nights: [{ date: '2026-09-02', total: 6.5, deep: 1.2, bed: '23:40', wake: '06:10' }],
    };

    const out = briefOf(state, new Date('2026-09-02T14:30:00'));

    expect(out.day).toMatchObject({ steps: 8420, water: 1500, sleep: 6.5 });
    // Nothing read a heart rate today, and an absent field is what says so.
    expect(out.day.restingHr).toBeUndefined();
    expect('calories' in out.day).toBe(false);
  });

  it('takes water from whichever source says more', () => {
    const state: State = {
      ...EMPTY,
      // Tapped here, and also reported by Health Connect. Adding them would
      // double-count the same glass — see `hydrationFor`.
      metrics: { '2026-09-02': { date: '2026-09-02', hydration: 2000 } },
      hydration: { '2026-09-02': 750 },
    };

    expect(dayOf(state, '2026-09-02').water).toBe(2000);
  });
});

describe('which of the day’s numbers is being asked about', () => {
  it('picks the more specific noun where two of them overlap', () => {
    expect(measureAsked('how many steps did i walk today')).toBe('steps');
    expect(measureAsked('how far did i walk today')).toBe('distance');
  });

  it('knows the ordinary ways of asking', () => {
    expect(measureAsked('how much water have i had')).toBe('water');
    expect(measureAsked('what was my resting heart rate')).toBe('restingHr');
    expect(measureAsked('did i work out today')).toBe('exercise');
    expect(measureAsked('how many calories have i burned')).toBe('calories');
    expect(measureAsked('what did i eat today')).toBe('meals');
    expect(measureAsked('how am i doing today')).toBe('all');
  });

  it('leaves an instruction alone', () => {
    // "Log a glass of water" is a thing to do, not a number to read back, and
    // answering it with today's total would be answering a different question.
    expect(measureAsked('add a glass of water')).toBeNull();
    expect(measureAsked('remind me to call the dentist')).toBeNull();
    expect(measureAsked('ask me my questions')).toBeNull();
  });
});

describe('saying one of the day’s numbers', () => {
  it('says it with its goal, where there is one', () => {
    expect(saidMeasure({ steps: 8420, stepGoal: 10000 }, 'steps')).toBe('8,420 steps, of 10,000');
    expect(saidMeasure({ steps: 8420 }, 'steps')).toBe('8,420 steps');
  });

  it('says distance the way the distance deserves', () => {
    expect(saidMeasure({ distance: 640 }, 'distance')).toBe('640 metres');
    expect(saidMeasure({ distance: 6400 }, 'distance')).toBe('6.4 kilometres');
  });

  it('has nothing to say about what was never recorded', () => {
    expect(saidMeasure({}, 'steps')).toBeNull();
    expect(saidMeasure({}, 'sleep')).toBeNull();
  });
});

describe('reading a number of hours out of a sentence', () => {
  it('takes digits and the written words alike', () => {
    expect(hoursSaid('log my sleep as 13 hours')).toBe(13);
    expect(hoursSaid('i slept seven hours')).toBe(7);
    expect(hoursSaid('about 7.5 hrs')).toBe(7.5);
    // The commonest sleep figure there is.
    expect(hoursSaid('seven and a half hours')).toBe(7.5);
  });

  it('refuses a number that is not a night', () => {
    expect(hoursSaid('i slept 30 hours')).toBeNull();
    expect(hoursSaid('i slept well')).toBeNull();
  });
});

describe('reading a drink out of a sentence', () => {
  it('takes the ways a glass gets said', () => {
    expect(waterSaid('log a glass of water')).toBe(250);
    expect(waterSaid('add 500ml of water')).toBe(500);
    expect(waterSaid('i drank 1.5 litres')).toBe(1500);
    expect(waterSaid('log 2 glasses')).toBe(500);
  });

  it('leaves a question about water alone', () => {
    expect(waterSaid('how much water have i had')).toBeNull();
    expect(waterSaid('remind me to drink more')).toBeNull();
  });
});

describe('which day was meant', () => {
  const now = new Date('2026-09-15T09:00:00');

  it('reads the days people say', () => {
    expect(dayFor('on yesterday', now)).toBe('2026-09-14');
    expect(dayFor('tomorrow morning', now)).toBe('2026-09-16');
    expect(dayFor('2026-01-02', now)).toBe('2026-01-02');
  });

  it('files last night under the day it ended on', () => {
    // A night belongs to the morning it ended in — see `Night.date` — so the
    // sleep somebody describes over breakfast is today's.
    expect(dayFor('last night', now)).toBe('2026-09-15');
  });

  it('has no opinion where none was given', () => {
    expect(dayFor('log my sleep', now)).toBeUndefined();
  });
});

describe('saying a list the way a person says one', () => {
  it('joins with an and, and nothing for one', () => {
    expect(saidList([])).toBe('');
    expect(saidList(['one'])).toBe('one');
    expect(saidList(['one', 'two'])).toBe('one, and two');
    expect(saidList(['one', 'two', 'three'])).toBe('one, two, and three');
  });
});

/**
 * A night said in words, for the check-in's two boxes.
 *
 * The deep hours are read out first, so "seven hours, two deep" is seven and
 * two rather than two and two. If this stopped holding, a spoken night would
 * fill the box for the night with its deep sleep.
 */
describe('reading a night out of a sentence', () => {
  it('takes the night and the deep hours in it, however they are said', () => {
    expect(sleepSaid('seven and a half hours, two deep')).toEqual({ total: 7.5, deep: 2 });
    expect(sleepSaid('slept 6 hours with 1.5 hours of deep')).toEqual({ total: 6, deep: 1.5 });
    expect(sleepSaid('two hours deep and eight hours in all')).toEqual({ total: 8, deep: 2 });
  });

  it('gives back only what was said', () => {
    expect(sleepSaid('slept eight hours')).toEqual({ total: 8 });
    expect(sleepSaid('slept badly')).toEqual({});
  });
});
