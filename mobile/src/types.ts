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
};

export type Idea = { id: string; ts: number; text: string; tagIds?: string[] };
export type Task = { id: string; ts: number; text: string; done: boolean; tagIds?: string[] };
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
};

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
   * Tags this trigger wears, from `state.tags`.
   *
   * Instead of an icon and colour of its own. A trigger asking to be given a
   * face meant inventing a second identity for something the user had already
   * named once — and two vocabularies of icons, one for tags and one for
   * triggers, that could only ever drift apart. Attached from the Tags screen,
   * where a tag says what it applies to, rather than here.
   */
  tagIds?: string[];
};

/**
 * One planned break: when it starts and how long it runs.
 *
 * Two nudges come out of each — one to stop at `time`, one to pick the work
 * back up `minutes` later. A break you are not told the end of is a break you
 * either cut short by watching the clock or lose the afternoon to.
 */
export type BreakSlot = {
  id: string;
  /** HH:MM in the device's timezone. */
  time: string;
  minutes: number;
  label: string;
};

/**
 * The working week's breaks.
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
    { id: 'morning', time: '11:00', minutes: 15, label: 'Morning break' },
    { id: 'lunch', time: '13:00', minutes: 45, label: 'Lunch' },
    { id: 'afternoon', time: '15:30', minutes: 15, label: 'Afternoon break' },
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
export type Tag = {
  id: string;
  label: string;
  /** One of `TAG_ICONS`. Stored by name so the set can grow without migration. */
  icon: string;
  /** One of `TAG_COLORS`. Applied to the tag's own text, never to a surface. */
  color: string;
  /**
   * The tag this one sits under, if any.
   *
   * A flat list stops working at about fifteen labels: "Work" and "Deep work"
   * and "Work travel" are three unrelated words in a row, when two of them are
   * kinds of the first. Nesting says so.
   *
   * A parent is a tag like any other — it can be attached to things itself, it
   * has its own colour, and nothing is required to have children. What the
   * relationship buys is reading: the list groups, and a child inherits its
   * parent's colour unless it was given one of its own.
   *
   * Domain does not come into it. A tag is not personal or professional; the
   * records it lands on are, and the same label can sit on both.
   */
  parentId?: string;
};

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
  /** Places the phone should recognise, for location triggers. */
  places: Place[];
  /** What raises a set of questions: a clock time, or arriving somewhere. */
  triggers: Trigger[];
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
};
