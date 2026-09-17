import { armDeadline, armFollowUp } from '../notify';
import { actions } from '../store';
import { MOOD_WORDS, type Dated, type Tag } from '../types';
import { clockNow, dayKey, epochAt } from './date';
import { namesIn, namesSaid } from './people';
import { dueAt } from './deadline';
import { uuid } from './uuid';
import type { SpokenEntry } from './extract';

/**
 * Taking an entry down properly, one question at a time.
 *
 * The assistant used to file what it heard the moment it heard it: "remind me
 * to call the dentist" became a task with no deadline, no heading and no
 * label, which is a line of text in a list nobody can filter. A journal is
 * only worth keeping if you can find things in it again, and finding things is
 * what a category and a tag are for.
 *
 * So nothing spoken is filed until it has been asked about. Each kind has its
 * own questions — a meeting has an agenda and people in it, an idea has a
 * purpose, a workout has minutes — and every kind, without exception, ends at
 * the same two: which heading, and which labels. That last pair is the reason
 * this module exists; the rest is what makes answering them worth the trouble.
 *
 * ── Why the questions differ and the filing does not ────────────────────
 * "Who was it with" is a question about a meeting and nonsense about a meal.
 * "Which category" is a question about *the journal*, and the journal does not
 * care which kind of thing it is being asked to hold. One list per kind, one
 * tail shared by all of them.
 *
 * ── Why this is separate from the screen ────────────────────────────────
 * Because the answers arrive two ways. A category can be said out loud or
 * tapped on the picker, and the rule about what a finished intake looks like
 * has to be the same either way — see `blocking`. The screen owns the
 * microphone and the chips; this owns what an answer means.
 */

/**
 * The kinds this will take down.
 *
 * `EntryType` with two differences, and both are deliberate. `workout` is not
 * an entry type — the app records one as a visit with minutes on it, or as a
 * line in the day — but it is absolutely a thing somebody says "log my" about,
 * and it has questions of its own. `note` is the plain entry: something worth
 * writing down that is not any of the others, which files as an idea because
 * that is the journal's own catch-all.
 *
 * `emotion` and `sleep` are missing for the same reason they are missing from
 * the composer — a mood is a row of faces and a night is a number of hours,
 * and neither is answered in sentences.
 */
export type IntakeKind =
  | 'meeting'
  | 'idea'
  | 'task'
  | 'workout'
  | 'meal'
  | 'person'
  | 'note';

export const INTAKE_KINDS: IntakeKind[] = [
  'meeting',
  'idea',
  'task',
  'workout',
  'meal',
  'person',
  'note',
];

export const INTAKE_LABEL: Record<IntakeKind, string> = {
  meeting: 'Meeting',
  idea: 'Idea',
  task: 'Task',
  workout: 'Workout',
  meal: 'Meal',
  person: 'Person',
  note: 'Entry',
};

/**
 * The line said before the first question, per kind.
 *
 * One short sentence, and it is a handover rather than an answer: the person
 * has just said "log a meeting" and what follows is the first question about
 * it. "Right, a meeting." then "What was it about?" is how somebody with a
 * notebook would do it.
 */
export const INTAKE_OPENER: Record<IntakeKind, string> = {
  meeting: 'Right, a meeting.',
  idea: 'Right, an idea.',
  task: 'Right, a task.',
  workout: 'Right, a workout.',
  meal: 'Right, a meal.',
  person: 'Right, someone you met.',
  note: 'Right, an entry.',
};

/** How the answer to one question is taken. */
export type Take =
  /** Whatever was said, kept as it was said. */
  | 'words'
  /** One of a few named answers, spoken or tapped. */
  | 'choice'
  /** A list of things to do, which becomes one task each. */
  | 'tasks'
  /** The heading it files under. */
  | 'category'
  /** The labels on it. */
  | 'tags';

/** One named answer to a `choice` question. */
export type Choice = {
  value: string;
  label: string;
  /** What somebody might say for it, lower case. Matched as whole words. */
  said: string[];
};

export type Slot = {
  id: string;
  /** Read out, and shown on screen. */
  ask: string;
  take: Take;
  options?: Choice[];
  /** Whether the intake may move past it unanswered. */
  required?: boolean;
  /** Said instead of the question when it has to be asked a second time. */
  nudge?: string;
  /** One line under the question on screen. Never spoken — it is about taps. */
  hint?: string;
};

