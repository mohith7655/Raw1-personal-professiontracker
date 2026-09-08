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
  /**
   * What was said, under the heading `title` gives it.
   *
   * Only a spoken meeting kept as its summary has one — see `lib/summary`. A
   * meeting typed in, or one kept as the transcript, is a title and nothing
   * else, which is how every meeting filed before this read.
   */
  note?: string;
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
export type AskResponseFormat = 'text' | 'yesno' | 'rating' | 'choice';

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
export type Template = {
  id: string;
  /** What it is called, and what the list of them is read by. */
  label: string;
  /** Which record a finished run becomes — the same set Universal Capture files. */
  type: EntryType;
  /** The questions, in the order they are asked. */
  questions: string[];
  /** The voice that reads them aloud. */
  voice: Voice;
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
  /** One of `TAG_COLORS`. Applied to the tag's own text, never to a surface. */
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
 * How a tag reads on screen: a hash, then the label.
 *
 * Only tags, never the categories above them. A category is a heading — the
 * thing a group of labels is filed under — and the two are told apart on every
 * screen by being drawn differently. "#Health" alongside "#gym" would flatten
 * a hierarchy the whole filing model rests on.
 *
 * Idempotent, so a label somebody typed with a hash of their own comes back
 * with one hash rather than two, and an empty label stays empty rather than
 * becoming a lone "#".
 */
export function hashed(label: string): string {
  const text = label.trim();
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
};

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
 * being asked; Custom for everything that can afford the sheet. Four seats
 * outside, which is what the arc holds before two cards meet edge to edge.
 */
export const DEFAULT_DIAL: DialSettings = {
  basics: ['idea', 'emotion', 'custom'],
  seats: 4,
  fill: 'all',
  questionIds: [],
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
 */
export function dialSeats(dial: DialSettings): DialSeat[] {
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
  const all = [...renamed, ...(dial.customSeats ?? [])].map(filed);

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
 * The seats on the ring, nearest the thumb first.
 *
 * `basics` says which seats are on it; the arrangement says in what order. So
 * the ring cannot disagree with the list you arranged it from — there is one
 * order and both read it.
 */
export function ringSeats(dial: DialSettings): DialSeat[] {
  const chosen = new Set(dial.basics);
  return dialSeats(dial).filter((seat) => chosen.has(seat.key));
}

/** One seat by key, or undefined once it has been deleted from under a ring. */
export function dialSeat(dial: DialSettings, key: string): DialSeat | undefined {
  return dialSeats(dial).find((seat) => seat.key === key);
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
