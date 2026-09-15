import { INTAKE_LABEL, type IntakeKind } from './intake';
import type { EntryType } from '../types';

/**
 * The slash menu: everything the assistant can do, reachable by typing.
 *
 * Talking is the fastest way in and it is not always available — a train, a
 * meeting, somebody asleep in the next room — and until now the quiet way in
 * was a text field that could only say sentences, hoping they matched. "Log a
 * meeting" typed into it goes through the same guesswork as "log a meeting"
 * said out loud, which is a lot of machinery to reach a thing the person has
 * already decided on.
 *
 * So the decisions get a list. Typing `/` shows what there is; typing more
 * narrows it; picking one does the thing. No guessing, no transcript, no
 * round trip — and the list is also the answer to "what can this actually do",
 * which was previously a sentence the assistant recited when it was confused.
 *
 * ── Why it is a table rather than a parser ──────────────────────────────
 * Because that is the whole point of it. `localPlan` exists to work out what
 * somebody meant from a sentence they improvised; a command is the opposite of
 * an improvisation. One row per thing, matched by prefix, and a command that
 * does not exist simply does not appear.
 *
 * ── Why the list changes with what is happening ─────────────────────────
 * "Set the category" is meaningless when nothing is being filed, and starting
 * a meeting halfway through taking down a meal would throw away the meal. A
 * command offered where it cannot work is a promise the screen has to break,
 * so each one names where it belongs and the screen only ever shows the ones
 * that apply. See `Where`.
 */

/** What is happening when the menu is opened. */
export type Where =
  /** An ordinary turn of the conversation, with nothing in progress. */
  | 'talking'
  /** One thing is being taken down, question by question — see `lib/intake`. */
  | 'intake'
  /** A whole update is sorted and waiting to be filed — see `lib/sorted`. */
  | 'sorted'
  /** The sheet an entry is typed into — see `EntryComposer`. */
  | 'composer';

/** The panels the composer can open. Named here; opened there. */
export type Drawer = 'day' | 'time' | 'priority' | 'filing' | 'tasks';

/** What picking a command does. The screen carries it out. */
export type Doing =
  /** Start taking one of these down. */
  | { do: 'log'; type: IntakeKind }
  /** Change what the sheet is writing, without losing what is typed. */
  | { do: 'kind'; type: EntryType }
  /** Open one of the sheet's panels. */
  | { do: 'panel'; which: Drawer }
  /** Go straight to one of the questions already in this run. */
  | { do: 'jump'; to: 'category' | 'tags' | 'deadline' }
  /** Past the question being asked. */
  | { do: 'skip' }
  /** Abandon what is in progress, writing nothing. */
  | { do: 'drop' }
  /** File what is in progress, if it can be. */
  | { do: 'file' }
  /** Read out the day's unanswered questions. */
  | { do: 'questions' }
  /** End the conversation. */
  | { do: 'done' };

export type Command = {
  /** What is typed after the slash. Unique, and the thing matched first. */
  key: string;
  label: string;
  /** One line under the label. What it does, not how it works. */
  hint: string;
  /** Other words that should find it — how somebody else would say it. */
  also?: string[];
  doing: Doing;
  where: Where[];
  /**
   * The intake question this needs, when it needs one.
   *
   * `/deadline` is on a task and on nothing else — a meeting has no slot for
   * one — so the row is filtered out rather than offered and then refused. A
   * command that appears and does nothing is worse than one that is missing.
   */
  needs?: string;
};

/**
 * The kinds, as commands. Built from the intake's own list rather than typed
 * out again, so a kind added there appears here without anybody remembering.
 */
const KINDS: { type: IntakeKind; hint: string; also: string[] }[] = [
  { type: 'meeting', hint: 'Agenda, who, and what it left you owing', also: ['catchup', 'call'] },
  { type: 'task', hint: 'Something to do, and when it is owed', also: ['todo', 'remind'] },
  { type: 'idea', hint: 'A thought, and what it is for', also: ['thought'] },
  { type: 'workout', hint: 'What you did, how long, how it went', also: ['gym', 'exercise'] },
  { type: 'meal', hint: 'Something eaten', also: ['food', 'ate'] },
  { type: 'person', hint: 'Somebody met, with a follow-up', also: ['contact', 'met'] },
  { type: 'note', hint: 'Anything else worth writing down', also: ['entry', 'write'] },
];

/** The buckets the sheet can file, with a line each on what they are for. */
const COMPOSER_KINDS: [EntryType, string, string][] = [
  ['idea', 'Idea', 'A thought worth keeping'],
  ['task', 'Task', 'Something to do'],
  ['meeting', 'Meeting', 'A conversation that happened'],
  ['meal', 'Meal', 'Something eaten'],
  ['person', 'Person', 'Somebody met, with a follow-up'],
];