/**
 * The two questions every kind ends on.
 *
 * Both required, which is the whole point of this module. An entry with no
 * heading is an entry you will only ever find by scrolling, and the moment to
 * decide where something belongs is the moment you are still thinking about
 * it — a week later nobody goes back to file anything.
 *
 * Asked as two questions rather than one because they are answered out loud.
 * "Which category, and which tags" is a sentence people answer half of.
 */
const FILING: Slot[] = [
  {
    id: 'category',
    ask: 'Which category does it go under?',
    take: 'category',
    required: true,
    nudge: 'It needs a category. Say one, or pick one below.',
    hint: 'Say it, or tap one.',
  },
  {
    id: 'tags',
    ask: 'And which tags?',
    take: 'tags',
    required: true,
    nudge: 'At least one tag. Say it, or tap one.',
    hint: 'Say them, or tap them. A word it does not know can be made here.',
  },
];

/** Work, or somebody you know. Asked of a meeting, and of nothing else. */
const SETTING: Choice[] = [
  {
    value: 'work',
    label: 'Work',
    said: ['work', 'working', 'professional', 'business', 'office', 'client', 'team'],
  },
  {
    value: 'personal',
    label: 'Personal',
    said: ['personal', 'social', 'friend', 'friends', 'family', 'catch up', 'catchup', 'private'],
  },
];

/** How a workout went, on the same five the rest of the app rates things on. */
const FEEL: Choice[] = MOOD_WORDS.map((word, index) => ({
  value: String(index + 1),
  label: word,
  said: [word.toLowerCase()],
}));

/** When a task is owed. The four answers people actually give. */
const WHEN: Choice[] = [
  { value: 'today', label: 'Today', said: ['today', 'tonight', 'this evening'] },
  { value: 'tomorrow', label: 'Tomorrow', said: ['tomorrow'] },
  { value: 'week', label: 'Next week', said: ['next week', 'a week', 'in a week'] },
  { value: '', label: 'No deadline', said: ['no', 'none', 'no deadline', 'whenever', 'sometime'] },
];

/**
 * What each kind is asked, in the order it is asked.
 *
 * The first question of every list is the entry itself and is required —
 * there is nothing to file without it. Everything between that and the filing
 * is optional: a meeting you cannot remember the attendees of is still a
 * meeting, and an intake that will not let you past a question you have no
 * answer to is an intake you abandon halfway through.
 */
const SLOTS: Record<IntakeKind, Slot[]> = {
  meeting: [
    {
      id: 'subject',
      ask: 'What was the meeting about?',
      take: 'words',
      required: true,
      nudge: 'I need the agenda first. What was it about?',
    },
    { id: 'with', ask: 'Who was it with?', take: 'words' },
    {
      id: 'setting',
      ask: 'Was that work, or a personal catch-up?',
      take: 'choice',
      options: SETTING,
    },
    { id: 'tasks', ask: 'Anything to do off the back of it?', take: 'tasks' },
    ...FILING,
  ],
  idea: [
    {
      id: 'subject',
      ask: 'What is the idea?',
      take: 'words',
      required: true,
      nudge: 'I need the idea itself first.',
    },
    { id: 'about', ask: 'What is it for?', take: 'words' },
    // An idea with a deadline is an ordinary thing to want — the composer has
    // allowed one since it was built — and an intake that would not ask made
    // "actually I need this by Friday" a decision you had to get right by
    // calling it a task before you started talking.
    { id: 'when', ask: 'Anything owed on it?', take: 'choice', options: WHEN },
    { id: 'tasks', ask: 'Anything to do about it yet?', take: 'tasks' },
    ...FILING,
  ],
  task: [
    {
      id: 'subject',
      ask: 'What needs doing?',
      take: 'words',
      required: true,
      nudge: 'I need the task itself first.',
    },
    { id: 'when', ask: 'When is it owed?', take: 'choice', options: WHEN },
    ...FILING,
  ],
  workout: [
    {
      id: 'subject',
      ask: 'What did you do?',
      take: 'words',
      required: true,
      nudge: 'I need to know what the workout was.',
    },
    { id: 'minutes', ask: 'How long was it?', take: 'words', hint: 'In minutes.' },
    { id: 'feel', ask: 'How did it go?', take: 'choice', options: FEEL },
    ...FILING,
  ],
  meal: [
    {
      id: 'subject',
      ask: 'What did you eat?',
      take: 'words',
      required: true,
      nudge: 'I need to know what it was.',
    },
    ...FILING,
  ],
  person: [
    {
      id: 'subject',
      ask: 'Who did you meet, and what should you remember?',
      take: 'words',
      required: true,
      nudge: 'I need their name at least.',
    },
    { id: 'tasks', ask: 'Anything to follow up on?', take: 'tasks' },
    ...FILING,
  ],
  note: [
    {
      id: 'subject',
      ask: 'What do you want to write down?',
      take: 'words',
      required: true,
      nudge: 'I need something to write down.',
    },
    ...FILING,
  ],
};

