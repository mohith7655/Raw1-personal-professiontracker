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
 * Who put a record in the journal.
 *
 * The journal has three ways in and they are not the same claim. A sentence
 * somebody typed is testimony. A sentence pulled out of a paragraph said aloud
 * is a transcription plus a machine's guess at which kind of record it was —
 * right most of the time, and wrong in a way that looks exactly like being
 * right. A line an automation wrote is nobody's sentence at all: the rule
 * decided it weeks ago and the app filed it while the phone was in a pocket.
 *
 * Read back a month later all three were the same grey row, so "did I write
 * this, or did the app?" had no answer. It does now.
 *
 * Absent means it predates the field, and counts as `manual` — see
 * `Night.source`, which settled the same question the same way. Nearly
 * everything already in a journal was typed, so guessing manual is right far
 * more often than it is wrong, and the alternative is marking years of
 * hand-written entries as being of unknown origin.
 */
export type EntrySource = 'manual' | 'voice' | 'rule';

/**
 * The mark a source wears, in one place because two screens draw it.
 *
 * The row has space for the glyph and the sheet has space for the sentence, so
 * both are here rather than the row inventing a short form of the sheet's
 * words. `manual` is the one somebody asked for by name: a hand, because the
 * question being answered is "is this mine".
 */
export const SOURCE_MARK: Record<EntrySource, { glyph: string; label: string }> = {
  manual: { glyph: '✍', label: 'Written by hand' },
  voice: { glyph: '🎙', label: 'Captured by voice' },
  rule: { glyph: '⚙', label: 'Filed by a rule' },
};

/** What a record says it is, with the absent case resolved — see `EntrySource`. */
export const sourceOf = (source?: EntrySource): EntrySource => source ?? 'manual';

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

/**
 * Energy, as five monkeys.
 *
 * The old row was five unrelated pictures — a flat battery, a yawn, a neutral
 * face, a lightning bolt, a rocket — which asked the eye to rank a battery
 * against a rocket and gave it nothing to rank them by. One creature through
 * five states is a scale you read rather than decode: the same animal, slumped
 * to upright to unstoppable.
 *
 * It also stops the middle of this row being the identical `😐` as the middle
 * of the mood row, which is the one place the two scales could be mistaken for
 * each other.
 *
 * ── One caveat ──────────────────────────────────────────────────────────
 * The orangutan is Emoji 12.0, which Android only carries from 10 onwards.
 * This app's `minSdkVersion` is 26 — Android 8 — so on an 8 or a 9 the middle
 * step draws as an empty box. Every other face here is Emoji 3.0 or older and
 * safe to the floor. Worth knowing before this row is redrawn: the whole
 * usable monkey set below Emoji 12 is `🙈 🙉 🙊 🐒 🐵 🦍`, and the three
 * see/hear/speak faces are too alike to read as separate steps.
 */
export const ENERGY_FACES = ['🙈', '🐒', '🦧', '🐵', '🦍'];
export const ENERGY_WORDS = ['Dead', 'Low', 'Okay', 'High', 'Max'];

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
  /**
   * How the night left you — the same two scales the day is asked on.
   *
   * Its own, and not the day's. Seven hours is a measurement and says nothing
   * about whether you woke up able to face anything; that is the half a watch
   * cannot report and the only half worth reading back beside it. Kept on the
   * night rather than in `feels` because a day answered "good" after a night
   * that wrecked you is two different answers, and one record cannot hold
   * both.
   */
  feel?: DayFeel;
  /**
   * A line written about the night, in words a scale cannot hold.
   *
   * "Cat woke me at four", "first night off the new pillow" — the reason a
   * number was what it was. The watch measures hours and `feel` scores how
   * they left you; neither can say why, and why is the half worth reading back
   * when a run of bad nights needs explaining.
   *
   * Like `feel`, it is not a measurement, so it survives the hours being
   * corrected by hand and re-read from the watch — see `importNights`.
   */
  aside?: string;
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
  /**
   * Whether the reading was switched off by hand.
   *
   * The difference between "not connected yet" and "connected, then stopped".
   * Without it the two are the same `enabled: false`, and the app cannot pick
   * up a permission granted in Health Connect's own settings without also
   * overriding somebody who deliberately turned the sync off.
   *
   * Absent means never asked, which is what every journal written before this
   * is — and those are exactly the ones that should start reading as soon as
   * they are allowed to.
   */
  off?: boolean;
  /**
   * Whether the offer to connect has been waved away.
   *
   * The app offers once, where the watch's data would have gone — see
   * `ConnectHealth` — rather than leaving the connection to be discovered in
   * Account. "Not now" has to stick, or an offer shown wherever it is relevant
   * becomes an offer shown constantly.
   *
   * Deliberately not the same as `off`. `off` is a working sync switched off
   * and means "do not read"; this is an offer declined before there was
   * anything to switch, and the Account toggle still connects normally. A
   * refusal here is never read as consent withdrawn.
   */
  declined?: boolean;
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

/** A checkable line that belongs inside a journal record. */
export type ChecklistItem = {
  id: string;
  text: string;
  checked: boolean;
};

/** A saved place attached to a journal object, rather than a copied address. */
export type Located = {
  /** Points to `state.places`; absent means no location was deliberately saved. */
  placeId?: string;
};

/**
 * `kind` is set when the meal came from the check-in, which knows what it
 * asked. Universal Capture files a meal without one — "grabbed a samosa" at
 * 16:40 is a real record, and guessing a sitting for it would invent data.
 */
export type Meal = Located & {
  id: string;
  date: string;
  time: string;
  text: string;
  kind?: MealKind;
  /** A line added by hand after the fact — see `Idea.aside`. */
  aside?: string;
  /** Ids from `state.tags`. Absent on everything filed before tags existed. */
  tagIds?: string[];
  checklist?: ChecklistItem[];
  /**
   * The routine that raised the question this answers — see `Routine`.
   *
   * Written once, when the answer is filed, rather than looked up later from
   * the question: a routine can be renamed, reassigned or deleted, and what
   * this record needs to say is which part of the day it came out of at the
   * time. Absent on anything captured outside a routine, which is most of it.
   */
  routineId?: string;
  /**
   * Who put this here — see `EntrySource`.
   *
   * Absent on everything filed before the field existed, which counts as
   * `manual`.
   */
  source?: EntrySource;
};

/**
 * Someone you met. The only record in the journal that expects to be revisited:
 * `followUpAt` is when the app should ask whether you followed up.
 */
export type Person = Located & {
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
  /** A line added by hand after the fact — see `Idea.aside`. */
  aside?: string;
  /** Ids from `state.tags` — a person is labelled like anything else. */
  tagIds?: string[];
  checklist?: ChecklistItem[];
  /**
   * The routine that raised the question this answers — see `Routine`.
   *
   * Written once, when the answer is filed, rather than looked up later from
   * the question: a routine can be renamed, reassigned or deleted, and what
   * this record needs to say is which part of the day it came out of at the
   * time. Absent on anything captured outside a routine, which is most of it.
   */
  routineId?: string;
  /**
   * Who put this here — see `EntrySource`.
   *
   * Absent on everything filed before the field existed, which counts as
   * `manual`.
   */
  source?: EntrySource;
};

