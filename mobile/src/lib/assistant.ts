import { settleTask } from '../notify';
import { clockNow, dayKey, fromMinutes, hoursLabel } from './date';
import { INTAKE_KINDS, INTAKE_OPENER, type IntakeKind } from './intake';
import { pendingPrompts, type Prompt } from './prompts';
import { actions, getState, hydrationFor, mealsFor, metricsFor, nightFor } from '../store';
import { GLASS_ML, type EntryType, type State } from '../types';

/**
 * The assistant you talk to, and what it is allowed to do about it.
 *
 * The rest of the app asks the questions. This is the one place the person
 * asks — "what have I got left today", "remind me to call the dentist", "ask
 * me my pending questions" — and gets an answer out loud.
 *
 * ── Why the acts are a closed list ──────────────────────────────────────
 * A model that can write to a journal is a model that can invent one. So it
 * never writes: it returns one of the acts below, this file checks the act
 * against what the act needs, and only then does anything happen. Anything
 * malformed, unknown, or missing a field is dropped to `none` and the
 * assistant has simply said a sentence — which is the failure everyone can
 * live with.
 *
 * And an entry is not among the things an act can write. Every one of those is
 * a `log`, which opens that kind's own questions and files nothing until they
 * are answered — see `lib/intake`. The model can no longer put a line in the
 * journal at all; the most it can do is say what somebody is about to be asked
 * about.
 *
 * ── Why there is a local fallback ───────────────────────────────────────
 * Every other AI call in the app is additive: the proxy being down costs a
 * suggestion. This one *is* the feature, and a spoken assistant that only
 * works on wifi is a spoken assistant nobody trusts enough to open. So
 * `localPlan` handles the handful of things people actually say to it, and the
 * model is what makes it good rather than what makes it work.
 */

/** One thing the assistant may do about what it just heard. */
export type Act =
  /** Talk, and nothing else. The ordinary case. */
  | { kind: 'none' }
  /** Read out the day's unanswered questions and take the answers. */
  | { kind: 'questions' }
  /**
   * Take something down, properly — see `lib/intake`.
   *
   * The one act that writes an entry, and it does not write one: it opens the
   * kind's own questions, with the filing picker on screen above them.
   * Everything the model can say about a new entry arrives here, including the
   * plain "task" and "note" it has always returned — see `actOf`. That is
   * deliberate: the model never files anything itself, so what the sentence
   * left out is asked, not guessed.
   *
   * `text` is what the opening sentence already said, when it said anything.
   * "Remind me to call the dentist" has answered the first question before it
   * was asked, and asking it anyway is the app not listening.
   */
  | { kind: 'log'; type: IntakeKind; text?: string; when?: string }
  /**
   * Tick one off.
   *
   * Either half identifies it: `id` when the model picked one out of the
   * brief, `text` when somebody said "strike off the dentist thing" and it has
   * to be matched against what is open — see `matchTask`. Neither is trusted
   * blindly; both are resolved against the live journal at the moment of
   * writing, because the brief was assembled several sentences ago.
   */
  | { kind: 'complete'; id?: string; text?: string }
  /** The night, entered by hand — hours, and the day it ended on. */
  | { kind: 'sleep'; hours: number; when?: string }
  /** Millilitres of water, added to a day's running total. */
  | { kind: 'water'; ml: number; when?: string }
  /** A standing question, added to the ones the day asks. */
  | { kind: 'question'; question: string; time: string; type: EntryType }
  /** The conversation is over. */
  | { kind: 'done' };

/** What the assistant says, and what it does. */
export type Plan = { say: string; act: Act };

/** One exchange, in the order it happened. */
export type Exchange = { q: string; a: string };

/**
 * What the assistant is told about the journal before it answers.
 *
 * Deliberately thin. The model needs to know what is outstanding to talk about
 * what is outstanding; it does not need the journal, and sending one would
 * mean posting somebody's diary to answer "what are my tasks".
 */
export type Brief = {
  /** The clock, because "tonight" and "in an hour" mean nothing without it. */
  now: string;
  today: string;
  /**
   * What the day has actually recorded — see `Day`.
   *
   * The assistant was asked "how many steps did I take today" and could only
   * offer to take a task down, because the one thing it was never told was the
   * journal's own numbers. A journal you can talk to that cannot answer the
   * simplest question about the day is a journal you stop talking to.
   */
  day: Day;
  /** The day's unanswered questions, in the order they are due. */
  questions: { id: string; q: string }[];
  /** What is still owed, newest first. Capped — this is read aloud. */
  tasks: { id: string; text: string }[];
  /** The kinds a standing question may file its answers as. */
  kinds: EntryType[];
  /**
   * The kinds something can be taken down as — see `lib/intake`.
   *
   * Apart from `kinds` because they are not the same list and never were: a
   * standing question files an answer as one of the journal's own types, and
   * an intake is a set of questions about a thing somebody is describing. A
   * workout is on this list and on no other.
   */
  logs: IntakeKind[];
};

