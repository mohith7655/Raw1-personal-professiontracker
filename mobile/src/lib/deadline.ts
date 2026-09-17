import { clockLabel, dayKey, fromMinutes, minutesOfDay } from './date';
import type { Dated, Priority, Repeat } from '../types';

/**
 * Deadlines: when a thing is owed, and how that reads in a list.
 *
 * Pure, because every part of it is a judgement that has to be the same
 * everywhere — the row in the list, the notification, and the chip on the
 * composer all have to agree about whether something is overdue, or the app
 * is telling you two different things about one task on one screen.
 */

/** The hour a deadline lands at when only a day was given. */
export const END_OF_DAY = '18:00';

/** A day and an hour, as one moment. */
export function dueAt(date: string, time?: string): number {
  const at = new Date(`${date}T${(time ?? END_OF_DAY).slice(0, 5)}:00`);
  return at.getTime();
}

/** And back again, for a sheet that has to show the two separately. */
export function splitDue(due: number): { date: string; time: string } {
  const at = new Date(due);
  return { date: dayKey(at), time: fromMinutes(at.getHours() * 60 + at.getMinutes()) };
}

/**
 * Whether the hour on a deadline is one somebody chose.
 *
 * `timed` says so outright, and is what everything written from the due sheet
 * carries. The fallback behind it is the rule the app ran on before that field
 * existed — a deadline sitting exactly on `END_OF_DAY` was one nobody had
 * given an hour to — which is still the best reading of a record filed then,
 * and is wrong only for somebody who deliberately picked six in the evening
 * before this was written. That is the one case worth losing.
 */
export function hasHour(record: Dated): boolean {
  if (record.due === undefined) return false;
  if (record.timed !== undefined) return record.timed;
  return splitDue(record.due).time !== END_OF_DAY;
}

/**
 * How a deadline stands against the clock.
 *
 * Four states rather than two, because "overdue" and "due in three days" are
 * the same "not done" and want to be read completely differently. `soon` is
 * the next two days — near enough to plan around, far enough not to alarm.
 */
export type DueTone = 'overdue' | 'today' | 'soon' | 'later';

export function dueTone(due: number, now: number = Date.now()): DueTone {
  if (due < now) return 'overdue';
  const today = dayKey(new Date(now));
  const on = dayKey(new Date(due));
  if (on === today) return 'today';
  const days = (new Date(on).getTime() - new Date(today).getTime()) / 86_400_000;
  return days <= 2 ? 'soon' : 'later';
}

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A deadline, said the way somebody would say it.
 *
 * Relative while that is the clearer of the two — nobody reads "19 Sep" and
 * thinks "tomorrow" — and absolute once it is far enough away that the day of
 * the week stops meaning anything. The hour is only shown when it was chosen:
 * a deadline that says six in the evening on everything is an hour the app
 * picked, and printing it back implies somebody decided it.
 *
 * The hour is said the way the dial that set it says it — "9:00 PM" — because
 * that dial carries an AM/PM switch. See `clockLabel`.
 */
export function dueLabel(due: number, now: number = Date.now(), timed?: boolean): string {
  const at = new Date(due);
  const today = dayKey(new Date(now));
  const on = dayKey(at);
  const clock = fromMinutes(at.getHours() * 60 + at.getMinutes());
  const shown = timed ?? clock !== END_OF_DAY;
  const hour = shown ? ` · ${clockLabel(clock)}` : '';

  if (due < now) {
    const late = overdueBy(due, now);
    return late ? `${late} late` : `Late${hour}`;
  }

  const days = (new Date(on).getTime() - new Date(today).getTime()) / 86_400_000;
  if (days === 0) return `Today${hour}`;
  if (days === 1) return `Tomorrow${hour}`;
  if (days > 1 && days < 7) return `${WEEKDAY[at.getDay()]}${hour}`;
  return `${at.getDate()} ${MONTH[at.getMonth()]}${hour}`;
}

