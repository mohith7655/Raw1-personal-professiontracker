import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useSyncExternalStore } from 'react';
import { raisingPatch, silenceStrayClocks, type Raising } from './lib/askClock';
import { askTimes, fenceStrayPlaces } from './lib/asks';
import type { AutomationDue } from './lib/automations';
import { seedJournal } from './lib/seed';
import { isNilAnswer, type TimelineKind } from './lib/timeline';
import { clockNow, dayKey, daysAgo, epochAt, fromMinutes, inDaysAt, isClockTime, isDayKey, minutesOfDay } from './lib/date';
import { nextDueAhead } from './lib/deadline';
import type { SpokenEntry } from './lib/extract';
import { personName } from './lib/people';
import { isOpenVisit } from './lib/visits';
import { keepLocations } from './lib/locationTime';
import { recordedLocations } from './places/locationHistory';
import { PLACE_KINDS, type LocationGoal, type LocationPoint } from './types';
import { isUuid, uuid } from './lib/uuid';
import { sleepFiling } from './lib/sleep';
import { MOOD_WORDS, tagsIn, type Automation, type Dated, type EntrySource, type TagScope } from './types';
import { dayParts } from './lib/slots';
import { DEFAULT_BREAKS, DEFAULT_DIAL, DEFAULT_GOALS, DEFAULT_REMINDERS, DEFAULT_SLEEP_SYNC, DIAL_BASICS, dialSeats, GLASS_ML, isCategory, type Ask, type AskAnchor, type BlockKind, type BreakSchedule, type Routine, type DialSeat, MAX_DAY_PARTS, MAX_DIAL_BASICS, MAX_DIAL_HOLD_TAGS, type DayPart, type Place, type PlaceKind, type Trigger, type TriggerWhen, type BreakSlot, type ChecklistItem, type EntryType, type Idea, type Meal, type MealKind, type Task, type DayMetrics, type Goals, type Meeting, type Night, type Person, type Reminders, type SleepSync, type State, type Tag, type TagKind, type Visit, type DayFeel, type DaySummary, type Trip, type Template } from './types';

/**
 * Journals are namespaced per account, so switching users swaps the data.
 *
 * The prefix predates the app's rename and deliberately keeps the old word:
 * it is the address every existing journal is already stored under, and
 * renaming it would leave those entries on disk with nothing reading them.
 */
const keyFor = (scope: string) => `dual-horizon:v1:${scope}`;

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
  notificationsEnabled: true,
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

let state: State = EMPTY;
let scope: string | null = null;
let hydrationEpoch = 0;
let writes: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function commit(next: State) {
  state = next;
  emit();
  if (!scope) return;
  persist(scope, next);
}

/** Keep snapshots in commit order, including across a quick sign-out and back in. */
function persist(forScope: string, snapshot: State) {
  const key = keyFor(forScope);
  // Raw fixes have their own daily files; duplicating a month in this single
  // journal row exceeds Android's SQLite cursor limit and rewrites it per fix.
  const { locationHistory: _locationHistory, ...journal } = snapshot;
  const value = JSON.stringify(journal);
  writes = writes.then(() => AsyncStorage.setItem(key, value)).catch(() => {
    /* the next write must still run if storage rejected this one */
  });
}

/**
 * Row ids are UUIDs because Postgres will not accept anything else in a `uuid`
 * primary key. They were eight base-36 characters until the cloud mirror
 * existed; `migrateIds` below carries those forward.
 */
const id = () => uuid();

// ── hydration ───────────────────────────────────────────────────────────

/**
 * Loads the journal for one account. Calling it with a new scope swaps the
 * data in place, which is what signing in or out amounts to.
 *
 * A journal that has never been written starts empty and stays empty. The app
 * used to seed a cold install with two weeks of invented meetings, meals and
 * contacts so the charts had something to draw; that made every screen a mix
 * of the user's records and the app's fiction, with nothing marking which was
 * which. An empty state that says "nothing yet" is honest, and the only thing
 * this journal should ever show is what was actually put into it.
 */
export async function hydrate(nextScope: string) {
  if (scope === nextScope) return;
  scope = nextScope;
  const epoch = ++hydrationEpoch;

  try {
    // A save immediately followed by an account swap must finish before this
    // read, or a stale disk snapshot can replace the entry still in memory.
    await writes;
    const [raw, history] = await Promise.all([
      AsyncStorage.getItem(keyFor(nextScope)), recordedLocations(nextScope),
    ]);
    if (scope !== nextScope || epoch !== hydrationEpoch) return;
    const loaded: State = { ...EMPTY, ...(raw ? JSON.parse(raw) : {}) };
    if (history.length) loaded.locationHistory = keepLocations([...(loaded.locationHistory ?? []), ...history]);
    const filing = sleepFiling(loaded.tags);
    const rewriteSleepFiling = filing.length > 0 && loaded.nights.some((night) =>
      night.feel?.tagIds?.length !== filing.length ||
      filing.some((tagId, index) => night.feel?.tagIds?.[index] !== tagId),
    );
    state = migrateIds(loaded);
    // Older journals may have filed nights under Work or left them unfiled.
    // Save the canonical labels now, so the correction survives a restart too.
    if (raw && rewriteSleepFiling) {
      persist(nextScope, state);
    }
  } catch {
    if (scope !== nextScope || epoch !== hydrationEpoch) return;
    state = EMPTY;
  }
  emit();
}

/**
 * Re-mints any id that predates UUIDs, so an existing journal can be mirrored.
 *
 * Ids are internal: nothing outside this module holds one across a restart,
 * and the follow-up notifications that embed a person's id are cancelled and
 * re-armed by `resyncAll` on every launch. Break-slot ids are left alone —
 * they live inside a jsonb column, never a key column, and 'lunch' reads
 * better in a notification payload than a UUID does.
 *
 * Returns the same object when there is nothing to do, which is every launch
 * after the first.
 */
function migrateIds(loaded: State): State {
  // Before the ids, because both read `asks` against `triggers` and `breaks`
  // and every half has to be looking at the same journal.
  //
  // The fences first: a question repaired by one is genuinely raised by a
  // place afterwards, so the pass below reaches its verdict on the journal as
  // it now stands rather than on the damage.
  loaded = { ...loaded, triggers: fenceStrayPlaces(loaded) };
  loaded = { ...loaded, asks: silenceStrayClocks(loaded) };

  // A sleep record always belongs to Health / Sleep, including journals
  // written before sleep filing was fixed. Keep its mood and energy; only the
  // category and tag are canonicalized.
  const filing = sleepFiling(loaded.tags);
  if (filing.length > 0) {
    let changed = false;
    const nights = loaded.nights.map((night) => {
      const current = night.feel?.tagIds ?? [];
      if (current.length === filing.length && filing.every((id, index) => current[index] === id)) {
        return night;
      }
      changed = true;
      return { ...night, feel: { ...(night.feel ?? {}), tagIds: filing } };
    });
    if (changed) loaded = { ...loaded, nights };
  }

  const stale = (rows: { id: string }[]) => rows.some((r) => !isUuid(r.id));
  const fix = <T extends { id: string }>(rows: T[]): T[] =>
    rows.map((r) => (isUuid(r.id) ? r : { ...r, id: uuid() }));

  const lists = [loaded.meals, loaded.people, loaded.ideas, loaded.tasks, loaded.meetings, loaded.projects, loaded.asks, loaded.places, loaded.triggers];
  if (!lists.some(stale)) return loaded;

  return {
    ...loaded,
    meals: fix(loaded.meals),
    people: fix(loaded.people),
    ideas: fix(loaded.ideas),
    tasks: fix(loaded.tasks),
    meetings: fix(loaded.meetings),
    projects: fix(loaded.projects),
    asks: fix(loaded.asks),
    places: fix(loaded.places),
    triggers: fix(loaded.triggers),
  };
}

/**
 * Replaces the journal with what the cloud held.
 *
 * Only ever called into an empty journal — see the note in cloud.ts on why a
 * pull never merges. The commit queues the local write in the same order as
 * every other save, and the next hydration waits for that queue before reading.
 */
export function applyPulled(pulled: Partial<State>) {
  commit(migrateIds({
    ...EMPTY,
    ...pulled,
    answered: state.answered,
    skipped: state.skipped,
    discoverPlaces: state.discoverPlaces,
    trackLocation: state.trackLocation,
    locationHistory: state.locationHistory,
    notificationsEnabled: state.notificationsEnabled,
  }));
}

/** Whether this journal has anything in it — the test a pull is gated on. */
export function isEmptyJournal(s: State = state): boolean {
  // A pull replaces every part of the journal. Tags, templates, schedules and
  // preferences count as work even when no entry has been filed yet.
  const {
    answered: _answered, skipped: _skipped,
    discoverPlaces: _discoverPlaces, notificationsEnabled: _notificationsEnabled,
    trackLocation: _trackLocation, locationHistory: _locationHistory,
    ...saved
  } = s;
  const {
    answered: _emptyAnswered, skipped: _emptySkipped,
    discoverPlaces: _emptyDiscoverPlaces, notificationsEnabled: _emptyNotificationsEnabled,
    trackLocation: _emptyTrackLocation, locationHistory: _emptyLocationHistory,
    ...blank
  } = EMPTY;
  return JSON.stringify(saved) === JSON.stringify(blank);
}

/** Drops the in-memory journal without touching what is on disk. */
export function unloadStore() {
  hydrationEpoch += 1;
  scope = null;
  state = EMPTY;
  emit();
}

// ── subscription ────────────────────────────────────────────────────────

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Every write, for listeners outside React — the cloud mirror is the only one. */
export const subscribeStore = subscribe;

const getSnapshot = () => state;

/** The journal outside React — for effects that only need to read it once. */
export const getState = getSnapshot;
export const getJournalScope = () => scope;

