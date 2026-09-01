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

/**
 * How a day felt, on two scales of five.
 *
 * Replaces the eight mood words. Picking from JOY / CALM / FOCUS / GRATEFUL /
 * ANXIETY / TIRED / RESTLESS / LOW meant choosing a vocabulary before
 * answering, and it could not be compared across days — three words on Monday
 * and one on Tuesday says nothing about which was better. A position on a
 * scale is one tap, and it is a number, so a week of them is a line.
 *
 * Two scales rather than one because they come apart constantly: a good day
 * exhausted and a flat day full of energy are both ordinary, and a single
 * "how was it" flattens them into the same middling answer.
 */
export type DayFeel = {
  /** 1–5, worst to best. Absent when it was not answered. */
  mood?: number;
  /** 1–5, drained to buzzing. */
  energy?: number;
  /**
   * Tags on the feeling itself — what today was about, not what it scored.
   *
   * A 2 out of 5 is a fact with no cause attached. "Work" beside it is the
   * part worth reading back a month later, and it is the only way a run of bad
   * days ever explains itself.
   */
  tagIds?: string[];
};

export const FEEL_SCALE = [1, 2, 3, 4, 5] as const;

export const MOOD_FACES = ['😢', '🙁', '😐', '🙂', '😄'];
export const MOOD_WORDS = ['Rough', 'Low', 'Okay', 'Good', 'Great'];

export const ENERGY_FACES = ['🪫', '🥱', '😐', '⚡', '🚀'];
export const ENERGY_WORDS = ['Drained', 'Tired', 'Okay', 'Charged', 'Buzzing'];

/**
 * Kept for the days already tagged with them.
 *
 * Nothing writes these any more. They are still read so a history recorded
 * under the old model is not silently blanked — a record you made is a record,
 * whatever the app has since decided it prefers.
 */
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
 * A day's worth of what the watch measured, as opposed to what you told the
 * app. Every field is optional because Health Connect returns only what some
 * provider actually wrote — a day with no watch on the wrist has none of it,
 * and a zero would be a claim the data does not support.
 *
 * `source` is absent by design: unlike sleep, none of these are hand-enterable,
 * so there is never a manual value to protect from being overwritten.
 */
export type DayMetrics = {
  date: string; // yyyy-mm-dd
  steps?: number;
  /** Metres walked, as Health Connect reports it. */
  distance?: number;
  floors?: number;
  /** Kilocalories. Active is movement only; total includes basal burn. */
  activeCalories?: number;
  totalCalories?: number;
  /** Minutes of logged exercise. */
  exerciseMinutes?: number;
  restingHr?: number;
  avgHr?: number;
  minHr?: number;
  maxHr?: number;
  /**
   * Heart-rate variability, RMSSD in milliseconds.
   *
   * This is the closest thing to the watch's stress score that leaves Samsung
   * Health: stress itself is not a Health Connect record type and never
   * reaches this app, but it is derived from exactly this measure — lower HRV
   * is the physiological signature of higher stress.
   */
  hrv?: number;
  spo2?: number;
  /** Millilitres of water logged. */
  hydration?: number;
  /** Longest stretch of the waking day with no steps at all, in minutes. */
  longestStill?: number;
  /** Gaps of 45 minutes or more with no steps — the day's real breaks. */
  breaks?: { start: string; end: string; minutes: number }[];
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
export type Meal = {
  id: string;
  date: string;
  time: string;
  text: string;
  kind?: MealKind;
  /** Ids from `state.tags`. Absent on everything filed before tags existed. */
  tagIds?: string[];
  /**
   * The routine that raised the question this answers — see `Routine`.
   *
   * Written once, when the answer is filed, rather than looked up later from
   * the question: a routine can be renamed, reassigned or deleted, and what
   * this record needs to say is which part of the day it came out of at the
   * time. Absent on anything captured outside a routine, which is most of it.
   */
  routineId?: string;
};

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
  /** Ids from `state.tags` — a person is labelled like anything else. */
  tagIds?: string[];
  /**
   * The routine that raised the question this answers — see `Routine`.
   *
   * Written once, when the answer is filed, rather than looked up later from
   * the question: a routine can be renamed, reassigned or deleted, and what
   * this record needs to say is which part of the day it came out of at the
   * time. Absent on anything captured outside a routine, which is most of it.
   */
  routineId?: string;
};