export const COMMANDS: Command[] = [
  ...KINDS.map(
    ({ type, hint, also }): Command => ({
      key: type,
      label: INTAKE_LABEL[type],
      hint,
      also,
      doing: { do: 'log', type },
      // Only with nothing in progress. Starting a meeting halfway through a
      // meal would throw the meal away, and a command that quietly destroys
      // what you were doing is not a shortcut.
      where: ['talking'],
    }),
  ),
  {
    key: 'category',
    label: 'Category',
    hint: 'Choose the heading it files under',
    also: ['heading', 'file'],
    doing: { do: 'jump', to: 'category' },
    where: ['intake', 'sorted'],
    needs: 'category',
  },
  {
    key: 'tags',
    label: 'Tags',
    hint: 'Choose the labels on it',
    also: ['tag', 'label', 'labels'],
    doing: { do: 'jump', to: 'tags' },
    where: ['intake', 'sorted'],
    needs: 'tags',
  },
  {
    key: 'deadline',
    label: 'Deadline',
    hint: 'Say when it is owed',
    also: ['due', 'when', 'date'],
    doing: { do: 'jump', to: 'deadline' },
    where: ['intake'],
    needs: 'when',
  },
  {
    key: 'skip',
    label: 'Skip',
    hint: 'Past this question',
    also: ['next', 'pass'],
    doing: { do: 'skip' },
    where: ['intake'],
  },
  {
    key: 'file',
    label: 'File it',
    hint: 'Write it to the journal',
    also: ['save', 'done'],
    doing: { do: 'file' },
    where: ['sorted'],
  },
  {
    key: 'drop',
    label: 'Drop it',
    hint: 'Abandon this, writing nothing',
    also: ['cancel', 'forget', 'delete'],
    doing: { do: 'drop' },
    where: ['intake', 'sorted'],
  },
  {
    key: 'questions',
    label: "Today's questions",
    hint: 'Answer what the day is still waiting on',
    also: ['ask', 'pending'],
    doing: { do: 'questions' },
    where: ['talking'],
  },
  {
    key: 'quit',
    label: 'Finish',
    hint: 'End the conversation',
    also: ['bye', 'stop', 'exit'],
    doing: { do: 'done' },
    where: ['talking'],
  },

  // ── the sheet ────────────────────────────────────────────────────────
  //
  // The same menu, in the other place an entry gets written. Its commands are
  // different because its controls are: nothing is being *asked* here, so
  // there is no question to skip or jump to — there is a row of round buttons,
  // and these are their names. Which is the point of putting the menu here at
  // all: a row of glyphs is four things you have to already know, and a list
  // of words is four things that say what they are.
  ...COMPOSER_KINDS.map(
    ([type, label, hint]): Command => ({
      key: type,
      label: `File as ${label}`,
      hint,
      doing: { do: 'kind', type },
      where: ['composer'],
    }),
  ),
  {
    key: 'date',
    label: 'Day',
    hint: 'The day it is owed',
    also: ['day', 'deadline', 'due', 'when'],
    doing: { do: 'panel', which: 'day' },
    where: ['composer'],
  },
  {
    key: 'time',
    label: 'Hour',
    hint: 'The hour it is owed',
    also: ['hour', 'clock'],
    doing: { do: 'panel', which: 'time' },
    where: ['composer'],
  },
  {
    key: 'priority',
    label: 'Priority',
    hint: 'How much it matters',
    also: ['flag', 'urgent', 'important'],
    doing: { do: 'panel', which: 'priority' },
    where: ['composer'],
  },
  {
    key: 'category',
    label: 'Category',
    hint: 'The heading it files under',
    also: ['heading'],
    doing: { do: 'panel', which: 'filing' },
    where: ['composer'],
  },
  {
    key: 'tags',
    label: 'Tags',
    hint: 'The labels on it',
    also: ['tag', 'label', 'labels'],
    doing: { do: 'panel', which: 'filing' },
    where: ['composer'],
  },
  {
    key: 'todo',
    label: 'Tasks it leaves',
    hint: 'Things to do about this, each with its own deadline',
    also: ['tasks', 'subtask', 'checklist', 'owing'],
    doing: { do: 'panel', which: 'tasks' },
    where: ['composer'],
    // Only on the kinds that carry them. A task holding tasks is a project.
    needs: 'tasks',
  },
  {
    key: 'save',
    label: 'Save it',
    hint: 'Write it to the journal',
    also: ['file', 'done', 'keep'],
    doing: { do: 'file' },
    where: ['composer'],
  },
];

/**
 * The query being typed, or null when this is not a command at all.
 *
 * A slash and then a word. Anything with a space in it has stopped being a
 * command and gone back to being a sentence — "/task list for Priya" is
 * somebody who meant to type prose, and swallowing it into a menu would lose
 * what they wrote.
 */
export function slashOf(draft: string): string | null {
  if (!draft.startsWith('/')) return null;
  const query = draft.slice(1);
  if (/\s/.test(query)) return null;
  return query.toLowerCase();
}

/**
 * The commands worth offering, narrowed by what has been typed.
 *
 * Prefix first and in the table's own order, so the list does not reshuffle
 * under a thumb that is already reaching for a row. `also` catches the other
 * word somebody might reach for — "due" for the deadline, "cancel" for drop —
 * and it matches by prefix too, because a menu that needs the whole word typed
 * is a menu you could have typed the command into.
 */
export function matchCommands(
  query: string,
  where: Where,
  /** The questions this run actually has, when one is running. See `needs`. */
  slots: string[] = [],
): Command[] {
  const here = COMMANDS.filter(
    (command) =>
      command.where.includes(where) && (!command.needs || slots.includes(command.needs)),
  );
  if (!query) return here;

  return here.filter(
    (command) =>
      command.key.startsWith(query) ||
      command.also?.some((word) => word.startsWith(query)) ||
      command.label.toLowerCase().includes(query),
  );
}
