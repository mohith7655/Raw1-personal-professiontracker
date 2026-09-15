import { dayKey, fromMinutes, minutesOfDay } from './date';
import type { Dated, Priority } from '../types';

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
 * a deadline that says 18:00 on everything is an hour the app picked, and
 * printing it back implies somebody decided it.
 */
export function dueLabel(due: number, now: number = Date.now()): string {
  const at = new Date(due);
  const today = dayKey(new Date(now));
  const on = dayKey(at);
  const clock = fromMinutes(at.getHours() * 60 + at.getMinutes());
  const hour = clock === END_OF_DAY ? '' : ` · ${clock}`;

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
 * On the hour itself rather than before it. "Half an hour before" sounds
 * thoughtful and is not: the app does not know how long the thing takes, and a
 * nudge at an hour nobody chose is a nudge that trains you to ignore the ones
 * at hours you did.
 *
 * Null in the past, because the OS will not schedule one there and a deadline
 * you set for this morning is a deadline you already know about.
 */
export function remindAt(due: number | undefined, now: number = Date.now()): Date | null {
  if (due === undefined || due <= now) return null;
  return new Date(due);
}

/** Whether a day and an hour make a moment the clock has not passed. */
export function isFuture(date: string, time: string, now: number = Date.now()): boolean {
  return dueAt(date, time) > now;
}

/** The hour part of a day key's default deadline, for a sheet's time field. */
export const defaultTime = () => fromMinutes(minutesOfDay(END_OF_DAY));