export type Idea = Dated & Located & {
  id: string;
  ts: number;
  text: string;
  /**
   * A line added by hand after the fact, kept apart from the entry itself.
   *
   * The text above is the record of what was captured — what was said in an
   * interview, or typed at the sheet. This is what the person added afterwards
   * looking at it, and the two are different kinds of thing: one is testimony,
   * the other is an annotation on it. Folded together they read as one
   * statement, and a month later there is no telling which half was said.
   *
   * Called `aside` rather than `note` because `note` is already the *body* on
   * `Person` and `Meeting` — the capture kept whole — and one word meaning
   * both the record and a remark about the record is the confusion this field
   * exists to avoid.
   *
   * Absent on everything filed before this, and on every entry nobody chose to
   * annotate, which is most of them.
   */
  aside?: string;
  tagIds?: string[];
  checklist?: ChecklistItem[];
  /**
   * The record this one came out of.
   *
   * A meeting leaves you owing two calls; an idea leaves you owing a draft.
   * Until now the only thing saying they belonged together was a shared
   * category, which is a guess a reader has to make — two tasks and a meeting
   * under Work on a Tuesday could be one afternoon or three unrelated ones,
   * and the day gives no way to tell.
   *
   * So the child names its parent. On the child rather than a list on the
   * parent, because that is the direction that cannot go stale: deleting a
   * meeting leaves tasks pointing at nothing, which reads exactly as it should
   * — they are still owed, they have simply lost the note about where they
   * came from. A list on the meeting would have to be pruned by every delete
   * in the app.
   *
   * Saved to the cloud in its row's `extra`, like `tagIds`, `due` and `aside`
   * beside it — the schema has columns for the words and the date only.
   *
   * Absent on everything filed before this, and on everything written on its
   * own, which is most of it.
   */
  fromId?: string;
  /**
   * The routine that raised the question this answers — see `Routine`.
   *
   * Written once, when the answer is filed, rather than looked up later from
   * the question: a routine can be renamed, reassigned or deleted, and what
   * this record needs to say is which part of the day it came out of at the
   * time. Absent on anything captured outside a routine, which is most of it.
   */
  routineId?: string;
  /**
   * Who put this here — see `EntrySource`.
   *
   * Absent on everything filed before the field existed, which counts as
   * `manual`.
   */
  source?: EntrySource;
};
/**
 * How much something matters, when somebody has said.
 *
 * Three, because a scale people actually use has three points: the thing that
 * has to happen, the thing that should, and the thing that would be nice. Five
 * levels turn into "everything is a four" within a fortnight.
 *
 * Absent is unranked and is the common case — most of what gets captured is
 * neither urgent nor not, and an app that makes you rank every thought is an
 * app you stop capturing thoughts into.
 */
export type Priority = 'low' | 'normal' | 'high';

export const PRIORITIES: Priority[] = ['high', 'normal', 'low'];

export const PRIORITY_LABEL: Record<Priority, string> = {
  high: 'High',
  normal: 'Normal',
  low: 'Low',
};

/** The mark a priority wears in a list. Colour is the theme's business. */
export const PRIORITY_MARK: Record<Priority, string> = {
  high: '!!',
  normal: '!',
  low: '·',
};

/**
 * How often a deadline comes back round.
 *
 * Five, and they are the five somebody actually says out loud. `weekdays` is
 * the one that is not a plain multiple of a unit and is also the one most
 * often meant — "every day" said about work means Monday to Friday, and an
 * app that files a standup for Sunday morning is an app whose repeats get
 * switched off.
 *
 * Absent is a one-off, which is nearly everything. See `nextDue`.
 */
export type Repeat = NamedRepeat | EveryRepeat;

/**
 * The five somebody says out loud.
 *
 * `weekdays` is the one that is not a plain multiple of a unit and is also the
 * one most often meant — "every day" said about work means Monday to Friday,
 * and an app that files a standup for Sunday morning is an app whose repeats
 * get switched off.
 */
export type NamedRepeat = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';

export const REPEATS: NamedRepeat[] = ['daily', 'weekdays', 'weekly', 'monthly', 'yearly'];

/**
 * An interval nobody has a word for: every 2 weeks, every 3 months.
 *
 * The five above cover what people say and not what people do — a fortnightly
 * one-to-one and a quarterly review are perfectly ordinary and neither has a
 * name on that list. The alternative was setting a weekly repeat and dismissing
 * half of them, which is a reminder that trains you to dismiss reminders.
 *
 * An object rather than a sixth word, so the number is a number: "every 2
 * weeks" and "fortnightly" would otherwise both need parsing back into the
 * arithmetic that moves the date. Stored as it reads — see `nextDue`.
 */
export type EveryRepeat = { every: number; unit: RepeatUnit };

export type RepeatUnit = 'day' | 'week' | 'month' | 'year';

export const REPEAT_UNITS: RepeatUnit[] = ['day', 'week', 'month', 'year'];

/** Past this it is a mistyped number rather than an interval. */
export const MAX_EVERY = 30;

const NAMED_LABEL: Record<NamedRepeat, string> = {
  daily: 'Every day',
  weekdays: 'Every weekday',
  weekly: 'Every week',
  monthly: 'Every month',
  yearly: 'Every year',
};

/**
 * How often it comes back, in words.
 *
 * A function rather than the lookup table it was, because an interval has a
 * number in it and a table cannot hold one. "Every 1 week" is written out as
 * "Every week": a stepper can land on one and nobody says the first.
 */
