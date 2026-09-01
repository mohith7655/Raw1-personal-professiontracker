import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { askTimes } from './lib/asks';
import { agoLabel, minutesOfDay } from './lib/date';
import { SLOT_GREETING } from './lib/prompts';
import { describe, triggerLive } from './lib/triggers';
import { stopGeofences, syncGeofences } from './places';
import { actions } from './store';
import { BLOCK_VERB, type BreakSlot, type Person, type Reminders, type State } from './types';

/**
 * Local notifications — the app's only voice outside itself.
 *
 * Two kinds, and deliberately only two:
 *
 * - **Check-in** — one in the morning, one in the evening, repeating daily.
 *   They say nothing about your data; they only open the door to the question
 *   the app was going to ask anyway.
 * - **Follow-up** — a one-off, days after you record meeting someone. This is
 *   the only reminder tied to a specific record, because it is the only record
 *   that decays: a name you do not act on is a name you lose.
 *
 * Everything here is best-effort. Permission may be refused, the platform may
 * not support scheduling (web), and none of that is allowed to break a save.
 */

export const REMINDERS_SUPPORTED = Platform.OS !== 'web';

/** Tags our own notifications so cancelling never touches anyone else's. */
type Payload =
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
  | { kind: 'trigger'; triggerId: string; via?: 'place' };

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

// ── daily check-ins ─────────────────────────────────────────────────────

/**
 * Rewrites the two daily check-ins to match the current settings.
 *
 * Scheduling is declarative rather than incremental: ours are cancelled and
 * re-created every time. Two notifications is cheap, and it means a changed
 * time can never leave a stale one behind.
 */
export async function syncDailyReminders(reminders: Reminders): Promise<void> {
  if (!REMINDERS_SUPPORTED) return;
  try {
    await cancelKind('check-in');
    if (!reminders.enabled) return;
    if (!(await ensurePermission())) return;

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
export async function syncAsks(state: State): Promise<void> {
  if (!REMINDERS_SUPPORTED) return;
  try {
    await cancelKind('ask');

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
      (ask) => ask.enabled && ask.question.trim().length > 0,
    );
    if (live.length === 0) return;
    if (!(await ensurePermission())) return;

    const times = askTimes(state);
    for (const ask of live) {
      // One notification per day it runs on — see `repeatsFor`.
      for (const repeat of repeatsFor(times[ask.id] ?? ask.time, ask.days)) {
        await schedule(
          { kind: 'ask', askId: ask.id },
          ask.question.slice(0, 60),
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
export async function syncTriggers(state: State): Promise<void> {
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
    if (!(await ensurePermission())) return;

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
            ? only.question.slice(0, 80)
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
 * A question of the user's own always carries a clock time — `addAsk` requires
 * one — so it schedules its own reminder and keeps it wherever it is attached.
 * One of the app's own carries none: it is asked by slot, and the only clock it
 * has is the moment it was hung on. So a trigger or a block speaks for the
 * second kind and stays quiet about the first, which is what makes one question
 * mean one notification however many places point at it.
 */
function speaksFor(state: State, askIds: string[]): string[] {
  return askIds.filter((id) => !state.asks.some((ask) => ask.id === id));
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
  return own.enabled ? own.question : '';
}

export async function syncBreaks(state: State): Promise<void> {
  if (!REMINDERS_SUPPORTED) return;
  try {
    await cancelKind('break');
    if (state.breaks.slots.length === 0) return;

    const due = state.breaks.slots
      .map((slot) => ({ slot, days: blockDays(state, slot) }))
      .filter((row): row is { slot: BreakSlot; days: number[] } => row.days !== null)
      // A block whose questions all carry their own clock has nothing to add:
      // each of them is already arriving at the time it was given, and a
      // fourth nudge saying "Dinner" beside them is the noise this rule
      // exists to stop. One with no questions at all is still a plain block
      // reminder, which is what a block was before it could ask anything.
      .filter(
        ({ slot }) =>
          (slot.askIds ?? []).length === 0 || speaksFor(state, slot.askIds ?? []).length > 0,
      );
    if (due.length === 0) return;
    if (!(await ensurePermission())) return;

    for (const { slot, days } of due) {
      const start = minutesOfDay(slot.time);

      /**
       * What the nudge says.
       *
       * The question on the block, when there is one — a reminder for a block
       * that asks "What did you have for dinner?" should say so, rather than
       * "Time to start" and leave you to open the app to find out what it
       * wanted. A block with nothing on it is still just a nudge, and falls
       * back to the words for its kind; absent is `break`, which is what every
       * block saved before kinds existed actually was.
       */
      const mine = speaksFor(state, slot.askIds ?? []);
      const asked = mine.map((id) => questionText(state, id)).filter(Boolean);
      const body = asked.length ? asked.join(' · ') : BLOCK_VERB[slot.kind ?? 'break'].start;

      for (const day of days) {
        await schedule(
          { kind: 'break', slotId: slot.id, phase: 'start' },
          slot.label,
          body,
          weeklyTrigger(day, start),
        );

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
  if (!REMINDERS_SUPPORTED || person.followUpAt === null || person.followedUp) return;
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
    if (id) actions.attachReminder(person.id, id);
  } catch {
    /* the follow-up still shows in-app; only the push is lost */
  }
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
export async function resyncAll(state: State): Promise<void> {
  if (!REMINDERS_SUPPORTED) return;
  await configureNotifications();
  await syncDailyReminders(state.reminders);
  await syncAsks(state);
  await syncTriggers(state);
  await syncBreaks(state);
  if (!state.reminders.enabled) {
    await cancelKind('follow-up');
    return;
  }
  if (!(await ensurePermission())) return;

  const scheduled = new Set(await idsOfKind('follow-up'));
  for (const person of state.people) {
    if (person.followedUp || person.followUpAt === null) continue;
    // A nudge already in the past is answered in-app by the check-in queue.
    if (person.followUpAt <= Date.now()) continue;
    if (person.reminderId && scheduled.has(person.reminderId)) continue;
    await armFollowUp(person);
  }
}

/** Turns reminders off completely, including anything already queued. */
export async function disableAll(): Promise<void> {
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
  } catch {
    /* nothing to undo */
  }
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