export const slotsFor = (kind: IntakeKind): Slot[] => SLOTS[kind];

/**
 * What has been answered so far.
 *
 * Words are held by slot id in one map rather than as named fields, because
 * every worded question is the same kind of thing to this module — a string
 * somebody said — and the difference between `with` and `about` is a question
 * about meetings and ideas, not about storage. What each one *means* is
 * settled in one place, at the bottom, where the entry is composed.
 *
 * An empty string is a question that was asked and waved away; an absent key
 * is one that has not been asked yet. The two have to stay apart, or the
 * intake re-asks what you have already declined to answer.
 */
export type Answers = {
  said: Record<string, string>;
  /**
   * The deadline, once it has been settled properly.
   *
   * `said.when` holds one of the four words the question offers, which is all
   * a spoken answer can be. This is what the sheet behind that question hands
   * back — an hour, a head start, a repeat, a priority — and it wins where it
   * exists, because somebody who opened the sheet has said more than "next
   * week" and the four chips have no room for the rest of it. See `DueSheet`.
   *
   * Absent on every intake nobody opened it from, which is most of them.
   */
  owed?: Dated;
  /** The things to do that came out of it. Absent is unasked; empty is none. */
  tasks?: string[];
  /** The heading. Kept apart from the labels, exactly as the picker takes them. */
  categoryId?: string;
  tagIds: string[];
};

export type Intake = {
  kind: IntakeKind;
  /** Which of `slotsFor(kind)` is being asked. Past the end is finished. */
  at: number;
  answers: Answers;
  /** The day it is filed under. Today unless something said otherwise. */
  on?: string;
};

/**
 * A fresh intake, opened at the first question it does not already know.
 *
 * `seed` is what the sentence that started it already said. "Remind me to call
 * the dentist" has answered "what needs doing" before the first question was
 * asked, and asking it anyway is the app not listening.
 */
export function startIntake(
  kind: IntakeKind,
  seed?: { text?: string; on?: string },
  now: Date = new Date(),
): Intake {
  const subject = seed?.text?.trim();
  const said: Record<string, string> = {};
  if (subject) said.subject = subject;
  // "Remind me tomorrow to call the dentist" has answered when it is owed as
  // well as what it is, and a day it can name back is a day it must not ask
  // about. One it cannot — a date further out than next week — leaves the
  // question standing, and the entry still lands on the day that was said.
  if (kind === 'task' && seed?.on) said.when = whenOfDay(seed.on, now) ?? '';

  return settle({
    kind,
    at: 0,
    answers: { said, tagIds: [] },
    ...(seed?.on ? { on: seed.on } : {}),
  });
}

/** The question being asked, or null when there are none left. */
export const slotOf = (intake: Intake): Slot | null =>
  slotsFor(intake.kind)[intake.at] ?? null;

/** Whether a slot already has what it was asking for. */
function answered(slot: Slot, answers: Answers): boolean {
  switch (slot.take) {
    case 'tasks':
      return answers.tasks !== undefined;
    case 'category':
      return !!answers.categoryId;
    case 'tags':
      return answers.tagIds.length > 0;
    default:
      return slot.id in answers.said;
  }
}

/** Moves to the next question that still needs asking. */
function settle(intake: Intake): Intake {
  const slots = slotsFor(intake.kind);
  let at = intake.at;
  while (at < slots.length && answered(slots[at], intake.answers)) at += 1;
  return at === intake.at ? intake : { ...intake, at };
}