export function repeatLabel(repeat: Repeat | undefined): string {
  if (!repeat) return 'Does not repeat';
  if (typeof repeat === 'string') return NAMED_LABEL[repeat];
  const { every, unit } = repeat;
  return every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`;
}

/**
 * What a capture carries besides its words.
 *
 * One shape for tasks and ideas alike, because the sheet that writes them is
 * one sheet — see `EntryComposer`. An idea with a deadline is a perfectly
 * ordinary thing to want, and having to first decide it was "really a task"
 * in order to give it one is the app asking you to file before you have
 * finished thinking.
 *
 * One shape for *every* way in, too. A task typed at the sheet, a task the
 * assistant sorted out of a paragraph and a task taken down question by
 * question all end up here, so a deadline set by speaking carries the same
 * early alert and the same repeat as one set by thumb. See `DueSheet`, which
 * is the single control all three of them open.
 */
export type Dated = {
  /**
   * When it is owed, as epoch milliseconds. Absent is undated.
   *
   * A moment rather than a day, because "Friday" and "Friday at four" are
   * different promises and the second one is the one a reminder can be hung
   * off. A deadline with no time set lands at the end of that day — see
   * `dueAt`.
   */
  due?: number;
  /**
   * Whether an hour was actually chosen, or the day's default hour stands in.
   *
   * `due` is a moment either way, because a notification needs one — so "by
   * Friday" and "Friday at six" are the same number and only this tells them
   * apart. Without it the app has to read the hour back and guess: the old
   * rule was that a deadline landing exactly on `END_OF_DAY` had never been
   * given one, which quietly made six in the evening the one hour you could
   * not deliberately set.
   *
   * Absent on everything filed before this, where that old rule is still the
   * best available answer — see `hasHour`.
   */
  timed?: boolean;
  priority?: Priority;
  /**
   * Minutes before `due` to say something, or absent for nothing early.
   *
   * The deadline's own nudge arrives at the hour, which is the honest time to
   * announce it and the useless one for anything you have to travel to or
   * prepare for. This is the head start, and it is asked for rather than
   * assumed: "half an hour before" invented by the app is a nudge at an hour
   * nobody chose, and those are what train somebody to swipe the rest away.
   */
  early?: number;
  /** How often it comes back, or absent for a one-off — see `Repeat`. */
  repeat?: Repeat;
  /**
   * The scheduled notification that will announce the deadline.
   *
   * Kept on the record so it can be taken back: a deadline moved, or a task
   * ticked off, has to cancel the nudge that was going to announce the old
   * one, and the OS is the only thing holding that queue. Stale after it
   * fires, which costs nothing — cancelling an id that has already gone off
   * is a no-op.
   */
  remindId?: string;
  /** The same, for the early alert — two notifications, two ids to take back. */
  earlyId?: string;
};

export type Task = Dated & Located & {
  id: string;
  ts: number;
  text: string;
  done: boolean;
  /** A line added by hand after the fact — see `Idea.aside`. */
  aside?: string;
  tagIds?: string[];
  checklist?: ChecklistItem[];
  /**
   * The record this one came out of.
   *
   * A meeting leaves you owing two calls; an idea leaves you owing a draft.
   * Until now the only thing saying they belonged together was a shared
   * category, which is a guess a reader has to make — two tasks and a meeting
   * under Work on a Tuesday could be one afternoon or three unrelated ones,
   * and the day gives no way to tell.
   *
   * So the child names its parent. On the child rather than a list on the
   * parent, because that is the direction that cannot go stale: deleting a
   * meeting leaves tasks pointing at nothing, which reads exactly as it should
   * — they are still owed, they have simply lost the note about where they
   * came from. A list on the meeting would have to be pruned by every delete
   * in the app.
   *
   * Saved to the cloud in its row's `extra`, like `tagIds`, `due` and `aside`
   * beside it — the schema has columns for the words and the date only.
   *
   * Absent on everything filed before this, and on everything written on its
   * own, which is most of it.
   */
  fromId?: string;

  /**
   * The routine that raised the question this answers — see `Routine`.
   *
   * Written once, when the answer is filed, rather than looked up later from
   * the question: a routine can be renamed, reassigned or deleted, and what
   * this record needs to say is which part of the day it came out of at the
   * time. Absent on anything captured outside a routine, which is most of it.
   */
  routineId?: string;
  /**
   * Who put this here — see `EntrySource`.
   *
   * Absent on everything filed before the field existed, which counts as
   * `manual`.
   */
  source?: EntrySource;
};
export type Meeting = Located & {
  id: string;
  date: string;
  time: string;
  title: string;
  attended: boolean;
  /**
   * What was said, under the heading `title` gives it.
   *
   * Only a spoken meeting kept as its summary has one — see `lib/summary`. A
   * meeting typed in, or one kept as the transcript, is a title and nothing
   * else, which is how every meeting filed before this read.
   */
  note?: string;
  /** A line added by hand after the fact — see `Idea.aside`. */
  aside?: string;
  /** Ids from `state.tags`. */
  tagIds?: string[];
  checklist?: ChecklistItem[];
  /**
   * The routine that raised the question this answers — see `Routine`.
   *
   * Written once, when the answer is filed, rather than looked up later from
   * the question: a routine can be renamed, reassigned or deleted, and what
   * this record needs to say is which part of the day it came out of at the
   * time. Absent on anything captured outside a routine, which is most of it.
   */
  routineId?: string;
  /**
   * Who put this here — see `EntrySource`.
   *
   * Absent on everything filed before the field existed, which counts as
   * `manual`.
   */
  source?: EntrySource;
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
  kind: 'reminder' | 'break' | 'ask' | 'part';
  /**
   * `morning` or `evening` for a reminder; the id of the part of the day, the
   * routine's block, or the other question otherwise.
   */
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
/**
 * How a question is answered.
 *
 * `energy` is a scale rather than a count, and it is deliberately its own
 * format rather than a `rating` that happens to be about energy. A rating
 * writes a number onto the record — "3" out of five of something unnamed —
 * where a scale writes a level, and the level is the thing worth reading back
 * a month later. See `energyAnswer` for what it puts on the record, and
 * `Ask.withEnergy` for the other, older way energy reaches a question: pinned
 * *beside* an answer rather than being one.
 */
export type AskResponseFormat = 'text' | 'yesno' | 'rating' | 'choice' | 'energy';

export type FlowStep = {
  id: string;
  question: string;
  /** 'always', 'if_yes', 'if_no', or matching custom choice option string */
  condition?: 'always' | 'if_yes' | 'if_no' | string;
  responseFormat?: AskResponseFormat;
  responseFormats?: AskResponseFormat[];
  options?: string[];
};

/**
 * The voices a template can be read in.
 *
 * Checked on both sides. The name travels to OpenAI as a string, and one that
 * has been retired is a 400 in the middle of an interview — so the server falls
 * back rather than going silent, and this list is what the picker may offer.
 */
export const VOICES = [
  'alloy', 'ash', 'ballad', 'coral', 'echo',
  'fable', 'nova', 'onyx', 'sage', 'shimmer',
] as const;

export type Voice = (typeof VOICES)[number];

export const DEFAULT_VOICE: Voice = 'alloy';

/**
 * A named interview, run when you have something to capture.
 *
 * Not an `Ask`. A question is scheduled — it has an hour, the days it runs, a
 * routine it belongs to and triggers that raise it — and none of that is true
 * of this: a template is run because you have an idea right now. They share
 * only the shape of "a list of questions", and folding one into the other
 * would have put every template in the questions list carrying a time it never
 * uses and a switch that does nothing.
 *
 * The questions are the spine. They are asked in the order they are written
 * and never reordered; what the model adds on top is one more question when an
 * answer was thin — see `INTERVIEW_SYSTEM`. Where the answers file is decided
 * at the end of the run, on the entry, not here: filing is about the thing
 * that was said, and the template does not know it yet.
 */
/**
 * A rule that writes into the journal without being asked.
 *
 * The third kind of question, and the one that is not a question: a simple
 * question asks you something, a detailed one asks you several, and this one
 * asks the phone. Sleep has always arrived this way — the watch records it,
 * Health Connect hands it over, and the journal has a night in it before
 * anybody is awake to be asked — and an automation is that arrangement offered
 * for everything else the phone already knows.
 *
 * Two halves, and they are deliberately the shape of a sentence: WHEN
 * something is so, THEN record this. Neither half is much use alone — a
 * condition with nothing behind it is a notification, and an action with no
 * condition is just an entry — so they are written together and stored
 * together.
 */
export type Automation = {
  id: string;
  /** What the rule is called on its row. Never shown on what it files. */
  label: string;
  /**
   * A rule that is off is never evaluated and never fires.
   *
   * The same switch a question carries, for the same reason: a rule you are
   * unsure about wants turning off for a week, and deleting it loses the
   * wording you spent ten minutes on.
   */
  enabled: boolean;
  when: AutomationWhen;
  then: AutomationThen;
  /**
   * The hour of the day's final pass — see `runAutomations`.
   *
   * A rule is evaluated twice: the moment the watch's figures land, so the
   * entry is there by the time you look, and once more at this hour, because
   * a day's numbers are not finished until the day is. Absent means the data
   * pass alone, which is right for a rule watching a crossing rather than a
   * total.
   */
  at?: string;
  /** The days it runs on. Absent is every day — the same rule `Ask.days` uses. */
  days?: number[];
  /** The heading what it files lands under. */
  categoryId?: string;
  /** The labels it carries, alongside the heading. */
  tagIds?: string[];
};

/**
 * The measures a rule can watch.
 *
 * Every one of them is a field of `DayMetrics` or of `Night`, so a rule can
 * only ever be written about something the phone actually records. Offering
 * more than that would be a builder that lets you write a rule which can never
 * be true.
 */
export const AUTOMATION_MEASURES = [
  'steps',
  'distance',
  'floors',
  'activeCalories',
  'exerciseMinutes',
  'restingHr',
  'hrv',
  'spo2',
  'hydration',
  'sleepHours',
  'deepHours',
] as const;

export type AutomationMeasure = (typeof AUTOMATION_MEASURES)[number];

/** What each measure is called, and the unit it is read in. */
export const MEASURE_LABEL: Record<AutomationMeasure, string> = {
  steps: 'Steps',
  distance: 'Distance (m)',
  floors: 'Floors',
  activeCalories: 'Active calories',
  exerciseMinutes: 'Exercise (min)',
  restingHr: 'Resting heart rate',
  hrv: 'HRV (ms)',
  spo2: 'Blood oxygen (%)',
  hydration: 'Water (ml)',
  sleepHours: 'Sleep (hours)',
  deepHours: 'Deep sleep (hours)',
};

/**
 * What has to be so for a rule to fire.
 *
 * `recorded` is the plain case and the one the whole feature was asked for:
 * the watch reported this at all. The two comparisons are for the rules worth
 * writing about a number rather than about its arrival — a long walk, a night
 * under six hours.
 */
export type AutomationWhen =
  | { kind: 'metric'; measure: AutomationMeasure; test: 'recorded' }
  | { kind: 'metric'; measure: AutomationMeasure; test: 'over' | 'under'; value: number }
  /** Arriving at or leaving a place — the fences the app already watches. */
  | { kind: 'place'; placeId: string; on: 'arrive' | 'leave' }
  /** Every block of a routine having been through — the day's shape, not a clock. */
  | { kind: 'routine'; routineId: string };

/**
 * What a rule does once it is true.
 *
 * Filing an entry is the automatic half — the journal gains a line nobody
 * typed. Raising a question is the half-automatic one: the phone noticed, and
 * what it noticed is worth a sentence only you can write. Both were wanted,
 * and which one a rule is turns on whether the interesting part is the number
 * or what you make of it.
 */
export type AutomationThen =
  | {
      kind: 'entry';
      /** Which of the journal's lists the line lands in. */
      type: EntryType;
      /**
       * What it says, with `{value}` standing in for the measure.
       *
       * "Walked {value} steps" rather than a number on its own: a timeline of
       * bare figures is a timeline you have to remember the rules to read. The
       * placeholder is filled at the moment it files, so the entry keeps the
       * figure it was written about even if the day's total moves later.
       */
      text: string;
    }
  | { kind: 'ask'; question: string };

/**
 * A short interview: questions read out in order, whose answers become one
 * entry.
 *
 * It has no kind and no voice of its own any more. Which record a run becomes
 * is read off its filing — see `kindOfFiling` — because a "record type" beside
 * a category and its tags was a second set of categories (RULES §10). And every
 * run is read in `DEFAULT_VOICE`: ten voice names on every template was a
 * choice nobody could make by reading them. Journals written before still
 * carry `type` and `voice` on their templates; nothing reads either.
 */
export type Template = {
  id: string;
  /** What it is called, and what the list of them is read by. */
  label: string;
  /** The questions, in the order they are asked. */
  questions: string[];
  /**
   * Where a run of it files, before a word is said.
   *
   * One flat list with the heading among the labels, the same shape a
   * check-in and a question use — see `lib/filing`. A template is written once
   * and run many times, and the filing is a fact about the template rather
   * than a decision to be made again at the end of every run: a Meeting
   * template files under Work every time, or it was never a Meeting template.
   *
   * Absent, and a run starts filed nowhere — which is what every template made
   * before this did, and still a perfectly good answer. It is where the run
   * starts, not where it is stuck: the filing card at the end of an interview
   * still shows these and they can still be taken off.
   */
  tagIds?: string[];
};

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
  /** Multiple formats allowed for a single question. */
  responseFormats?: AskResponseFormat[];
  /** Whether to attach a mood rating (1-5 scale) to this question. */
  withEmotion?: boolean;
  /** Whether to attach an energy rating (1-5 scale) to this question. */
  withEnergy?: boolean;
  /** Custom options / pills for single or multiple choice questions (e.g. Ate Out, Home Cooked, Healthy). */
  options?: string[];
  /**
   * A glyph for a choice, by the choice's own words.
   *
   * Answering is a thing done in a hurry, half-looking — the check-in arrives
   * while you are doing something else — and a row of three same-shaped pills
   * of grey text has to be read to be used. A face is recognised instead of
   * read, which is the same reason the two scales are faces and not numbers.
   *
   * Keyed by the label rather than held on it, because the label is a key
   * elsewhere: `followUpMap` is keyed by it and `FlowStep.condition` matches
   * it, so folding a glyph into the words would make changing an emoji rename
   * a choice and orphan the branch hanging off it.
   *
   * Absent, and any label missing from it, is a choice with no glyph — which
   * is every question written before this, and stays a legible pill of words.
   */
  optionEmoji?: Record<string, string>;
  /**
   * How many of `options` an answer may carry.
   *
   * Absent is `many`, which is what choices have always done and what every
   * question written before this expects. `one` is the other real question —
   * "which meal was this" has exactly one answer, and offering it as a
   * multi-select invites a record that says breakfast and dinner at once.
   *
   * Only meaningful with a `choice` format; ignored everywhere else.
   */
  choiceMode?: 'one' | 'many';
  /** Follow-up question if answered YES */
  followUpYes?: string;
  /** Follow-up question if answered NO */
  followUpNo?: string;
  /** Follow-up questions mapped per custom choice option */
  followUpMap?: Record<string, string>;
  /** 'simple' (default) or 'flow' for condition-based stacked multi-step questions */
  flowMode?: 'simple' | 'flow';
  /**
   * What a detailed question actually opens with.
   *
   * A detailed question is several questions — a first one, and the follow-ups
   * that only some of its answers call for — and the one box at the top of the
   * form was being asked to be two things at once: the name the journal lists
   * it under, and the sentence the reader is shown when it comes round. Those
   * pull in opposite directions. "Work reflection" is what you want to find in
   * a list of forty questions and a strange thing to be asked; "How was your
   * work today?" is the right thing to be asked and a poor row in a list.
   *
   * So `question` above is the name, and this is the sentence. Only on a
   * detailed question: a simple one is a single sentence, which is its own
   * best name, and giving it two boxes would be asking for the same words
   * twice.
   *
   * Absent means the name is the question, which is what every question
   * written before this is — nothing migrates, and `askText` is the one place
   * that reads the rule.
   */
  startQuestion?: string;
  /** Stacked condition-based sub-questions for question flow */
  flowSteps?: FlowStep[];
  /**
   * Whether nothing on the clock raises this question.
   *
   * A question can be raised by a routine's blocks, by a place fence or by a
   * trigger, and then the hour stored in `time` above was never chosen by
   * anybody — it is `FALLBACK_TIME`, kept only so the question still has an
   * hour to fall back to if whatever raises it is deleted.
   *
   * Without this the fallback was a second, silent schedule: a question set to
   * be asked ten minutes after a nine o'clock block also arrived at eight in
   * the evening, every day, at an hour nobody had picked. So the clock-driven
   * queue and the daily reminder both skip a question that says this.
   *
   * Absent means false — every question written before this had a time
   * somebody chose, and keeps it.
   */
  noClock?: boolean;
  /**
   * Minutes either side of a block of its routine — negative is before it.
   *
   * The block equivalent of a place fence's `after`, and there for the same
   * reason: the moment something starts is rarely the moment worth asking
   * about it. "How is the focus going?" on the stroke of nine is a question
   * about sitting down; twenty minutes in, it is a question about the work.
   *
   * Applies at every block the question sits on rather than at one of them —
   * a question put on a routine is put on the whole of it, and a lag that
   * held for the nine o'clock block but not the two o'clock one would be a
   * rule nobody could keep in their head.
   *
   * Negative is the block anticipated rather than followed: "ask me ten
   * minutes before lunch" is a real thing to want of something on the clock,
   * where a place fence has nothing to count back from.
   *
   * A block is often a stretch rather than an instant, and the two signs count
   * from its two edges: positive from the end, negative from the start. That
   * is what the words mean about a period — ten minutes after a working day
   * that runs to five is ten past five, not ten past nine — and
   * `blockLagMinutes` is the one place it is worked out.
   *
   * Absent and 0 are the same thing: ask when the block does. Nothing here
   * touches the question's own clock time, which is what raises it on a day
   * its routine has no block for.
   */
  blockAfter?: number;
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
   * list you read. Each is drawn by `PlaceGlyph`, and the Places list is
   * narrowed by them — see `kindMenu`.
  */
  kind?: PlaceKind;
  /** Ids from `state.tags`, so saved places can be filed with the journal. */
  tagIds?: string[];
  /**
   * How long you mean to spend here, in minutes. Absent is no timer.
   *
   * The one number about a place the phone cannot work out and the user can:
   * a radius is a fact about the building, and this is an intention about the
   * visit. Forty minutes at the gym is a decision, not a measurement, which is
   * why it is typed rather than inferred from how long past visits ran.
   *
   * It belongs to the place rather than to a trigger, because it is the same
   * intention however many questions happen to be watching the door. Arriving
   * starts it; the notification is scheduled for the moment it runs out and
   * cancelled if you leave before then — see `onArrival`.
   */
  stayMinutes?: number;
  /**
   * What you make of the place, from one star to five. Absent is unrated.
   *
   * A judgement rather than a fact, which is why it is a number the user sets
   * and nothing infers. It sits on the place and not on the visit, because it
   * answers "is this cafe any good" — a thing that holds across visits — where
   * a per-visit score would be asking how the last hour went, which is what
   * the journal itself is for.
   *
   * Unrated is the common case and stays cheap: a place is worth saving long
   * before it is worth an opinion, and nothing in the app requires one.
   */
  rating?: number;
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

export type LocationPoint = { latitude: number; longitude: number; at: number; accuracy?: number };
export type LocationTarget = PlaceKind | 'outside' | `place:${string}`;
export type LocationGoal = {
  id: string;
  target: LocationTarget;
  direction: 'at-least' | 'at-most';
  /** Daily minutes, independent of the existing per-visit stay timer. */
  minutes: number;
};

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
 * The stays worth offering as a tap, in minutes.
 *
 * Presets and not a wheel, because almost every intention anyone has about a
 * place is one of these: half an hour, an hour, an afternoon. The typed field
 * beside them is what the list cannot cover — the forty minutes that is
 * neither thirty nor forty-five — and it is the reason the list can stay
 * short rather than trying to be complete.
 */
export const STAY_PRESETS = [15, 30, 45, 60, 90, 120, 180, 240];

/** Stars a place can be given. Five, because that is the scale everyone already reads. */
export const MAX_PLACE_STARS = 5;

/**
 * A star rating made safe to store — or `undefined` for no opinion at all.
 *
 * Zero clears rather than storing a nought, because "unrated" and "rated
 * zero" are different statements and only the first is one anybody means. A
 * half star rounds to a whole one: the scale has five points and storing 3.5
 * would put a place somewhere the strip cannot draw or a tap ever reproduce.
 */
export function clampStars(stars: number | null | undefined): number | undefined {
  if (stars === null || stars === undefined) return undefined;
  if (!Number.isFinite(stars) || stars < 1) return undefined;
  return Math.min(MAX_PLACE_STARS, Math.max(1, Math.round(stars)));
}

/** Minutes. Under five a fence cannot resolve the difference; over a day is not a visit. */
export const MIN_STAY_MINUTES = 5;
export const MAX_STAY_MINUTES = 1440;

/**
 * A typed stay, made safe to store — or `undefined` for no timer at all.
 *
 * Empty is a real answer here and means "do not time this place", which is why
 * it clears rather than falling back to a default. Anything else is pulled
 * into range: a fence that reports a crossing minutes late cannot honour a
 * two-minute stay, and a notification a week out is not a timer.
 */
export function clampStay(minutes: number | null | undefined): number | undefined {
  if (minutes === null || minutes === undefined) return undefined;
  if (!Number.isFinite(minutes) || minutes <= 0) return undefined;
  return Math.round(Math.min(MAX_STAY_MINUTES, Math.max(MIN_STAY_MINUTES, minutes)));
}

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
  | { kind: 'place'; placeId: string; on: PlaceCrossing; after: number };

/**
 * What about a visit raises the question.
 *
 * `arrive` and `leave` are the two edges of the fence and are what the phone
 * can actually observe. `stay` is the third thing people mean and neither edge
 * says: *after the time I meant to spend here* — the forty minutes at the gym,
 * the hour at the office — which is the moment the visit has happened rather
 * than merely started.
 *
 * It reads the place's own `stayMinutes` rather than carrying a length of its
 * own, because the stay is one intention about the visit and not one per
 * question: three questions hanging off "after my hour at the gym" should not
 * be able to disagree about how long the hour is. A `stay` trigger on a place
 * with no timer set has nothing to wait for and does not fire — see `planOf`,
 * and the note the trigger form shows for it.
 */
export type PlaceCrossing = 'arrive' | 'leave' | 'stay';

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

/**
 * What a tag is for.
 *
 * Questions and routines label different things and the words rarely overlap:
 * a question is about Sleep or Money, a routine is a Workday or a Weekend.
 * Sharing one pool meant every heading written for a question had to be
 * scrolled past to find the one word that describes a part of your day, and
 * a routine's labels cluttered the filter strip on a page they never applied
 * to.
 *
 * Two vocabularies, one shape — everything else about a tag is identical, so
 * the categories, the colours and the manager are all reused rather than
 * duplicated.
 */
export type TagScope = 'question' | 'routine' | 'place';

export type Tag = {
  id: string;
  label: string;
  /** One of `TAG_ICONS`. Stored by name so the set can grow without migration. */
  icon: string;
  /**
   * One of `TAG_COLORS`. A category is filled with it, solid, and says its
   * name in white on top; a tag carries it only in its own word and icon, with
   * nothing behind them. See `solid` in the theme, `TagWord`, and RULES.md §10.
   */
  color: string;
  parentId?: string;
  /** Explicitly distinguishes a Category from a Tag. */
  kind?: TagKind;
  /**
   * Which vocabulary it belongs to.
   *
   * Absent means `question`, so every tag written before the two were told
   * apart stays exactly where it was rather than vanishing from the page it
   * was made on.
   */
  scope?: TagScope;
};

/** The tags belonging to one vocabulary. Absent scope reads as `question`. */
export function tagsIn(tags: Tag[], scope: TagScope): Tag[] {
  return tags.filter((tag) => (tag.scope ?? 'question') === scope);
}

/**
 * When each part of the day begins, as HH:MM.
 *
 * The five parts used to be fixed in the code — morning at four, midday at
 * eleven — which is a claim about the reader's day rather than a fact about
 * it. Someone who wakes at five and stops at nine was being told their morning
 * started an hour before they did, and the rail, the check-in queue and every
 * "missed" mark on the day were all built on that.
 *
 * Absent, or absent for one slot, means the hours below. Nothing is migrated:
 * a journal written before this reads exactly as it did.
 */
export type SlotTimes = Partial<Record<SlotName, string>>;

/** The five parts, named here so `State` need not reach into the check-in code. */
export type SlotName = 'morning' | 'midday' | 'afternoon' | 'evening' | 'night';

/**
 * One named part of the day: when it begins, and what it is called.
 *
 * The five were fixed in the code — morning, midday, afternoon, evening,
 * night — which is a claim about how everybody's day is shaped. Somebody who
 * works nights has no use for those five words in that order, and somebody who
 * wants a sixth had nowhere to put it.
 *
 * `id` never changes, because every answered check-in is filed against it —
 * see `slotSeenId`. Renaming a part keeps its history; deleting one is what
 * throws it away. The five defaults keep the ids they always had, so a journal
 * written before any of this reads back unchanged.
 */
export type DayPart = {
  id: string;
  label: string;
  /** HH:MM in the device's timezone. */
  time: string;
};

/** The most parts worth having. Past this the rail is a ruler with no numbers. */
export const MAX_DAY_PARTS = 8;

/** What the app assumed before anyone could say otherwise. */
export const DEFAULT_SLOT_TIMES: Record<SlotName, string> = {
  morning: '04:00',
  midday: '11:00',
  afternoon: '16:00',
  evening: '19:00',
  night: '22:00',
};

/**
 * How a hashtag reads on screen: a hash, then the word.
 *
 * Tags, and the routine that raises a question — which is written this way in
 * the line under it, "with each #meals", where the shape is what says at a
 * glance that this is the thing raising it rather than more prose.
 *
 * Never the categories above them, though. A category is a heading — the thing
 * a group of labels is filed under — and the two are told apart on every
 * screen by being drawn differently. "#Health" alongside "#gym" would flatten
 * a hierarchy the whole filing model rests on.
 *
 * Idempotent, so a label somebody typed with a hash of their own comes back
 * with one hash rather than two, and an empty label stays empty rather than
 * becoming a lone "#".
 *
 * ── Lower case, always ──────────────────────────────────────────────────
 * A tag is written the way a hashtag is written, and a row of them typed on
 * different days came out as "#Sleep #meal #Workout" — the same kind of thing
 * in three shapes, which reads as three kinds of thing. Lower case is the one
 * form that does not depend on how carefully somebody was typing, and it
 * settles the difference at the only place tags are drawn.
 *
 * Case is folded here rather than on the way in, because the label is the
 * user's word and this is only how it is shown. Renaming a tag still offers
 * back exactly what they typed, and a tag made as "Deep Work" is still stored
 * as "Deep Work" — see `TagsScreen`. Categories are untouched: they are drawn
 * by their own label, never through this.
 */
export function hashed(label: string): string {
  const text = label.trim().toLowerCase();
  if (!text) return '';
  return text.startsWith('#') ? text : `#${text}`;
}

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
  /** What the visitor said, rather than what the location sensor inferred. */
  purpose?: Domain | 'both';
  journalNote?: string;
  /** People captured here keep their own follow-up reminders. */
  personIds?: string[];
  tagIds?: string[];
  /** A manually confirmed snapshot; it does not promise live departure tracking. */
  recordedAt?: number;
  /**
   * Confirmed as a workout, by answering the gym's own question.
   *
   * A fence can say you were in the building for fifty minutes. It cannot say
   * whether that was training, a shower or waiting for somebody in the lobby —
   * so the app asks, and this is what was said. Absent means it was never
   * asked or never answered, which is not the same as no.
   */
  workout?: boolean;
  /** Whole minutes of it, counted from the moment it was confirmed. */
  workoutMinutes?: number;
  /** How it went, 1–5, from the question on the way out. Absent is unrated. */
  workoutFeel?: number;
  /** And in words, when there were any. */
  workoutNote?: string;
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
 * What the seats show when the microphone is held down.
 *
 * The dial had them decided in code: three fixed shortcuts, the two entries
 * *most people* reach for and a door to the rest — reasonable, and nobody's in
 * particular. It also carried a second ring of the day's unanswered questions,
 * with settings of its own for how many and which; the questions came off the
 * dial and those settings went with them.
 *
 * `basics` is the seats, in the order they are drawn: nearest the thumb is
 * filed most. `custom` is a seat like any other rather than a fixed last one —
 * someone who never uses the sheet should not be made to keep its seat.
 */
