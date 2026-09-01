import { dueFollowUps } from '../store';
import type { State } from '../types';
import { agoLabel, dayKey } from './date';
import { checkPoints, type CheckPointStatus, type CheckQuestion } from './prompts';

/**
 * Everything the app asked for and never got an answer to.
 *
 * The check-in is a moment: it opens, it asks what is due right now, and it
 * goes away. That is the right shape for being interrupted and the wrong shape
 * for a record — a question raised while the phone was in a pocket left
 * nothing behind but a red mark on a rail two screens down, and a notification
 * swiped away was gone for good. This is the standing version of that: one
 * list of what is outstanding, in the order it fell behind.
 *
 * Derived, not logged. Nothing here records a notification that was delivered
 * — it records a question that is still open, which is the part that actually
 * matters and the only part that survives a reinstall, a permission that was
 * never granted, or a phone that was off all morning. An item leaves this list
 * by being answered or by being set aside on purpose, never by being read.
 */

export type InboxKind = 'check-in' | 'question' | 'trigger' | 'follow-up' | 'task';

export type InboxItem = {
  id: string;
  kind: InboxKind;
  /** What was asked, in one line. */
  title: string;
  /** The line under it — never the same words as the title. */
  detail?: string;
  /** The day it was due. */
  date: string;
  /** The clock time it was due, where it has one. */
  time?: string;
  /** `missed` is behind; `overdue` is properly behind. See `CheckPointStatus`. */
  status: Extract<CheckPointStatus, 'missed' | 'overdue'>;
  /**
   * The point on the day this reopens, for the ones that are a check-in.
   * Absent on a task, which is not a question and has nothing to reopen.
   */
  target?: { at: number; date: string };
  /** Set on a task, so the sheet can close it where it stands. */
  taskId?: string;
};

/** How far back the bell looks. A fortnight of guilt is not a feature. */
const WINDOW_DAYS = 7;

/**
 * The most it will list.
 *
 * A phone left in a drawer for a week can put forty unanswered check-ins on
 * this list, and a list that long is one nobody reads — so it is cut, newest
 * first, and the sheet says how many were left off rather than pretending the
 * cut ones are done.
 */
export const INBOX_MAX = 30;

/**
 * The first day this journal knows anything about.
 *
 * Without it the window reaches back past the install and reports five missed
 * check-ins a day for days the app did not exist — which is not a backlog, it
 * is the app inventing a debt. Read from the records themselves rather than a
 * stored install date, so a journal restored from the cloud is judged from its
 * own first day rather than from the moment it landed on this phone.
 */
function firstDay(state: State): string | null {
  let first: string | null = null;
  const see = (date: string | undefined) => {
    if (date && (first === null || date < first)) first = date;
  };

  for (const date of Object.keys(state.answered)) see(date);
  for (const date of Object.keys(state.feels)) see(date);
  for (const night of state.nights) see(night.date);
  for (const meal of state.meals) see(meal.date);
  for (const person of state.people) see(person.date);

  return first;
}

/**
 * What is outstanding, most recent first.
 *
 * Three sources, and they are three genuinely different kinds of unanswered: a
 * check-in whose hour went by, a follow-up whose nudge came due, and a task
 * written down on a day that has since ended. Only the first has a place on
 * the day rail, which is why the other two never had anywhere to be seen.
 */
export function inbox(state: State, now: Date = new Date()): InboxItem[] {
  const today = dayKey(now);
  /**
   * A journal with nothing in it is not behind on anything. Falling back to
   * today rather than to the far edge of the window is what stops a fresh
   * install from opening on a week of check-ins it was never there for.
   */
  const start = firstDay(state) ?? today;
  const items: InboxItem[] = [];

  for (let back = 0; back < WINDOW_DAYS; back++) {
    const at = new Date(now);
    at.setDate(at.getDate() - back);
    const date = dayKey(at);
    if (date < start) break;

    /**
     * The empty timeline is deliberate, not a stub.
     *
     * `checkPoints` builds one only to hang filed entries off each point, and
     * nothing here shows them — passing an empty list skips a walk over the
     * whole journal, seven times over, on every render of a header that is on
     * screen the entire time the app is.
     */
    for (const point of checkPoints(state, now, date, [])) {
      if (point.status !== 'missed' && point.status !== 'overdue') continue;
      /**
       * A trigger with no questions cannot be unanswered.
       *
       * It fires, it opens the check-in, and there is nothing it was waiting
       * to hear — so it reads as "not done" forever, by construction. Listing
       * those would fill the bell with items that can never leave it.
       */
      if (point.kind === 'trigger' && point.questions.length === 0) continue;

      items.push({
        id: `${date}:${point.key}`,
        kind: point.kind === 'slot' ? 'check-in' : point.kind === 'ask' ? 'question' : 'trigger',
        title: point.kind === 'slot' ? `${point.label} check-in` : point.label,
        detail: detailOf(point.questions),
        date,
        time: point.time,
        status: point.status,
        target: { at: point.at, date },
      });
    }
  }

  /**
   * Follow-ups, whatever day they came due.
   *
   * Not held to the window above: a name from three weeks ago is the case this
   * feature exists for. The check-in asks about one of these at a time on
   * purpose — see `MAX_FOLLOW_UP_PROMPTS` — and the ones queued behind it had
   * nowhere to be seen at all until now.
   */
  for (const person of dueFollowUps(state, now.getTime())) {
    const due = new Date(person.followUpAt ?? now.getTime());
    const date = dayKey(due);
    items.push({
      id: `follow-up:${person.id}`,
      kind: 'follow-up',
      title: `Follow up with ${person.name}`,
      detail: `Met ${agoLabel(person.date)} · ${person.note}`,
      date,
      time: clock(due),
      // A nudge walked past yesterday is not the same as one from an hour ago,
      // and the two tones are the app's existing way of saying so.
      status: date < today ? 'overdue' : 'missed',
      // Follow-ups are asked by the live check-in, not by an hour on a past
      // day — so tapping one opens the check-in that is due now.
    });
  }

  /**
   * Tasks written on a day that has ended.
   *
   * Today's open tasks are not in here: one written this morning and not done
   * by lunch is a day in progress, not a thing that slipped. The timeline
   * already draws those in red, which is the right amount of noise for them.
   */
  for (const task of state.tasks) {
    if (task.done) continue;
    const on = new Date(task.ts);
    const date = dayKey(on);
    if (date >= today) continue;
    if (date < start) continue;
    // The same window as the check-ins: a task from last month is a list to go
    // through, not a notification that is still ringing.
    const age = daysBetween(date, today);
    if (age > WINDOW_DAYS) continue;

    items.push({
      id: `task:${task.id}`,
      kind: 'task',
      title: task.text,
      detail: `Written ${agoLabel(date)}, still open`,
      date,
      time: clock(on),
      status: age > 1 ? 'overdue' : 'missed',
      taskId: task.id,
    });
  }

  // Newest first. A backlog read oldest-first opens on the part you are least
  // likely to do anything about.
  return items
    .filter((item) => !state.skipped?.[item.id])
    .sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? ''));
}

const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400e3);

const clock = (at: Date): string =>
  `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;

/**
 * What a point is still holding, said in one line.
 *
 * The first question by name, because that is what decides whether this is
 * worth opening, and a count for the rest — four questions listed in a row
 * read as a form, and the sheet is a list of things, not a page of them.
 */
function detailOf(questions: CheckQuestion[]): string | undefined {
  if (questions.length === 0) return undefined;
  if (questions.length === 1) return questions[0].text;
  return `${questions[0].text} +${questions.length - 1} more`;
}