/** How late something is, in the coarsest unit that still says something. */
export function overdueBy(due: number, now: number = Date.now()): string {
  const mins = Math.floor((now - due) / 60_000);
  if (mins < 1) return '';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'}`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'}`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}

/**
 * The order a list of things owed should be read in.
 *
 * Overdue first, then by when they are due, then by how much they matter, and
 * anything undated last — an undated task is not urgent by virtue of having
 * been typed recently, and sorting it among the dated ones is what makes a
 * list stop being a list of what is next.
 */
export function byUrgency<T extends Dated>(a: T, b: T): number {
  if (a.due !== undefined && b.due !== undefined) {
    if (a.due !== b.due) return a.due - b.due;
    return weight(b.priority) - weight(a.priority);
  }
  if (a.due !== undefined) return -1;
  if (b.due !== undefined) return 1;
  return weight(b.priority) - weight(a.priority);
}

const weight = (priority?: Priority): number =>
  priority === 'high' ? 2 : priority === 'normal' ? 1 : 0;

/**
 * When to announce a deadline, or null for one not worth announcing.
 *
 * On the hour itself. Anything earlier than that is a second nudge rather than
 * a different one — see `earlyAt` — and it only exists because somebody asked
 * for it: a head start the app invented would be a notification at an hour
 * nobody chose, and those are what train you to swipe away the ones at hours
 * you did.
 *
 * Null in the past, because the OS will not schedule one there and a deadline
 * you set for this morning is a deadline you already know about.
 */
export function remindAt(due: number | undefined, now: number = Date.now()): Date | null {
  if (due === undefined || due <= now) return null;
  return new Date(due);
}

/**
 * The head starts a deadline can be given, in minutes before it.
 *
 * Six, spaced the way the need is: minutes for something you have to stop and
 * do, hours for something you have to get to, a day for something you have to
 * prepare. `0` is the first row and means none — it is the state nearly every
 * deadline is in, so it is a choice in the list rather than a switch beside
 * it.
 */
export const EARLY_OFFSETS = [0, 10, 30, 60, 120, 1440] as const;

/** One of those, said the way it reads on a row. */
export function earlyLabel(mins: number | undefined): string {
  if (!mins) return 'No early alert';
  if (mins < 60) return `${mins} mins before`;
  if (mins === 60) return '1 hour before';
  if (mins < 1440) return `${Math.round(mins / 60)} hours before`;
  const days = Math.round(mins / 1440);
  return days === 1 ? 'A day before' : `${days} days before`;
}

/**
 * When the early alert should land, or null for one not worth scheduling.
 *
 * Null when none was asked for, and null when the head start has already been
 * eaten — a task due in ten minutes with an hour's warning set on it has
 * nothing left to warn about, and firing the early alert and the deadline
 * within a minute of each other is two notifications saying one thing.
 */
export function earlyAt(record: Dated, now: number = Date.now()): Date | null {
  if (record.due === undefined || !record.early) return null;
  const at = record.due - record.early * 60_000;
  return at > now ? new Date(at) : null;
}

/**
 * The next time round, for a deadline that repeats.
 *
 * Stepped off the deadline itself rather than off now, so a weekly thing
 * ticked off two days late still comes back on its own day. `weekdays` skips
 * the weekend forward, which is what somebody means by "every day" about work.
 *
 * Months and years are left to the platform's own arithmetic, including the
 * part where it rolls the 31st of a short month over. That is the behaviour a
 * calendar has and arguing with it here would make this the one place in the
 * app with an opinion about February.
 */
export function nextDue(due: number, repeat: Repeat): number {
  const at = new Date(due);

  // An interval nobody has a word for — "every 2 weeks". The named five below
  // are the ones people say; this is the arithmetic behind the rest.
  if (typeof repeat !== 'string') {
    const n = Math.max(1, Math.round(repeat.every));
    if (repeat.unit === 'day') at.setDate(at.getDate() + n);
    else if (repeat.unit === 'week') at.setDate(at.getDate() + n * 7);
    else if (repeat.unit === 'month') at.setMonth(at.getMonth() + n);
    else at.setFullYear(at.getFullYear() + n);
    return at.getTime();
  }

  switch (repeat) {
    case 'daily':
      at.setDate(at.getDate() + 1);
      break;
    case 'weekdays':
      // Friday and Saturday both land on Monday; everything else is tomorrow.
      at.setDate(at.getDate() + (at.getDay() === 5 ? 3 : at.getDay() === 6 ? 2 : 1));
      break;
    case 'weekly':
      at.setDate(at.getDate() + 7);
      break;
    case 'monthly':
      at.setMonth(at.getMonth() + 1);
      break;
    case 'yearly':
      at.setFullYear(at.getFullYear() + 1);
      break;
  }
  return at.getTime();
}

/**
 * The next occurrence that has not already gone by.
 *
 * A repeat that was ignored for a fortnight would otherwise come back due a
 * fortnight ago, which is a notification the OS refuses to schedule and a row
 * that opens already overdue. Capped rather than looped without end: a yearly
 * deadline last met in 2019 is a record somebody should look at, not a loop
 * this function should run six times to hide.
 */
export function nextDueAhead(due: number, repeat: Repeat, now: number = Date.now()): number {
  let at = nextDue(due, repeat);
  for (let i = 0; i < 400 && at <= now; i += 1) at = nextDue(at, repeat);
  return at;
}

/**
 * Everything a deadline says, in one line.
 *
 * What the chip on the composer and the marks under a task row both print, so
 * the two cannot drift: when it is owed, whether the phone will speak up
 * early, and whether it is coming back. Built from the record rather than from
 * a number, because `timed` is the difference between "Friday" and "Friday at
 * six" and a bare `due` cannot tell them apart. See `hasHour`.
 */
export function owedLabel(record: Dated, now: number = Date.now()): string {
  if (record.due === undefined) return '';
  return dueLabel(record.due, now, hasHour(record));
}

/**
 * The hours a due sheet offers as one tap.
 *
 * The morning, the middle of the afternoon, the end of the working day and the
 * evening — four hours that between them cover most of what anybody sets a
 * deadline for. Alongside "an hour from now", which is the other common one
 * and is the only one that cannot be a fixed clock time.
 */
export const QUICK_HOURS = ['07:00', '09:00', '15:00', '18:00', '21:00'] as const;

/** "Thu, 17 Sep" — the day on a due sheet's own row. */
export function dayLabel(date: string, now: number = Date.now()): string {
  const at = new Date(`${date}T12:00:00`);
  const today = dayKey(new Date(now));
  if (date === today) return 'Today';
  if (date === dayKey(new Date(new Date(`${today}T12:00:00`).getTime() + 86_400_000)))
    return 'Tomorrow';
  return `${WEEKDAY[at.getDay()]}, ${at.getDate()} ${MONTH[at.getMonth()]}`;
}

/** Whether a day and an hour make a moment the clock has not passed. */
export function isFuture(date: string, time: string, now: number = Date.now()): boolean {
  return dueAt(date, time) > now;
}

/** The hour part of a day key's default deadline, for a sheet's time field. */
export const defaultTime = () => fromMinutes(minutesOfDay(END_OF_DAY));