export function useStore(): State {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Derives a value from state without re-rendering on unrelated writes. */
export function useSelect<T>(selector: (s: State) => T): T {
  const snap = useCallback(() => selector(state), [selector]);
  return useSyncExternalStore(subscribe, snap, snap);
}

// ── mutations ───────────────────────────────────────────────────────────

/**
 * Which day a record belongs to, and what moment inside it.
 *
 * Every entry used to be stamped with the clock at the instant it was typed,
 * which was right while the check-in could only ever ask about now. It can now
 * be swiped back a day to fill in what a day away from the app missed, and an
 * answer about yesterday filed under today is worse than no answer — it is a
 * wrong one, and it lands in the charts.
 *
 * A back-filled record takes midday of the day it is about, because the honest
 * answer to "when" is "some time that day" and midday is the one hour that
 * cannot be mistaken for a bedtime or a wake-up.
 *
 * Unless somebody said when. `on` may carry the minute as well — `2026-09-29T08:45`
 * — which is what an answer to a missed question arrives with once the check-in
 * has asked "when was this?": breakfast answered at three files at breakfast.
 */
const dayOf = (on?: string) => (on ? on.slice(0, 10) : dayKey());
const clockOf = (on?: string) => (on ? (on.length > 10 ? on.slice(11, 16) : '12:00') : clockNow());
const momentOf = (on?: string) => (on ? epochAt(dayOf(on), clockOf(on)) : Date.now());

/**
 * The parts of the day with one of them changed, written out in full.
 *
 * The first edit of any kind materialises the list: until then `state.dayParts`
 * is absent and the five defaults are inferred. Writing the whole thing means
 * there is exactly one place to read afterwards.
 */
function partsWith(state: State, id: string, patch: Partial<DayPart>): DayPart[] {
  return dayParts(state).map((part) => (part.id === id ? { ...part, ...patch } : part));
}

/**
 * The deadline fields, written only where they were actually given.
 *
 * Absent rather than `undefined`, so a record captured without a deadline does
 * not carry three empty keys into storage and out again for the rest of its
 * life. Nothing reads them as different — `due === undefined` either way — but
 * one shape is what a record written before any of this existed looks like.
 */
/**
 * The deadline fields, dropped where nothing was chosen.
 *
 * Absent rather than present-and-empty, so a record written with none of this
 * is byte-for-byte what one written before any of it existed looks like — the
 * journal is stored as JSON and a `due: undefined` on every row would be a
 * schema announcing itself in a file people can read.
 *
 * `timed` survives being `false`, and is the one exception: false is an answer
 * here — "a day, deliberately no hour" — where every other field's false is
 * just its absence. See `hasHour`.
 */
const dated = (extra?: Dated): Dated => ({
  ...(extra?.due !== undefined ? { due: extra.due } : {}),
  ...(extra?.timed !== undefined ? { timed: extra.timed } : {}),
  ...(extra?.priority ? { priority: extra.priority } : {}),
  ...(extra?.early ? { early: extra.early } : {}),
  ...(extra?.repeat ? { repeat: extra.repeat } : {}),
  ...(extra?.remindId ? { remindId: extra.remindId } : {}),
  ...(extra?.earlyId ? { earlyId: extra.earlyId } : {}),
});

type ObjectTimelineKind = Exclude<TimelineKind, 'Sleep' | 'Emotion'>;
type ObjectPatch = Partial<Pick<Meal, 'aside' | 'tagIds' | 'checklist' | 'placeId'>>;

/** Writes shared object fields to whichever collection owns the entry. */
function patchJournalObject(kind: ObjectTimelineKind, rowId: string, patch: ObjectPatch) {
  const update = <T extends { id: string }>(item: T): T => {
    if (item.id !== rowId) return item;
    const next: Record<string, unknown> = { ...item, ...patch };
    for (const key of ['aside', 'tagIds', 'checklist', 'placeId'] as const) {
      if (Object.prototype.hasOwnProperty.call(patch, key) && patch[key] === undefined) {
        delete next[key];
      }
    }
    return next as T;
  };
  switch (kind) {
    case 'Meal':
      commit({ ...state, meals: state.meals.map(update) });
      break;
    case 'Person':
      commit({ ...state, people: state.people.map(update) });
      break;
    case 'Idea':
      commit({ ...state, ideas: state.ideas.map(update) });
      break;
    case 'Task':
      commit({ ...state, tasks: state.tasks.map(update) });
      break;
    case 'Meeting':
      commit({ ...state, meetings: state.meetings.map(update) });
      break;
  }
}

export const actions = {
  logSleep(total: number, deep: number, on?: string) {
    const date = dayOf(on);
    const bedMin = 23 * 60 + 15;
    const night: Night = {
      date,
      total,
      deep: Math.min(deep, total),
      bed: fromMinutes(bedMin),
      wake: fromMinutes(bedMin + total * 60),
      source: 'manual',
    };
    // Whatever was said about how the night felt, and whatever was written
    // about it, are not measurements and are not being re-entered here — so
    // both survive the hours being corrected.
    const had = state.nights.find((n) => n.date === date);
    const filing = sleepFiling(state.tags);
    const feel = had?.feel
      ? { ...had.feel, ...(filing.length ? { tagIds: filing } : {}) }
      : filing.length
        ? { tagIds: filing }
        : undefined;
    const nights = state.nights
      .filter((n) => n.date !== date)
      .concat({
        ...night,
        ...(feel ? { feel } : {}),
        ...(had?.aside ? { aside: had.aside } : {}),
      });
    nights.sort((a, b) => a.date.localeCompare(b.date));
    commit({ ...state, nights: nights.slice(-60) });
  },

  /**
   * Files nights read from Health Connect.
   *
   * A day you already have a night for is left alone unless that night also
   * came from Health Connect — an imported night may be corrected by a later
   * read, but something typed by hand outranks anything a watch reports. Nights
   * predating sleep sync carry no source at all, and count as typed.
   */
  importNights(incoming: Night[]) {
    const mine = new Set(
      state.nights.filter((n) => n.source !== 'health').map((n) => n.date),
    );
    const fresh = incoming.filter((n) => !mine.has(n.date));
    if (fresh.length === 0) return;

    const replaced = new Set(fresh.map((n) => n.date));
    const filing = sleepFiling(state.tags);
    // The watch corrects its own numbers; it has nothing to say about how the
    // night felt or what was written about it, so both ride across the
    // correction rather than being wiped by the next read.
    const feels = new Map(state.nights.filter((n) => n.feel).map((n) => [n.date, n.feel!]));
    const asides = new Map(state.nights.filter((n) => n.aside).map((n) => [n.date, n.aside!]));
    const kept = fresh.map((n) => {
      const priorFeel = feels.get(n.date);
      const feel = priorFeel
        ? { ...priorFeel, ...(filing.length ? { tagIds: filing } : {}) }
        : filing.length
          ? { tagIds: filing }
          : undefined;
      return {
        ...n,
        ...(feel ? { feel } : {}),
        ...(asides.has(n.date) ? { aside: asides.get(n.date) } : {}),
      };
    });
    const nights = state.nights.filter((n) => !replaced.has(n.date)).concat(kept);
    nights.sort((a, b) => a.date.localeCompare(b.date));
    commit({ ...state, nights: nights.slice(-60) });
  },

  /**
   * Files what the watch measured, adding each available reading to its day.
   *
   * Health Connect does not guarantee that every provider has finished writing
   * every record type when a refresh begins. Replacing the complete day with a
   * partial response made an HRV, oxygen, or heart-rate reading disappear as
   * soon as a later refresh returned only steps. An absent key means "not
   * available in this response", not a new zero measurement, so keep the last
   * concrete reading and let a later value for that key replace it.
   */
  importMetrics(incoming: DayMetrics[]) {
    if (incoming.length === 0) return;
    const metrics = { ...state.metrics };
    for (const day of incoming) metrics[day.date] = { ...metrics[day.date], ...day };

    // The journal keeps two months of measurements, matching nights.
    const kept = Object.keys(metrics).sort().slice(-60);
    commit({
      ...state,
      metrics: Object.fromEntries(kept.map((date) => [date, metrics[date]])),
    });
  },

  setGoals(patch: Partial<Goals>) {
    commit({ ...state, goals: { ...state.goals, ...patch } });
  },

  /** One glass. Tapping is the only way water gets in by hand. */
  addWater(ml: number = GLASS_ML, on?: string) {
    const date = dayOf(on);
    const next = Math.max(0, (state.hydration[date] ?? 0) + ml);
    commit({ ...state, hydration: { ...state.hydration, [date]: next } });
  },

  /** Whole-schedule write; the screen edits a copy and commits it. */
  setBreaks(patch: Partial<BreakSchedule>) {
    commit({ ...state, breaks: { ...state.breaks, ...patch } });
  },

  /**
   * A named stretch of the day, inside the routine that runs it.
   *
   * `routineId` is what decides when it fires — the routine's switch and the
   * routine's days. A block made without one is governed by the old schedule
   * switch instead, which no screen shows; see `BreakSlot.routineId`.
   */
  addBreakSlot(
    time: string,
    minutes: number,
    label: string,
    routineId?: string,
    kind?: BlockKind,
  ): BreakSlot {
    const slot: BreakSlot = {
      id: id(),
      time,
      minutes,
      label,
      ...(routineId ? { routineId } : {}),
      ...(kind ? { kind } : {}),
    };
    const slots = [...state.breaks.slots, slot].sort(
      (a, b) => minutesOfDay(a.time) - minutesOfDay(b.time),
    );
    commit({ ...state, breaks: { ...state.breaks, slots } });
    return slot;
  },

  updateBreakSlot(slotId: string, patch: Partial<Omit<BreakSlot, 'id'>>) {
    const slots = state.breaks.slots
      .map((s) => (s.id === slotId ? { ...s, ...patch } : s))
      .sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
    commit({ ...state, breaks: { ...state.breaks, slots } });
  },

  removeBreakSlot(slotId: string) {
    commit({
      ...state,
      breaks: { ...state.breaks, slots: state.breaks.slots.filter((s) => s.id !== slotId) },
    });
  },

  setSleepSync(patch: Partial<SleepSync>) {
    commit({ ...state, sleepSync: { ...state.sleepSync, ...patch } });
  },

  /** Turns the watching for unsaved places on or off — see `discoverPlaces`. */
  setDiscoverPlaces(on: boolean) {
    commit({ ...state, discoverPlaces: on });
  },

  setTrackLocation(on: boolean) { commit({ ...state, trackLocation: on }); },

  recordLocationHistory(points: LocationPoint[], now = Date.now()) {
    const history = keepLocations([...(state.locationHistory ?? []), ...points], now);
    if (JSON.stringify(history) === JSON.stringify(state.locationHistory ?? [])) return;
    commit({ ...state, locationHistory: history });
  },

  saveLocationGoal(goal: Omit<LocationGoal, 'id'>, goalId?: string) {
    const validTarget = goal.target === 'outside' || PLACE_KINDS.includes(goal.target as PlaceKind) ||
      (goal.target.startsWith('place:') && state.places.some((place) => place.id === goal.target.slice(6)));
    if (!validTarget || !Number.isFinite(goal.minutes) || goal.minutes < 1 || goal.minutes > 1440 ||
        !['at-least', 'at-most'].includes(goal.direction)) return;
    const existing = (state.locationGoals ?? []).find((item) => item.id === goalId || (!goalId && item.target === goal.target && item.direction === goal.direction));
    const saved = { ...goal, minutes: Math.round(goal.minutes), id: existing?.id ?? id() };
    commit({ ...state, locationGoals: [...(state.locationGoals ?? []).filter((item) => item.id !== saved.id), saved] });
  },

  removeLocationGoal(goalId: string) { commit({ ...state, locationGoals: (state.locationGoals ?? []).filter((goal) => goal.id !== goalId) }); },

  toggleEmotion(tag: string, on?: string) {
    const date = dayOf(on);
    const current = state.emotions[date] ?? [];
    const next = current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag];
    commit({ ...state, emotions: { ...state.emotions, [date]: next } });
  },

  /**
   * Adds tags without clearing what the day already carries.
   *
   * `toggleEmotion` is wrong for the check-in: a question that offers the grid
   * a second time would unset a tag the morning had already set, so a mood
   * confirmed twice would read as never felt.
   */
  addEmotions(tags: string[], on?: string) {
    if (tags.length === 0) return;
    const date = dayOf(on);
    const next = [...new Set([...(state.emotions[date] ?? []), ...tags])];
    commit({ ...state, emotions: { ...state.emotions, [date]: next } });
  },

/**
 * Who a record says put it there, defaulted for every caller that is a person.
 *
 * Last and optional on all five `add` actions, and `manual` when it is left
 * off, because the overwhelming majority of the callers *are* somebody at a
 * keyboard — the composer, the capture sheet, the check-in, the two
 * dashboards. The three that are not say so: `saveSpoken` writes `voice`,
 * `runAutomations` and `reviewWorkout` write `rule`, and `fileEntry` passes
 * whichever its caller was.
 *
 * A default rather than a required argument because getting it wrong is silent
 * — an unmarked record does not fail a build, it just tells the reader a month
 * later that they wrote something they did not. Defaulting to the common case
 * means the only sites that have to remember are the three rare ones.
 */
  addMeal(
    text: string,
    kind?: MealKind,
    on?: string,
    tagIds?: string[],
    routineId?: string,
    aside?: string,
    source: EntrySource = 'manual',
  ): Meal {
    const meal: Meal = {
      id: id(),
      date: dayOf(on),
      time: clockOf(on),
      text,
      kind,
      // Written out even when it is the default, unlike the optional fields
      // below: those are absent because nobody chose one, where this is a fact
      // about the record that was always true and is now finally recorded.
      source,
      // Omitted rather than stored empty, so an untagged record looks the same
      // as every record filed before tags existed.
      ...(tagIds?.length ? { tagIds } : {}),
      ...(routineId ? { routineId } : {}),
      ...(aside?.trim() ? { aside: aside.trim() } : {}),
    };
    commit({ ...state, meals: [...state.meals, meal] });
    return meal;
  },

  /**
   * `extra` is what the composer collects beyond the words — see `Dated`.
   *
   * Optional and last, because every existing caller files without any of it:
   * a thought said into the microphone is a thought, not a commitment, and
   * nothing should have to decide on a deadline to write one down.
   */
  addIdea(
    text: string,
    on?: string,
    tagIds?: string[],
    routineId?: string,
    aside?: string,
    extra?: Dated & { fromId?: string },
    source: EntrySource = 'manual',
  ): Idea {
    const idea: Idea = {
      id: id(),
      ts: momentOf(on),
      text,
      source,
      ...(tagIds?.length ? { tagIds } : {}),
      ...(routineId ? { routineId } : {}),
      ...(aside?.trim() ? { aside: aside.trim() } : {}),
      ...(extra?.fromId ? { fromId: extra.fromId } : {}),
      ...dated(extra),
    };
    commit({ ...state, ideas: [idea, ...state.ideas] });
    return idea;
  },

  updateIdea(ideaId: string, text: string) {
    commit({
      ...state,
      ideas: state.ideas.map((i) => (i.id === ideaId ? { ...i, text } : i)),
    });
  },

  addTask(
    text: string,
    on?: string,
    tagIds?: string[],
    routineId?: string,
    aside?: string,
    // `fromId` rides in with the dated fields rather than taking a seventh
    // parameter of its own: every caller that knows where a task came from is
    // already passing this object. See `Task.fromId`.
    extra?: Dated & { fromId?: string },
    source: EntrySource = 'manual',
  ): Task {
    const task: Task = {
      id: id(),
      ts: momentOf(on),
      text,
      done: false,
      source,
      ...(tagIds?.length ? { tagIds } : {}),
      ...(routineId ? { routineId } : {}),
      ...(aside?.trim() ? { aside: aside.trim() } : {}),
      ...(extra?.fromId ? { fromId: extra.fromId } : {}),
      ...dated(extra),
    };
    commit({ ...state, tasks: [task, ...state.tasks] });
    return task;
  },

  /**
   * Changes what is owed and when, on a task or an idea alike.
   *
   * One action for both because the composer that edits them is one sheet, and
   * the fields it edits are the same three. `undefined` in the patch clears a
   * field rather than leaving it — taking a deadline off is a thing people do,
   * and a patch that could only ever set would make it impossible.
   */
  setDue(recordId: string, patch: Dated) {
    const apply = <T extends Dated & { id: string }>(row: T): T => {
      if (row.id !== recordId) return row;
      // Rebuilt from the row without its deadline fields rather than spread
      // over the old one, so a field the patch leaves out is *taken off*. That
      // is what the sheet means by clearing a deadline, and a merge would make
      // an early alert outlive the hour it was measured from.
      const { due, timed, priority, early, repeat, remindId, earlyId, ...rest } = row;
      return { ...rest, ...dated(patch) } as T;
    };
    commit({
      ...state,
      tasks: state.tasks.map(apply),
      ideas: state.ideas.map(apply),
    });
  },

  /**
   * Notes the notifications that will announce a deadline — see `armDeadline`.
   *
   * Two ids, because a deadline with a head start on it is two scheduled
   * notifications and either can be taken back on its own: moving the hour
   * cancels both, and taking only the early alert off leaves the deadline's
   * own nudge exactly where it was.
   */
  attachDeadlineReminder(recordId: string, remindId?: string, earlyId?: string) {
    const apply = <T extends Dated & { id: string }>(row: T): T =>
      row.id === recordId
        ? { ...row, ...(remindId ? { remindId } : {}), ...(earlyId ? { earlyId } : {}) }
        : row;
    commit({
      ...state,
      tasks: state.tasks.map(apply),
      ideas: state.ideas.map(apply),
    });
  },

  /**
   * Ticks a task off, and starts the next one where it repeats.
   *
   * A repeating task is not a row that un-ticks itself: the one you did is a
   * thing that happened and stays done, and what comes back is a new task on
   * the next date — which is the only shape that leaves a history of a daily
   * habit rather than a single row whose date keeps moving.
   *
   * Nothing is spawned when a repeat is being *reopened*, which would mint a
   * second copy every time somebody corrected a mis-tap, and nothing is
   * spawned from a repeat with no deadline, which has no next date to land on.
   *
   * Returns the new task so the caller can arm its reminders — the store has no
   * business talking to the notification queue. See `completeTask`.
   */
  toggleTask(taskId: string): Task | null {
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return null;

    const tasks = state.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t));

    let again: Task | null = null;
    if (!task.done && task.repeat && task.due !== undefined) {
      // The old row's notifications belong to the old row; dropped rather than
      // blanked, so the new task is shaped exactly like a freshly written one.
      const { remindId, earlyId, ...carried } = task;
      again = {
        ...carried,
        id: id(),
        ts: Date.now(),
        done: false,
        due: nextDueAhead(task.due, task.repeat),
      };
    }

    commit({ ...state, tasks: again ? [again, ...tasks] : tasks });
    return again;
  },

  /**
   * Files someone you met and sets the follow-up nudge. Returns the record so
   * the caller can schedule a notification and hand back its id.
   */
  addPerson(
    text: string,
    followUpDays = state.reminders.followUpDays,
    on?: string,
    tagIds?: string[],
    routineId?: string,
    aside?: string,
    source: EntrySource = 'manual',
  ): Person {
    // "Nobody" is the check-in's one-tap answer to "who did you meet", and it
    // was minting a person called Nobody with a nudge to follow them up in
    // three days. The timeline has always left these off the day; the People
    // section did not, so a month of quiet evenings read as a queue of
    // strangers to chase. The record is still written — what a day was asked
    // and answered is worth keeping — it simply owes nobody anything.
    const nil = isNilAnswer(text);
    const person: Person = {
      id: id(),
      date: dayOf(on),
      time: clockOf(on),
      name: personName(text),
      note: text.trim(),
      followUpAt: !nil && followUpDays > 0 ? inDaysAt(followUpDays, '10:00') : null,
      followedUp: false,
      reminderId: null,
      source,
      ...(tagIds?.length ? { tagIds } : {}),
      ...(routineId ? { routineId } : {}),
      ...(aside?.trim() ? { aside: aside.trim() } : {}),
    };
    commit({ ...state, people: [person, ...state.people] });
    return person;
  },

  /** Records the notification backing a follow-up so it can be cancelled. */
  attachReminder(personId: string, reminderId: string | null) {
    commit({
      ...state,
      people: state.people.map((p) => (p.id === personId ? { ...p, reminderId } : p)),
    });
  },

  /** Closes a follow-up. `followedUp: false` means "asked and dismissed". */
  closeFollowUp(personId: string, followedUp: boolean) {
    commit({
      ...state,
      people: state.people.map((p) =>
        p.id === personId ? { ...p, followedUp, followUpAt: null, reminderId: null } : p,
      ),
    });
  },

  /** Pushes a follow-up out by `days` without marking it done. */
  snoozeFollowUp(personId: string, days = 2) {
    commit({
      ...state,
      people: state.people.map((p) =>
        p.id === personId ? { ...p, followUpAt: inDaysAt(days, '10:00') } : p,
      ),
    });
  },

  /** Returns the meeting, so a caller can hang what it left you owing off it. */
  addMeeting(
    text: string,
    on?: string,
    tagIds?: string[],
    routineId?: string,
    aside?: string,
    source: EntrySource = 'manual',
  ): Meeting {
    // "sync with design at 4" / "14:00 Sync" — pull a time out if one is there,
    // otherwise drop it at the next round hour.
    const match = text.match(/\b(\d{1,2})[:.](\d{2})\b/);
    let time: string;
    if (match) {
      time = fromMinutes(Number(match[1]) * 60 + Number(match[2]));
    } else {
      // A back-filled meeting has no honest clock time, so keep it with the
      // other date-only entries at midday instead of stamping it as now.
      time = on ? clockOf(on) : (() => {
        const next = new Date();
        next.setHours(next.getHours() + 1, 0, 0, 0);
        return clockNow(next);
      })();
    }
    const title = text.replace(/\b\d{1,2}[:.]\d{2}\b/, '').trim() || 'Untitled';
    const meeting: Meeting = {
      id: id(),
      date: dayOf(on),
      time,
      title,
      attended: false,
      source,
      ...(tagIds?.length ? { tagIds } : {}),
      ...(routineId ? { routineId } : {}),
      ...(aside?.trim() ? { aside: aside.trim() } : {}),
    };
    const meetings = [...state.meetings, meeting];
    meetings.sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
    commit({ ...state, meetings });
    return meeting;
  },

  markAttended(meetingId: string) {
    commit({
      ...state,
      meetings: state.meetings.map((m) => (m.id === meetingId ? { ...m, attended: true } : m)),
    });
  },

  /**
   * Files a whole spoken paragraph at once.
   *
   * One commit rather than a loop over the single-entry actions: each of those
   * reads `state`, so seven of them in a row would each build on a snapshot the
   * previous one had already replaced, and only the last would survive. It also
   * means a spoken day is one write to disk and one re-render.
   *
   * Returns the records that need something scheduled against them, so the
   * caller can arm them — scheduling a notification is not the store's job.
   * The people, for their follow-ups, and anything that arrived owed by an
   * hour, for its deadline. See `armFollowUp` and `armDeadline`.
   */
  /**
   * Files what was said.
   *
   * `tagIds` are the labels chosen on the way in — held a seat on the dial and
   * picked one — and they go onto every record that can carry a label. Sleep
   * and mood cannot: a night is a measurement and a mood is a set of its own
   * words, and neither has anywhere to put a label. They are filed unlabelled
   * rather than being refused.
   */
  saveSpoken(entries: SpokenEntry[], tagIds?: string[]): { met: Person[]; owed: (Task | Idea)[] } {
    if (entries.length === 0) return { met: [], owed: [] };
    /** Dropped when empty, so a record filed without labels looks as it did. */
    const worn = tagIds?.length ? { tagIds } : {};
    /**
     * Everything in this batch came out of a microphone — see `EntrySource`.
     *
     * Every entry here was spoken, run through the extractor and sorted into a
     * kind by a model. That is a different claim from a sentence somebody
     * typed, and it is the claim this batch is the only source of: a record
     * with `voice` on it got its words from a transcript and its *kind* from a
     * guess, and both are worth knowing when the row reads oddly a month on.
     *
     * Sleep and mood are left out for the same reason they are left unlabelled
     * below: a night is hours and a day's mood is a set of words, and neither
     * is a record with a provenance field to put this in.
     */
    const heard = { source: 'voice' as const };

    let next = state;
    const met: Person[] = [];
    const owed: (Task | Idea)[] = [];

    for (const entry of entries) {
      // Minted by the caller when it had to know the id before the commit —
      // a meeting whose tasks name it, written in one go. See `SpokenEntry`.
      const rowId = entry.id ?? id();
      const from = entry.fromId ? { fromId: entry.fromId } : {};
      switch (entry.type) {
        case 'sleep': {
          const bedMin = 23 * 60 + 15;
          const night: Night = {
            date: entry.date,
            total: entry.total,
            deep: entry.deep,
            bed: fromMinutes(bedMin),
            wake: fromMinutes(bedMin + entry.total * 60),
          };
          const nights = next.nights
            .filter((n) => n.date !== entry.date)
            .concat(night)
            .sort((a, b) => a.date.localeCompare(b.date));
          next = { ...next, nights: nights.slice(-60) };
          break;
        }

        case 'emotion': {
          // Merged, never toggled: a mood said aloud in the evening must not
          // unset the same tag the morning's check-in already recorded.
          const merged = [...new Set([...(next.emotions[entry.date] ?? []), ...entry.tags])];
          next = { ...next, emotions: { ...next.emotions, [entry.date]: merged } };
          break;
        }

        case 'meal': {
          const meal: Meal = {
            id: rowId,
            date: entry.date,
            time: entry.time,
            text: entry.text,
            kind: entry.kind,
            ...heard,
            ...worn,
          };
          next = { ...next, meals: [...next.meals, meal] };
          break;
        }

        case 'person': {
          const days = next.reminders.followUpDays;
          const person: Person = {
            id: rowId,
            date: entry.date,
            time: entry.time,
            name: personName(entry.text),
            note: entry.text,
            followUpAt: days > 0 ? inDaysAt(days, '10:00') : null,
            followedUp: false,
            reminderId: null,
            ...heard,
            ...worn,
          };
          met.push(person);
          next = { ...next, people: [person, ...next.people] };
          break;
        }

        case 'idea': {
          // Whatever it is owed by rides in the same shape a typed entry
          // carries — see `Dated`. An idea with a deadline is an ordinary
          // thing to say out loud, and this batch is the only way in for
          // anything the assistant sorted out of a paragraph.
          const idea: Idea = {
            id: rowId,
            ts: entry.ts,
            text: entry.text,
            ...heard,
            ...worn,
            ...from,
            ...dated(entry),
          };
          if (idea.due !== undefined) owed.push(idea);
          next = { ...next, ideas: [idea, ...next.ideas] };
          break;
        }

        case 'task': {
          const task: Task = {
            id: rowId,
            ts: entry.ts,
            text: entry.text,
            done: false,
            ...heard,
            ...worn,
            ...from,
            ...dated(entry),
          };
          if (task.due !== undefined) owed.push(task);
          next = { ...next, tasks: [task, ...next.tasks] };
          break;
        }

        case 'meeting': {
          const meetings = [
            ...next.meetings,
            {
              id: rowId,
              date: entry.date,
              time: entry.time,
              title: entry.text,
              attended: false,
              ...heard,
              ...(entry.note ? { note: entry.note } : {}),
              ...worn,
            },
          ].sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
          next = { ...next, meetings };
          break;
        }
      }
    }

    commit(next);
    return { met, owed };
  },

  // ── one row of the journal, whatever list it lives in ─────────────────

  /**
   * Rewrites what a record says.
   *
   * The journal could be written into from six places and edited from none:
   * a meal typed with a typo, a transcript that came back as something nobody
   * said, an idea worth sharpening — all of it was permanent the moment it
   * landed. Which also made the transcription failures this app is careful
   * about unfixable, and a record you cannot correct is one you stop trusting.
   *
   * Sleep and emotion take no text: a night is hours and a day's mood is a set
   * of labels, and neither has a sentence to rewrite. They can still be
   * removed.
   */
  editEntry(kind: TimelineKind, rowId: string, text: string) {
    const said = text.trim();
    if (!said) return;
    switch (kind) {
      case 'Meal':
        commit({
          ...state,
          meals: state.meals.map((m) => (m.id === rowId ? { ...m, text: said } : m)),
        });
        break;
      case 'Person':
        commit({
          ...state,
          // The note is the record and the name is only an index into it, so
          // the index is re-derived rather than left describing the old words.
          people: state.people.map((p) =>
            p.id === rowId ? { ...p, note: said, name: personName(said) } : p,
          ),
        });
        break;
      case 'Idea':
        commit({
          ...state,
          ideas: state.ideas.map((i) => (i.id === rowId ? { ...i, text: said } : i)),
        });
        break;
      case 'Task':
        commit({
          ...state,
          tasks: state.tasks.map((t) => (t.id === rowId ? { ...t, text: said } : t)),
        });
        break;
      case 'Meeting':
        commit({
          ...state,
          meetings: state.meetings.map((m) => (m.id === rowId ? { ...m, title: said } : m)),
        });
        break;
      /**
       * A day's moods are a list of words, so they are edited as one.
       *
       * Split on the same separator the row is drawn with — see
       * `buildTimeline` — and de-duplicated, because the two ways a mood
       * arrives (`toggleEmotion` and `addEmotions`) both keep the list unique
       * and a row typed with a repeat should not be the one place it is not.
       */
      case 'Emotion':
        commit({
          ...state,
          emotions: {
            ...state.emotions,
            [rowId]: [
              ...new Set(
                said
                  .split('·')
                  .map((word) => word.trim())
                  .filter(Boolean),
              ),
            ],
          },
        });
        break;
      /**
       * A night is hours off a watch, and there is no sentence to rewrite.
       *
       * What can be changed about one is changed elsewhere: the window by hand
       * with `setNightHours`, how it left you with `setNightFeel`, and what it
       * was like in words with `setNightAside` — which is the box the sheet
       * offers on a sleep row.
       */
      case 'Sleep':
        break;
    }
  },

  /**
   * Replaces the labels on one saved journal object.
   *
   * The composer changes labels while it is creating a record; the object
   * editor stages a full list and writes it only on Save. Keeping that write
   * here lets both flows share the same single-category invariant without
   * turning the editor into a second source of truth.
   */
  setEntryTagIds(
    kind: Exclude<TimelineKind, 'Sleep' | 'Emotion'>,
    rowId: string,
    tagIds: string[],
  ) {
    const valid = [...new Set(tagIds)].filter((id) => state.tags.some((tag) => tag.id === id));
    const patch = valid.length ? { tagIds: valid } : { tagIds: undefined };
    patchJournalObject(kind, rowId, patch);
  },

  /** Attaches a saved place to one journal object, or clears that association. */
  setEntryPlace(kind: ObjectTimelineKind, rowId: string, placeId?: string) {
    const valid = placeId && state.places.some((place) => place.id === placeId);
    patchJournalObject(kind, rowId, valid ? { placeId } : { placeId: undefined });
  },

  /** Adds, changes, or clears the note attached to a saved journal object. */
  setEntryAside(kind: Exclude<TimelineKind, 'Sleep' | 'Emotion'>, rowId: string, aside: string) {
    const value = aside.trim();
    const patch = value ? { aside: value } : { aside: undefined };
    patchJournalObject(kind, rowId, patch);
  },

  /** Moves a saved object to a different calendar day or clock time. */
  setEntryWhen(kind: ObjectTimelineKind, rowId: string, date: string, time: string) {
    if (!isDayKey(date) || !isClockTime(time)) return;
    switch (kind) {
      case 'Meal':
        commit({ ...state, meals: state.meals.map((item) => item.id === rowId ? { ...item, date, time } : item) });
        break;
      case 'Person':
        commit({ ...state, people: state.people.map((item) => item.id === rowId ? { ...item, date, time } : item) });
        break;
      case 'Meeting':
        commit({ ...state, meetings: state.meetings.map((item) => item.id === rowId ? { ...item, date, time } : item) });
        break;
      case 'Idea':
        commit({ ...state, ideas: state.ideas.map((item) => item.id === rowId ? { ...item, ts: epochAt(date, time) } : item) });
        break;
      case 'Task':
        commit({ ...state, tasks: state.tasks.map((item) => item.id === rowId ? { ...item, ts: epochAt(date, time) } : item) });
        break;
    }
  },

  /** Replaces the checkable lines stored inside one journal object. */
  setEntryChecklist(
    kind: Exclude<TimelineKind, 'Sleep' | 'Emotion'>,
    rowId: string,
    checklist: ChecklistItem[],
  ) {
    const seen = new Set<string>();
    const value = checklist
      .map((item) => ({ ...item, id: item.id || uuid(), text: item.text.trim() }))
      .filter((item) => {
        if (!item.text || seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
    const patch = value.length ? { checklist: value } : { checklist: undefined };
    patchJournalObject(kind, rowId, patch);
  },

  /**
   * Takes a record off the journal.
   *
   * Removing a night removes the night; removing a mood clears that day's
   * labels, because the day's moods are one row and a timeline entry is the
   * whole of it. Everything else drops the single record.
   */
  removeEntry(kind: TimelineKind, rowId: string) {
    switch (kind) {
      case 'Meal':
        commit({ ...state, meals: state.meals.filter((m) => m.id !== rowId) });
        break;
      case 'Person':
        commit({ ...state, people: state.people.filter((p) => p.id !== rowId) });
        break;
      case 'Idea':
        commit({ ...state, ideas: state.ideas.filter((i) => i.id !== rowId) });
        break;
      case 'Task':
        commit({ ...state, tasks: state.tasks.filter((t) => t.id !== rowId) });
        break;
      case 'Meeting':
        commit({ ...state, meetings: state.meetings.filter((m) => m.id !== rowId) });
        break;
      case 'Sleep':
        commit({ ...state, nights: state.nights.filter((n) => n.date !== rowId) });
        break;
      case 'Emotion': {
        const { [rowId]: _cleared, ...rest } = state.emotions;
        commit({ ...state, emotions: rest });
        break;
      }
    }
  },

  /** Marks a meeting attended, or takes the mark off. */
  toggleAttended(meetingId: string) {
    commit({
      ...state,
      meetings: state.meetings.map((m) =>
        m.id === meetingId ? { ...m, attended: !m.attended } : m,
      ),
    });
  },

  /**
   * Replaces the journal with a seeded one, for testing against.
   *
   * One commit, not six hundred. Every action here writes the journal to disk
   * and wakes every screen watching it, so building this a record at a time
   * would be a visible freeze on a real phone.
   *
   * It replaces rather than merges, and the screen that offers it says so
   * twice: a test journal mixed into a real one cannot be separated again.
   */
  loadTestJournal() {
    commit({ ...state, ...seedJournal() });
  },

  setReminders(patch: Partial<Reminders>) {
    commit({ ...state, reminders: { ...state.reminders, ...patch } });
  },

  setNotificationsEnabled(enabled: boolean) {
    commit({ ...state, notificationsEnabled: enabled });
  },

  /**
   * Marks a check-in prompt as dealt with for today, so a skip is not re-asked
   * on the next launch. Also how a whole slot is marked as seen.
   */
  markAnswered(...promptIds: string[]) {
    actions.markAnsweredOn(dayKey(), ...promptIds);
  },

  /** The same, against a named day — what the check-in uses when swiped back. */
  markAnsweredOn(today: string, ...promptIds: string[]) {
    const seen = new Set(state.answered[today] ?? []);
    for (const promptId of promptIds) seen.add(promptId);

    // Only the last few days matter; the rest is dead weight in storage.
    const recent = Object.entries({ ...state.answered, [today]: [...seen] })
      .filter(([date]) => date >= daysAgo(7))
      .sort((a, b) => b[0].localeCompare(a[0]));

    commit({ ...state, answered: Object.fromEntries(recent) });
  },

  /**
   * Undoes `markAnswered` for today. Turning the check-in back on runs through
   * here: the markers that were keeping it down are what "off" left behind, and
   * a switch flipped to on that visibly does nothing until tomorrow reads as a
   * broken switch.
   */
  clearAnswered(...promptIds: string[]) {
    const today = dayKey();
    const seen = state.answered[today];
    if (!seen) return;

    const drop = new Set(promptIds);
    commit({
      ...state,
      answered: { ...state.answered, [today]: seen.filter((seenId) => !drop.has(seenId)) },
    });
  },

  /**
   * Takes a row off the bell without answering it.
   *
   * "I am not going to do this one" is a real answer to a backlog, and a list
   * that only shrinks by being worked through is a list that grows until it is
   * ignored. The question itself is untouched: the day rail still shows the
   * hour as missed, and the check-in can still be reopened from the timeline —
   * this hides the reminder, not the record.
   */
  skipInbox(...ids: string[]) {
    if (ids.length === 0) return;
    const today = dayKey();
    const next: Record<string, string> = { ...state.skipped };
    for (const id of ids) next[id] = today;

    // The bell looks back a week; a fortnight is already twice what any of
    // these ids can still be describing.
    const cutoff = daysAgo(14);
    for (const [id, on] of Object.entries(next)) {
      if (on < cutoff) delete next[id];
    }

    commit({ ...state, skipped: next });
  },

  /** Puts back everything that was set aside. The way out of a hasty Clear. */
  unskipInbox() {
    if (Object.keys(state.skipped).length === 0) return;
    commit({ ...state, skipped: {} });
  },

  /** Whether opening the app may raise the check-in unprompted. */
  setAutoCheckIn(on: boolean) {
    commit({ ...state, autoCheckIn: on });
  },

  // ── questions you set up yourself ─────────────────────────────────────

  /** Kept sorted by time, which is the order the day asks them in. */
  addAsk(
    question: string,
    time: string,
    type: EntryType,
    anchor?: AskAnchor,
    aspects?: {
      responseFormat?: Ask['responseFormat'];
      responseFormats?: Ask['responseFormats'];
      withEmotion?: boolean;
      withEnergy?: boolean;
      options?: string[];
      /** A glyph per choice, by label — see `Ask.optionEmoji`. */
      optionEmoji?: Record<string, string>;
      /** Whether an answer may carry one choice or several. */
      choiceMode?: 'one' | 'many';
      followUpYes?: string;
      followUpNo?: string;
      followUpMap?: Record<string, string>;
      flowMode?: 'simple' | 'flow';
      /** What a detailed question opens with — see `Ask.startQuestion`. */
      startQuestion?: string;
      flowSteps?: Ask['flowSteps'];
      blockAfter?: number;
      noClock?: boolean;
    },
  ): Ask {
    const ask: Ask = {
      id: id(),
      question: question.trim(),
      time,
      type,
      enabled: true,
      ...(anchor ? { anchor } : {}),
      ...(aspects?.responseFormat ? { responseFormat: aspects.responseFormat } : {}),
      ...(aspects?.responseFormats?.length ? { responseFormats: aspects.responseFormats } : {}),
      ...(aspects?.withEmotion ? { withEmotion: aspects.withEmotion } : {}),
      ...(aspects?.withEnergy ? { withEnergy: aspects.withEnergy } : {}),
      ...(aspects?.options?.length ? { options: aspects.options } : {}),
      ...(aspects?.options?.length && aspects.optionEmoji
        && Object.keys(aspects.optionEmoji).length
        ? { optionEmoji: aspects.optionEmoji }
        : {}),
      // Absent is `many`, so only the narrower answer is worth storing.
      ...(aspects?.options?.length && aspects.choiceMode === 'one'
        ? { choiceMode: 'one' as const }
        : {}),
      ...(aspects?.followUpYes ? { followUpYes: aspects.followUpYes } : {}),
      ...(aspects?.followUpNo ? { followUpNo: aspects.followUpNo } : {}),
      ...(aspects?.followUpMap ? { followUpMap: aspects.followUpMap } : {}),
      ...(aspects?.blockAfter ? { blockAfter: aspects.blockAfter } : {}),
      ...(aspects?.noClock ? { noClock: true } : {}),
      ...(aspects?.flowMode ? { flowMode: aspects.flowMode } : {}),
      ...(aspects?.startQuestion?.trim()
        ? { startQuestion: aspects.startQuestion.trim() }
        : {}),
      ...(aspects?.flowSteps?.length ? { flowSteps: aspects.flowSteps } : {}),
    };
    const next = { ...state, asks: [...state.asks, ask] };
    commit({ ...next, asks: settleAsks(next) });
    return ask;
  },

  /**
   * Moves the hour one part of the day begins at.
   *
   * The five parts are what a check-in is scheduled against, so this is not a
   * display setting: moving morning to 06:00 moves when the morning check-in
   * is due, when it counts as missed, and which part of the rail an entry
   * filed at 05:00 sits under.
   */
  setSlotTime(slot: string, time: string) {
    commit({ ...state, dayParts: partsWith(state, slot, { time }) });
  },

  /** Renames one part of the day. Its id, and so its history, is untouched. */
  renameDayPart(id: string, label: string) {
    const next = label.trim();
    if (!next) return;
    commit({ ...state, dayParts: partsWith(state, id, { label: next }) });
  },

  /**
   * Adds a part of the day.
   *
   * Its id is minted rather than taken from the label, so two parts may share
   * a name and renaming one never moves another's answered check-ins onto it.
   */
  addDayPart(label: string, time: string): DayPart | null {
    const named = label.trim();
    if (!named) return null;
    const parts = dayParts(state);
    if (parts.length >= MAX_DAY_PARTS) return null;
    const part: DayPart = { id: id(), label: named, time };
    commit({ ...state, dayParts: [...parts, part] });
    return part;
  },

  /**
   * Removes a part of the day.
   *
   * Never the last one: a day divided into nothing has no rail to draw and no
   * check-in to open, and every screen that reads the parts would be looking
   * at an empty list.
   *
   * The check-ins already closed against it are left where they are. They are
   * a record of a day that happened, and rewriting the journal to match a
   * schedule changed afterwards would be the app editing history.
   */
  removeDayPart(partId: string) {
    const parts = dayParts(state);
    if (parts.length <= 1) return;
    commit({ ...state, dayParts: parts.filter((part) => part.id !== partId) });
  },

  updateAsk(askId: string, patch: Partial<Omit<Ask, 'id'>>) {
    const next = {
      ...state,
      asks: state.asks.map((a) => (a.id === askId ? { ...a, ...patch } : a)),
    };
    commit({ ...next, asks: settleAsks(next) });
  },

  /**
   * Changes what raises a question, and keeps its clock honest about it.
   *
   * The pair matters. `noClock` says whether the hour stored against a
   * question is one somebody picked or only the fallback it drops back to, and
   * putting a question on a routine or a fence is exactly the moment that
   * answer changes. It used to be written once, by the new-question form, and
   * never again — so a question moved onto a routine afterwards went on
   * arriving at its old hour for ever. See `raisingPatch`.
   */
  setAskRaising(askId: string, raising: Raising) {
    const ask = state.asks.find((a) => a.id === askId);
    if (!ask) return;
    actions.updateAsk(askId, raisingPatch(ask, raising));
  },

  /**
   * Sets the hour a question is asked at — which is also how it gets a clock
   * back.
   *
   * Picking a time is the definition of having one. Without this, a question a
   * routine used to raise stayed marked `noClock` after somebody gave it an
   * hour, and both the scheduler and the check-in queue went on skipping it:
   * the time picked did nothing, and nothing on screen said why.
   */
  setAskTime(askId: string, time: string) {
    actions.updateAsk(askId, { time, noClock: undefined });
  },

  // ── the capture dial ──────────────────────────────────────────────────

  /**
   * Adds or removes one seat from the dial.
   *
   * Full, the new one displaces the oldest rather than being refused: the ring
   * holds three because that is what the arc fits, and a tap that silently does
   * nothing reads as a broken control. Removing the last one is allowed — an
   * empty ring is a dial that only offers the assistant, which is a coherent
   * thing to want.
   */
  toggleDialBasic(key: string) {
    const current = state.dial.basics;
    const basics = current.includes(key)
      ? current.filter((k) => k !== key)
      : [...current, key].slice(-MAX_DIAL_BASICS);
    commit({ ...state, dial: { ...state.dial, basics } });
  },

  /**
   * Renames one seat, built-in or made.
   *
   * A built-in keeps its entry in `DIAL_BASICS` and gains an override, so the
   * kind behind the word is untouched; a made seat simply carries its own
   * label. Clearing the name puts a built-in back to the app's word rather
   * than leaving a blank seat on the ring — there is no useful state where a
   * seat has no name, and the app's word is the one thing certain to exist.
   */
  renameDialSeat(key: string, label: string) {
    const next = label.trim();
    const made = (state.dial.customSeats ?? []).some((seat) => seat.key === key);
    if (made) {
      // A made seat has nothing to fall back to, so an empty name is refused
      // rather than applied. Deleting is `removeDialSeat`, and it is a
      // different intention from clearing the field while typing.
      if (!next) return;
      actions.updateDialSeat(key, { label: next });
      return;
    }
    const labels = { ...(state.dial.labels ?? {}) };
    if (next && next !== DIAL_BASICS.find((b) => b.key === key)?.label) labels[key] = next;
    else delete labels[key];
    commit({ ...state, dial: { ...state.dial, labels } });
  },

  /**
   * Makes a seat and returns it, so it can be put on the ring on the spot.
   *
   * Null when the name is already taken — by another made seat or by one of
   * the app's own, under whatever it is currently called. Two seats reading
   * the same word under a thumb is a choice the user cannot make, and the arc
   * gives no room to tell them apart.
   */
  addDialSeat(label: string, type?: EntryType, tagIds?: string[]): DialSeat | null {
    const next = label.trim();
    if (!next) return null;
    const taken = dialSeats(state.dial, state.templates).some(
      (seat) => seat.label.toLowerCase() === next.toLowerCase(),
    );
    if (taken) return null;

    // The filing goes to `seatFiling` like every other seat's, not onto the
    // seat: two places to read it from is two places for them to disagree,
    // and the one on the seat could not then be cleared — an absent override
    // falls back to it, so "no labels" would keep reading as the first set.
    const seat: DialSeat = { key: `seat:${id()}`, label: next, type };
    commit({
      ...state,
      dial: {
        ...state.dial,
        customSeats: [...(state.dial.customSeats ?? []), seat],
        ...(tagIds?.length
          ? { seatFiling: { ...(state.dial.seatFiling ?? {}), [seat.key]: { tagIds } } }
          : {}),
      },
    });
    return seat;
  },

  /**
   * Where one seat files what is said — any seat, the app's own included.
   *
   * Stored against the key rather than on the seat so a built-in can carry it
   * without being copied into `customSeats`, which would fork it from the kind
   * behind it. Filing nothing is stored as nothing: an empty entry and an
   * absent one mean the same, and only one of them survives a round trip.
   */
  setDialSeatFiling(key: string, filing: { categoryId?: string; tagIds?: string[] }) {
    const seatFiling = { ...(state.dial.seatFiling ?? {}) };
    const tagIds = filing.tagIds?.length ? filing.tagIds : undefined;
    if (filing.categoryId || tagIds) seatFiling[key] = { categoryId: filing.categoryId, tagIds };
    else delete seatFiling[key];
    // And the copy a made seat carried before filing lived here, so clearing
    // the labels does not fall back through to the ones it was made with.
    const customSeats = (state.dial.customSeats ?? []).map((seat) =>
      seat.key === key && (seat.tagIds || seat.categoryId)
        ? { ...seat, tagIds: undefined, categoryId: undefined }
        : seat,
    );
    commit({ ...state, dial: { ...state.dial, seatFiling, customSeats } });
  },

  /**
   * Points one seat at a template, or pins it to the microphone.
   *
   * Three answers rather than two, which is what the sentinel is for:
   * `undefined` puts the seat back to following its own name, `DIAL_MIC` says
   * this seat records and does not ask, and an id is the template it asks. The
   * first and the second look identical in the settings — both open the
   * microphone when nothing is named — and they part company the moment a
   * template called "Idea" is written, which is exactly when the difference
   * matters. See `seatTemplate`.
   */
  setDialSeatTemplate(key: string, choice?: string) {
    const seatTemplates = { ...(state.dial.seatTemplates ?? {}) };
    if (choice) seatTemplates[key] = choice;
    else delete seatTemplates[key];
    commit({ ...state, dial: { ...state.dial, seatTemplates } });
  },

  /**
   * Moves a seat within the arrangement, which is also the ring's order.
   *
   * Over every seat, not only the ones on the ring: the arrangement is the
   * list you rearrange, and a drag that could only land between the chosen
   * three would refuse most of the row for no reason the row shows.
   *
   * Materialised from the current order on the first move, because until then
   * there is no stored arrangement — only the app's, which is implied by an
   * empty list and cannot be spliced.
   *
   * Out-of-range indices are ignored rather than clamped: a drop outside the
   * grid is a drag abandoned, and sliding the seat to the nearest end instead
   * would move something the user was in the middle of deciding not to move.
   */
  moveDialSeat(from: number, to: number) {
    const keys = dialSeats(state.dial, state.templates).map((seat) => seat.key);
    if (from === to) return;
    if (from < 0 || from >= keys.length || to < 0 || to >= keys.length) return;
    const seatOrder = [...keys];
    const [moved] = seatOrder.splice(from, 1);
    seatOrder.splice(to, 0, moved);
    commit({ ...state, dial: { ...state.dial, seatOrder } });
  },

  /** Changes what a made seat is called, files as, or files under. */
  updateDialSeat(key: string, patch: Partial<Omit<DialSeat, 'key'>>) {
    const customSeats = (state.dial.customSeats ?? []).map((seat) =>
      seat.key === key ? { ...seat, ...patch } : seat,
    );
    commit({ ...state, dial: { ...state.dial, customSeats } });
  },

  /**
   * Deletes a made seat, and takes it off the ring on the way out.
   *
   * Both halves, because `basics` holds keys: a seat deleted but still listed
   * would resolve to nothing and quietly shorten the ring to two, which reads
   * as the dial having lost a seat rather than as the seat having been
   * deleted. Built-in seats are never deleted — they are unticked.
   */
  removeDialSeat(key: string) {
    const customSeats = (state.dial.customSeats ?? []).filter((seat) => seat.key !== key);
    const basics = state.dial.basics.filter((k) => k !== key);
    // Its filing too: keys are minted per seat and never reused, so an entry
    // left behind is one nothing can ever read again.
    const seatFiling = { ...(state.dial.seatFiling ?? {}) };
    delete seatFiling[key];
    // And whatever it asked, for the same reason.
    const seatTemplates = { ...(state.dial.seatTemplates ?? {}) };
    delete seatTemplates[key];
    commit({
      ...state,
      dial: { ...state.dial, customSeats, basics, seatFiling, seatTemplates },
    });
  },

  /**
   * Lets one label onto the layer under a held seat, or takes it off.
   *
   * Oldest out when full, the same way the inner ring's seats work: the cap is
   * the arc under one seat, and refusing the tap would leave the user to work
   * out which of four to drop before they can add a fifth.
   */
  toggleDialHoldTag(tagId: string) {
    const current = state.dial.holdTagIds ?? [];
    const holdTagIds = current.includes(tagId)
      ? current.filter((id) => id !== tagId)
      : [...current, tagId].slice(-MAX_DIAL_HOLD_TAGS);
    commit({ ...state, dial: { ...state.dial, holdTagIds } });
  },

  // ── places and triggers ───────────────────────────────────────────────

  addPlace(
    name: string,
    address: string,
    latitude: number,
    longitude: number,
    radius: number,
    kind?: PlaceKind,
  ): Place {
    const place: Place = {
      id: id(),
      name: name.trim(),
      address,
      latitude,
      longitude,
      radius,
      ...(kind ? { kind } : {}),
    };
    commit({ ...state, places: [...state.places, place] });
    return place;
  },

  updatePlace(placeId: string, patch: Partial<Omit<Place, 'id'>>) {
    commit({
      ...state,
      places: state.places.map((p) => (p.id === placeId ? { ...p, ...patch } : p)),
    });
  },

  /**
   * Drops a place, and the triggers that only existed to watch it.
   *
   * Unlike an anchor, a place trigger has nothing to fall back to: a geofence
   * with no coordinates is not a trigger that fires late, it is one that can
   * never fire at all. Leaving it listed would be a promise the app cannot
   * keep, so it goes with the place.
   */
  removePlace(placeId: string) {
    commit({
      ...state,
      places: state.places.filter((p) => p.id !== placeId),
      ...(state.locationGoals ? { locationGoals: state.locationGoals.filter((goal) => goal.target !== `place:${placeId}`) } : {}),
      triggers: state.triggers.filter(
        (t) => !(t.when.kind === 'place' && t.when.placeId === placeId),
      ),
    });
  },

  addTrigger(
    label: string,
    when: TriggerWhen,
    askIds: string[],
    look?: { days?: number[]; tagIds?: string[] },
  ): Trigger {
    const trigger: Trigger = {
      id: id(),
      label: label.trim(),
      when,
      askIds,
      enabled: true,
      ...(look?.days ? { days: look.days } : {}),
      ...(look?.tagIds?.length ? { tagIds: look.tagIds } : {}),
    };
    commit({ ...state, triggers: [...state.triggers, trigger] });
    return trigger;
  },

  /**
   * Puts a question on a trigger, or takes it off — from the question's side.
   *
   * The link is one thing seen from two places. The Triggers screen builds a
   * trigger and picks the questions it raises; this is the same `askIds` list
   * edited from the question, where the natural sentence is "and ask this when
   * I get to work" rather than "and this trigger also carries this question".
   *
   * Nothing is duplicated: a question raised by three triggers is one question,
   * and editing its words changes it in all three.
   */
  toggleAskOnTrigger(triggerId: string, askId: string) {
    commit({
      ...state,
      triggers: state.triggers.map((trigger) =>
        trigger.id === triggerId
          ? {
              ...trigger,
              askIds: trigger.askIds.includes(askId)
                ? trigger.askIds.filter((id) => id !== askId)
                : [...trigger.askIds, askId],
            }
          : trigger,
      ),
    });
  },

  updateTrigger(triggerId: string, patch: Partial<Omit<Trigger, 'id'>>) {
    commit({
      ...state,
      triggers: state.triggers.map((t) => (t.id === triggerId ? { ...t, ...patch } : t)),
    });
  },

  removeTrigger(triggerId: string) {
    commit({ ...state, triggers: state.triggers.filter((t) => t.id !== triggerId) });
  },

  /**
   * How the day felt. Tapping the face already chosen clears it — an answer
   * given by accident needs a way back that is not "pick a different lie".
   */
  /** Puts a tag on the day's feeling, or takes it off. */
  toggleFeelTag(date: string, tagId: string) {
    const current = state.feels[date] ?? {};
    const ids = current.tagIds ?? [];
    const next = ids.includes(tagId) ? ids.filter((id) => id !== tagId) : [...ids, tagId];
    commit({
      ...state,
      feels: {
        ...state.feels,
        [date]: { ...current, ...(next.length ? { tagIds: next } : { tagIds: undefined }) },
      },
    });
  },

  /**
   * How a night left you, kept on the night itself.
   *
   * Only where there is a night to hang it on: the answer is about a stretch
   * of sleep, and a feeling filed against a date with no sleep on it would be
   * a record of nothing. Tapping a face already chosen clears it, the same way
   * the day's scales work.
   */
  setNightFeel(date: string, part: DayFeel) {
    const night = state.nights.find((n) => n.date === date);
    if (!night) return;
    const filing = sleepFiling(state.tags);
    const feel: DayFeel = {
      ...(night.feel ?? {}),
      ...part,
      ...(filing.length ? { tagIds: filing } : {}),
    };
    for (const key of ['mood', 'energy'] as const) {
      if (feel[key] === undefined) delete feel[key];
    }
    if (feel.tagIds && feel.tagIds.length === 0) delete feel.tagIds;
    const empty = Object.keys(feel).length === 0;
    commit({
      ...state,
      nights: state.nights.map((n) =>
        n.date === date ? { ...n, ...(empty ? { feel: undefined } : { feel }) } : n,
      ),
    });
  },

  /**
   * Corrects the hours of a night by hand.
   *
   * `total` is recomputed rather than kept, because the two are one fact said
   * twice: a card reading "3.9h slept · 01:46 → 05:39" with an unrelated span
   * in it is a card arguing with itself, and the hours are what the reader just
   * typed. Crossing midnight is the ordinary case here, not an edge one — a
   * night that begins at 23:40 and ends at 07:10 is seven and a half hours, not
   * minus sixteen.
   *
   * `deep` is clamped rather than scaled. It is a measurement, and the honest
   * thing to do with a measurement contradicted by a correction is to cap it,
   * not to invent a new one in proportion.
   *
   * Filed as `manual`, which is what protects it: `importNights` replaces only
   * the nights a watch wrote, so a window fixed by hand is not overwritten by
   * the next read of the same night.
   */
  setNightHours(date: string, bed: string, wake: string) {
    const night = state.nights.find((n) => n.date === date);
    if (!night) return;
    const from = minutesOfDay(bed);
    const to = minutesOfDay(wake);
    const total = ((to >= from ? to - from : to + 24 * 60 - from) / 60);
    commit({
      ...state,
      nights: state.nights.map((n) =>
        n.date === date
          ? { ...n, bed, wake, total, deep: Math.min(n.deep, total), source: 'manual' as const }
          : n,
      ),
    });
  },

  /**
   * A line written about the night, or none.
   *
   * Cleared rather than stored empty when the box is emptied, so a night
   * nobody wrote about looks exactly like every night recorded before there
   * was anywhere to write.
   */
  setNightAside(date: string, aside: string) {
    const night = state.nights.find((n) => n.date === date);
    if (!night) return;
    const next = aside.trim();
    commit({
      ...state,
      nights: state.nights.map((n) =>
        n.date === date ? { ...n, ...(next ? { aside: next } : { aside: undefined }) } : n,
      ),
    });
  },

  /** Puts a tag on how the night felt, or takes it off. */
  toggleNightFeelTag(date: string, tagId: string) {
    const night = state.nights.find((n) => n.date === date);
    if (!night) return;
    const ids = night.feel?.tagIds ?? [];
    actions.setNightFeel(date, {
      tagIds: ids.includes(tagId) ? ids.filter((id) => id !== tagId) : [...ids, tagId],
    });
  },

  setFeel(date: string, part: DayFeel) {
    const current = state.feels[date] ?? {};
    const next: DayFeel = { ...current, ...part };
    for (const key of ['mood', 'energy'] as const) {
      if (next[key] === undefined) delete next[key];
    }
    commit({ ...state, feels: { ...state.feels, [date]: next } });
  },

  /**
   * Files the day read back as a few lines — see `DaySummary`.
   *
   * Keyed by the summary's own date rather than by today, because the day it
   * describes is the day it belongs to: a summary that arrives after midnight,
   * or one bought while looking back at last Tuesday, files against the day it
   * was written about and not against the day it happened to be written on.
   *
   * Last one wins, which is what re-reading a day that has since gained an
   * entry is supposed to do.
   */
  saveDaySummary(summary: DaySummary) {
    commit({
      ...state,
      daySummaries: { ...(state.daySummaries ?? {}), [summary.date]: summary },
    });
  },

  // ── where you have been ───────────────────────────────────────────────

  /**
   * Folds a Timeline export into the journal.
   *
   * Merged by id rather than appended, and the ids are derived from the
   * export's own timestamps — so importing the same file twice changes
   * nothing, and importing an overlapping range updates rather than doubles.
   *
   * The app's own fence-recorded visits are left alone. They have their own
   * ids and are the more trustworthy record: they are what this phone saw,
   * not what Google inferred.
   */
  importTimeline(imported: { visits: Visit[]; trips: Trip[] }): { visits: number; trips: number } {
    const visits = new Map(state.visits.map((v) => [v.id, v]));
    for (const visit of imported.visits) visits.set(visit.id, visit);

    const trips = new Map(state.trips.map((t) => [t.id, t]));
    for (const trip of imported.trips) trips.set(trip.id, trip);

    commit({ ...state, visits: [...visits.values()], trips: [...trips.values()] });
    return { visits: imported.visits.length, trips: imported.trips.length };
  },

  /**
   * Opens a visit, or leaves the open one alone.
   *
   * Android reports a crossing when it notices one, which means the same
   * arrival can be delivered twice — so an arrival at a place you are already
   * recorded as being at is a repeat, not a second visit.
   */
  arriveAt(
    place: Place,
    at: Date = new Date(),
    journal?: Pick<Visit, 'purpose' | 'journalNote' | 'personIds' | 'tagIds' | 'recordedAt'>,
  ) {
    const date = dayKey(at);
    const open = state.visits.find((v) => v.placeId === place.id && isOpenVisit(v));
    if (open) {
      if (journal) {
        // An already-watched visit still owns its real departure. Only the
        // answers attach to it; the snapshot marker belongs to new stops.
        const { recordedAt, ...answers } = journal;
        commit({ ...state, visits: state.visits.map((visit) => visit.id === open.id ? { ...visit, ...answers } : visit) });
      }
      return;
    }

    const visit: Visit = {
      id: id(),
      date,
      placeId: place.id,
      // Copied rather than referenced: deleting a place should not erase the
      // fact that you were there.
      name: place.name,
      latitude: place.latitude,
      longitude: place.longitude,
      arrived: clockNow(at),
      ...journal,
    };
    commit({ ...state, visits: [...state.visits, visit] });
  },

  /**
   * Closes the open visit at a place.
   *
   * A departure with no matching arrival is dropped rather than invented: it
   * means the app was not running when you arrived, and a visit that starts
   * when you leave is worse than no visit at all.
   */
  leaveFrom(placeId: string, at: Date = new Date()) {
    const open = state.visits.find((v) => v.placeId === placeId && isOpenVisit(v));
    if (!open) return;
    commit({
      ...state,
      visits: state.visits.map((v) => (v.id === open.id ? { ...v, left: clockNow(at) } : v)),
    });
  },

  /**
   * Marks the open visit at a place as a workout.
   *
   * The journal's side of an answer the fence task already has under its own
   * key — it runs with no journal loaded and cannot write here. Called when
   * the app next opens, or straight away when the question was answered in it.
   *
   * Nothing to mark is not a failure: a workout confirmed a minute after
   * arriving is confirmed before the visit has settled, and the visit that
   * follows carries the flag from `markWorkoutAt` instead.
   */
  markWorkout(visitId: string, minutes?: number) {
    const visit = state.visits.find((v) => v.id === visitId);
    if (!visit || visit.workout) return;
    commit({
      ...state,
      visits: state.visits.map((v) =>
        v.id === visitId
          ? { ...v, workout: true, ...(minutes !== undefined ? { workoutMinutes: minutes } : {}) }
          : v,
      ),
    });
  },

  /**
   * Files how a workout went, and says so in the journal itself.
   *
   * Two writes because they answer two questions. The visit carries the rating
   * so the travel log can show a trained hour as a trained hour; the entry is
   * what puts it in the day's timeline beside everything else that happened,
   * which is where anybody would look for it a week later.
   *
   * The entry is stamped with the day the workout ended rather than with now,
   * so one answered over breakfast still belongs to last night.
   */
  reviewWorkout(
    placeId: string,
    { minutes, feel, note, on }: { minutes: number; feel?: number; note?: string; on?: string },
  ) {
    // The most recent visit to the place, open or closed: the review arrives
    // after the departure that closed it.
    const visit = [...state.visits]
      .reverse()
      .find((v) => v.placeId === placeId);
    const said = note?.trim();
    const where = visit?.name ?? 'the gym';

    if (visit) {
      commit({
        ...state,
        visits: state.visits.map((v) =>
          v.id === visit.id
            ? {
                ...v,
                workout: true,
                workoutMinutes: minutes,
                ...(feel !== undefined ? { workoutFeel: feel } : {}),
                ...(said ? { workoutNote: said } : {}),
              }
            : v,
        ),
      });
    }

    const rated = feel !== undefined ? ` · felt ${MOOD_WORDS[feel - 1]}` : '';
    // Composed by the app out of a visit and a review, not written by anybody:
    // the sentence is the app's, and only the note inside it is the person's.
    // See `EntrySource`.
    actions.addIdea(
      `Workout at ${where} · ${minutes} min${minutes === 1 ? '' : 's'}${rated}${said ? ` — ${said}` : ''}`,
      on ?? visit?.date,
      undefined,
      undefined,
      undefined,
      undefined,
      'rule',
    );
  },

  // ── routines ──────────────────────────────────────────────────────────

  addRoutine(label: string, days?: number[]): Routine | null {
    const name = label.trim();
    if (!name) return null;
    const routine: Routine = { id: id(), label: name, enabled: true, ...(days ? { days } : {}) };
    commit({ ...state, routines: [...state.routines, routine] });
    return routine;
  },

  updateRoutine(routineId: string, patch: Partial<Omit<Routine, 'id'>>) {
    commit({
      ...state,
      routines: state.routines.map((r) => (r.id === routineId ? { ...r, ...patch } : r)),
    });
  },

  /**
   * Drops a routine and everything filed inside it.
   *
   * The triggers go too, and that is the change: they used to be set free
   * instead, on the reasoning that losing "Workday" should cost you the switch
   * and not the six things it was switching. But a free trigger is drawn
   * nowhere, so `adoptTriggers` now picks every one of them straight back up
   * into a routine — and when the routine being deleted was the one it builds,
   * it was rebuilt under the same name holding the same triggers in the same
   * render. Delete did its work and left no trace of having done it.
   *
   * So a routine holds its contents rather than merely pointing at them, and
   * deleting it is a real deletion. The screen says what will go before it
   * asks; see the footer of `RoutineRow`.
   */
  removeRoutine(routineId: string) {
    commit({
      ...state,
      routines: state.routines.filter((r) => r.id !== routineId),
      triggers: state.triggers.filter((t) => t.routineId !== routineId),
      // The blocks go the same way, and always did. A block has no life outside
      // its routine — it was made on that card, it took that card's days and
      // switch, and left behind it would be a pair of notifications governed
      // by nothing the screen still draws.
      breaks: {
        ...state.breaks,
        slots: state.breaks.slots.filter((s) => s.routineId !== routineId),
      },
    });
  },

  /** Moves a block into a routine, or out of the one it is in. */
  setBlockRoutine(slotId: string, routineId: string | undefined) {
    commit({
      ...state,
      breaks: {
        ...state.breaks,
        slots: state.breaks.slots.map((s) => (s.id === slotId ? { ...s, routineId } : s)),
      },
    });
  },

  /**
   * Gives the blocks of the old schedule a routine to live in.
   *
   * Blocks were once a single schedule with one switch and one set of days,
   * and that switch is no longer anywhere on screen. Rather than leave those
   * blocks governed by something invisible, they are adopted into a routine
   * carrying exactly what governed them before: the schedule's own enabled
   * state and its own days. Nothing starts or stops firing because of this.
   *
   * Runs once — the second call finds nothing without a routine and returns
   * null — so it is safe to call on every mount of the screen.
   */
  adoptBlocks(label: string): Routine | null {
    const orphans = state.breaks.slots.filter((s) => !s.routineId);
    if (orphans.length === 0) return null;

    const every = state.breaks.days.length === 0 || state.breaks.days.length === 7;
    const routine: Routine = {
      id: id(),
      label,
      enabled: state.breaks.enabled,
      ...(every ? {} : { days: [...state.breaks.days] }),
    };
    const taken = new Set(orphans.map((s) => s.id));
    commit({
      ...state,
      routines: [...state.routines, routine],
      breaks: {
        ...state.breaks,
        slots: state.breaks.slots.map((s) =>
          taken.has(s.id) ? { ...s, routineId: routine.id } : s,
        ),
      },
    });
    return routine;
  },

  /**
   * Puts every trigger that belongs to no routine into one.
   *
   * A trigger outside a routine was a moment filed nowhere: nothing in the app
   * drew it — the Triggers screen lists triggers under the routine that holds
   * them and has no heading for the rest — while it went on firing. So the one
   * kind of thing that decides when a question is asked was also the one kind
   * you could not find to change or switch off.
   *
   * The holding routine must be switched on and run every day, and is made
   * that way if it does not already exist. That is not a preference, it is the
   * only shape that leaves the triggers firing exactly as they did: a trigger
   * in no routine answers to itself alone, and one in a routine answers to the
   * routine too — so adopting them into a routine that was off, or that ran on
   * weekdays, would silence reminders as a side effect of tidying them up. See
   * `triggerLive`.
   *
   * Runs once — the second call finds nothing ungrouped and returns null — so
   * it is safe on every mount.
   */
  adoptTriggers(label: string): Routine | null {
    const orphans = state.triggers.filter((t) => !t.routineId);
    if (orphans.length === 0) return null;

    const usable = state.routines.find(
      (r) => r.label === label && r.enabled && (r.days === undefined || r.days.length === 7),
    );
    const routine: Routine = usable ?? { id: id(), label, enabled: true };
    const taken = new Set(orphans.map((t) => t.id));

    commit({
      ...state,
      routines: usable ? state.routines : [...state.routines, routine],
      triggers: state.triggers.map((t) =>
        taken.has(t.id) ? { ...t, routineId: routine.id } : t,
      ),
    });
    return routine;
  },

  /** Moves a trigger into a routine, or out of the one it is in. */
  setTriggerRoutine(triggerId: string, routineId: string | undefined) {
    commit({
      ...state,
      triggers: state.triggers.map((t) => (t.id === triggerId ? { ...t, routineId } : t)),
    });
  },

  // ── templates ─────────────────────────────────────────────────────────

  /**
   * A named interview, made by naming it.
   *
   * Empty rather than pre-filled with a question: a template with one blank
   * step reads as a template with a step, and the list of them is read by the
   * count. Nothing is scheduled here — see `Template` for why this is not an
   * `Ask`.
   */
  // ── automations ─────────────────────────────────────────────────────────

  /**
   * Writes a rule. Off is not offered: a rule made and left switched off is a
   * form filled in for nothing, and the switch on its row is one tap away.
   */
  addAutomation(automation: Omit<Automation, 'id' | 'enabled'>): Automation | null {
    const label = automation.label.trim();
    if (!label) return null;
    const made: Automation = { ...automation, label, id: id(), enabled: true };
    commit({ ...state, automations: [...(state.automations ?? []), made] });
    return made;
  },

  updateAutomation(automationId: string, patch: Partial<Omit<Automation, 'id'>>) {
    commit({
      ...state,
      automations: (state.automations ?? []).map((a) =>
        a.id === automationId ? { ...a, ...patch } : a,
      ),
    });
  },

  /**
   * Deletes a rule, and forgets that it ever ran.
   *
   * The record of a rule firing is only ever read to stop it firing twice, so
   * once the rule is gone those ids are a list of days keyed to nothing. What
   * the rule *wrote* is untouched: those are entries in the journal, made by a
   * rule but no longer belonging to it, and deleting a rule is not a licence to
   * delete a fortnight of records.
   */
  removeAutomation(automationId: string) {
    const runs: Record<string, string[]> = {};
    for (const [date, ids] of Object.entries(state.automationRuns ?? {})) {
      const left = ids.filter((runId) => runId !== automationId);
      if (left.length > 0) runs[date] = left;
    }
    commit({
      ...state,
      automations: (state.automations ?? []).filter((a) => a.id !== automationId),
      automationRuns: runs,
    });
  },

  /**
   * Applies everything a rule decided, and marks each one done.
   *
   * The marks go down *first*, before a single entry is filed. The two orders
   * fail differently and only one of them fails safely: mark last, and an app
   * closed mid-run fires the whole set again on the next foreground, which
   * puts a duplicate in the journal every time — and the app syncs and
   * re-evaluates on every foreground, so that is not a rare crash, it is a
   * loop. Mark first, and the same interruption costs one line that never got
   * written. A missing entry is a thing you can notice and add; a journal
   * quietly filling with copies of itself is not.
   *
   * Returns how many fired, so the caller can say so.
   */
  runAutomations(date: string, due: AutomationDue[]): number {
    if (due.length === 0) return 0;

    commit({
      ...state,
      automationRuns: {
        ...(state.automationRuns ?? {}),
        [date]: [...(state.automationRuns?.[date] ?? []), ...due.map((d) => d.automation.id)],
      },
    });

    for (const { automation, said } of due) {
      // A rule that raises a question writes nothing itself: what it does is
      // put the question in front of you, and your answer is the record.
      if (automation.then.kind !== 'entry') continue;
      const tagIds = automation.tagIds?.length ? automation.tagIds : undefined;
      // Nobody was there. The words were decided when the rule was written and
      // the app filed them on a foreground the person never saw, which is the
      // one provenance worth marking loudest — see `EntrySource`.
      const by = 'rule' as const;
      switch (automation.then.type) {
        case 'meal':
          actions.addMeal(said, undefined, date, tagIds, undefined, undefined, by);
          break;
        case 'task':
          actions.addTask(said, date, tagIds, undefined, undefined, undefined, by);
          break;
        case 'meeting':
          actions.addMeeting(said, date, tagIds, undefined, undefined, by);
          break;
        // An idea is the fallback as well as a kind of its own — the same rule
        // `fileEntry` follows, and for the same reason.
        default:
          actions.addIdea(said, date, tagIds, undefined, undefined, undefined, by);
      }
    }

    return due.length;
  },

  addTemplate(label: string): Template | null {
    const name = label.trim();
    if (!name) return null;
    const template: Template = { id: id(), label: name, questions: [] };
    commit({ ...state, templates: [...state.templates, template] });
    return template;
  },

  updateTemplate(templateId: string, patch: Partial<Omit<Template, 'id'>>) {
    commit({
      ...state,
      templates: state.templates.map((t) => (t.id === templateId ? { ...t, ...patch } : t)),
    });
  },

  /**
   * Deletes a template, and lets go of any seat that was asking it.
   *
   * The binding has to go rather than dangle: a seat pointed at a template
   * that no longer exists opens the microphone anyway — see `seatTemplate` —
   * but it does so while the settings still say it asks something, which is a
   * screen disagreeing with the dial. Cleared here, the seat reads as what it
   * now is, and goes back to following its own name.
   */
  removeTemplate(templateId: string) {
    const seatTemplates = { ...(state.dial.seatTemplates ?? {}) };
    for (const [key, choice] of Object.entries(seatTemplates)) {
      if (choice === templateId) delete seatTemplates[key];
    }
    commit({
      ...state,
      templates: state.templates.filter((t) => t.id !== templateId),
      dial: { ...state.dial, seatTemplates },
    });
  },

  /** Adds one question to the end of a template's spine. */
  addTemplateQuestion(templateId: string, question: string) {
    const asked = question.trim();
    if (!asked) return;
    commit({
      ...state,
      templates: state.templates.map((t) =>
        t.id === templateId ? { ...t, questions: [...t.questions, asked] } : t,
      ),
    });
  },

  /**
   * Rewords one question, or takes it out when the new wording is nothing.
   *
   * Clearing a question is how it is deleted: the row is a text field, and a
   * field you have emptied has been emptied on purpose. A separate ✕ on every
   * step would be a second control saying the same thing.
   */
  setTemplateQuestion(templateId: string, at: number, question: string) {
    const asked = question.trim();
    commit({
      ...state,
      templates: state.templates.map((t) =>
        t.id === templateId
          ? {
              ...t,
              questions: asked
                ? t.questions.map((q, i) => (i === at ? asked : q))
                : t.questions.filter((_, i) => i !== at),
            }
          : t,
      ),
    });
  },

  /** Moves one question up or down its spine — the order is the interview. */
  moveTemplateQuestion(templateId: string, at: number, by: -1 | 1) {
    const template = state.templates.find((t) => t.id === templateId);
    if (!template) return;
    const to = at + by;
    if (to < 0 || to >= template.questions.length) return;
    const questions = [...template.questions];
    [questions[at], questions[to]] = [questions[to], questions[at]];
    commit({
      ...state,
      templates: state.templates.map((t) => (t.id === templateId ? { ...t, questions } : t)),
    });
  },

  // ── tags ──────────────────────────────────────────────────────────────

  /**
   * A label of the user's own. Duplicate names are refused rather than merged:
   * two tags reading "knowledge" are indistinguishable in a list, and picking
   * the wrong one is a mistake with no visible symptom.
   */
  addTag(
    label: string,
    icon: string,
    color: string,
    parentId?: string,
    kind?: TagKind,
    scope: TagScope = 'question',
  ): Tag | null {
    const name = label.trim();
    if (!name) return null;
    // Per vocabulary, not across both: a routine called Work and a question
    // filed under Work are different words about different things, and
    // refusing the second because the first exists would be the two pools
    // still being one.
    if (
      tagsIn(state.tags, scope).some((t) => t.label.toLowerCase() === name.toLowerCase())
    ) {
      return null;
    }

    const tagKind: TagKind = kind ?? (icon === 'box' || icon === 'folder' ? 'category' : 'tag');
    const tag: Tag = {
      id: id(),
      label: name,
      icon,
      color,
      kind: tagKind,
      ...(parentId ? { parentId } : {}),
      ...(scope !== 'question' ? { scope } : {}),
    };
    commit({ ...state, tags: [...state.tags, tag] });
    return tag;
  },

  /**
   * Refuses a parent that would make a loop.
   *
   * Dragging a tag under one of its own descendants is an easy mistake and an
   * expensive one: every walk of the tree afterwards runs forever. Checked
   * here, once, rather than defended against in each place that reads it.
   */
  updateTag(tagId: string, patch: Partial<Omit<Tag, 'id'>>) {
    if (patch.parentId) {
      if (patch.parentId === tagId) return;
      let walk: string | undefined = patch.parentId;
      const seen = new Set<string>();
      while (walk && !seen.has(walk)) {
        if (walk === tagId) return;
        seen.add(walk);
        walk = state.tags.find((t) => t.id === walk)?.parentId;
      }
    }
    commit({
      ...state,
      tags: state.tags.map((t) => (t.id === tagId ? { ...t, ...patch } : t)),
    });
  },

  /**
   * Puts a tag on a question or a trigger, or takes it off.
   *
   * Written onto the question or the trigger rather than held as a list on the
   * tag, so everything that wears a tag wears it the same way — a meal, an
   * idea and a question all carry `tagIds`, and a screen showing one never has
   * to know which direction the link was made from.
   */
  /**
   * A tag on a question, trigger, or one of the two daily reminders.
   */
  toggleTagOn(
    target: { kind: 'ask' | 'trigger' | 'reminder' | 'routine'; id: string },
    tagId: string,
  ) {
    const put = (ids: string[] | undefined) =>
      (ids ?? []).includes(tagId)
        ? (ids ?? []).filter((existing) => existing !== tagId)
        : [...(ids ?? []), tagId];

    if (target.kind === 'reminder') {
      // The two daily reminders are not records with ids of their own, so the
      // id here is which one — 'morning' or 'evening'.
      const key = target.id === 'evening' ? 'eveningTagIds' : 'morningTagIds';
      commit({ ...state, reminders: { ...state.reminders, [key]: put(state.reminders[key]) } });
      return;
    }

    if (target.kind === 'trigger') {
      commit({
        ...state,
        triggers: state.triggers.map((trigger) =>
          trigger.id === target.id ? { ...trigger, tagIds: put(trigger.tagIds) } : trigger,
        ),
      });
      return;
    }

    if (target.kind === 'routine') {
      commit({
        ...state,
        routines: state.routines.map((routine) =>
          routine.id === target.id ? { ...routine, tagIds: put(routine.tagIds) } : routine,
        ),
      });
      return;
    }

    commit({
      ...state,
      asks: state.asks.map((a) => (a.id === target.id ? { ...a, tagIds: put(a.tagIds) } : a)),
    });
  },

  /** Puts a tag on a saved journal record or place, or removes it. */
  toggleTagOnEntry(
    target: { kind: 'meal' | 'person' | 'idea' | 'task' | 'meeting' | 'place'; id: string },
    tagId: string,
  ) {
    const toggle = (ids: string[] | undefined) => {
      const next = (ids ?? []).includes(tagId)
        ? (ids ?? []).filter((existing) => existing !== tagId)
        : [...(ids ?? []), tagId];
      return next.length ? next : undefined;
    };

    switch (target.kind) {
      case 'meal':
        commit({ ...state, meals: state.meals.map((item) => item.id === target.id ? { ...item, tagIds: toggle(item.tagIds) } : item) });
        break;
      case 'person':
        commit({ ...state, people: state.people.map((item) => item.id === target.id ? { ...item, tagIds: toggle(item.tagIds) } : item) });
        break;
      case 'idea':
        commit({ ...state, ideas: state.ideas.map((item) => item.id === target.id ? { ...item, tagIds: toggle(item.tagIds) } : item) });
        break;
      case 'task':
        commit({ ...state, tasks: state.tasks.map((item) => item.id === target.id ? { ...item, tagIds: toggle(item.tagIds) } : item) });
        break;
      case 'meeting':
        commit({ ...state, meetings: state.meetings.map((item) => item.id === target.id ? { ...item, tagIds: toggle(item.tagIds) } : item) });
        break;
      case 'place':
        commit({ ...state, places: state.places.map((item) => item.id === target.id ? { ...item, tagIds: toggle(item.tagIds) } : item) });
        break;
    }
  },

  /**
   * Puts a label on a question, or takes it off — from the label's side.
   *
   * The Tags screen assigns one label to many questions; the Questions screen
   * gives one question many labels. Same link, opposite directions, and the
   * rule that keeps them agreeing lives here rather than in either screen.
   *
   * A label is a category or a tag depending only on where it sits, so this
   * has to decide which is being assigned:
   *
   * - A **category** is the heading the question files under, and a question
   *   has one. Assigning replaces whatever it had; the tags go with it, since
   *   they belonged to the old heading and the Questions screen would no
   *   longer be drawing them to take them off.
   * - A **tag** is one of many, and it only means anything inside its own
   *   category — so putting one on a question files that question under its
   *   category too. Without that, a tag from Learn could land on a question
   *   filed under Health, where nothing would ever draw it again: the
   *   Questions screen offers a category's own tags, and that is the whole
   *   point of the two levels.
   */
  toggleAskLabel(askId: string, tagId: string) {
    const ask = state.asks.find((a) => a.id === askId);
    const tag = state.tags.find((t) => t.id === tagId);
    if (!ask || !tag) return;

    if (isCategory(state.tags, tag)) {
      const patch: Partial<Ask> = { categoryId: ask.categoryId === tagId ? undefined : tagId };
      const next = {
        ...state,
        asks: state.asks.map((a) => (a.id === askId ? { ...a, ...patch } : a)),
      };
      commit({ ...next, asks: settleAsks(next) });
      return;
    }

    const existing = ask.tagIds ?? [];
    const nextTagIds = existing.includes(tagId)
      ? existing.filter((id) => id !== tagId)
      : [...existing, tagId];

    const patch: Partial<Ask> = { tagIds: nextTagIds };
    const next = {
      ...state,
      asks: state.asks.map((a) => (a.id === askId ? { ...a, ...patch } : a)),
    };
    commit({ ...next, asks: settleAsks(next) });
  },

  /**
   * Removing a parent promotes its children rather than deleting them.
   *
   * Losing "Work" should not silently take "Deep work" with it — the child is
   * a label the user made on its own terms, and it survives its grouping.
   */
  removeTag(tagId: string) {
    commit({
      ...state,
      tags: state.tags
        .filter((t) => t.id !== tagId)
        .map((t) => (t.parentId === tagId ? { ...t, parentId: undefined } : t)),
      // A question filed under a category that no longer exists is
      // uncategorised, said here rather than left for every reader to work out
      // from a dangling id. Its own tags are untouched: `tagIds` is cleaned by
      // the same rule wherever it is read.
      asks: state.asks.map((a) => (a.categoryId === tagId ? { ...a, categoryId: undefined } : a)),
      // Trigger context is copied to future answers, so remove the deleted
      // label here as well as filtering it at prompt-build time. This keeps
      // the editor honest when a tag is removed and recreated later.
      triggers: state.triggers.map((trigger) => {
        if (!trigger.tagIds?.includes(tagId)) return trigger;
        const tagIds = trigger.tagIds.filter((t) => t !== tagId);
        if (tagIds.length > 0) return { ...trigger, tagIds };
        const { tagIds: _removed, ...withoutTags } = trigger;
        return withoutTags;
      }),
    });
  },

  /**
   * Puts a question on every block of one routine, and on no others.
   *
   * Assignment rather than a toggle, because this is what "ask this during my
   * workday" means: the whole routine, not a block of it picked out by hand.
   * A routine has no single time of its own — its blocks are its times — so
   * the only honest reading of putting a question on one is putting it on each
   * of them.
   *
   * Idempotent, and it clears the question off the blocks of every other
   * routine on the way past: moving a question from Workday to Weekend has to
   * take it off the Workday blocks too, or it ends up asked by both.
   *
   * Passing no routine takes it off every block, which is what choosing a
   * different way to be asked does to a question that used to run on one.
   */
  setAskOnRoutineBlocks(askIdToSet: string, routineId?: string, slotIds?: string[]) {
    commit({
      ...state,
      breaks: {
        ...state.breaks,
        slots: state.breaks.slots.map((slot) => {
          const current = slot.askIds ?? [];
          // `slotIds` narrows the routine to some of its blocks. Absent means
          // all of them, which is what this did before a question could belong
          // to one moment of a routine rather than to the routine itself.
          const wanted =
            !!routineId &&
            slot.routineId === routineId &&
            (slotIds === undefined || slotIds.includes(slot.id));
          if (wanted === current.includes(askIdToSet)) return slot;
          const askIds = wanted
            ? [...current, askIdToSet]
            : current.filter((a) => a !== askIdToSet);
          // Dropped rather than stored empty, matching toggleAskOnBlock: a
          // block that asks nothing looks like every block written before
          // blocks could ask anything.
          if (askIds.length === 0) {
            const { askIds: _gone, ...without } = slot;
            return without;
          }
          return { ...slot, askIds };
        }),
      },
    });
  },

  /**
   * Puts a question on a block of a routine, or takes it off.
   *
   * The block equivalent of `toggleAskOnTrigger`, and deliberately the same
   * shape: both are a moment that raises questions, and a caller should not
   * have to know which of the two it is holding to say "ask this then".
   */
  toggleAskOnBlock(slotId: string, askIdToToggle: string) {
    commit({
      ...state,
      breaks: {
        ...state.breaks,
        slots: state.breaks.slots.map((slot) => {
          if (slot.id !== slotId) return slot;
          const current = slot.askIds ?? [];
          const askIds = current.includes(askIdToToggle)
            ? current.filter((a) => a !== askIdToToggle)
            : [...current, askIdToToggle];
          // Dropped rather than stored empty, so a block that asks nothing
          // looks like every block written before blocks could ask anything.
          if (askIds.length === 0) {
            const { askIds: _gone, ...without } = slot;
            return without;
          }
          return { ...slot, askIds };
        }),
      },
    });
  },

  removeAsk(askId: string) {
    const next = { ...state, asks: state.asks.filter((a) => a.id !== askId) };
    commit({ ...next, asks: settleAsks(next) });
  },
};

/**
 * Resolved times written back onto the questions that were anchored, then
 * sorted by them.
 *
 * `time` on an anchored question is its fallback, and holding it equal to
 * whatever the anchor last came to is what makes deleting an anchor harmless:
 * the question carries on being asked at the moment it already had, as a plain
 * clock time, rather than snapping back to whenever it was first written. One
 * rule here covers every way an anchor can disappear — a deleted break, a
 * deleted question — without each deletion having to know who was hanging off
 * it.
 *
 * A moved lunch leaves those fallbacks a little stale until the next edit,
 * which costs nothing: the times the app *acts* on are resolved on read.
 */
function settleAsks(next: State): Ask[] {
  const times = askTimes(next);
  return next.asks
    .map((ask) => (ask.anchor && times[ask.id] ? { ...ask, time: times[ask.id] } : ask))
    .sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
}


// ── derived ─────────────────────────────────────────────────────────────

// Every accessor is date-scoped so the calendar can ask about any day; the
// today* wrappers are just the common case.

export function nightFor(s: State, date: string): Night | undefined {
  return s.nights.find((n) => n.date === date);
}

export function metricsFor(s: State, date: string): DayMetrics | undefined {
  return s.metrics[date];
}

export const todayMetrics = (s: State) => metricsFor(s, dayKey());

/**
 * Water for a day: whichever source says more.
 *
 * Adding them would double-count a glass logged here and also written to
 * Health Connect by another app, and there is no way to tell those apart.
 */
export function hydrationFor(s: State, date: string): number {
  return Math.max(s.hydration[date] ?? 0, metricsFor(s, date)?.hydration ?? 0);
}

export function emotionsFor(s: State, date: string): string[] {
  return s.emotions[date] ?? [];
}

/** A day's visits, in the order they happened. */
export function feelFor(s: State, date: string): DayFeel {
  return s.feels[date] ?? {};
}

/** A day's trips, in the order they happened. */
export function tripsFor(s: State, date: string): Trip[] {
  return s.trips.filter((t) => t.date === date).sort((a, b) => a.start.localeCompare(b.start));
}

export function visitsFor(s: State, date: string): Visit[] {
  return s.visits.filter((v) => v.date === date).sort((a, b) => a.arrived.localeCompare(b.arrived));
}

export function mealsFor(s: State, date: string) {
  return s.meals
    .filter((m) => m.date === date)
    .sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
}

export function meetingsFor(s: State, date: string) {
  return s.meetings
    .filter((m) => m.date === date)
    .sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
}

export function peopleFor(s: State, date: string) {
  return s.people
    // A day answered "Nobody" is a day with nobody on it — see `someone`.
    .filter((p) => p.date === date && someone(p))
    .sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
}

/** Follow-ups whose moment has arrived, oldest acquaintance first. */
/**
 * Nobody is not somebody to follow up with.
 *
 * Checked on the way out as well as on the way in, because the records already
 * written carry the nudge that should never have been armed — and a fix that
 * only helps journals started after it is not a fix. See `isNilAnswer`.
 */
const someone = (p: Person) => !isNilAnswer(p.note) && !isNilAnswer(p.name);

export function dueFollowUps(s: State, now: number = Date.now()): Person[] {
  return s.people
    .filter((p) => someone(p) && !p.followedUp && p.followUpAt !== null && p.followUpAt <= now)
    .sort((a, b) => (a.followUpAt ?? 0) - (b.followUpAt ?? 0));
}

/** Follow-ups still ahead of us — what the People section counts as open. */
export function openFollowUps(s: State, now: number = Date.now()): Person[] {
  return s.people.filter(
    (p) => someone(p) && !p.followedUp && p.followUpAt !== null && p.followUpAt > now,
  );
}

export function tasksFor(s: State, date: string) {
  return s.tasks.filter((t) => tsDay(t.ts) === date);
}

export function ideasFor(s: State, date: string) {
  return s.ideas.filter((i) => tsDay(i.ts) === date);
}

export const todayNight = (s: State) => nightFor(s, dayKey());
export const todayEmotions = (s: State) => emotionsFor(s, dayKey());
export const todayMeals = (s: State) => mealsFor(s, dayKey());
export const todayMeetings = (s: State) => meetingsFor(s, dayKey());
export const todayPeople = (s: State) => peopleFor(s, dayKey());

/** Prompt ids already skipped or answered today. */
export const answeredOn = (s: State, date: string) => s.answered[date] ?? [];
export const answeredToday = (s: State) => answeredOn(s, dayKey());

/** Every meeting, ordered by time — group by day for display. */
export function meetingsByTime(s: State): Meeting[] {
  return [...s.meetings].sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
}

/** Ideas and tasks carry an epoch; the log needs a calendar day. */
export function tsDay(ts: number): string {
  return dayKey(new Date(ts));
}

export function nextMeeting(s: State): Meeting | undefined {
  const now = minutesOfDay(clockNow());
  const today = todayMeetings(s);
  return today.find((m) => !m.attended && minutesOfDay(m.time) >= now) ?? today.find((m) => !m.attended);
}

/**
 * Productivity score. Returns null when there is nothing to score — the
 * dashboard shows "Awaiting data" rather than a fabricated zero.
 */
export function productivityScore(s: State): number | null {
  const meetings = todayMeetings(s);
  const hasSignal = s.tasks.length > 0 || meetings.length > 0 || s.projects.length > 0;
  if (!hasSignal) return null;

  const taskRatio = s.tasks.length ? s.tasks.filter((t) => t.done).length / s.tasks.length : 0;
  const meetingRatio = meetings.length ? meetings.filter((m) => m.attended).length / meetings.length : 0;
  const projectRatio = s.projects.length
    ? s.projects.reduce((sum, p) => sum + p.progress, 0) / (s.projects.length * 100)
    : 0;

  const weights = [
    [taskRatio, s.tasks.length ? 40 : 0],
    [meetingRatio, meetings.length ? 25 : 0],
    [projectRatio, s.projects.length ? 35 : 0],
  ] as const;
  const totalWeight = weights.reduce((sum, [, w]) => sum + w, 0);
  if (!totalWeight) return null;

  const raw = weights.reduce((sum, [ratio, w]) => sum + ratio * w, 0) / totalWeight;
  return Math.round(raw * 100);
}

/** Personal completion: sleep logged, a mood tagged, a meal recorded. */
export function personalCompletionFor(s: State, date: string): number {
  const rituals = [
    !!nightFor(s, date),
    emotionsFor(s, date).length > 0,
    mealsFor(s, date).length > 0,
  ];
  return rituals.filter(Boolean).length / rituals.length;
}

export const personalCompletion = (s: State) => personalCompletionFor(s, dayKey());

/**
 * Professional activity for a day: how much was filed, not how well it went.
 *
 * Deliberately a volume rather than a score. The gauge on the horizon screen
 * folds in project progress, which has no per-day history — reusing that
 * number on a calendar cell would imply a record the app does not keep.
 */
export function entryCountFor(s: State, date: string): number {
  return meetingsFor(s, date).length + tasksFor(s, date).length + ideasFor(s, date).length;
}