export type DialSettings = {
  /** Entry types, or `custom` for the sheet. Drawn in this order. */
  basics: string[];
  /**
   * The labels offered when a seat on the inner ring is held down.
   *
   * A short press on a seat files what you say as that kind and nothing else.
   * Holding one opens a second layer under it — the labels chosen here — so
   * "a work idea" is one gesture rather than a recording you go back and file
   * afterwards.
   *
   * Chosen rather than inferred, and chosen here rather than on the dial:
   * everybody has a handful of labels they file under constantly and thirty
   * they do not, and a layer that offered all of them would be the menu the
   * dial exists to avoid. Empty means holding a seat does nothing, which is
   * what every dial did before this.
   */
  holdTagIds: string[];
  /**
   * What the built-in seats are called, where the app's word was the wrong one.
   *
   * By key, and only where it differs — an absent entry means the seat still
   * reads as `DIAL_BASICS` names it. Stored as an override rather than as a
   * copy of the whole list so that a seat renamed once keeps whatever the app
   * later learns about it: its kind, its accent, whether the day is still
   * owed one.
   *
   * "Mood" is the app's word for a feeling and "Person" is its word for who
   * you saw, and neither is anybody's own. The dial is three words under a
   * thumb; they should be the three the reader would have chosen.
   */
  labels: Record<string, string>;
  /**
   * Seats the user made, offered alongside the built-in ones.
   *
   * The seven the app ships are kinds, not vocabulary: they are the buckets
   * the journal actually has. A made seat is a *route* into one of them under
   * a name and a filing of the user's choosing — "Gym" that files a task
   * under #Health — so the ring can speak the user's language without the
   * store growing a bucket per phrase.
   */
  customSeats: DialSeat[];
  /**
   * Where each seat files what is said, by key.
   *
   * Kept beside the seats rather than on them because it has to reach the
   * built-in ones too. Filing was something only a made seat could carry, on
   * the reasoning that the app's own seats are kinds and a kind has no opinion
   * about headings — but a heading is exactly what the user has an opinion
   * about: Mood filed under Health, every time, without saying so per
   * recording. The kind is the app's; where it lands is not.
   *
   * Absent means the seat files nothing of its own, which is what every seat
   * did before this.
   */
  seatFiling: Record<string, { categoryId?: string; tagIds?: string[] }>;
  /**
   * The order the seats are arranged in, by key.
   *
   * One order, used twice: it is the order they are laid out to be chosen
   * from, and — read through whichever of them are on the ring — the order the
   * ring holds them in, which decides what the thumb reaches first.
   *
   * Being the same thing is the point. It was two: the list was drawn in the
   * app's order and the ring in the order you happened to tap them, so the one
   * fact that matters about the ring was a number you could read in the corner
   * of a chip and not move. Arranging the chips *is* arranging the ring now.
   *
   * Empty means the app's order, which is what every dial started as. Keys not
   * named here fall in after the ones that are, in their natural order, so a
   * seat made after the arranging does not have to be arranged before it can
   * appear.
   */
  seatOrder: string[];
  /**
   * Which template a seat asks, by key.
   *
   * A seat is a shortcut to a recording: tap Idea, the microphone opens, you
   * say the thing. A template is the other way of getting the same entry — the
   * questions are read out one at a time and the answers are written up as one
   * record. Both end in an idea; only one of them asks you anything.
   *
   * Held here so the dial can offer either without the seats splitting into
   * two kinds of seat. The value is a template id, or `DIAL_MIC` for a seat
   * pinned to the microphone. Absent is the interesting case: a seat with
   * nothing said about it asks the template that shares its name, which is why
   * writing a template called "Idea" is all it takes for the Idea seat to
   * start asking it — see `seatTemplate`.
   */
  seatTemplates?: Record<string, string>;
};