/**
 * The day's numbers, as far as anything has recorded them.
 *
 * Every field is optional and absent means *not recorded*, which is a
 * different answer from zero and has to stay different: "nothing has read your
 * steps today" is the truth on a phone with no watch paired, and "no steps
 * today" is a lie about somebody who walked to work.
 */
export type Day = {
  /** Steps taken, and the goal they are against. */
  steps?: number;
  stepGoal?: number;
  /** Millilitres drunk, and the goal. */
  water?: number;
  waterGoal?: number;
  /** Hours of the night that ended this morning. */
  sleep?: number;
  restingHr?: number;
  /** Minutes of logged exercise. */
  exercise?: number;
  /** Metres moved. */
  distance?: number;
  /** Active kilocalories. */
  calories?: number;
  /** How many sittings were logged. */
  meals?: number;
};

/** How many of each the assistant is told about, and will read out. */
export const MAX_SPOKEN = 6;

/** The kinds a standing question may file its answers as. */
export const SPOKEN_KINDS: EntryType[] = ['idea', 'task', 'meal', 'meeting', 'person'];

const isKind = (value: unknown): value is EntryType =>
  typeof value === 'string' && (SPOKEN_KINDS as string[]).includes(value);

/**
 * Which intake a kind names, whatever it was called.
 *
 * The model has always answered "note" for anything worth keeping and "task"
 * for anything owed, and those words carry through to here rather than being
 * rejected: the journal's `emotion` and `sleep` have no intake — they are a
 * row of faces and a number of hours — so they land on the plain entry, which
 * is where an unrecognised kind has always landed.
 */
function intakeKindOf(value: unknown): IntakeKind {
  if (typeof value !== 'string') return 'note';
  const said = value.trim().toLowerCase();
  const hit = INTAKE_KINDS.find((kind) => kind === said);
  return hit ?? 'note';
}

export function briefOf(state: State, now: Date = new Date()): Brief {
  const open = state.tasks.filter((task) => !task.done).slice(0, MAX_SPOKEN);
  return {
    now: clockNow(now),
    today: dayKey(now),
    day: dayOf(state, dayKey(now)),
    questions: pendingPrompts(state, now)
      .slice(0, MAX_SPOKEN)
      .map((prompt) => ({ id: prompt.id, q: prompt.question })),
    tasks: open.map((task) => ({ id: task.id, text: task.text })),
    kinds: SPOKEN_KINDS,
    logs: INTAKE_KINDS,
  };
}

/**
 * The day's numbers, read from the same places the dashboard reads them.
 *
 * Through the store's own selectors rather than off `state` directly, so the
 * assistant can never disagree with the cards: water is the larger of what was
 * tapped here and what Health Connect reported, and both of those are already
 * `hydrationFor`'s problem rather than this file's.
 *
 * A field is left out when nothing recorded it — see `Day`.
 */
export function dayOf(state: State, date: string): Day {
  const metrics = metricsFor(state, date);
  const night = nightFor(state, date);
  const water = hydrationFor(state, date);
  const meals = mealsFor(state, date).length;

  return {
    ...(metrics?.steps !== undefined ? { steps: metrics.steps } : {}),
    stepGoal: state.goals.steps,
    ...(water > 0 ? { water } : {}),
    waterGoal: state.goals.hydrationMl,
    ...(night ? { sleep: night.total } : {}),
    ...(metrics?.restingHr !== undefined ? { restingHr: Math.round(metrics.restingHr) } : {}),
    ...(metrics?.exerciseMinutes !== undefined ? { exercise: metrics.exerciseMinutes } : {}),
    ...(metrics?.distance !== undefined ? { distance: Math.round(metrics.distance) } : {}),
    ...(metrics?.activeCalories !== undefined
      ? { calories: Math.round(metrics.activeCalories) }
      : {}),
    ...(meals > 0 ? { meals } : {}),
  };
}

/** A count with its thousands separated — this is read out, and heard. */
const count = (n: number) => n.toLocaleString('en-GB');

/**
 * One of the day's numbers, said the way a person says it.
 *
 * Null when nothing recorded it, and the caller says so rather than saying
 * zero: a phone with no watch paired has no step count, which is not the same
 * fact as having taken no steps.
 */
