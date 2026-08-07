export type Domain = 'personal' | 'professional';

/** Everything the Universal Capture sheet knows how to file. */
export type EntryType = 'emotion' | 'meal' | 'sleep' | 'person' | 'idea' | 'task' | 'meeting';

export const PERSONAL_TYPES: EntryType[] = ['emotion', 'meal', 'sleep', 'person'];
export const PROFESSIONAL_TYPES: EntryType[] = ['idea', 'task', 'meeting'];

export const TYPE_LABEL: Record<EntryType, string> = {
  emotion: 'Emotion',
  meal: 'Meal',
  sleep: 'Sleep',
  person: 'Person',
  idea: 'Idea',
  task: 'Task',
  meeting: 'Meeting',
};

export const EMOTIONS = [
  'JOY',
  'CALM',
  'FOCUS',
  'GRATEFUL',
  'ANXIETY',
  'TIRED',
  'RESTLESS',
  'LOW',
] as const;

/**
 * Where a night came from. Absent on everything filed before sleep sync
 * existed, which is why the import treats "no source" as hand-entered: a
 * number someone typed is never worth overwriting with a guess.
 */
export type NightSource = 'manual' | 'health';

export type Night = {
  date: string; // yyyy-mm-dd the sleep ended on
  total: number; // hours
  deep: number; // hours
  bed: string; // HH:MM
  wake: string; // HH:MM
  source?: NightSource;
};

/**
 * Reading sleep from Health Connect, which is where Samsung Health files what
 * the watch recorded.
 *
 * `enabled` is this app's own record of being connected, and the only thing the
 * sync consults. Health Connect's permission is revoked in Health Connect, not
 * here — the platform does not apply a revocation until the app restarts, so a
 * switch that tried to do it would lie about having worked.
 */
export type SleepSync = {
  enabled: boolean;
  /** Epoch of the last successful read, or null before the first one. */
  lastAt: number | null;
};

export const DEFAULT_SLEEP_SYNC: SleepSync = { enabled: false, lastAt: null };

/** The four sittings the check-in asks about, in the order the day has them. */
export const MEAL_KINDS = ['breakfast', 'lunch', 'snack', 'dinner'] as const;
export type MealKind = (typeof MEAL_KINDS)[number];

export const MEAL_LABEL: Record<MealKind, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  snack: 'Snack',
  dinner: 'Dinner',
};

/**
 * `kind` is set when the meal came from the check-in, which knows what it
 * asked. Universal Capture files a meal without one — "grabbed a samosa" at
 * 16:40 is a real record, and guessing a sitting for it would invent data.
 */
export type Meal = { id: string; date: string; time: string; text: string; kind?: MealKind };

/**
 * Someone you met. The only record in the journal that expects to be revisited:
 * `followUpAt` is when the app should ask whether you followed up.
 */
export type Person = {
  id: string;
  date: string; // yyyy-mm-dd met
  time: string; // HH:MM
  name: string;
  /** The capture as written, kept whole — the name is only an index into it. */
  note: string;
  /** Epoch of the nudge, or null once it has been answered. */
  followUpAt: number | null;
  followedUp: boolean;
  /** Local notification id, so closing a follow-up can cancel its reminder. */
  reminderId?: string | null;
};

export type Idea = { id: string; ts: number; text: string };
export type Task = { id: string; ts: number; text: string; done: boolean };
export type Meeting = {
  id: string;
  date: string;
  time: string;
  title: string;
  attended: boolean;
};
export type Project = { id: string; name: string; progress: number };

/**
 * A question you set up yourself, asked at a time you chose.
 *
 * The built-in check-in asks what the app decided is worth asking, by slot.
 * This is the other direction: your question, your clock time, filed wherever
 * you say. It arrives as a notification and is waiting in the check-in whether
 * or not the notification was tapped.
 */
export type Ask = {
  id: string;
  /** HH:MM in the device's timezone. */
  time: string;
  question: string;
  /** Which record the answer becomes — the same set Universal Capture files. */
  type: EntryType;
  enabled: boolean;
};

/** Local notification schedule. Times are HH:MM in the device's timezone. */
export type Reminders = {
  enabled: boolean;
  morning: string;
  evening: string;
  /** Days between meeting someone and being asked whether you followed up. */
  followUpDays: number;
};

export const DEFAULT_REMINDERS: Reminders = {
  enabled: false,
  morning: '08:30',
  evening: '21:00',
  followUpDays: 3,
};

export type State = {
  nights: Night[];
  /** date -> active emotion tags */
  emotions: Record<string, string[]>;
  meals: Meal[];
  people: Person[];
  ideas: Idea[];
  tasks: Task[];
  meetings: Meeting[];
  projects: Project[];
  reminders: Reminders;
  /** Questions the user set up, in the order they run through the day. */
  asks: Ask[];
  sleepSync: SleepSync;
  /**
   * Whether opening the app may raise the check-in on its own.
   *
   * Off, the questions are still there and the dashboard's check-in button
   * still asks them — the app just stops bringing them up uninvited. This is
   * what the check-in's own "Stop asking" button writes, and the Account screen
   * is where it goes back on.
   */
  autoCheckIn: boolean;
  /**
   * date -> prompt ids already dealt with. Holds skips and the marker for a
   * check-in that has been shown, so opening the app twice in one morning
   * does not re-ask.
   */
  answered: Record<string, string[]>;
};