/**
 * The value that means "this seat opens the microphone, whatever is written".
 *
 * A stored sentinel rather than an absent entry, because absent already means
 * something here: it is the seat that has not been spoken about, which follows
 * its own name. Turning the asking *off* is a decision, and a decision the
 * user made has to survive them writing a template with the same name later.
 */
export const DIAL_MIC = 'mic';

/**
 * The template one seat asks, or undefined for a seat that just records.
 *
 * The name match is deliberate and is not a guess about intent: a template is
 * a thing the user wrote and named, and a seat is a word the user chose. Two
 * of them reading the same word are the same idea said twice — the alternative
 * is writing "Idea", walking to the dial settings, and pointing the Idea seat
 * at it, which is a step that exists only because the app declined to notice.
 *
 * Anything explicit outranks it, in both directions: a seat may be pointed at
 * a template with a different name, and may be pinned to the microphone with
 * `DIAL_MIC` while a template of its name sits right there.
 *
 * An empty template is not offered to the name match. A run of one has nothing
 * to ask and ends the moment it opens, and a seat that flashes a screen and
 * files nothing reads as the dial being broken; bound by hand it still opens,
 * because that is a template mid-writing rather than a coincidence of names.
 *
 * `custom` is left out for the same reason it records nothing: it is the door
 * to the capture sheet, and a door does not have a kind to interview about.
 */