export function saidMeasure(day: Day, which: keyof Day): string | null {
  switch (which) {
    case 'steps':
      if (day.steps === undefined) return null;
      return day.stepGoal
        ? `${count(day.steps)} steps, of ${count(day.stepGoal)}`
        : `${count(day.steps)} steps`;
    case 'water': {
      if (day.water === undefined) return null;
      const litres = (day.water / 1000).toFixed(1);
      return day.waterGoal
        ? `${litres} litres, of ${(day.waterGoal / 1000).toFixed(1)}`
        : `${litres} litres`;
    }
    case 'sleep':
      return day.sleep === undefined ? null : `${hoursLabel(day.sleep)} of sleep`;
    case 'restingHr':
      return day.restingHr === undefined ? null : `${day.restingHr} beats per minute resting`;
    case 'exercise':
      return day.exercise === undefined ? null : `${day.exercise} minutes of exercise`;
    case 'distance':
      if (day.distance === undefined) return null;
      return day.distance < 1000
        ? `${count(day.distance)} metres`
        : `${(day.distance / 1000).toFixed(1)} kilometres`;
    case 'calories':
      return day.calories === undefined ? null : `${count(day.calories)} calories burned`;
    case 'meals':
      if (day.meals === undefined) return null;
      return `${day.meals} ${day.meals === 1 ? 'meal' : 'meals'} logged`;
    default:
      return null;
  }
}

/**
 * The model's answer, checked against what each act actually needs.
 *
 * Null only for a reply that is not a reply — no words at all. Everything
 * else degrades: an act with a missing field becomes `none`, so the assistant
 * says its sentence and asks for the missing piece next turn, which is exactly
 * what it was told to do in the first place.
 */
export function normalisePlan(raw: unknown): Plan | null {
  if (!raw || typeof raw !== 'object') return null;
  const out = raw as Record<string, unknown>;
  const say = typeof out.say === 'string' ? out.say.trim() : '';
  if (!say) return null;
  return { say, act: actOf(out.act) };
}

function actOf(raw: unknown): Act {
  if (!raw || typeof raw !== 'object') return { kind: 'none' };
  const act = raw as Record<string, unknown>;
  const text = typeof act.text === 'string' ? act.text.trim() : '';

  switch (act.kind) {
    case 'questions':
      return { kind: 'questions' };
    case 'done':
      return { kind: 'done' };
    // The three ways the model says "write this down", all one act. A task
    // with no words in it is no longer dropped: the intake's first question is
    // what the task should say, so an act missing its words is a conversation
    // that has started rather than one that has failed.
    case 'log':
      return {
        kind: 'log',
        type: intakeKindOf(act.type),
        ...(text ? { text } : {}),
        ...(whenOf(act.when) ?? {}),
      };
    case 'task':
      return { kind: 'log', type: 'task', ...(text ? { text } : {}), ...(whenOf(act.when) ?? {}) };
    case 'note':
      return { kind: 'log', type: intakeKindOf(act.type), ...(text ? { text } : {}) };
    case 'complete': {
      const id = typeof act.id === 'string' ? act.id.trim() : '';
      // One or the other, or there is nothing to tick off — and "which one"
      // is a better answer than ticking off whatever happens to be first.
      if (!id && !text) return { kind: 'none' };
      return { kind: 'complete', ...(id ? { id } : {}), ...(text ? { text } : {}) };
    }
    case 'sleep': {
      const hours = Number(act.hours);
      // A night is between a nap and the whole day. Anything outside that is
      // a misheard number, and writing it would overwrite a real one.
      if (!Number.isFinite(hours) || hours <= 0 || hours > 24) return { kind: 'none' };
      return { kind: 'sleep', hours, ...(whenOf(act.when) ?? {}) };
    }
    case 'water': {
      const ml = Number(act.ml);
      if (!Number.isFinite(ml) || ml <= 0 || ml > 5000) return { kind: 'none' };
      return { kind: 'water', ml: Math.round(ml), ...(whenOf(act.when) ?? {}) };
    }
    case 'question': {
      const question = typeof act.question === 'string' ? act.question.trim() : '';
      const time = timeOf(act.time);
      // A standing question with no hour has nothing to be asked at, and one
      // the app picked an hour for is the app deciding when to interrupt you.
      if (!question || !time) return { kind: 'none' };
      return { kind: 'question', question, time, type: isKind(act.type) ? act.type : 'idea' };
    }
    default:
      return { kind: 'none' };
  }
}

/** `when` as a day key, for the handful of ways a day gets said out loud. */
function whenOf(raw: unknown): { when: string } | null {
  const day = typeof raw === 'string' ? dayFor(raw) : undefined;
  return day ? { when: day } : null;
}

/**
 * A day, however it was said.
 *
 * "Last night" is today, and deliberately: a night is filed under the day it
 * *ended* on — see `Night.date` — so the sleep somebody is describing over
 * breakfast belongs to this morning, not to the evening it started in.
 */
