import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useSyncExternalStore } from 'react';
import { askTimes } from './lib/asks';
import { clockNow, dayKey, daysAgo, epochAt, fromMinutes, inDaysAt, minutesOfDay } from './lib/date';
import type { SpokenEntry } from './lib/extract';
import { personName } from './lib/people';
import { isUuid, uuid } from './lib/uuid';
import { DEFAULT_BREAKS, DEFAULT_DIAL, DEFAULT_GOALS, DEFAULT_REMINDERS, DEFAULT_SLEEP_SYNC, GLASS_ML, isCategory, type Ask, type AskAnchor, type BlockKind, type BreakSchedule, type Routine, type DialSettings, MAX_DIAL_BASICS, type Place, type PlaceKind, type Trigger, type TriggerWhen, type BreakSlot, type EntryType, type Idea, type Meal, type MealKind, type Task, type DayMetrics, type Goals, type Meeting, type Night, type Person, type Reminders, type SleepSync, type State, type Tag, type TagKind, type Visit, type DayFeel, type Trip } from './types';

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
  goals: DEFAULT_GOALS,
  hydration: {},
  breaks: DEFAULT_BREAKS,
  asks: [],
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
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function commit(next: State) {
  state = next;
  emit();
  if (!scope) return;
  AsyncStorage.setItem(keyFor(scope), JSON.stringify(next)).catch(() => {
    /* a failed write only costs the user this session's persistence */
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

  try {
    const raw = await AsyncStorage.getItem(keyFor(nextScope));
    state = raw ? migrateIds({ ...EMPTY, ...JSON.parse(raw) }) : EMPTY;
  } catch {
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
 * pull never merges. The commit writes it straight to disk, so the download
 * survives even if the app is closed before anything else happens.
 */
export function applyPulled(pulled: Partial<State>) {
  commit(migrateIds({ ...EMPTY, ...pulled }));
}

/** Whether this journal has anything in it — the test a pull is gated on. */
export function isEmptyJournal(s: State = state): boolean {
  return (
    s.nights.length === 0 &&
    s.meals.length === 0 &&
    s.people.length === 0 &&
    s.ideas.length === 0 &&
    s.tasks.length === 0 &&
    s.meetings.length === 0 &&
    s.projects.length === 0 &&
    s.asks.length === 0 &&
    s.places.length === 0 &&
    s.triggers.length === 0 &&
    Object.keys(s.metrics).length === 0 &&
    Object.keys(s.emotions).length === 0 &&
    Object.keys(s.hydration).length === 0
  );
}

/** Drops the in-memory journal without touching what is on disk. */
export function unloadStore() {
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
 */
const dayOf = (on?: string) => on ?? dayKey();
const momentOf = (on?: string) => (on ? epochAt(on, '12:00') : Date.now());
const clockOf = (on?: string) => (on ? '12:00' : clockNow());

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
    const nights = state.nights.filter((n) => n.date !== date).concat(night);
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
    const nights = state.nights.filter((n) => !replaced.has(n.date)).concat(fresh);
    nights.sort((a, b) => a.date.localeCompare(b.date));
    commit({ ...state, nights: nights.slice(-60) });
  },

  /**
   * Files what the watch measured. Last read wins, per day.
   *
   * Unlike nights, there is nothing to protect here: none of these numbers can
   * be entered by hand, so a fresh read is always the better copy of the same
   * measurement — a day re-read after the watch finished syncing should replace
   * the partial version, not be discarded as a duplicate.
   */
  importMetrics(incoming: DayMetrics[]) {
    if (incoming.length === 0) return;
    const metrics = { ...state.metrics };
    for (const day of incoming) metrics[day.date] = day;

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

  addMeal(text: string, kind?: MealKind, on?: string, tagIds?: string[], routineId?: string) {
    const meal: Meal = {
      id: id(),
      date: dayOf(on),
      time: clockOf(on),
      text,
      kind,
      // Omitted rather than stored empty, so an untagged record looks the same
      // as every record filed before tags existed.
      ...(tagIds?.length ? { tagIds } : {}),
      ...(routineId ? { routineId } : {}),
    };
    commit({ ...state, meals: [...state.meals, meal] });
  },

  addIdea(text: string, on?: string, tagIds?: string[], routineId?: string) {
    const idea: Idea = {
      id: id(),
      ts: momentOf(on),
      text,
      ...(tagIds?.length ? { tagIds } : {}),
      ...(routineId ? { routineId } : {}),
    };
    commit({ ...state, ideas: [idea, ...state.ideas] });
  },

  updateIdea(ideaId: string, text: string) {
    commit({
      ...state,
      ideas: state.ideas.map((i) => (i.id === ideaId ? { ...i, text } : i)),
    });
  },

  addTask(text: string, on?: string, tagIds?: string[], routineId?: string) {
    const task: Task = {
      id: id(),
      ts: momentOf(on),
      text,
      done: false,
      ...(tagIds?.length ? { tagIds } : {}),
      ...(routineId ? { routineId } : {}),
    };
    commit({ ...state, tasks: [task, ...state.tasks] });
  },

  toggleTask(taskId: string) {
    commit({
      ...state,
      tasks: state.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
    });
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
  ): Person {
    const person: Person = {
      id: id(),
      date: dayOf(on),
      time: clockOf(on),
      name: personName(text),
      note: text.trim(),
      followUpAt: followUpDays > 0 ? inDaysAt(followUpDays, '10:00') : null,
      followedUp: false,
      reminderId: null,
      ...(tagIds?.length ? { tagIds } : {}),
      ...(routineId ? { routineId } : {}),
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

  addMeeting(text: string, on?: string, tagIds?: string[], routineId?: string) {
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
    const meetings = [
      ...state.meetings,
      {
        id: id(),
        date: dayOf(on),
        time,
        title,
        attended: false,
        ...(tagIds?.length ? { tagIds } : {}),
        ...(routineId ? { routineId } : {}),
      },
    ];
    meetings.sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
    commit({ ...state, meetings });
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
   * Returns the people it created so the caller can arm their follow-ups —
   * scheduling a notification is not the store's job.
   */
  saveSpoken(entries: SpokenEntry[]): Person[] {
    if (entries.length === 0) return [];

    let next = state;
    const met: Person[] = [];

    for (const entry of entries) {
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
            id: id(),
            date: entry.date,
            time: entry.time,
            text: entry.text,
            kind: entry.kind,
          };
          next = { ...next, meals: [...next.meals, meal] };
          break;
        }

        case 'person': {
          const days = next.reminders.followUpDays;
          const person: Person = {
            id: id(),
            date: entry.date,
            time: entry.time,
            name: personName(entry.text),
            note: entry.text,
            followUpAt: days > 0 ? inDaysAt(days, '10:00') : null,
            followedUp: false,
            reminderId: null,
          };
          met.push(person);
          next = { ...next, people: [person, ...next.people] };
          break;
        }

        case 'idea':
          next = { ...next, ideas: [{ id: id(), ts: entry.ts, text: entry.text }, ...next.ideas] };
          break;

        case 'task':
          next = {
            ...next,
            tasks: [{ id: id(), ts: entry.ts, text: entry.text, done: false }, ...next.tasks],
          };
          break;

        case 'meeting': {
          const meetings = [
            ...next.meetings,
            { id: id(), date: entry.date, time: entry.time, title: entry.text, attended: false },
          ].sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
          next = { ...next, meetings };
          break;
        }
      }
    }

    commit(next);
    return met;
  },

  setReminders(patch: Partial<Reminders>) {
    commit({ ...state, reminders: { ...state.reminders, ...patch } });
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
      withEmotion?: boolean;
      withEnergy?: boolean;
      options?: string[];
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
      ...(aspects?.withEmotion ? { withEmotion: aspects.withEmotion } : {}),
      ...(aspects?.withEnergy ? { withEnergy: aspects.withEnergy } : {}),
      ...(aspects?.options?.length ? { options: aspects.options } : {}),
    };
    const next = { ...state, asks: [...state.asks, ask] };
    commit({ ...next, asks: settleAsks(next) });
    return ask;
  },

  updateAsk(askId: string, patch: Partial<Omit<Ask, 'id'>>) {
    const next = {
      ...state,
      asks: state.asks.map((a) => (a.id === askId ? { ...a, ...patch } : a)),
    };
    commit({ ...next, asks: settleAsks(next) });
  },

  // ── the capture dial ──────────────────────────────────────────────────

  setDial(patch: Partial<DialSettings>) {
    commit({ ...state, dial: { ...state.dial, ...patch } });
  },

  /**
   * Adds or removes one seat from the inner ring.
   *
   * Full, the new one displaces the oldest rather than being refused: the ring
   * holds three because that is what the arc fits, and a tap that silently does
   * nothing reads as a broken control. Removing the last one is allowed — an
   * empty inner ring is a dial that is only questions, which is a coherent
   * thing to want.
   */
  toggleDialBasic(key: string) {
    const current = state.dial.basics;
    const basics = current.includes(key)
      ? current.filter((k) => k !== key)
      : [...current, key].slice(-MAX_DIAL_BASICS);
    commit({ ...state, dial: { ...state.dial, basics } });
  },

  /** Lets one question onto the outer ring, or takes it off. */
  toggleDialQuestion(promptId: string) {
    const current = state.dial.questionIds ?? [];
    const questionIds = current.includes(promptId)
      ? current.filter((id) => id !== promptId)
      : [...current, promptId];
    commit({ ...state, dial: { ...state.dial, questionIds } });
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

  setFeel(date: string, part: DayFeel) {
    const current = state.feels[date] ?? {};
    const next: DayFeel = { ...current, ...part };
    for (const key of ['mood', 'energy'] as const) {
      if (next[key] === undefined) delete next[key];
    }
    commit({ ...state, feels: { ...state.feels, [date]: next } });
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
  arriveAt(place: Place, at: Date = new Date()) {
    const date = dayKey(at);
    const open = state.visits.find((v) => v.placeId === place.id && !v.left);
    if (open) return;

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
    const open = state.visits.find((v) => v.placeId === placeId && !v.left);
    if (!open) return;
    commit({
      ...state,
      visits: state.visits.map((v) => (v.id === open.id ? { ...v, left: clockNow(at) } : v)),
    });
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
   * Drops a routine and lets its triggers go free.
   *
   * Not delete: a routine is a grouping over triggers that exist in their own
   * right, and losing "Workday" should cost you the switch, not the six things
   * it was switching. They come back as ungrouped, still carrying their own
   * enabled state — which is the state they had before anyone grouped them.
   */
  removeRoutine(routineId: string) {
    commit({
      ...state,
      routines: state.routines.filter((r) => r.id !== routineId),
      triggers: state.triggers.map((t) =>
        t.routineId === routineId ? { ...t, routineId: undefined } : t,
      ),
      // The blocks go with it. Unlike a trigger, a block has no life outside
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

  /** Moves a trigger into a routine, or out of the one it is in. */
  setTriggerRoutine(triggerId: string, routineId: string | undefined) {
    commit({
      ...state,
      triggers: state.triggers.map((t) => (t.id === triggerId ? { ...t, routineId } : t)),
    });
  },

  // ── tags ──────────────────────────────────────────────────────────────

  /**
   * A label of the user's own. Duplicate names are refused rather than merged:
   * two tags reading "knowledge" are indistinguishable in a list, and picking
   * the wrong one is a mistake with no visible symptom.
   */
  addTag(label: string, icon: string, color: string, parentId?: string, kind?: TagKind): Tag | null {
    const name = label.trim();
    if (!name) return null;
    if (state.tags.some((t) => t.label.toLowerCase() === name.toLowerCase())) return null;

    const tagKind: TagKind = kind ?? (icon === 'box' || icon === 'folder' ? 'category' : 'tag');
    const tag: Tag = {
      id: id(),
      label: name,
      icon,
      color,
      kind: tagKind,
      ...(parentId ? { parentId } : {}),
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
    .filter((p) => p.date === date)
    .sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
}

/** Follow-ups whose moment has arrived, oldest acquaintance first. */
export function dueFollowUps(s: State, now: number = Date.now()): Person[] {
  return s.people
    .filter((p) => !p.followedUp && p.followUpAt !== null && p.followUpAt <= now)
    .sort((a, b) => (a.followUpAt ?? 0) - (b.followUpAt ?? 0));
}

/** Follow-ups still ahead of us — what the People section counts as open. */
export function openFollowUps(s: State, now: number = Date.now()): Person[] {
  return s.people.filter((p) => !p.followedUp && p.followUpAt !== null && p.followUpAt > now);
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