/** Whether everything has been asked and answered. */
export const finished = (intake: Intake): boolean => slotOf(intake) === null;

/**
 * The same intake, moved on to the next question it still needs asking.
 *
 * Exported because the filing questions are answered two ways and the two want
 * opposite things from it. A category *said* is an answer and the next question
 * follows it; a category *tapped* is somebody working down a picker who may
 * well take a label next, and moving the conversation on under their thumb
 * would be the app hurrying them. So speaking advances and tapping does not —
 * see the button under the picker.
 */
export const advanced = (intake: Intake): Intake => settle(intake);

/**
 * Why this cannot be filed yet, in the words it would be said in.
 *
 * Null when it can. Checked on the way out as well as at each question,
 * because the picker can take a category back off after the question about it
 * has been answered.
 */
export function blocking(intake: Intake): string | null {
  const { said, categoryId, tagIds } = intake.answers;
  if (!said.subject?.trim()) return 'There is nothing to file yet.';
  if (!categoryId) return 'It still needs a category.';
  if (tagIds.length === 0) return 'It still needs at least one tag.';
  return null;
}

// ── what an answer means ──────────────────────────────────────────────

/**
 * Ways of saying no.
 *
 * Matched against the whole answer rather than a word inside it: "no meeting
 * notes, just the follow-up" is an answer, and a loose `\bno\b` would throw it
 * away. A question waved away is recorded as waved away — an empty string — so
 * it is not asked again.
 */