export function dayFor(raw: string, now: Date = new Date()): string | undefined {
  const said = raw.trim().toLowerCase();
  if (!said) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(said)) return said;
  const shift = (days: number) => {
    const at = new Date(now);
    at.setDate(at.getDate() + days);
    return dayKey(at);
  };
  if (/\byesterday\b/.test(said)) return shift(-1);
  if (/\btomorrow\b/.test(said)) return shift(1);
  if (/\b(today|tonight|last night|this morning|now)\b/.test(said)) return dayKey(now);
  return undefined;
}

/** An hour, however it was said: "7am", "07:00", "19:30". */
export function timeOf(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const said = raw.trim().toLowerCase();
  const clock = said.match(/^(\d{1,2})[:.](\d{2})\s*(am|pm)?$/);
  const bare = said.match(/^(\d{1,2})\s*(am|pm)$/);
  const hit = clock ?? bare;
  if (!hit) return null;

  let hours = Number(hit[1]);
  const mins = clock ? Number(hit[2]) : 0;
  const half = (clock ? hit[3] : hit[2]) as string | undefined;
  if (half === 'pm' && hours < 12) hours += 12;
  if (half === 'am' && hours === 12) hours = 0;
  if (hours > 23 || mins > 59) return null;
  return fromMinutes(hours * 60 + mins);
}

/**
 * What happened when the act was carried out.
 *
 * `receipt` is the line on screen — never what gets spoken, because the
 * assistant has already said its own sentence about it and hearing the app's
 * version straight afterwards is the kind of double confirmation that makes a
 * machine sound like a machine.
 *
 * `trouble` is the other case, and it *is* spoken, in place of that sentence:
 * "ticking that off" followed by silence, when there was no such task, is the
 * assistant claiming to have done something it did not do. Nothing here is
 * allowed to do that.
 */
export type Applied = { receipt: string } | { trouble: string } | null;

/**
 * Does the act. Null for the acts that change nothing.
 *
 * Note what is *not* here: nothing that writes an entry. Ticking a task off, a
 * night, a glass of water and a standing question are all that is left, and
 * none of them is a record you would ever go looking for by category — a
 * measurement is a number against a day, and a completion is a flag on
 * something already filed. Everything that is an entry goes through `log`,
 * which is the screen's business because it is a conversation rather than a
 * write. See `lib/intake`.
 */
export function applyAct(act: Act): Applied {
  switch (act.kind) {
    case 'complete': {
      // Resolved against the journal as it is now, never against the brief:
      // the brief was assembled several sentences ago, and a task ticked off
      // on another screen in between must not be ticked off again.
      const open = getState().tasks.filter((task) => !task.done);
      if (open.length === 0) return { trouble: 'Nothing is on your list to tick off.' };

      const byId = act.id ? open.find((task) => task.id === act.id) : undefined;
      const found = byId ?? matchTask(open, act.text ?? '');
      if (!found) {
        return {
          trouble:
            open.length === 1
              ? `The only thing on your list is ${open[0].text}. Tick that off?`
              : `I could not tell which one. You have ${saidList(open.map((t) => t.text))}.`,
        };
      }
      void settleTask(found.id);
      return { receipt: `Done · ${found.text}` };
    }

    case 'sleep':
      // Deep is left at zero rather than guessed at: a third of the night is
      // the usual share, and inventing it would put a measurement nobody made
      // beside one they did.
      actions.logSleep(act.hours, 0, act.when);
      return { receipt: `Sleep · ${hoursLabel(act.hours)}${act.when ? ` on ${act.when}` : ''}` };

    case 'water':
      actions.addWater(act.ml, act.when);
      return { receipt: `Water · ${act.ml} ml` };

    case 'question':
      actions.addAsk(act.question, act.time, act.type);
      return { receipt: `Question at ${act.time} · ${act.question}` };

    default:
      return null;
  }
}

/** Words that carry no weight when matching one task against a sentence. */
const NOISE = new Set([
  'the', 'a', 'an', 'my', 'that', 'this', 'it', 'to', 'of', 'for', 'off', 'on',
  'task', 'tasks', 'todo', 'item', 'thing', 'one', 'please', 'i', 'have', 'had',
  'was', 'is', 'done', 'finished', 'completed', 'complete', 'strike', 'tick',
  'cross', 'check', 'mark', 'as', 'and', 'about', 'from', 'list',
]);

const meaningful = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1 && !NOISE.has(word));

/**
 * Which open task somebody meant, or none.
 *
 * Deliberately shy. Ticking off the wrong task is worse than asking which one
 * — the record says you did something you did not do, and nothing about the
 * journal afterwards reveals it. So a guess has to be clear: the task's own
 * words appearing in the sentence, or most of them overlapping, and no second
 * task doing equally well.
 *
 * "Strike that one off" with a single task open is the exception, and is
 * handled by the caller: one task is not an ambiguity.
 */
