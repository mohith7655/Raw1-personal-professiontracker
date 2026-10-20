import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { clockRaised } from './lib/askClock';
import { askTextAt } from './lib/askText';
import { askTimes, asksOnBlock, blockLagMinutes } from './lib/asks';
import { agoLabel, minutesOfDay } from './lib/date';
import { earlyAt, earlyLabel, owedLabel, remindAt } from './lib/deadline';
import { SLOT_GREETING } from './lib/prompts';
import { describe, triggerLive } from './lib/triggers';
import { stopGeofences, syncGeofences } from './places';
import { actions, getState } from './store';
import { BLOCK_VERB, type BreakSlot, type Dated, type Person, type State } from './types';

/**
 * Local notifications — the app's only voice outside itself.
 *
 * Daily check-ins, questions, routines, time and place triggers, follow-ups and
 * deadlines all arrive through this queue. A user-created hour stays with its
 * question, while a follow-up or deadline stays with its saved record so it
 * can be taken back when that record changes.
 *
 * Everything here is best-effort. Permission may be refused, the platform may
 * not support scheduling (web), and none of that is allowed to break a save.
 */

export const REMINDERS_SUPPORTED = Platform.OS !== 'web';

/** Tags our own notifications so cancelling never touches anyone else's. */
export type Payload =
  | { kind: 'check-in'; slot: 'morning' | 'evening' }
  | { kind: 'follow-up'; personId: string }
  | { kind: 'ask'; askId: string }
  /**
   * A routine's block, at the time it reminds you.
   *
   * `resume` is only still in the union so that a notification queued by
   * an older build — the one that fired again when a block's length ran
   * out — is recognised as ours and cancelled with the rest, rather than
   * being left in the tray as somebody else's. Nothing schedules it.
   */
  | { kind: 'break'; slotId: string; phase: 'start' | 'resume' }
  /**
   * A trigger the user built. Place triggers are not scheduled here at all —
   * the OS holds their fence and posts the notification itself, from the
   * background task in `places/arrive.ts`, which stamps this same payload and
   * marks it `via: 'place'` so the rewrite below can tell the two apart.
   */
  | { kind: 'trigger'; triggerId: string; via?: 'place' }
  /**
   * A place's stay timer, going off because the time asked for has run out.
   *
   * Like a place trigger, this is never scheduled here: it is armed by the
   * background task the moment the fence reports an arrival, because that is
   * the only moment anything knows the stay has started. Nothing in this file
   * rewrites it — the rewrites below run on a schedule the journal describes,
   * and a stay that is halfway through is a fact about right now that the
   * journal does not contain. `disableAll` is the exception, and should be:
   * switching reminders off means all of them.
   */
  | { kind: 'stay'; placeId: string }
  /**
   * A deadline coming round, on a task or an idea that was given one.
   *
   * Dated like a follow-up rather than scheduled with the day's reminders: it
   * announces one moment somebody chose, and the rewrites below are about a
   * schedule the journal describes. `resyncAll` re-arms it, so a reinstall or
   * a permission granted late does not lose a deadline that was already set.
   */
  | { kind: 'due'; recordId: string }
  /**
   * The head start on a deadline, for one that was given one.
   *
   * Its own kind rather than a flag on `due`, because the two are cancelled
   * and re-armed independently: taking the early alert off a task leaves its
   * deadline exactly where it was, and a resync has to be able to tell which
   * of the two it is looking at without opening the journal.
   */
  | { kind: 'early'; recordId: string };

/**
 * Kept at the pre-rename id. Android never shows it — the user sees the
 * channel's `name` below — and a new id would register a second channel
 * beside the old one, which only an uninstall clears.
 */
const CHANNEL = 'dual-horizon-reminders';

// Registered at import time, per the platform contract: a notification can
// arrive while the app is foregrounded, and by default it would be swallowed.
if (REMINDERS_SUPPORTED) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

/** Android needs a channel before anything will surface. Safe to re-run. */
export async function configureNotifications(): Promise<void> {
  if (!REMINDERS_SUPPORTED || Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Journal reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: null,
      enableVibrate: true,
    });
  } catch {
    /* an absent channel only costs the reminder, not the app */
  }
}

/**
 * Current permission, asking only if the user has not been asked before.
 * `getPermissionsAsync` first keeps a re-entry from re-prompting.
 */
export async function ensurePermission(): Promise<boolean> {
  if (!REMINDERS_SUPPORTED) return false;
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return true;
    if (!existing.canAskAgain) return false;
    const asked = await Notifications.requestPermissionsAsync();
    return asked.granted;
  } catch {
    return false;
  }
}