export type Idea = {
  id: string;
  ts: number;
  text: string;
  tagIds?: string[];
  /**
   * The routine that raised the question this answers — see `Routine`.
   *
   * Written once, when the answer is filed, rather than looked up later from
   * the question: a routine can be renamed, reassigned or deleted, and what
   * this record needs to say is which part of the day it came out of at the
   * time. Absent on anything captured outside a routine, which is most of it.
   */
  routineId?: string;
};
export type Task = {
  id: string;
  ts: number;
  text: string;
  done: boolean;
  tagIds?: string[];
  /**
   * The routine that raised the question this answers — see `Routine`.
   *
   * Written once, when the answer is filed, rather than looked up later from
   * the question: a routine can be renamed, reassigned or deleted, and what
   * this record needs to say is which part of the day it came out of at the
   * time. Absent on anything captured outside a routine, which is most of it.
   */
  routineId?: string;
};
export type Meeting = {
  id: string;
  date: string;
  time: string;
  title: string;
  attended: boolean;
  /** Ids from `state.tags`. */
  tagIds?: string[];
  /**
   * The routine that raised the question this answers — see `Routine`.
   *
   * Written once, when the answer is filed, rather than looked up later from
   * the question: a routine can be renamed, reassigned or deleted, and what
   * this record needs to say is which part of the day it came out of at the
   * time. Absent on anything captured outside a routine, which is most of it.
   */
  routineId?: string;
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
/**
 * A question hung off something else on the day rather than a clock time.
 *
 * "Twenty minutes after lunch" survives a lunch that moves; "13:20" does not.
 * The anchor can be either of the two named reminders, any break in the
 * schedule, or another question — everything the day already has a time for.
 */
export type AskAnchor = {
  kind: 'reminder' | 'break' | 'ask';
  /** `morning` or `evening` for a reminder; the slot's or question's id otherwise. */
  ref: string;
  /** Minutes from the anchor. Negative is before it, positive after. */
  offset: number;
};

/**
 * Which days of the week something runs, as 0–6 with Sunday at 0.
 *
 * `undefined` means every day, which is what everything built before this
 * existed meant and what most questions want. An empty array is not a valid
 * state and is read as every day too: a question scheduled for no days is a
 * question that has been switched off, and there is already a switch for that.
 */
export type Days = number[] | undefined;

/** Sunday-first, matching `Date.getDay()`. */
export const DAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** Whether a day-of-week set covers a given date. */
export function runsOn(days: Days, date: Date): boolean {
  if (!days || days.length === 0) return true;
  return days.includes(date.getDay());
}

/** "Every day", "Weekdays", "Mon, Wed, Fri" — how a repeat reads in a list. */
export function daysLabel(days: Days): string {
  if (!days || days.length === 0 || days.length === 7) return 'Every day';
  const set = [...days].sort();
  if (set.join() === '1,2,3,4,5') return 'Weekdays';
  if (set.join() === '0,6') return 'Weekends';
  return set.map((d) => DAY_NAMES[d].slice(0, 3)).join(', ');
}

/**
 * What the user attached to one of the app's own questions.
 *
 * The built-in questions are code, not records — they have no row to write a
 * `categoryId` onto the way an `Ask` does. This is that row, kept beside them
 * and keyed by the built-in's own stable id, so the app's questions can be
 * filed and labelled like the user's own without becoming editable in the ways
 * they should not be: the wording, the timing and the shape of the answer are
 * still the app's.
 *
 * Absent means nothing has been attached, which is every built-in until
 * someone says otherwise.
 */
export type AskResponseFormat = 'text' | 'yesno' | 'rating' | 'choice';

export type Ask = {
  id: string;
  /**
   * HH:MM in the device's timezone.
   *
   * With an `anchor` set this is no longer what the question fires at — it is
   * the fallback, holding the time the anchor last resolved to. An anchor can
   * be deleted out from under a question at any moment, and a question with
   * nowhere to hang and no time of its own would simply stop being asked.
   */
  time: string;
  question: string;
  /** Which record the answer becomes — the same set Universal Capture files. */
  type: EntryType;
  enabled: boolean;
  /** Absent means the clock time above is the real one. */
  anchor?: AskAnchor;
  /**
   * Which days it is asked on. Absent is every day.
   *
   * The same question every day is how a journal turns into a chore — nobody
   * needs to be asked what they had for lunch on a Sunday they slept through.
   */
  days?: number[];
  /** Tags this question wears — attached from the Tags screen. */
  tagIds?: string[];
  /**
   * The category it is filed under — an id from `state.tags`, and always a
   * top-level one. See `isCategory`.
   *
   * Absent is uncategorised, which is what every question written before this
   * existed is, and what a question stays until someone says otherwise: an app
   * that guesses a heading for you is inventing your filing.
   */
  categoryId?: string;
  /** Routine this question is assigned to. */
  routineId?: string;
  /** Place this question is assigned to or asked at. */
  placeId?: string;
  /** Format of the answer: text/voice, yesno, rating scale, or choice options. */
  responseFormat?: AskResponseFormat;
  /** Whether to attach a mood rating (1-5 scale) to this question. */
  withEmotion?: boolean;
  /** Whether to attach an energy rating (1-5 scale) to this question. */
  withEnergy?: boolean;
  /** Custom options / pills for single or multiple choice questions (e.g. Ate Out, Home Cooked, Healthy). */
  options?: string[];
};

/**
 * A place worth recognising — home, the gym, the office.
 *
 * Stored as a point and a radius rather than an address, because that is what
 * a geofence takes and what a phone can match offline. The address is kept
 * alongside it only so the saved place can be read back and recognised by the
 * person who saved it.
 */
export type Place = {
  id: string;
  /** What you call it. This is what the notification says. */
  name: string;
  /** What was searched for, kept for display rather than matching. */
  address: string;
  latitude: number;
  longitude: number;
  /** Metres. Small enough to mean this building, large enough to fire at all. */
  radius: number;
  /**
   * What sort of place it is. Absent means it has not been said.
   *
   * A fixed set rather than the user's own tags, and deliberately: a tag is
   * what you call a subject, and this is what a place *is* — the same handful
   * of answers for everybody, which is why the app can name them. Twenty saved
   * places is a list you scan; twenty saved places under five headings is a
   * list you read.
  */
  kind?: PlaceKind;
  /** Ids from `state.tags`, so saved places can be filed with the journal. */
  tagIds?: string[];
};

/**
 * The sorts of place worth telling apart.
 *
 * Short on purpose. These exist to group a list and to give a saved place a
 * word when its name is "XGHJ+7M" — not to describe anywhere anyone has ever
 * been. `other` is the honest answer and the default one.
 */
export type PlaceKind =
  | 'home'
  | 'work'
  | 'gym'
  | 'food'
  | 'outdoors'
  | 'social'
  | 'errand'
  | 'other';

export const PLACE_KINDS: PlaceKind[] = [
  'home',
  'work',
  'gym',
  'food',
  'outdoors',
  'social',
  'errand',
  'other',
];

export const PLACE_LABEL: Record<PlaceKind, string> = {
  home: 'Home',
  work: 'Work',
  gym: 'Gym',
  food: 'Food',
  outdoors: 'Outdoors',
  social: 'Social',
  errand: 'Errands',
  other: 'Other',
};

/** The heading a kindless place files under, so nothing falls out of the list. */
export const PLACE_FALLBACK: PlaceKind = 'other';

/** Metres. Below ~100 a geofence misses as often as it fires. */
export const DEFAULT_PLACE_RADIUS = 150;

/**
 * What sets a trigger off.
 *
 * `time` is the clock, and it reuses `AskAnchor` so "ten minutes after work
 * starts" means the same thing here as it does on a question.
 *
 * `place` is a geofence. `after` is what makes it usable rather than
 * intrusive: arriving somewhere is rarely the moment you want to be asked, and
 * "twenty minutes after I get to the gym" is the shape people actually
 * describe. Zero asks on arrival.
 */
export type TriggerWhen =
  | { kind: 'time'; time: string; anchor?: AskAnchor }
  | { kind: 'place'; placeId: string; on: 'arrive' | 'leave'; after: number };

/**
 * A named set of questions and the thing that raises them.
 *
 * The questions are referenced by id rather than copied, so editing a question
 * once changes it everywhere it is asked. A trigger whose questions have all
 * been deleted still exists and simply has nothing to ask — the same way an
 * anchor pointing at a deleted break degrades rather than breaks.
 */
export type Trigger = {
  id: string;
  label: string;
  enabled: boolean;
  when: TriggerWhen;
  /** Ids from `state.asks`. */
  askIds: string[];
  /** Which days it runs. Absent is every day — see `Ask.days`. */
  days?: number[];
  /**
   * Labels shared by every answer this trigger raises.
   *
   * A question can still carry its own labels. These are the context of the
   * moment itself — for example, an "At the office" trigger can put `Work`
   * and `Office` on every answer it raises.
   */
  tagIds?: string[];
  /**
   * The routine this belongs to, if any — see `Routine`.
   *
   * A trigger in a switched-off routine does not fire, whatever its own switch
   * says. The two are not the same question: the routine is whether this part
   * of your life is running today, and the switch is whether this trigger is
   * one you still want at all.
   */
  routineId?: string;
};

/**
 * What a block of the day is for.
 *
 * The schedule held nothing but breaks, which made it useless for the half of
 * the day that is not one: someone who wants to be told to start at nine had
 * to call it "Break" and read a notification saying to stop. The mechanism was
 * always general — a named stretch with a start and an end, two nudges, and a
 * time other things can hang off — and only the wording was not.
 */
export type BlockKind = 'break' | 'focus' | 'meeting' | 'personal';

export const BLOCK_KINDS: BlockKind[] = ['break', 'focus', 'meeting', 'personal'];

export const BLOCK_LABEL: Record<BlockKind, string> = {
  break: 'Break',
  focus: 'Focus',
  meeting: 'Meeting',
  personal: 'Personal',
};

/** What each kind says when it opens, and when it closes. */
export const BLOCK_VERB: Record<BlockKind, { start: string; end: string }> = {
  break: { start: 'Time to stop', end: 'Back to it' },
  focus: { start: 'Time to start', end: 'Time is up' },
  meeting: { start: 'Starting now', end: 'Should be done' },
  personal: { start: 'Yours now', end: 'Time is up' },
};

/**
 * A named group of triggers, with one switch over all of them.
 *
 * Triggers accumulate: an alarm at nine, a nudge on arriving at the office, a
 * wrap-up at half five. Individually correct, and collectively wrong on a
 * Saturday — and turning six switches off on Friday evening is not something
 * anyone does twice. A routine is the switch you actually want.
 *
 * A trigger belongs to at most one, which is why the link is a `routineId` on
 * the trigger rather than a list of ids here. Membership of two would mean
 * deciding what a trigger does when one of its routines is on and the other is
 * off, and every answer to that is a rule the user has to hold in their head.
 */
export type Routine = {
  id: string;
  label: string;
  enabled: boolean;
  /**
   * Which days the routine runs. Absent is every day — see `Ask.days`.
   *
   * This is what its blocks are scheduled on. A trigger in a routine keeps its
   * own days: it was given them when it was built, and a routine is a switch
   * over triggers rather than a rewrite of them.
   */
  days?: number[];
  /**
   * Labels worn by everything the routine raises.
   *
   * A routine is the part of the day the questions inside it belong to, which
   * is the same thing a tag says — so "Workday" carrying `work` saves putting
   * `work` on each of its six triggers by hand, and keeps them from drifting
   * apart as triggers are added to it later.
   *
   * Additive, never replacing: a trigger's own tags still apply, and an answer
   * raised inside a routine wears both sets. Nothing here overrules a label
   * that was put on a question deliberately.
   */
  tagIds?: string[];
};

/**
 * One planned block of the day: when it starts and how long it runs.
 *
 * Two nudges come out of each — one at `time`, one `minutes` later. A stretch
 * you are not told the end of is one you either cut short by watching the clock
 * or lose the afternoon to.
 */
export type BreakSlot = {
  id: string;
  /**
   * HH:MM in the device's timezone — when the block reminds you.
   *
   * The whole of what a block is timed by. It used to be the start of a span
   * that `minutes` closed; see below for why there is no longer an end.
   */
  time: string;
  /**
   * How long the block ran, on blocks written while that was a question.
   *
   * Nothing reads it. A block used to carry a length and fire twice — once at
   * the start, once to say it was over — and the closing nudge arrived at an
   * hour nobody had really chosen, which made a routine of four blocks eight
   * notifications a day. The length control is gone and only the opening
   * reminder is scheduled.
   *
   * Kept on the shape rather than migrated away, so a journal written before
   * this still loads unchanged. It is written as 0 whenever a block's time is
   * next set.
   */
  minutes: number;
  label: string;
  /**
   * What it is for. Absent on every block saved before blocks were anything
   * but breaks, which is exactly what those were — so absent reads as `break`
   * everywhere rather than being migrated.
   */
  kind?: BlockKind;
  /**
   * The routine that owns it — see `Routine`.
   *
   * Blocks used to be a schedule of their own, with one switch and one set of
   * days over all of them, which is why "work time" and "meal time" could not
   * both exist on terms that made sense: one runs on weekdays and one runs
   * every day. A block belongs to a routine now, and takes that routine's
   * switch and days.
   *
   * Absent means a block written before that was true. `adoptBlocks` gives
   * those a routine on first run rather than leaving them to be governed by a
   * switch no screen shows any more.
   */
  routineId?: string;
  /** Start time of the block (e.g. 09:00). Falls back to `time`. */
  startTime?: string;
  /** Optional end time of the block (e.g. 17:00), shown only if chosen. */
  endTime?: string;
  /** Whether the user chose to specify an end time for this block. */
  hasEndTime?: boolean;
  /**
   * The questions this block asks when it comes round — see `Trigger.askIds`.
   *
   * A block used to be a nudge and nothing more: "Dinner" at seven said "time
   * to stop" and asked nothing, so a routine of meal blocks reminded you to
   * eat and never recorded what you ate. The ids are the same two kinds a
   * trigger takes — one of the user's own questions, or one of the app's.
   *
   * Absent on every block written before this, which is what those were.
   */
  askIds?: string[];
};

/**
 * Where the day's blocks are kept.
 *
 * `slots` is the live part: every named stretch of the day, each pointing at
 * the routine that owns it. `enabled` and `days` are what governed them before
 * routines did, and now govern only a block that has not been adopted by one —
 * see `BreakSlot.routineId`. No screen offers them any more; they are the
 * fallback that keeps an un-migrated journal behaving as it did.
 *
 * `days` uses the same numbering as `Date#getDay` — 0 is Sunday — because
 * every other date calculation in the app already speaks it. The notification
 * layer converts to Expo's 1-based weekday at the point of scheduling, which
 * is the only place that needs to know the difference.
 */
export type BreakSchedule = {
  enabled: boolean;
  days: number[];
  slots: BreakSlot[];
};

export const DEFAULT_BREAKS: BreakSchedule = {
  enabled: false,
  // Monday to Friday. A break reminder on a Sunday is noise, and someone who
  // wants one can add the day.
  days: [1, 2, 3, 4, 5],
  slots: [
    { id: 'morning', time: '11:00', minutes: 15, label: 'Morning break', kind: 'break' },
    { id: 'lunch', time: '13:00', minutes: 45, label: 'Lunch', kind: 'break' },
    { id: 'afternoon', time: '15:30', minutes: 15, label: 'Afternoon break', kind: 'break' },
  ],
};

export const WEEKDAY_LABEL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * What you are aiming for.
 *
 * These carry defaults, which is not the same as inventing data: a target is a
 * setting the app is entitled to have an opinion about until you change it,
 * whereas a *reading* has to come from somewhere real. Nothing here is ever
 * displayed as though it were measured.
 */
export type Goals = {
  steps: number;
  /** Millilitres a day. */
  hydrationMl: number;
};

export const DEFAULT_GOALS: Goals = { steps: 10000, hydrationMl: 2500 };

/** One tap of the hydration button. */
export const GLASS_ML = 250;

/** Local notification schedule. Times are HH:MM in the device's timezone. */
export type Reminders = {
  enabled: boolean;
  morning: string;
  evening: string;
  /** Tags on each daily reminder, attached from the Tags screen. */
  morningTagIds?: string[];
  eveningTagIds?: string[];
  /**
   * What each reminder is called — on its notification and on the check-in it
   * raises.
   *
   * These began as the fixed words "Morning" and "Night", which assumed the
   * day everyone else has. Someone finishing a night shift at seven is not
   * having a morning, and the reminder that greets them with one reads as the
   * app talking past them. The times were equally assumed: morning could not
   * be set later than 10:00 and night no earlier than 18:00, so the schedule
   * had opinions about your day that you could not argue with.
   */
  morningLabel: string;
  eveningLabel: string;
  /** Days between meeting someone and being asked whether you followed up. */
  followUpDays: number;
};

export const DEFAULT_REMINDERS: Reminders = {
  enabled: false,
  morning: '08:30',
  evening: '21:00',
  morningLabel: 'Morning',
  eveningLabel: 'Night',
  followUpDays: 3,
};

/** A renamed reminder still has to say something. */
export const MAX_REMINDER_LABEL = 24;

/**
 * A label the user made, laid across the records they already keep.
 *
 * Not a replacement for `EntryType`, which is the shape of a record — a meal
 * has a kind, a night has hours. A tag is what the user calls a thing:
 * "knowledge", "eating out", "deep work". The seven types are the app's
 * vocabulary and these are the user's, which is why they sit on top rather
 * than instead.
 *
 * The colour dresses the text and nothing else. A row tinted end to end reads
 * as a status — something is wrong, something is due — and a tag is not a
 * status; it is a name. Colouring only the word keeps it a name.
 */
export type TagKind = 'category' | 'tag';

export type Tag = {
  id: string;
  label: string;
  /** One of `TAG_ICONS`. Stored by name so the set can grow without migration. */
  icon: string;
  /** One of `TAG_COLORS`. Applied to the tag's own text, never to a surface. */
  color: string;
  parentId?: string;
  /** Explicitly distinguishes a Category from a Tag. */
  kind?: TagKind;
};

/**
 * Whether a tag is a category — that is, whether it sits at the top.
 */
export function isCategory(tags: Tag[], tag: Tag): boolean {
  if (tag.kind === 'category') return true;
  if (tag.kind === 'tag') return false;
  if (tag.icon === 'box' || tag.icon === 'folder') return true;
  if (tag.icon === 'tag') return false;
  return !tag.parentId || !tags.some((t) => t.id === tag.parentId);
}

/** The categories, in the order they were made. */
export const categoriesOf = (tags: Tag[]): Tag[] => tags.filter((t) => isCategory(tags, t));

/** The tags filed under one category. */
export const tagsUnder = (tags: Tag[], categoryId: string): Tag[] =>
  tags.filter((t) => t.parentId === categoryId);

/** The icons a tag can wear. Drawn in `TagGlyph`. */
export const TAG_ICONS = [
  'book',
  'bulb',
  'meal',
  'heart',
  'star',
  'flag',
  'box',
  'tag',
] as const;

export type TagIcon = (typeof TAG_ICONS)[number];

/**
 * The colours a tag can take.
 *
 * Text colours, so every one of these is dark enough to read on white — the
 * palette's own accents plus enough spread that eight tags stay tellable
 * apart at a glance.
 */
export const TAG_COLORS = [
  '#1d4ed8',
  '#065f46',
  '#b45309',
  '#be123c',
  '#6d28d9',
  '#0e7490',
  '#4d7c0f',
  '#374151',
] as const;

/**
 * Somewhere you were, and for how long.
 *
 * Written from the geofences the app already holds, not from Google. There is
 * no API that returns a Maps Timeline — Google never exposed one and moved the
 * data on-device — so this is the journal keeping its own, from the crossings
 * it is already being woken for. The consequence worth knowing: it can only
 * see places you saved. A cafe you have never told the app about is not a gap
 * in the record so much as a place the record was never watching.
 */
export type Visit = {
  id: string;
  /** The day it began, which is the day it is filed under even if it ran past midnight. */
  date: string;
  /** The saved place it happened at. */
  placeId: string;
  /** Copied, not looked up: a deleted place should not erase where you were. */
  name: string;
  latitude: number;
  longitude: number;
  /** HH:MM. */
  arrived: string;
  /** HH:MM, absent while you are still there. */
  left?: string;
};

/**
 * A stretch of moving, between two stops.
 *
 * The half of a travel log the fences cannot see. A geofence says you left the
 * gym and later reached home; it says nothing about the sixteen minutes and
 * four miles in between, or that they were driven rather than walked. That
 * only comes from a Timeline export.
 */
export type Trip = {
  id: string;
  date: string;
  /** HH:MM. */
  start: string;
  end: string;
  /** Metres, as Google measured them. */
  metres: number;
  /** 'Driving', 'Walking', 'Cycling'… — already in words, not a code. */
  mode: string;
  /** Where it went, when the export named them. */
  from?: string;
  to?: string;
};

/**
 * What the two rings show when the microphone is held down.
 *
 * The dial had both rings decided in code: three fixed shortcuts inside, and
 * outside whatever four things the day was still waiting on. Both were
 * reasonable defaults and neither was anyone's in particular — the shortcuts
 * are the two entries *most people* reach for, and the questions are whichever
 * ones happened to come due first.
 *
 * `basics` is the inner ring, in the order it is drawn: nearest the thumb is
 * filed most. `custom` is a seat like any other rather than a fixed last one —
 * someone who never uses the sheet should not be made to keep its seat.
 */
export type DialSettings = {
  /** Entry types, or `custom` for the sheet. Drawn in this order. */
  basics: string[];
  /** How many questions the outer ring will hold. */
  seats: number;
  /**
   * Which questions may take one of those seats.
   *
   * `all` is anything outstanding; `mine` leaves the app's own off; `picked`
   * narrows it to `questionIds`. All three still fill from what is actually
   * due — the ring is a queue rather than a list, and choosing *which*
   * questions may appear is not the same as choosing what appears today.
   */
  fill: 'all' | 'mine' | 'picked';
  /**
   * Prompt ids eligible for the ring under `picked`.
   *
   * Prompt ids, not question ids: one of the user's own is raised as
   * `ask:<uuid>` and one of the app's under its own name, and storing the form
   * the queue actually carries keeps the filter a set lookup rather than a
   * translation at every read.
   *
   * An id whose question has since been deleted simply never matches. There is
   * nothing to clean up, and nothing to go wrong if it is not.
   */
  questionIds: string[];
};

/**
 * Idea and Mood, because they are the two things people file mid-day without
 * being asked; Custom for everything that can afford the sheet. Four seats
 * outside, which is what the arc holds before two cards meet edge to edge.
 */
export const DEFAULT_DIAL: DialSettings = {
  basics: ['idea', 'emotion', 'custom'],
  seats: 4,
  fill: 'all',
  questionIds: [],
};

/** What the inner ring may be filled from. Sleep is left out — see `BASICS`. */
export const DIAL_BASICS: { key: string; label: string; type?: EntryType }[] = [
  { key: 'idea', label: 'Idea', type: 'idea' },
  { key: 'emotion', label: 'Mood', type: 'emotion' },
  { key: 'task', label: 'Task', type: 'task' },
  { key: 'meal', label: 'Meal', type: 'meal' },
  { key: 'person', label: 'Person', type: 'person' },
  { key: 'meeting', label: 'Meeting', type: 'meeting' },
  { key: 'custom', label: 'Custom', type: undefined },
];

/**
 * How many seats the inner ring has.
 *
 * Three, and the limit is the arc rather than a preference: the seats are laid
 * between 184° and 92° at a fixed radius, and a fourth would either overlap its
 * neighbours or push the ring out past the thumb that is still holding the
 * button down.
 */
export const MAX_DIAL_BASICS = 3;

/** What the outer ring can be asked to hold. Four is what the arc fits. */
export const DIAL_SEATS = [1, 2, 3, 4];

export type State = {
  nights: Night[];
  /** date -> what the watch measured that day. Read-only, from Health Connect. */
  metrics: Record<string, DayMetrics>;
  /** date -> active emotion tags. Legacy; see `EMOTIONS`. */
  emotions: Record<string, string[]>;
  /** date -> how the day felt, on the two scales. */
  feels: Record<string, DayFeel>;
  meals: Meal[];
  people: Person[];
  ideas: Idea[];
  tasks: Task[];
  meetings: Meeting[];
  projects: Project[];
  reminders: Reminders;
  goals: Goals;
  /**
   * date -> millilitres logged in this app by hand.
   *
   * Kept apart from `metrics[date].hydration`, which is whatever another app
   * wrote into Health Connect. The screen shows the larger of the two rather
   * than the sum: the same glass of water logged in two places is one glass.
   */
  hydration: Record<string, number>;
  /** When to stop working and when to start again, by day of the week. */
  breaks: BreakSchedule;
  /** Questions the user set up, in the order they run through the day. */
  asks: Ask[];
  /** What the two rings hold when the microphone is held — see `DialSettings`. */
  dial: DialSettings;
  /** Places the phone should recognise, for location triggers. */
  places: Place[];
  /** What raises a set of questions: a clock time, or arriving somewhere. */
  triggers: Trigger[];
  /** Named groups of triggers, switched together — see `Routine`. */
  routines: Routine[];
  /** The user's own labels, laid across the records the app already keeps. */
  tags: Tag[];
  /** Where you have been, from the fences — see `Visit`. */
  visits: Visit[];
  /** How you got between them, from a Timeline export — see `Trip`. */
  trips: Trip[];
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
  /**
   * Inbox item id -> the day it was set aside.
   *
   * The bell's list is derived — nothing records that a question was asked, it
   * records that one is still open — so the only way to take a row off it is
   * to remember that you chose to. Kept separate from `answered` on purpose: a
   * skipped check-in was not answered, and writing it into `answered` would
   * turn the day rail green over a question nobody replied to.
   *
   * The date is what lets it be pruned; the bell only looks back a week, so an
   * id older than that is describing a row that cannot appear again.
   */
  skipped: Record<string, string>;
};