export function matchTask<T extends { id: string; text: string }>(
  open: T[],
  said: string,
): T | null {
  const words = meaningful(said);
  if (words.length === 0) return open.length === 1 ? open[0] : null;

  const sentence = ` ${words.join(' ')} `;
  const scored = open
    .map((task) => {
      const own = meaningful(task.text);
      if (own.length === 0) return { task, score: 0 };
      // Said almost verbatim — "tick off call the dentist".
      if (own.every((word) => sentence.includes(` ${word} `))) return { task, score: 1 };
      const hits = own.filter((word) => sentence.includes(` ${word} `)).length;
      return { task, score: hits / own.length };
    })
    .filter((row) => row.score >= 0.5)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return open.length === 1 ? open[0] : null;
  // A tie is an ambiguity, and an ambiguity is a question, not a coin toss.
  if (scored.length > 1 && scored[1].score === scored[0].score) return null;
  return scored[0].task;
}

/**
 * The questions the assistant will read out, in the order it will read them.
 *
 * The same `pendingPrompts` the check-in uses, so the two can never disagree
 * about what is outstanding — answering out loud here marks the day's
 * questions answered exactly as answering them on the sheet does.
 */
export function questionsToRun(state: State, now: Date = new Date()): Prompt[] {
  return pendingPrompts(state, now);
}

/** A list, said the way a person says one. */
export function saidList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/**
 * What the assistant says when there is no model to ask.
 *
 * Not a fallback in the apologetic sense — it is the floor this feature stands
 * on. A spoken assistant that needs a signal is one you cannot rely on in a
 * car, and the four things below are what people actually say to it: what is
 * outstanding, ask me them, remember this, and stop.
 *
 * Deliberately literal. Guessing wider without a model is how "I'm not going
 * to do that task" becomes a new task called "do that task".
 */