/** Launch-time rebuilds may use a grant, but must not open an OS prompt. */
async function permissionGranted(): Promise<boolean> {
  if (!REMINDERS_SUPPORTED) return false;
  try {
    return (await Notifications.getPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * One rewrite at a time.
 *
 * Every sync below is cancel-then-rebuild — read what is queued, cancel ours,
 * schedule the new set — and each of those steps awaits the platform. Nothing
 * held them apart, and they are called from twenty-odd places that fire and
 * forget: every toggle on the Questions screen kicks off three of them without
 * waiting, so two rebuilds of the same kind routinely overlapped.
 *
 * Interleaved, they corrupt each other in both directions. A second run's
 * cancel sweeps up notifications the first run has already created, leaving
 * questions with nothing scheduled; and when the state changed between the two
 * — which is the whole reason the second run exists — the first run's set
 * survives beside the second's, so the old time and the new one both stay
 * armed. That is a notification arriving at an hour the app no longer thinks
 * it should, which is indistinguishable from the app simply getting it wrong.
 *
 * A promise chain rather than a lock: these are idempotent rewrites, so the
 * only requirement is that they do not overlap. A failure is swallowed so one
 * bad rewrite cannot wedge the queue for the rest of the session.
 */
let queue: Promise<unknown> = Promise.resolve();

function serialised<A extends unknown[]>(
  run: (...args: A) => Promise<void>,
): (...args: A) => Promise<void> {
  return (...args: A) => {
    const next = queue.then(() => run(...args)).catch(() => {});
    queue = next;
    return next;
  };
}

// ── daily check-ins ─────────────────────────────────────────────────────

/**
 * Rewrites the two daily check-ins to match the current settings.
 *
 * Scheduling is declarative rather than incremental: ours are cancelled and
 * re-created every time. Two notifications is cheap, and it means a changed
 * time can never leave a stale one behind.
 */
async function runDailyReminders(askPermission = true): Promise<void> {
  if (!REMINDERS_SUPPORTED) return;
  const reminders = getState().reminders;
  try {
    await cancelKind('check-in');
    if (!reminders.enabled || getState().notificationsEnabled === false) return;
    if (!(await (askPermission ? ensurePermission() : permissionGranted()))) return;

    // The titles are whatever these reminders have been named. They used to be
    // "Good morning" and "Before bed", which is a guess about someone's day
    // that the app has no standing to make — a reminder set for 04:00 by
    // someone coming off a night shift should not greet them with a morning.
    await schedule(
      { kind: 'check-in', slot: 'morning' },
      reminders.morningLabel || SLOT_GREETING.morning,
      'How did you sleep, and how are you arriving today?',
      dailyTrigger(reminders.morning),
    );
    await schedule(
      { kind: 'check-in', slot: 'evening' },
      reminders.eveningLabel || SLOT_GREETING.night,
      'Two minutes on how today landed.',
      dailyTrigger(reminders.evening),
    );
  } catch {
    /* leaves the app usable without reminders */
  }
}

function dailyTrigger(hhmm: string): Notifications.DailyTriggerInput {
  const minutes = minutesOfDay(hhmm);
  return {
    type: Notifications.SchedulableTriggerInputTypes.DAILY,
    hour: Math.floor(minutes / 60),
    minute: minutes % 60,
    channelId: CHANNEL,
  };
}

/**
 * The schedules one thing needs, given the days it runs on.
 *
 * Every day is one daily repeat, as before. Anything narrower is one weekly
 * repeat per day, because the platform has no "these four days" trigger — it
 * has DAILY and it has WEEKLY, and a set of days is the second one, several
 * times over. `weekday` is 1–7 with Sunday at 1, where `Date.getDay()` puts
 * Sunday at 0, so the day numbers this app stores are shifted on the way out.
 */
function repeatsFor(
  hhmm: string,
  days: number[] | undefined,
): (Notifications.DailyTriggerInput | Notifications.WeeklyTriggerInput)[] {
  if (!days || days.length === 0 || days.length === 7) return [dailyTrigger(hhmm)];

  const minutes = minutesOfDay(hhmm);
  return days.map((day) => ({
    type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
    weekday: day + 1,
    hour: Math.floor(minutes / 60),
    minute: minutes % 60,
    channelId: CHANNEL,
  }));
}

// ── questions you set up yourself ───────────────────────────────────────

/**
 * Rewrites the user's own timed questions, one daily notification each.
 *
 * Cancel-and-recreate for the same reason the check-ins do it: a question whose
 * time changed must not leave the old time behind, and a handful of daily
 * triggers is cheap. Unlike the check-ins these do not wait on `reminders
 * .enabled` — that switch governs the schedule the app decided on, and these
 * are the ones the user asked for by name.
 *
 * Takes the whole state rather than the questions alone, because a question
 * may be timed relative to a break or a reminder and the resolved time cannot
 * be read off the question by itself. It also means moving lunch reschedules
 * everything hanging off lunch, since the rewrite reads the times fresh.
 */
async function runAsks(state: State, askPermission = true): Promise<void> {
  if (!REMINDERS_SUPPORTED) return;
  state = getState();
  try {
    await cancelKind('ask');
    if (getState().notificationsEnabled === false) return;

    /**
     * A question keeps the time it was given, wherever it is attached.
     *
     * This used to drop any question a live trigger carried, on the grounds
     * that the trigger would announce it — so hanging a question on a moment
     * silently moved its reminder to that moment's clock, and a question
     * written to be asked at eight arrived at whatever hour the trigger ran.
     * The moment now speaks only for the questions with no clock of their own;
     * see `speaksFor`. One question, one reminder, at the time it was given.
     */
    const live = state.asks.filter(
      (ask) =>
        ask.enabled &&
        ask.question.trim().length > 0 &&
        // A question with no clock of its own is announced by whatever does
        // raise it — its routine's block, or its trigger. Scheduling the hour
        // it falls back to would be a daily reminder at a time nobody picked.
        clockRaised(ask),
    );
    if (live.length === 0) return;
    if (!(await (askPermission ? ensurePermission() : permissionGranted()))) return;

    const times = askTimes(state);
    for (const ask of live) {
      // One notification per day it runs on — see `repeatsFor`.
      for (const repeat of repeatsFor(times[ask.id] ?? ask.time, ask.days)) {
        await schedule(
          { kind: 'ask', askId: ask.id },
          // What it asks, not what it is filed as: a notification is the
          // question arriving, and "Work reflection" on the lock screen is a
          // label where a sentence should be. See `askTextAt`.
          askTextAt(state, ask).slice(0, 60),
          'Tap to answer.',
          repeat,
        );
      }
    }
  } catch {
    /* the questions still appear in the check-in; only the push is lost */
  }
}

// ── triggers ────────────────────────────────────────────────────────────

/**
 * Rewrites what the triggers the user built are waiting on.
 *
 * Both halves, because a trigger is one idea with two implementations. A time
 * trigger is a daily notification like any other. A place trigger is a fence
 * the OS holds — nothing is scheduled for it here, and the delay after
 * arriving is applied when the crossing actually happens, because a fence that
 * has not been crossed has no time to schedule against.
 *
 * The fences are rewritten even where notifications are not supported: that
 * module already knows it is on a browser and does nothing, and gating it here
 * would mean two places deciding the same thing.
 */
async function runTriggers(state: State, askPermission = true): Promise<void> {
  state = getState();
  if (getState().notificationsEnabled === false) {
    await stopGeofences();
    if (REMINDERS_SUPPORTED) await cancelScheduledTriggers();
    return;
  }
  await syncGeofences(state);
  if (!REMINDERS_SUPPORTED) return;

  try {
    await cancelScheduledTriggers();

    const live = state.triggers.filter(
      (trigger) =>
        // Its own switch and its routine's — see `triggerLive`.
        triggerLive(state, trigger) &&
        trigger.when.kind === 'time' &&
        // Either it asks something, or it was built to ask nothing — a nudge at
        // a time, which is a whole reason to want a trigger. What is skipped is
        // the one in between: questions were named and every one has since been
        // deleted, so the notification would arrive promising nothing.
        // Either it was built to ask nothing — a nudge at a time, which is a
        // whole reason to want a trigger — or it carries a question that has
        // no clock of its own to arrive on. A trigger holding only the user's
        // own questions has nothing left to say: each of those is already
        // arriving at the time it was given.
        (trigger.askIds.length === 0 || speaksFor(state, trigger.askIds).length > 0),
    );
    if (live.length === 0) return;
    if (!(await (askPermission ? ensurePermission() : permissionGranted()))) return;

    for (const trigger of live) {
      const line = describe(state, trigger);
      if (!line.at) continue;
      // Named from what the trigger is actually announcing: one question by
      // its own words, several by their number.
      const mine = speaksFor(state, trigger.askIds);
      const only =
        mine.length === 1 ? state.asks.find((a) => a.id === mine[0]) : undefined;
      for (const repeat of repeatsFor(line.at, trigger.days)) {
        await schedule(
          { kind: 'trigger', triggerId: trigger.id },
          trigger.label || 'Time to answer',
          only
            ? askTextAt(state, only).slice(0, 80)
            : mine.length === 0
              ? 'Tap to open your check-in.'
              : `${mine.length} questions waiting.`,
          repeat,
        );
      }
    }
  } catch {
    /* the trigger stays listed and the check-in still asks; only the push is lost */
  }
}

// ── breaks ──────────────────────────────────────────────────────────────

/**
 * Two nudges per break per working day: stop now, and start again now.
 *
 * Weekly triggers rather than daily ones, because the whole point is that a
 * Tuesday and a Saturday are different — a daily trigger filtered in the app
 * would still have to fire to be filtered, which means buzzing on a weekend to
 * decide not to say anything.
 *
 * A break running past midnight is dropped rather than wrapped. It would have
 * to land on the following weekday to be correct, and a "back to work" at
 * 00:30 on a day the schedule does not cover is not a reminder anyone wants.
 */
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

/**
 * Which days a block actually runs on, or null when it runs on none.
 *
 * A block takes its routine's switch and its routine's days — that is what
 * putting it in one means. A block with no routine falls back to the old
 * schedule-wide switch, which no screen shows any more and which only an
 * un-adopted journal still has; see `BreakSlot.routineId` and `adoptBlocks`.
 * A routine deleted out from under a block silences it rather than promoting
 * it to every day: its days went with the routine, and firing on all seven
 * would be the app inventing a schedule nobody asked for.
 */
function blockDays(state: State, slot: BreakSlot): number[] | null {
  if (!slot.routineId) {
    if (!state.breaks.enabled || state.breaks.days.length === 0) return null;
    return state.breaks.days;
  }
  const routine = state.routines.find((r) => r.id === slot.routineId);
  if (!routine || !routine.enabled) return null;
  const days = routine.days;
  return !days || days.length === 0 ? EVERY_DAY : days;
}

/**
 * The questions a moment has to announce, because they cannot announce
 * themselves.
 *
 * A question that carries a clock time of its own schedules its own reminder
 * and keeps it wherever it is attached — so the moment it hangs on stays quiet
 * about it, and one question means one notification however many places point
 * at it.
 *
 * Two kinds have no clock of their own and so must be spoken for: one marked
 * `noClock`, whose hour is only a fallback nobody chose, and an id that no
 * longer resolves to a question at all. The first is the ordinary case now —
 * a question raised by a routine is raised by its blocks, and if the block
 * said nothing the question would arrive silently or not at all.
 *
 * A lag disqualifies it too, and that omission was the bug. "Fifteen minutes
 * after each Work block" has a moment of its own and a nudge of its own at it
 * — see the lag pass in `blockNudges` — but it was also read out here, in the
 * nudge that fires when the block *opens*. So the phone asked at nine for
 * something the form had promised at a quarter past five, and then asked again
 * at a quarter past five: the projection was right and the reminder was early,
 * which is the worst of the two ways round.
 */
function speaksFor(state: State, askIds: string[]): string[] {
  return askIds.filter((id) => {
    const own = state.asks.find((ask) => ask.id === id);
    if (!own) return true;
    return !clockRaised(own) && (own.blockAfter ?? 0) === 0;
  });
}

/**
 * The wording of one question by id, whichever half of the catalogue it is in.
 *
 * Returns '' for an id that no longer resolves — a question deleted after a
 * block was pointed at it — so the caller filters it out rather than putting
 * "undefined" in a notification.
 */
function questionText(state: State, id: string): string {
  const own = state.asks.find((a) => a.id === id);
  if (!own) return '';
  return own.enabled ? askTextAt(state, own) : '';
}

/** One thing a block puts on the clock: a minute of the day, and what it says. */
type Nudge = { at: number; body: string };

/**
 * Everything one block is due to say: its opening nudge, and one more for each
 * lag its questions carry.
 *
 * The opening nudge is unchanged from before lags existed — see the rule
 * below. What is new is the second kind: a question with a `blockAfter` lands
 * at a minute nothing else announces, because its own reminder sits at its own
 * clock time and that is a different moment. Nothing would tell you about it,
 * so the block does.
 *
 * Grouped by lag rather than one notification per question: a block with three
 * questions all twenty minutes in is one nudge at twenty past, not three.
 */
function blockNudges(state: State, slot: BreakSlot): Nudge[] {
  const start = minutesOfDay(slot.time);
  // What the block lists and what its routine is owed without listing — see
  // `asksOnBlock`. Reading `slot.askIds` alone scheduled nothing for those.
  const ids = asksOnBlock(state, slot);
  const out: Nudge[] = [];

  /**
   * What the opening nudge says.
   *
   * The question on the block, when there is one — a reminder for a block
   * that asks "What did you have for dinner?" should say so, rather than
   * "Time to start" and leave you to open the app to find out what it
   * wanted. A block with nothing on it is still just a nudge, and falls
   * back to the words for its kind; absent is `break`, which is what every
   * block saved before kinds existed actually was.
   *
   * A block whose questions all carry their own clock has nothing to add:
   * each of them is already arriving at the time it was given, and a fourth
   * nudge saying "Dinner" beside them is the noise this rule exists to stop.
   * The same holds for a block whose questions are all late — each has its own
   * minute below, and none of them is this one. One with no questions at all
   * is still a plain block reminder, which is what a block was before it could
   * ask anything.
   */
  const mine = speaksFor(state, ids);
  if (ids.length === 0 || mine.length > 0) {
    const asked = mine.map((id) => questionText(state, id)).filter(Boolean);
    out.push({
      at: start,
      body: asked.length ? asked.join(' · ') : BLOCK_VERB[slot.kind ?? 'break'].start,
    });
  }

  const byLag = new Map<number, string[]>();
  for (const id of ids) {
    const ask = state.asks.find((a) => a.id === id);
    if (!ask?.enabled) continue;
    const lag = ask.blockAfter ?? 0;
    if (lag === 0) continue;
    byLag.set(lag, [...(byLag.get(lag) ?? []), askTextAt(state, ask)]);
  }

  for (const [lag, questions] of [...byLag].sort(([a], [b]) => a - b)) {
    // Which edge of the block the lag counts from — the end for an "after" on
    // a block that has one — and held inside the day, both in one place so the
    // nudge arrives at the minute the form promised. See `blockLagMinutes`.
    out.push({
      at: blockLagMinutes(slot, lag),
      body: questions.join(' · '),
    });
  }

  return out;
}

async function runBreaks(state: State, askPermission = true): Promise<void> {
  if (!REMINDERS_SUPPORTED) return;
  state = getState();
  try {
    await cancelKind('break');
    if (getState().notificationsEnabled === false) return;
    if (state.breaks.slots.length === 0) return;

    const due = state.breaks.slots
      .map((slot) => ({ slot, days: blockDays(state, slot), nudges: blockNudges(state, slot) }))
      .filter(
        (row): row is { slot: BreakSlot; days: number[]; nudges: Nudge[] } =>
          row.days !== null && row.nudges.length > 0,
      );
    if (due.length === 0) return;
    if (!(await (askPermission ? ensurePermission() : permissionGranted()))) return;

    for (const { slot, days, nudges } of due) {
      for (const day of days) {
        for (const nudge of nudges) {
          await schedule(
            { kind: 'break', slotId: slot.id, phase: 'start' },
            slot.label,
            nudge.body,
            weeklyTrigger(day, nudge.at),
          );
        }

        /**
         * There is no second nudge at the end any more.
         *
         * A block used to carry a length and fire twice — once to begin, once
         * to say it was over. The length was guesswork at the moment of
         * setting it up and the closing nudge arrived at a time nobody had
         * really chosen, so a routine of four blocks was eight notifications a
         * day, half of them wrong. A block is one time and one reminder now.
         * `minutes` survives on the stored shape and is no longer read: it is
         * left rather than migrated so nothing is lost from journals written
         * before this, and it is zeroed whenever a block's time is next set.
         */
      }
    }
  } catch {
    /* the schedule is still visible in the app; only the push is lost */
  }
}

/** `day` is 0-based Sunday, as the rest of the app counts; Expo wants 1-based. */
function weeklyTrigger(day: number, minutes: number): Notifications.WeeklyTriggerInput {
  return {
    type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
    weekday: day + 1,
    hour: Math.floor(minutes / 60),
    minute: minutes % 60,
    channelId: CHANNEL,
  };
}

// ── people follow-ups ───────────────────────────────────────────────────

/**
 * Schedules the nudge for someone just recorded, and files its id against the
 * person so closing the follow-up can cancel it.
 */
export async function armFollowUp(person: Person): Promise<void> {
  if (!REMINDERS_SUPPORTED || getState().notificationsEnabled === false || !getState().reminders.enabled || person.followUpAt === null || person.followedUp) return;
  try {
    const id = await schedule(
      { kind: 'follow-up', personId: person.id },
      `Follow up with ${person.name}?`,
      `Met ${agoLabel(person.date)} · ${person.note}`.slice(0, 140),
      {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(person.followUpAt),
        channelId: CHANNEL,
      },
    );
    if (id) {
      const current = getState();
      const stillOwed = current.notificationsEnabled !== false && current.reminders.enabled &&
        current.people.some((p) =>
          p.id === person.id && !p.followedUp && p.followUpAt === person.followUpAt,
        );
      if (stillOwed) actions.attachReminder(person.id, id);
      else await Notifications.cancelScheduledNotificationAsync(id);
    }
  } catch {
    /* the follow-up still shows in-app; only the push is lost */
  }
}

/**
 * Announces a deadline: at the moment it falls, and — where one was asked for
 * — at the head start before it.
 *
 * Two notifications rather than one, and they are two promises rather than one
 * in two halves. The hour's own nudge is the honest announcement and is all
 * most deadlines want; the early one exists because "due now" about something
 * you have to travel to or prepare for arrives exactly too late to be any use.
 * Neither is invented: the head start is a number somebody chose, and a nudge
 * at an hour nobody chose trains you to swipe away the ones at hours you did.
 * See `remindAt` and `earlyAt`.
 *
 * Returns nothing: both ids go onto the record through the store, so that
 * moving the deadline or ticking the thing off can take them back.
 *
 * Everything about it is best-effort. A deadline that could not be scheduled
 * is still drawn on its row, in the tone that says it is late; a notification
 * is how the app tells you when you are not looking at it, never the only
 * place the fact lives.
 */
export async function armDeadline(record: Dated & {
  id: string;
  text?: string;
  title?: string;
}): Promise<void> {
  if (!REMINDERS_SUPPORTED || getState().notificationsEnabled === false) return;
  const when = remindAt(record.due);
  const ahead = earlyAt(record);
  if (!when && !ahead) return;
  const words = (record.text ?? record.title ?? 'Something').slice(0, 120);
  const title = record.priority === 'high' ? `Due now · ${words}` : words;
  const stillOwed = () => {
    const current = getState();
    const saved = [...current.tasks, ...current.ideas].find((row) => row.id === record.id);
    return current.notificationsEnabled !== false && !!saved && saved.due === record.due &&
      saved.early === record.early && !('done' in saved && saved.done);
  };
  try {
    // The head start first, so that a failure on either still leaves the other
    // armed — two independent promises about one hour, not one promise in two
    // halves.
    if (ahead) {
      const id = await schedule(
        { kind: 'early', recordId: record.id },
        // Named as a warning rather than as the deadline, because it is not
        // the deadline: a notification at half four saying "due now" about
        // something owed at five is the app lying to hurry you along.
        `${earlyLabel(record.early)} · ${words}`,
        // The hour it is warning about, said the way every other row in the
        // app says it — so a notification and the task it is about never
        // phrase one deadline two different ways. See `owedLabel`.
        `Due ${owedLabel(record)}.`,
        {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: ahead,
          channelId: CHANNEL,
        },
      );
      if (id) {
        if (stillOwed()) actions.attachDeadlineReminder(record.id, undefined, id);
        else await Notifications.cancelScheduledNotificationAsync(id);
      }
    }

    if (when) {
      const id = await schedule(
        { kind: 'due', recordId: record.id },
        title,
        'This is the time you set for it.',
        {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: when,
          channelId: CHANNEL,
        },
      );
      if (id) {
        if (stillOwed()) actions.attachDeadlineReminder(record.id, id);
        else await Notifications.cancelScheduledNotificationAsync(id);
      }
    }
  } catch {
    /* the deadline still shows on its row; only the push is lost */
  }
}

/**
 * Takes back a deadline's nudges, for one moved, cleared or already met.
 *
 * Both ids, because a deadline with a head start on it queued two
 * notifications and forgetting the early one is how somebody gets warned about
 * a task they ticked off yesterday. Either may be absent, and cancelling an id
 * that has already fired is a no-op.
 */
export async function cancelDeadline(remindId?: string, earlyId?: string): Promise<void> {
  if (!REMINDERS_SUPPORTED) return;
  for (const id of [remindId, earlyId]) {
    if (!id) continue;
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch {
      /* already fired or already gone */
    }
  }
}

/**
 * Ticks a task off, and settles what the phone still owes it.
 *
 * Three things have to happen together and were happening in one place out of
 * five: the nudges for the task being closed are taken back, the task is
 * flipped, and — where it repeats — the next one is armed. Two of the five
 * screens that tick a task off cancelled nothing, so closing one from the
 * retired dashboard left its deadline notification queued and it arrived hours later
 * about something already done.
 *
 * Here rather than in the store because two thirds of it is the notification
 * queue, and the store has no business talking to that. Reopening does the
 * opposite of nothing: it re-arms, because a task un-ticked before its hour is
 * a task that is owed again. See `toggleTask`.
 */
export async function settleTask(taskId: string): Promise<void> {
  const task = getState().tasks.find((t) => t.id === taskId);
  if (!task) return;

  // The flip first, and before any `await`, so the tick lands on the row in
  // the same frame the thumb left it. Everything below is the phone's queue,
  // which nobody is watching — and a checkbox that waits on a notification
  // being cancelled is a checkbox that feels broken.
  const again = actions.toggleTask(taskId);

  await cancelDeadline(task.remindId, task.earlyId);
  if (again) await armDeadline(again);
  // Reopened: the promise stands again, so its nudge is put back. `armDeadline`
  // declines an hour already gone, which is the common case here.
  else if (task.done) await armDeadline({ ...task, remindId: undefined, earlyId: undefined });
}

/** Drops a nudge whose follow-up has been answered or pushed out. */
export async function cancelFollowUp(reminderId: string | null | undefined): Promise<void> {
  if (!REMINDERS_SUPPORTED || !reminderId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(reminderId);
  } catch {
    /* already fired or already gone */
  }
}

/**
 * Brings the schedule in line with the journal.
 *
 * Run on sign-in and whenever reminders are switched on: a device that was
 * reinstalled, or an account whose notifications were never granted, has state
 * describing follow-ups that nothing is scheduled for.
 */
async function runResyncAll(state: State): Promise<void> {
  if (!REMINDERS_SUPPORTED) return;
  state = getState();
  if (getState().notificationsEnabled === false) {
    await runDisableAll();
    return;
  }
  await configureNotifications();
  // The private forms: this function already holds the queue slot, and going
  // through the exported ones would have it waiting on itself.
  await runDailyReminders(false);
  await runAsks(state, false);
  await runTriggers(state, false);
  await runBreaks(state, false);
  if (!state.reminders.enabled) {
    await cancelKind('follow-up');
  } else if (await permissionGranted()) {
    const scheduled = new Set<string>();
    for (const request of await Notifications.getAllScheduledNotificationsAsync()) {
      const payload = request.content.data as Payload | undefined;
      if (payload?.kind !== 'follow-up') continue;
      const person = state.people.find((row) => row.id === payload.personId);
      const valid = person && !person.followedUp && person.followUpAt !== null &&
        person.followUpAt > Date.now() && person.reminderId === request.identifier;
      if (valid) scheduled.add(request.identifier);
      else await Notifications.cancelScheduledNotificationAsync(request.identifier);
    }
    for (const person of state.people) {
      if (person.followedUp || person.followUpAt === null) continue;
      // A nudge already in the past is answered in-app by the check-in queue.
      if (person.followUpAt <= Date.now()) continue;
      if (person.reminderId && scheduled.has(person.reminderId)) continue;
      await armFollowUp(person);
    }
  }

  // And the deadlines, for the same reason: a reinstall, or a permission
  // granted after the fact, leaves the journal describing hours that nothing
  // is scheduled for. A task already ticked off is not re-armed, and neither
  // is one whose hour has gone — that one is late, which its row already says.
  const armed = new Set<string>();
  for (const request of await Notifications.getAllScheduledNotificationsAsync()) {
    const payload = request.content.data as Payload | undefined;
    if (payload?.kind !== 'due' && payload?.kind !== 'early') continue;
    const record = [...state.tasks, ...state.ideas].find((row) => row.id === payload.recordId);
    const valid = record && record.due !== undefined && record.due > Date.now() &&
      !('done' in record && record.done) &&
      (payload.kind === 'due' || earlyAt(record) !== null) &&
      (payload.kind === 'due' ? record.remindId : record.earlyId) === request.identifier;
    if (valid) armed.add(request.identifier);
    else await Notifications.cancelScheduledNotificationAsync(request.identifier);
  }
  for (const record of [...state.tasks, ...state.ideas]) {
    if (record.due === undefined || record.due <= Date.now()) continue;
    if ('done' in record && record.done) continue;
    // Both halves have to be accounted for: a task whose deadline survived a
    // restart but whose head start did not is one the phone will announce late
    // and never early, which is the opposite of what was asked for.
    const owes = record.remindId && armed.has(record.remindId);
    const warns = !earlyAt(record) || (record.earlyId && armed.has(record.earlyId));
    if (owes && warns) continue;
    // Rebuild both halves together. Keeping an existing due alarm while adding
    // a lost early alarm would leave two due alarms for the same deadline.
    await cancelDeadline(record.remindId, record.earlyId);
    await armDeadline(record);
  }
}

/** Turns reminders off completely, including anything already queued. */
async function runDisableAll(): Promise<void> {
  // Before the support test: a fence posts its own notification from the
  // background task, so leaving fences armed would keep one channel of
  // reminders alive after the user turned reminders off.
  await stopGeofences();
  if (!REMINDERS_SUPPORTED) return;
  try {
    await cancelKind('check-in');
    await cancelKind('follow-up');
    await cancelKind('ask');
    await cancelKind('trigger');
    await cancelKind('break');
    await cancelKind('stay');
    await cancelKind('due');
    await cancelKind('early');
  } catch {
    /* nothing to undo */
  }
}

/**
 * The scheduler's public surface: the same rewrites, one at a time.
 *
 * Callers stay fire-and-forget — `void syncAsks(getState())` reads the same as
 * it always did — and the queue makes that safe.
 */
export const syncAsks = serialised(runAsks);
export const syncTriggers = serialised(runTriggers);
export const syncBreaks = serialised(runBreaks);
export const resyncAll = serialised(runResyncAll);
/** Queued with the rest, so a rewrite in flight cannot re-arm what this cleared. */
const queuedDisableAll = serialised(runDisableAll);
export function disableAll(): Promise<void> {
  actions.setNotificationsEnabled(false);
  return queuedDisableAll();
}

// ── plumbing ────────────────────────────────────────────────────────────

async function schedule(
  data: Payload,
  title: string,
  body: string,
  trigger: Notifications.NotificationTriggerInput,
): Promise<string | null> {
  try {
    return await Notifications.scheduleNotificationAsync({
      content: { title, body, data, sound: false },
      trigger,
    });
  } catch {
    return null;
  }
}

async function idsOfKind(kind: Payload['kind']): Promise<string[]> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all
    .filter((request) => (request.content.data as Payload | undefined)?.kind === kind)
    .map((request) => request.identifier);
}

/**
 * Drops the time triggers' notifications, and only those.
 *
 * A place trigger's notification is scheduled by the background task once the
 * fence has actually been crossed, with the delay the user asked for still to
 * run. It carries the same kind, so cancelling by kind alone meant that opening
 * the app inside that delay — which a cold start does, through `resyncAll` —
 * silently threw away the very prompt that was waiting to arrive. The default
 * wait is twenty minutes, so this was the common case rather than the edge one.
 */
async function cancelScheduledTriggers(): Promise<void> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  for (const request of all) {
    const data = request.content.data as Payload | undefined;
    if (data?.kind !== 'trigger' || data.via === 'place') continue;
    await Notifications.cancelScheduledNotificationAsync(request.identifier);
  }
}

/** Every notification of a kind, armed fences included — see `disableAll`. */
async function cancelKind(kind: Payload['kind']): Promise<void> {
  for (const id of await idsOfKind(kind)) {
    await Notifications.cancelScheduledNotificationAsync(id);
  }
}

/** What a tapped notification should open. */
export function payloadOf(response: Notifications.NotificationResponse): Payload | null {
  const data = response.notification.request.content.data as Payload | undefined;
  return data?.kind ? data : null;
}

/**
 * The same, read off a notification as it arrives rather than as it is tapped.
 *
 * A trigger that goes off while the app is open should raise its questions
 * there and then. Only the response listener existed, so the one case where
 * the user is demonstrably holding the phone — looking at this app — was the
 * case where the trigger did nothing but put a banner on top of it.
 */
export function payloadOfNotification(
  notification: Notifications.Notification,
): Payload | null {
  const data = notification.request.content.data as Payload | undefined;
  return data?.kind ? data : null;
}