export function seatTemplate(
  dial: DialSettings,
  templates: Template[],
  seat: DialSeat,
): Template | undefined {
  // A seat that *is* a template needs no match and takes no binding: it was
  // put on the ring by its own name, and the only honest answer to "what does
  // this ask" is the template it was named for. Deleted, it resolves to
  // nothing and the seat stops being offered at all — see `dialSeats`.
  const own = seatTemplateId(seat.key);
  if (own) return templates.find((t) => t.id === own);

  if (!seat.type) return undefined;
  const bound = dial.seatTemplates?.[seat.key];
  if (bound === DIAL_MIC) return undefined;
  // A binding whose template has been deleted falls to the microphone rather
  // than back to the name match: the seat was spoken for, and the answer to
  // "that one" going missing is not "this other one".
  if (bound) return templates.find((t) => t.id === bound);
  const named = templates.find(
    (t) => t.label.trim().toLowerCase() === seat.label.trim().toLowerCase(),
  );
  return named && named.questions.length > 0 ? named : undefined;
}

/**
 * One seat the inner ring can offer.
 *
 * Built-in seats are `DIAL_BASICS`; made ones live in `DialSettings.customSeats`
 * under a `seat:` key. Both resolve through `dialSeats` so that nothing
 * downstream has to know which kind it is holding.
 */