export function localPlan(said: string, brief: Brief): Plan {
  // Curly apostrophes flattened first. Phone keyboards and every transcript
  // produce them, so "that’s all" would otherwise miss every pattern here
  // that was written with a straight one — which is all of them.
  const words = said.trim().toLowerCase().replace(/[’‘]/g, "'");
  if (!words) return { say: 'I did not catch that. What do you need?', act: { kind: 'none' } };

  // ── being dismissed ──────────────────────────────────────────────────
  //
  // Matched against the whole sentence, not against a word inside it. It used
  // to be a loose `\bdone\b`, so "strike that task off, it was done" ended the
  // conversation instead of ticking anything off — the assistant said goodbye
  // to somebody who had just asked it to do something.
  if (
    /^(stop|bye|goodbye|see you|that'?s? (it|all)|that is (it|all)|no(pe|thing)?|thanks|thank you|cheers|(i'?m|im|i am|we'?re|were|we are) done|all done)([ ,]*(thanks|thank you|for now|please))?[.!]*$/.test(
      words,
    )
  ) {
    return { say: 'Right, I will leave you to it.', act: { kind: 'done' } };
  }

  // ── things to do about the journal ───────────────────────────────────
  //
  // Every instruction is matched before any question is, because the same
  // nouns appear in both: "log my sleep as thirteen hours" and "how did I
  // sleep" are the same word doing opposite jobs, and the one that writes has
  // to win or the assistant answers a question nobody asked.

  // Making something, which beats ticking something off wherever both could
  // read: "create a task to complete the report" has "task" and "complete"
  // in it and is plainly not a request to tick anything off. Settled here, at
  // the verb that starts the sentence, rather than by tightening five
  // patterns against each other.
  const creating = /\b(add|create|make|new|remind me|remember to|put down)\b/.test(words);

  // Ticking something off.
  if (
    !creating &&
    (/\b(strike|struck|tick|cross|check)\b.*\boff\b/.test(words) ||
      /\b(mark|set)\b.*\b(done|complete)/.test(words) ||
      /\b(i|i'?ve|ive|already)\b.*\b(finished|completed|did)\b/.test(words) ||
      /\b(that'?s|thats|it'?s|its)\b.*\b(done|finished)\b.*\btask\b/.test(words) ||
      /\btask\b.*\b(done|finished|complete)/.test(words))
  ) {
    return { say: 'Ticking that off.', act: { kind: 'complete', text: said } };
  }

  // The night, entered by hand.
  const sleepHours = hoursSaid(words);
  if (
    sleepHours !== null &&
    (/\bsleep\b|\bslept\b/.test(words) || /\bnight\b/.test(words)) &&
    /\b(log|logged|record|note|put|set|add|make|enter|manually|was|got|had)\b/.test(words)
  ) {
    const when = dayFor(words) ?? brief.today;
    return {
      say: `Logged ${hoursLabel(sleepHours)} of sleep.`,
      act: { kind: 'sleep', hours: sleepHours, when },
    };
  }
  // Said as sleep, with no number in it: the number is the whole of what this
  // needs, so it is the one thing to ask for.
  if (/\b(log|record|note|enter|add)\b.*\b(sleep|night)\b/.test(words)) {
    return { say: 'How many hours?', act: { kind: 'none' } };
  }

  // Water.
  const ml = waterSaid(words);
  if (ml !== null) {
    return { say: `Added ${ml} millilitres.`, act: { kind: 'water', ml, when: dayFor(words) } };
  }

  // A task, however it was asked for. Ahead of the kinds below it, because
  // this is the one pattern that pulls the words out of the sentence as well
  // as naming the kind — "add a task to call the dentist" is a task *and* its
  // first answer, and reaching `intakeSaid` first would keep only the noun.
  const asked = words.match(
    /\b(?:remind me to|remember to|add (?:a |an )?(?:task|todo|reminder)(?: to| that| stating| saying| called)?|create (?:a |an )?(?:task|todo|reminder)(?: to| that| stating| saying| called)?|make (?:a |an )?(?:task|todo|reminder)(?: to| that| stating| saying| called)?|new task(?: to| that| stating| saying| called)?|put (?:down )?(?:a )?(?:task|reminder)(?: to| that| stating| saying| called)?)\s+(.+)$/,
  );
  if (asked?.[1]) {
    const text = tidy(said, asked[1]);
    return {
      say: 'Taking that down.',
      act: { kind: 'log', type: 'task', text, when: dayFor(words) },
    };
  }

  // Anything else somebody asked to take down — a meeting, an idea, a
  // workout, or just an entry. Named but not yet described, so the intake
  // opens on its own first question. See `lib/intake`.
  const logging = intakeSaid(words);
  if (logging) {
    const text = subjectSaid(said, words);
    return {
      say: INTAKE_OPENER[logging],
      act: { kind: 'log', type: logging, ...(text ? { text } : {}) },
    };
  }

  // A standing question. The hour is what makes it one rather than a note, so
  // no hour means no question — it asks for the hour instead of picking one.
  const standing = words.match(/\bask me\b.*?\b(?:at|around)\s+([0-9.: ]+(?:am|pm)?)\s*(.*)$/);
  if (standing) {
    const time = timeOf(standing[1]);
    const rest = standing[2]?.trim();
    if (time && rest) {
      return {
        say: `I will ask you that at ${time}.`,
        act: { kind: 'question', question: tidy(said, rest), time, type: 'idea' },
      };
    }
    if (!time) return { say: 'What time should I ask you?', act: { kind: 'none' } };
  }

  // ── things to answer ─────────────────────────────────────────────────

  // "Ask me my pending questions" — the whole reason this exists.
  if (/\b(ask|answer|run|go through)\b/.test(words) && /\bquestions?\b/.test(words)) {
    const waiting = brief.questions.length;
    if (waiting === 0) {
      return { say: 'Nothing is waiting. You are up to date.', act: { kind: 'none' } };
    }
    return {
      say: `You have ${waiting} ${waiting === 1 ? 'question' : 'questions'} waiting. Here is the first.`,
      act: { kind: 'questions' },
    };
  }

  if (/\bask me\b/.test(words)) {
    return { say: 'What should I ask, and what time?', act: { kind: 'none' } };
  }

  if (/\bquestions?\b/.test(words)) {
    const waiting = brief.questions.length;
    return {
      say:
        waiting === 0
          ? 'Nothing is waiting. You are up to date.'
          : `${waiting} ${waiting === 1 ? 'question' : 'questions'} waiting: ${saidList(
              brief.questions.map((q) => q.q),
            )}`,
      act: { kind: 'none' },
    };
  }

  // The day's own numbers.
  const measured = measureAsked(words);
  if (measured) return sayMeasure(brief.day, measured);

  if (/\btasks?\b|\bto ?dos?\b|\blist\b/.test(words)) {
    const owed = brief.tasks.length;
    return {
      say:
        owed === 0
          ? 'Nothing on your list.'
          : `${owed} ${owed === 1 ? 'task' : 'tasks'}: ${saidList(brief.tasks.map((t) => t.text))}`,
      act: { kind: 'none' },
    };
  }

  return {
    say:
      'I can take down a meeting, an idea, a workout or a task, tick one off, log your sleep or a glass of water, read out your questions, or tell you your steps. Which?',
    act: { kind: 'none' },
  };
}

/**
 * Which intake somebody just asked for, or none.
 *
 * Two halves, and both have to agree. There has to be a verb that means write
 * this down — otherwise "how long was my workout" opens a workout intake — and
 * there has to be a noun naming the kind. A sentence with the verb and no noun
 * is somebody mid-thought and falls through to the rest of `localPlan`, which
 * is where "add a task to call the dentist" is already handled with its words.
 *
 * Questions are ruled out first and explicitly, because the nouns are shared:
 * "what did I do at the gym" and "log my gym session" are the same two words
 * doing opposite jobs, and only the shape of the sentence tells them apart.
 */
export function intakeSaid(words: string): IntakeKind | null {
  if (
    /\bhow (much|many|long|did|was|is|are)\b|\bwhat (did|was|are|is|have)\b|\bwhen (did|was)\b|\bhave i\b|\bdid i\b|\bam i\b/.test(
      words,
    )
  ) {
    return null;
  }
  if (
    !/\b(log|logged|record|capture|take down|write down|note down|jot down|add|create|make|new|start|enter|file)\b/.test(
      words,
    )
  ) {
    return null;
  }

  if (/\bmeeting\b|\bcatch ?-?up\b|\bone[ -]on[ -]one\b|\b1:1\b|\bstand ?-?up\b|\bsync\b/.test(words)) {
    return 'meeting';
  }
  if (/\bwork ?-?out\b|\bgym\b|\btraining\b|\bexercise\b|\bsession\b|\brun\b|\bcycle\b|\bswim\b/.test(words)) {
    return 'workout';
  }
  if (/\bidea\b|\bthought\b/.test(words)) return 'idea';
  if (/\btask\b|\bto ?-?do\b|\breminder\b/.test(words)) return 'task';
  if (/\bmeal\b|\bbreakfast\b|\blunch\b|\bdinner\b|\bsnack\b|\bwhat i ate\b/.test(words)) {
    return 'meal';
  }
  if (/\bperson\b|\bsomeone\b|\bsomebody\b|\bmet\b|\bcontact\b/.test(words)) return 'person';
  if (/\bentry\b|\bnote\b|\bjournal\b/.test(words)) return 'note';
  return null;
}

/**
 * The subject, when the sentence that asked for the intake already gave one.
 *
 * Only after a word that plainly introduces one — "about", "called",
 * "regarding". "Log a meeting about pricing" has said what it was about;
 * "log a meeting with the design team at four" has said several things and
 * none of them is the agenda, so it is left for the question to ask.
 */
export function subjectSaid(original: string, words: string): string | undefined {
  const tail = words.match(/\b(?:about|regarding|called|titled|saying)\s+(.+)$/);
  if (!tail?.[1]) return undefined;
  const text = tidy(original, tail[1]);
  return text.length > 1 ? text : undefined;
}

/**
 * A number of hours, out of a spoken sentence.
 *
 * Digits and the written numbers up to twelve, because "I slept seven hours"
 * is how somebody says it and a transcript gives back the word. Half-hours
 * too: "seven and a half" is the commonest sleep figure there is.
 */
export function hoursSaid(words: string): number | null {
  const digits = words.match(/(\d+(?:\.\d+)?)\s*(?:h\b|hrs?\b|hours?\b)/);
  const half = /\band a half\b/.test(words) ? 0.5 : 0;
  if (digits) {
    const hours = Number(digits[1]) + half;
    return hours > 0 && hours <= 24 ? hours : null;
  }
  const written = words.match(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b\s*(?:and a half\s*)?(?:h\b|hrs?\b|hours?\b)/,
  );
  if (!written) return null;
  const spoken = ['one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
  return spoken.indexOf(written[1]) + 1 + half;
}

/**
 * A night, out of a sentence: the hours slept and the deep hours in them.
 *
 * For the check-in's sleep question, where the answer can be typed into the
 * two boxes or said — "seven and a half hours, two deep". The deep phrase is
 * read first and taken out, so its number is never mistaken for the night.
 */
export function sleepSaid(words: string): { total?: number; deep?: number } {
  const lower = words.toLowerCase();
  const deepPhrase = lower.match(
    /(\d+(?:\.\d+)?|one|two|three|four|five|six)(\s+and a half)?\s*(?:h|hrs?|hours?)?\s+(?:of\s+)?deep\b/,
  );
  const spoken = ['one', 'two', 'three', 'four', 'five', 'six'];
  const deepValue = deepPhrase
    ? (/\d/.test(deepPhrase[1]) ? Number(deepPhrase[1]) : spoken.indexOf(deepPhrase[1]) + 1) +
      (deepPhrase[2] ? 0.5 : 0)
    : undefined;
  const total = hoursSaid(deepPhrase ? lower.replace(deepPhrase[0], ' ') : lower);
  return {
    ...(total !== null ? { total } : {}),
    ...(deepValue !== undefined && deepValue > 0 && deepValue <= 12 ? { deep: deepValue } : {}),
  };
}

/**
 * Millilitres of water, out of a spoken sentence.
 *
 * Null unless the sentence is actually about logging some — "how much water
 * have I had" is a question and must reach the measures below, not add a glass
 * to the day.
 */
export function waterSaid(words: string): number | null {
  const logging = /\b(log|logged|add|added|drank|drink|drunk|had|have had|note|record)\b/.test(words);
  const about = /\bwater\b|\bglass(es)?\b|\bml\b|\blitres?\b|\bliters?\b/.test(words);
  if (!logging || !about) return null;
  // A question dressed as one of these: "how much water have I had today".
  if (/\bhow much\b|\bhow many\b|\bwhat\b/.test(words)) return null;

  const millis = words.match(/(\d+(?:\.\d+)?)\s*(?:ml\b|millilitres?\b|milliliters?\b)/);
  if (millis) return clampMl(Number(millis[1]));
  const litres = words.match(/(\d+(?:\.\d+)?)\s*(?:l\b|litres?\b|liters?\b)/);
  if (litres) return clampMl(Number(litres[1]) * 1000);
  const glasses = words.match(/(\d+)\s*glass(?:es)?\b/);
  if (glasses) return clampMl(Number(glasses[1]) * GLASS_ML);
  // "A glass of water", which is the ordinary way of saying one.
  return GLASS_ML;
}

const clampMl = (ml: number): number | null =>
  Number.isFinite(ml) && ml > 0 && ml <= 5000 ? Math.round(ml) : null;

export function measureAsked(words: string): keyof Day | 'all' | null {
  if (/\b(add|log|drank|drink|had)\b.*\b(water|glass)/.test(words)) return null;
  if (/\bsteps?\b/.test(words)) return 'steps';
  if (/\bwater\b|\bhydrat/.test(words)) return 'water';
  if (/\bslept\b|\bsleep\b/.test(words)) return 'sleep';
  if (/\bheart\b|\bbpm\b|\bpulse\b|\bresting\b/.test(words)) return 'restingHr';
  if (/\bexercis|\bwork ?out|\btrain(ed|ing)?\b|\bgym\b/.test(words)) return 'exercise';
  if (/\bcalor|\bkcal\b|\bburn/.test(words)) return 'calories';
  if (/\bdistance\b|\bkilomet|\bkm\b|\bmiles?\b|\bhow far\b/.test(words)) return 'distance';
  if (/\bmeals?\b|\beat\b|\bate\b|\beaten\b|\blunch\b|\bdinner\b|\bbreakfast\b/.test(words)) {
    return 'meals';
  }
  // The whole day, asked for as a whole.
  if (/\bhealth\b|\bhow (?:am i|is my day|did i do)\b|\bmy day\b|\bstats?\b/.test(words)) {
    return 'all';
  }
  return null;
}

/**
 * One of the day's numbers, or all of them, said back.
 *
 * Nothing recorded is said as nothing recorded. The alternative is answering
 * "no steps today" to a phone that has never been paired with a watch, which
 * is the app inventing a fact about somebody's morning.
 */
export function sayMeasure(day: Day, which: keyof Day | 'all'): Plan {
  if (which === 'all') {
    const said = (['steps', 'water', 'sleep', 'exercise'] as (keyof Day)[])
      .map((key) => saidMeasure(day, key))
      .filter((line): line is string => line !== null);
    return {
      say: said.length
        ? `Today: ${saidList(said)}.`
        : 'Nothing has been recorded for today yet.',
      act: { kind: 'none' },
    };
  }

  const said = saidMeasure(day, which);
  return {
    say: said ? `${said[0].toUpperCase()}${said.slice(1)}.` : `Nothing has recorded that today.`,
    act: { kind: 'none' },
  };
}

/**
 * The tail of what was said, in the casing it was said in.
 *
 * The match runs against lowercase so that it matches at all; the words that
 * get filed are the ones the person used, because "Dr Aziz" is a name and "dr
 * aziz" is not. Only the first letter is touched — the tail of a sentence
 * starts mid-sentence, and a task that reads "call the dentist" among a list
 * of typed ones reads as something the app wrote.
 */
function tidy(original: string, matched: string): string {
  const at = original.toLowerCase().indexOf(matched);
  const said = at >= 0 ? original.slice(at, at + matched.length) : matched;
  const trimmed = said.trim().replace(/[.?!]+$/, '');
  return trimmed ? trimmed[0].toUpperCase() + trimmed.slice(1) : trimmed;
}