const NOTHING =
  /^(no|nope|nah|none|nothing|no thanks|not really|not right now|skip|skip it|next|pass|move on|nothing really|i don't think so|no nothing)[.!]*$/;

export const saidNothing = (said: string): boolean => {
  const words = said.trim().toLowerCase().replace(/[‘’]/g, "'");
  return !words || NOTHING.test(words);
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Which named answer was given, or null when none of them was. */
export function matchChoice(options: Choice[], said: string): string | null {
  const words = said.trim().toLowerCase().replace(/[‘’]/g, "'");
  if (!words) return null;
  const hits = options.filter((option) =>
    option.said.some((phrase) => new RegExp(`\\b${escape(phrase)}\\b`).test(words)),
  );
  // Two answers in one sentence is not an answer. Asked again beats guessed.
  return hits.length === 1 ? hits[0].value : null;
}

/**
 * How many things to do one sentence can become.
 *
 * Six, because past that it was a meeting rather than a list of actions, and a
 * spoken run-on split into nine tasks is nine rows to delete by hand.
 */
export const MAX_TASKS = 6;

/**
 * One spoken answer, split into the things to do that were in it.
 *
 * Split on the strong separators only — commas, semicolons, "then", "also" —
 * and never on a bare "and". "Send the deck and book a room" is two things and
 * "call Bob and Sue" is one, and nothing in a transcript tells them apart. The
 * two failures are not equal: under-splitting leaves one task holding the right
 * words, and over-splitting leaves two tasks holding the wrong ones.
 */
export function splitTasks(said: string): string[] {
  if (saidNothing(said)) return [];
  return said
    .split(/[,;\n]+|\band then\b|\bthen\b|\balso\b|\bafter that\b|\bas well as\b/i)
    .map((part) =>
      part
        .trim()
        .replace(/^(?:and|to|i need to|i have to|i should|we need to|we should)\s+/i, '')
        .replace(/[.!]+$/, '')
        .trim(),
    )
    .filter((part) => part.length > 1)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .slice(0, MAX_TASKS);
}

/** Words that are how somebody hands you a label, not the label itself. */
const FILING_NOISE = new Set([
  'tag', 'tags', 'tagged', 'category', 'categories', 'label', 'labels',
  'the', 'a', 'an', 'it', 'its', 'under', 'file', 'filed', 'put', 'add',
  'with', 'and', 'please', 'one', 'that', 'this', 'is', 'as', 'to', 'of',
  'on', 'in', 'for', 'about', 'them', 'these', 'those', 'just', 'also',
  'maybe', 'probably', 'think', 'i', 'my',
]);

/** A spoken label, reduced to the thing a tag would be called. */
function bare(phrase: string): string {
  return phrase
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/^\s*#/, '')
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !FILING_NOISE.has(word))
    .join(' ')
    .trim();
}

/** The same word, allowing for one of them having been said in the plural. */
const same = (a: string, b: string): boolean => a === b || `${a}s` === b || a === `${b}s`;

/**
 * The tags somebody just said, and the words that were not any of them.
 *
 * The misses come back rather than being dropped, because "add sprint" against
 * a vocabulary with no Sprint in it is a label somebody wants and does not have
 * — the screen offers to make it. Making it here would mean a misheard word
 * becoming a permanent tag with nobody having seen it.
 */
export function matchTags(vocabulary: Tag[], said: string): { hit: Tag[]; missed: string[] } {
  const hit: Tag[] = [];
  const missed: string[] = [];
  if (saidNothing(said)) return { hit, missed };

  const keep = (tag: Tag) => {
    if (!hit.some((had) => had.id === tag.id)) hit.push(tag);
  };

  for (const phrase of said.split(/[,;\n]+|\band\b|&|\+/i)) {
    const word = bare(phrase);
    if (!word) continue;

    const exact = vocabulary.find((tag) => same(bare(tag.label), word));
    if (exact) {
      keep(exact);
      continue;
    }

    // The label with words still around it — "put the pricing tag on it".
    // Stripping the noise above gets most of them; this catches the rest,
    // and only against whole words, so Pricing is not found inside "repricing".
    const inside = vocabulary.filter((tag) => {
      const label = bare(tag.label);
      return !!label && new RegExp(`\\b${escape(label)}s?\\b`).test(word);
    });
    if (inside.length > 0) {
      inside.forEach(keep);
      continue;
    }

    // Offered as a label to make, but only if it is shaped like one. A phrase
    // this long is a sentence somebody said at the question, and a tag called
    // "sprint planning went on a bit" helps nobody find anything.
    if (word.split(' ').length <= MAX_TAG_WORDS && !missed.includes(word)) missed.push(word);
  }
  return { hit, missed };
}

/** The most words a spoken phrase can have and still be offered as a label. */
export const MAX_TAG_WORDS = 3;

/**
 * Which heading was said, or null.
 *
 * Shy on purpose, and in the same way the task matcher is: a sentence matching
 * two categories is somebody the app has misheard, and asking again costs a
 * second where filing under the wrong heading costs the entry being found
 * again at all.
 */
export function matchCategory(categories: Tag[], said: string): Tag | null {
  if (saidNothing(said)) return null;
  const words = bare(said);
  if (!words) return null;

  const exact = categories.filter((tag) => same(bare(tag.label), words));
  if (exact.length > 0) return exact.length === 1 ? exact[0] : null;

  // "File it under work" — the heading is in there with other words around it.
  const inside = categories.filter((tag) => {
    const label = bare(tag.label);
    return !!label && new RegExp(`\\b${escape(label)}s?\\b`).test(words);
  });
  return inside.length === 1 ? inside[0] : null;
}

const clampMinutes = (mins: number): number | undefined =>
  Number.isFinite(mins) && mins > 0 && mins <= 600 ? Math.round(mins) : undefined;

/** The written numbers people give a workout in. */
const WRITTEN_MINUTES: Record<string, number> = {
  'forty five': 45,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
};

/** Minutes, however they were said: "forty", "40 minutes", "half an hour". */
export function minutesSaid(said: string): number | undefined {
  const words = said.trim().toLowerCase();
  if (!words) return undefined;
  if (/\ban? hour and a half\b|\bninety\b/.test(words)) return 90;
  if (/\bhalf an hour\b/.test(words)) return 30;

  const hours = words.match(/(\d+(?:\.\d+)?)\s*(?:h\b|hrs?\b|hours?\b)/);
  if (hours) return clampMinutes(Number(hours[1]) * 60);
  if (/\ban? hour\b/.test(words)) return 60;

  const digits = words.match(/(\d+(?:\.\d+)?)/);
  if (digits) return clampMinutes(Number(digits[1]));

  for (const [word, mins] of Object.entries(WRITTEN_MINUTES)) {
    if (new RegExp(`\\b${word}\\b`).test(words)) return mins;
  }
  return undefined;
}

const shifted = (now: Date, days: number): string => {
  const at = new Date(now);
  at.setDate(at.getDate() + days);
  return dayKey(at);
};

/** The day one of the `WHEN` answers means. Empty is no deadline. */
export function dayOfWhen(value: string, now: Date = new Date()): string | undefined {
  if (value === 'today') return dayKey(now);
  if (value === 'tomorrow') return shifted(now, 1);
  if (value === 'week') return shifted(now, 7);
  return undefined;
}

/**
 * The same thing backwards: which of the four a day amounts to.
 *
 * Undefined for anything else, and the caller leaves the question standing
 * rather than inventing an answer — "a week on Thursday" is not one of these
 * four and pretending it is would be the app deciding when something is owed.
 */
export function whenOfDay(day: string, now: Date = new Date()): string | undefined {
  if (day === dayKey(now)) return 'today';
  if (day === shifted(now, 1)) return 'tomorrow';
  if (day === shifted(now, 7)) return 'week';
  return undefined;
}

// ── moving through it ─────────────────────────────────────────────────

const withSaid = (intake: Intake, id: string, value: string): Intake => ({
  ...intake,
  answers: { ...intake.answers, said: { ...intake.answers.said, [id]: value } },
});

/**
 * Takes what was said for the question being asked, and moves on if it can.
 *
 * A required question given nothing back comes back unmoved, and the screen
 * asks it again — see `Slot.nudge`. That is the one place this refuses an
 * answer, and it refuses it rather than inventing one.
 */
export function take(intake: Intake, said: string): Intake {
  const slot = slotOf(intake);
  if (!slot) return intake;
  const words = said.trim();
  const nothing = saidNothing(words);

  if (slot.take === 'tasks') {
    return settle({ ...intake, answers: { ...intake.answers, tasks: splitTasks(words) } });
  }

  if (slot.take === 'choice') {
    const hit = matchChoice(slot.options ?? [], words);
    // An answer none of the chips match is left unanswered rather than guessed
    // at — they are on screen to tap, and the question comes round again.
    if (hit === null && !nothing) return intake;
    return settle(withSaid(intake, slot.id, hit ?? ''));
  }

  if (slot.required && nothing) return intake;
  return settle(withSaid(intake, slot.id, nothing ? '' : words));
}

/** One of the named answers, tapped rather than said. */
export function choose(intake: Intake, value: string): Intake {
  const slot = slotOf(intake);
  return slot ? settle(withSaid(intake, slot.id, value)) : intake;
}

/**
 * The heading it files under.
 *
 * Changing it drops the labels with it, which is what the picker does too: a
 * tag only means anything inside its own category, so a label chosen under
 * Work has no business surviving a move to Health.
 */
export function withCategory(intake: Intake, categoryId: string | undefined): Intake {
  if (categoryId === intake.answers.categoryId) return intake;
  return { ...intake, answers: { ...intake.answers, categoryId, tagIds: [] } };
}

/**
 * The deadline, settled properly rather than chosen from four words.
 *
 * Answers the `when` question and moves past it, because the sheet it came
 * from asked everything that question was going to ask and then some. The word
 * it writes into `said` is blank on purpose: the question has now been
 * answered, and `owed` beside it is the answer — a word like "tomorrow" copied
 * in there as well would be a second version of the same fact, free to
 * disagree with the first. See `entriesOf`.
 *
 * An empty `Dated` is "no deadline", which is one of the answers.
 */
export function owedIn(intake: Intake, owed: Dated): Intake {
  return settle({
    ...intake,
    answers: {
      ...intake.answers,
      owed: owed.due === undefined ? undefined : owed,
      said: { ...intake.answers.said, when: '' },
    },
  });
}

/** One label on, or off again. */
export function toggleTag(intake: Intake, tagId: string): Intake {
  const on = intake.answers.tagIds.includes(tagId);
  return {
    ...intake,
    answers: {
      ...intake.answers,
      tagIds: on
        ? intake.answers.tagIds.filter((id) => id !== tagId)
        : [...intake.answers.tagIds, tagId],
    },
  };
}

/** Several labels on at once — what a spoken list of them comes back as. */
export function withTags(intake: Intake, tagIds: string[]): Intake {
  const next = [...intake.answers.tagIds];
  for (const id of tagIds) if (!next.includes(id)) next.push(id);
  return { ...intake, answers: { ...intake.answers, tagIds: next } };
}

/**
 * Past the question being asked, whether or not it was answered.
 *
 * The way out of a question somebody has no answer to — and it stops dead at
 * one it cannot do without. A skip that could step over the filing would be a
 * second door to the thing this module exists to make impossible, and the door
 * being hidden on the screen is not the same as it being shut: the rule about
 * what an entry must carry belongs here, where every caller meets it.
 */
export function skip(intake: Intake): Intake {
  const slot = slotOf(intake);
  if (!slot || slot.required) return intake;
  return settle({ ...intake, at: intake.at + 1 });
}

/**
 * Straight to one named question, wherever it sits in the run.
 *
 * For the slash menu — see `lib/commands`. Somebody who knows they want to set
 * the deadline should not have to answer their way down to it, and somebody
 * who has already picked a category should be able to go back and change it.
 *
 * Deliberately *not* settled afterwards. Every other move through an intake
 * lands on the next question that still needs an answer, which is right when
 * the conversation is driving; here the person named the question, and being
 * bounced past it because it happens to be answered already would be the app
 * overruling an explicit instruction. Unchanged for a slot this kind does not
 * have, which is why the menu filters those rows out first.
 */
export function jumpTo(intake: Intake, slotId: string): Intake {
  const at = slotsFor(intake.kind).findIndex((slot) => slot.id === slotId);
  return at < 0 ? intake : { ...intake, at };
}

// ── what it becomes ───────────────────────────────────────────────────

const joined = (parts: string[], join = ' · '): string =>
  parts.filter((part) => part.trim()).join(join);

/**
 * Everybody this intake has named, for the filing question to offer.
 *
 * A meeting is asked who it was with, and the answer is a list of people — so
 * by the time the filing comes round the app has been *told* who was there and
 * still had nothing to show for it beyond a line of prose in the meeting's
 * note. "Which category?" then asked about the meeting and never about them,
 * and a month later the only way to find everything involving Mohith was to
 * read every meeting in the month.
 *
 * So they are offered as labels. Offered, not made: a name off a transcript is
 * a name that might be misheard, and a misheard word minted into the
 * vocabulary is a tag nobody chose and nobody can find — the same rule the
 * words said at the tags question already follow. One tap each.
 *
 * Two readings, because there are two ways a name arrives. The `with` answer
 * *is* the names, bare and often lower-case off a transcript — see `namesSaid`.
 * Everything else is prose, where a name needs a cue word in front of it to be
 * told apart from a product — see `namesIn`.
 */
export function peopleNamed(intake: Intake): string[] {
  const { said } = intake.answers;
  const out: string[] = [];
  const seen = new Set<string>();

  const take = (names: string[]) => {
    for (const name of names) {
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
  };

  take(namesSaid(said.with ?? ''));
  // The rest of what was said, read the way prose is read. A person named in
  // the agenda — "pricing, with Ravi sitting in" — is as much a person as one
  // named at the question that asked.
  for (const [id, words] of Object.entries(said)) {
    if (id === 'with' || !words) continue;
    take(namesIn(words));
  }
  for (const todo of intake.answers.tasks ?? []) take(namesIn(todo));

  return out;
}

/**
 * What the intake settled on for a deadline, whichever way it was answered.
 *
 * The sheet's answer first, then the word — and an empty object when neither,
 * which spreads into an entry as nothing at all. One reading, because the two
 * kinds that can be owed something both need it and two copies of "the sheet
 * wins" would be two places for that to stop being true.
 */
function owedOf(intake: Intake, now: Date): Dated {
  const { owed, said } = intake.answers;
  if (owed?.due !== undefined) return owed;
  const day = dayOfWhen(said.when ?? '', now);
  // A day and no hour: the word named one and nothing more. See `hasHour`.
  return day ? { due: dueAt(day), timed: false } : {};
}

/**
 * The entry, and the things to do that came with it, as the store takes them.
 *
 * Built and returned rather than written, so what an intake becomes can be read
 * in a test without a journal to write it into. The tasks are separate records
 * wearing the same labels as the thing that raised them, because that is what
 * makes them findable together afterwards — a meeting and the two calls it left
 * you owing, all under the same heading.
 */
export function entriesOf(intake: Intake, now: Date = new Date()): SpokenEntry[] {
  const { said, tasks } = intake.answers;
  const subject = said.subject?.trim();
  if (!subject) return [];

  const date = intake.on ?? dayKey(now);
  const time = clockNow(now);
  const ts = epochAt(date, time);
  const out: SpokenEntry[] = [];
  // Minted here so the tasks written beside it can name it in the same
  // commit — see `Task.fromId`. The entry itself is always the first one out.
  const parent = uuid();

  switch (intake.kind) {
    case 'meeting': {
      // Who it was with and what kind of meeting it was go in the body rather
      // than the title: the title is what the row reads as in a list, and
      // "Pricing — with Priya, Ravi — Work" is a filename, not a heading.
      const note = joined([
        said.with?.trim() ? `With ${said.with.trim()}` : '',
        said.setting === 'work' ? 'Work' : said.setting === 'personal' ? 'Personal' : '',
      ]);
      out.push({ type: 'meeting', date, time, text: subject, ...(note ? { note } : {}) });
      break;
    }

    case 'idea': {
      const owed = owedOf(intake, now);
      out.push({
        type: 'idea',
        date: owed.due !== undefined ? dayKey(new Date(owed.due)) : date,
        ts,
        text: said.about?.trim() ? `${subject} — ${said.about.trim()}` : subject,
        ...owed,
      });
      break;
    }

    case 'task': {
      // What the sheet settled on, where somebody opened it; otherwise the day
      // one of the four words amounts to. The sheet's answer wins because it
      // is strictly more than the word could have said.
      const owed = owedOf(intake, now);
      out.push({
        type: 'task',
        date: owed.due !== undefined ? dayKey(new Date(owed.due)) : date,
        ts,
        text: subject,
        ...owed,
      });
      break;
    }

    case 'workout': {
      // The same shape a workout confirmed at the gym files under — see
      // `reviewWorkout` — so the two read as one kind of thing in the day
      // rather than as two.
      const minutes = minutesSaid(said.minutes ?? '');
      const feel = Number(said.feel);
      out.push({
        type: 'idea',
        date,
        ts,
        text: joined([
          `Workout · ${subject}`,
          minutes ? `${minutes} min${minutes === 1 ? '' : 's'}` : '',
          feel >= 1 && feel <= 5 ? `felt ${MOOD_WORDS[feel - 1]}` : '',
        ]),
      });
      break;
    }

    case 'meal':
      out.push({ type: 'meal', date, time, text: subject });
      break;

    case 'person':
      out.push({ type: 'person', date, time, text: subject });
      break;

    default:
      out.push({ type: 'idea', date, ts, text: subject });
  }

  // The entry itself, which is whatever was pushed first.
  if (out[0]) out[0] = { ...out[0], id: parent };

  for (const todo of tasks ?? []) {
    // A minute apart each, so a list said in one breath still reads back in
    // the order it was said rather than collapsing onto one stamp.
    out.push({
      type: 'task',
      date,
      ts: ts + out.length * 60_000,
      text: todo,
      // What the meeting left you owing, named as having come out of it.
      fromId: parent,
    });
  }

  return out;
}

/**
 * Writes it, and says what was written. Null when it is not fileable yet.
 *
 * One commit for the entry and every task that came with it — `saveSpoken`
 * exists for exactly this, and a loop over the single-entry actions would have
 * each of them building on a snapshot the last had already replaced.
 *
 * The category rides in with the labels as one flat list, which is how every
 * record in the journal carries its filing: the heading is not a field beside
 * the tags, it is the tag among them that happens to be a heading. See
 * `lib/filing`.
 */
export function fileIntake(intake: Intake, now: Date = new Date()): string | null {
  if (blocking(intake)) return null;
  const entries = entriesOf(intake, now);
  if (entries.length === 0) return null;

  const { categoryId, tagIds } = intake.answers;
  const { met, owed } = actions.saveSpoken(
    entries,
    [...(categoryId ? [categoryId] : []), ...tagIds],
  );
  // A name filed without the nudge that brings it back is a contact list.
  for (const person of met) void armFollowUp(person);
  // And a deadline with nothing scheduled against it is a note to yourself,
  // which is a different promise from the one the sheet made.
  for (const record of owed) void armDeadline(record);

  const extra = entries.length - 1;
  const subject = intake.answers.said.subject?.trim();
  return `${INTAKE_LABEL[intake.kind]} · ${subject}${
    extra > 0 ? ` (+${extra} ${extra === 1 ? 'task' : 'tasks'})` : ''
  }`;
}