export type DialSeat = {
  /** A built-in's own key, or `seat:<uuid>` for one the user made. */
  key: string;
  label: string;
  /**
   * What a tap files. Undefined opens the capture sheet instead, which is what
   * the built-in `custom` seat has always done.
   */
  type?: EntryType;
  /**
   * Labels filed with whatever is said, from `state.tags`.
   *
   * This is what makes a seat worth naming: the kind and the filing are both
   * settled before a word is said, which is the same bargain the layer under a
   * held seat offers, moved onto the seat itself.
   */
  tagIds?: string[];
  /** The heading it files under — a top-level tag; see `categoriesOf`. */
  categoryId?: string;
};

/**
 * Idea and Mood, because they are the two things people file mid-day without
 * being asked; Custom for everything that can afford the sheet.
 */
export const DEFAULT_DIAL: DialSettings = {
  basics: ['idea', 'emotion', 'custom'],
  // Nothing, so holding a seat does nothing until somebody says what it should
  // offer. A layer that guessed would put labels under the thumb that were
  // never asked for.
  holdTagIds: [],
  // The app's own words, until somebody says otherwise.
  labels: {},
  customSeats: [],
  // And nothing filed by the seat itself, until somebody says where.
  seatFiling: {},
  // The app's order, until it is rearranged.
  seatOrder: [],
  // Nothing said about which seat asks what, which leaves every seat following
  // its own name — see `seatTemplate`.
  seatTemplates: {},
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
 * Every seat the ring may be filled from: the built-in ones under whatever
 * they are called here, then the ones the user made.
 *
 * One list, resolved in one place, because two callers read it for different
 * reasons and neither should have to know a rename from a made seat: the
 * settings screen offers it, and the dial draws from it. A built-in that has
 * been renamed is still a built-in — it keeps its kind, so what the day is
 * owed and which accent it wears go on working.
 *
 * Built-ins first so the order the app ships in survives; a made seat is an
 * addition to the vocabulary, not a reshuffle of it.
 *
 * Templates come last and are seats in their own right, under a `template:`
 * key. A template already knows what it is called, which kind it files as and
 * where it files — see `Template.tagIds` — which is the whole of what a seat
 * is, so asking the user to make a seat and then point it at the template was
 * asking them to say the same thing twice. One that asks nothing is left out:
 * a run of it ends the moment it opens, and a seat that flashes a screen and
 * files nothing reads as the dial being broken.
 */
export function dialSeats(
  dial: DialSettings,
  templates: Template[] = [],
  /**
   * Which kind a template's seat files as. A template has no kind of its own
   * — it is read off its filing, which needs the journal's tags (`kindOfFiling`),
   * and this module cannot import the one that reads them. A caller that only
   * wants names and keys can leave it; the seat is then an idea.
   */
  kindOf: (template: Template) => EntryType = () => 'idea',
): DialSeat[] {
  const filed = (seat: DialSeat): DialSeat => {
    const filing = dial.seatFiling?.[seat.key];
    return {
      ...seat,
      categoryId: filing?.categoryId ?? seat.categoryId,
      // `seat.tagIds` is where a made seat's labels were kept before filing
      // was a thing any seat could carry; read as the fallback so one saved
      // then still arrives with its labels on.
      tagIds: filing?.tagIds ?? seat.tagIds,
    };
  };

  const renamed = DIAL_BASICS.map((basic) => ({
    ...basic,
    label: dial.labels?.[basic.key]?.trim() || basic.label,
  }));
  // A template's own filing is what the seat files under, unless the dial has
  // been told otherwise for that seat — the same override every other seat has.
  const asked: DialSeat[] = templates
    .filter((template) => template.questions.length > 0)
    .map((template) => ({
      key: templateSeatKey(template.id),
      label: template.label,
      type: kindOf(template),
      tagIds: template.tagIds,
    }));

  const all = [...renamed, ...(dial.customSeats ?? []), ...asked].map(filed);

  const order = dial.seatOrder ?? [];
  if (order.length === 0) return all;

  // Arranged first, then everything the arrangement never mentioned, in the
  // order it would have had anyway. A seat made after the last rearranging
  // lands at the end rather than at the front, which is where a new thing
  // belongs and, more to the point, is not where the eye is.
  const rank = new Map(order.map((key, i) => [key, i]));
  return all
    .map((seat, i) => ({ seat, at: rank.get(seat.key) ?? order.length + i }))
    .sort((a, b) => a.at - b.at)
    .map((entry) => entry.seat);
}

/**
 * A template's seat key, and the template id inside one.
 *
 * A pair rather than a bare string, because the ring stores keys and nothing
 * else: a seat that has fallen off the end of `basics` has to be recognisable
 * as this template's from the key alone, and a template deleted out from under
 * the ring has to stop resolving rather than resolve to something else.
 */
export const TEMPLATE_SEAT = 'template:';

export function templateSeatKey(templateId: string): string {
  return `${TEMPLATE_SEAT}${templateId}`;
}

/** The template a seat key names, or undefined for a key that names no template. */
export function seatTemplateId(key: string): string | undefined {
  return key.startsWith(TEMPLATE_SEAT) ? key.slice(TEMPLATE_SEAT.length) : undefined;
}

/**
 * The seats on the ring, nearest the thumb first.
 *
 * `basics` says which seats are on it; the arrangement says in what order. So
 * the ring cannot disagree with the list you arranged it from — there is one
 * order and both read it.
 */
export function ringSeats(
  dial: DialSettings,
  templates: Template[] = [],
  kindOf?: (template: Template) => EntryType,
): DialSeat[] {
  const chosen = new Set(dial.basics);
  return dialSeats(dial, templates, kindOf).filter((seat) => chosen.has(seat.key));
}

/** One seat by key, or undefined once it has been deleted from under a ring. */
export function dialSeat(
  dial: DialSettings,
  key: string,
  templates: Template[] = [],
): DialSeat | undefined {
  return dialSeats(dial, templates).find((seat) => seat.key === key);
}

/**
 * How many seats the inner ring has.
 *
 * Three, and the limit is the arc rather than a preference: the seats are laid
 * between 184° and 92° at a fixed radius, and a fourth would either overlap its
 * neighbours or push the ring out past the thumb that is still holding the
 * button down.
 */
export const MAX_DIAL_BASICS = 3;

/**
 * The most labels the hold layer can offer.
 *
 * The layer opens on a short arc under one seat, and four is what that arc
 * holds before two of them meet. It is also about the number anyone reaches
 * for without reading — past that it is a menu, which is the thing the dial
 * exists instead of.
 */
export const MAX_DIAL_HOLD_TAGS = 4;

/**
 * A day, read back as a few lines once it is over.
 *
 * Written by the model and stored like anything else the journal holds, which
 * is what makes it worth having: a summary bought once is a summary the day
 * keeps, rather than a paragraph re-billed every time somebody scrolls past it.
 *
 * It is not a record of the day in the sense the entries are — those were
 * filed by the person and this was written about them — which is why it is
 * kept in its own map keyed by date rather than folded in among them. The day
 * is the record; this is a reading of it, and a reading can be thrown away and
 * taken again without anything being lost. See `lib/daySummary`.
 */
export type DaySummary = {
  date: string;
  /** What the day was, in a few words. Never empty — see `normaliseDaySummary`. */
  headline: string;
  /** What it held, one point per line. */
  summary: string;
  /** Epoch it was written, so a stale one can say when it was true. */
  at: number;
  /**
   * What the day held when this was written — see `signatureOf`.
   *
   * The whole of what lets a summary know it has been outlived. An entry filed
   * at midnight, or a note corrected the next morning, leaves these lines
   * describing a day that no longer exists, and a journal that quietly showed
   * the old reading would be lying in the one place it is least checkable.
   */
  signature: string;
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
  /** A device-wide pause chosen with Disable All Notifications. */
  notificationsEnabled?: boolean;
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
  /** When each part of the day begins — see `SlotTimes`. */
  slotTimes?: SlotTimes;
  /**
   * The parts of the day, once they have been edited at all.
   *
   * Absent means the five the app shipped with, timed by `slotTimes`. The
   * first edit of any kind writes the whole list out, so from then on this is
   * the only thing read — see `dayParts`.
   */
  dayParts?: DayPart[];
  /** Questions the user set up, in the order they run through the day. */
  asks: Ask[];
  /** Named interviews, run on demand rather than scheduled — see `Template`. */
  templates: Template[];
  /**
   * Rules that write into the journal without being asked — see `Automation`.
   *
   * Absent on every journal written before they existed, which is why the
   * readers default it: a rule nobody has written is an empty list, not a
   * missing field to guard at each use.
   */
  automations?: Automation[];
  /**
   * Whether the phone watches for places you have not saved — see
   * `watchForNewPlaces`.
   *
   * Absent means off, and off is the only honest default: it is the one thing
   * in the app that costs battery while nothing is running, and Android shows
   * a standing "using location" notice the whole time it does. A feature with
   * those two costs is one somebody has to choose, not one they discover by
   * finding their battery flat.
   */
  discoverPlaces?: boolean;
  /** Continuous recording is a separate device opt-in from discovery prompts. */
  trackLocation?: boolean;
  /** Recent raw GPS fixes stay on this device, namespaced to the signed-in journal. */
  locationHistory?: LocationPoint[];
  locationGoals?: LocationGoal[];
  /**
   * Which automations have already fired, by day — `{ '2026-09-12': ['id'] }`.
   *
   * The whole of what makes a rule run once rather than every time the app
   * comes to the foreground. Kept beside the rules rather than on them: a rule
   * carries what it does, and this is the record of it having been done, which
   * is a fact about a day.
   */
  automationRuns?: Record<string, string[]>;
  /** What the seats hold when the microphone is held — see `DialSettings`. */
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
  /**
   * date -> the day read back as a few lines, once it was over.
   *
   * Absent on every journal written before this, and absent for every day
   * nobody has looked at since it ended — which is why the readers default it
   * rather than guarding each use. See `DaySummary`.
   */
  daySummaries?: Record<string, DaySummary>;
};
