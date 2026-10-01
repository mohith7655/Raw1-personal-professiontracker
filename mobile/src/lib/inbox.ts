import { dueFollowUps } from '../store';
import type { State } from '../types';
import { agoLabel, dayKey } from './date';
import { checkPoints, pointPromptId, type CheckPointStatus, type CheckQuestion } from './prompts';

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
  /** The day it is being asked on. Always today — see `inbox`. */
  date: string;
  /**
   * The hour of today it was due, where it has one.
   *
   * Absent on the carried-over kinds: a task written on Monday and a follow-up
   * that came due three weeks ago have no hour of today to show.
   */
  time?: string;
  /** `missed` is behind; `overdue` is properly behind. See `CheckPointStatus`. */
  status: Extract<CheckPointStatus, 'missed' | 'overdue'>;
  /**
   * The point on the day this reopens, for the ones that are a check-in.
   * Absent on a task, which is not a question and has nothing to reopen.
   */
  target?: { at: number; date: string };
  /** Trigger whose own questions should lead the reopened check-in. */
  triggerId?: string;
  /** Exact question to expand when a row represents one question. */
  focusPromptId?: string;
  /** Set on a task, so the sheet can close it where it stands. */
  taskId?: string;
};

/**
 * How far back the bell looks for a task still standing open.
 *
 * Only the carried-over kinds use this now. Missed check-ins do not reach back
 * at all — see `inbox`.
 */
const WINDOW_DAYS = 7;

/**
 * The most it will list.
 *
 * A day of its own hours cannot reach this, but a pile of carried-over tasks
 * and follow-ups still can — and a list that long is one nobody reads, so it
 * is cut and the sheet says how many were left off rather than pretending the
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
 * What is outstanding today, most recent first.
 *
 * Three sources, and they are three genuinely different kinds of unanswered: a
 * check-in whose hour went by, a follow-up whose nudge came due, and a task
 * written down on a day that has since ended. Only the first has a place on
 * the day rail, which is why the other two never had anywhere to be seen.
 *
 * All three land under today, and the sheet is a single day's list. The bell
 * used to reach back a week, and a week of missed hours reads as a backlog
 * rather than as a prompt: four of yesterday's check-ins sat above today's two
 * on a list that is read top down, and the thing actually worth answering was
 * below the fold. What is past is not lost — the day rail still marks every
 * missed hour, and the timeline still reopens it.
 */
export function inbox(state: State, now: Date = new Date()): InboxItem[] {
  const today = dayKey(now);
  /**
   * A journal with nothing in it is not behind on anything. This still guards
   * the carried-over tasks below, which are the one source that reaches back.
   */
  const start = firstDay(state) ?? today;
  const items: InboxItem[] = [];

  /**
   * Today's missed hours, and only today's.
   *
   * A check-in is a question about a moment. While the day is still running,
   * an hour that went by is worth a nudge; once it is over, answering it is
   * archaeology, and the mark on the rail is the better record of it.
   *
   * The empty timeline is deliberate, not a stub. `checkPoints` builds one
   * only to hang filed entries off each point, and nothing here shows them —
   * passing an empty list skips a walk over the whole journal on every render
   * of a header that is on screen the entire time the app is.
   */
  for (const point of checkPoints(state, now, today, [])) {
    if (point.status !== 'missed' && point.status !== 'overdue') continue;
    /**
     * A point with no questions cannot be unanswered.
     *
     * It comes round, it opens the check-in, and there is nothing it was
     * waiting to hear — so it reads as "not done" forever, by construction.
     * Listing those fills the bell with items that can never leave it.
     *
     * Written for a trigger with an empty set, and it describes a slot just as
     * exactly: the app has no questions of its own any more, so
     * `slotQuestions` is empty for every hour of every day. A missed morning
     * was listed here as waiting, and tapping it closed the sheet and did
     * nothing at all, because the check-in it asked for had nothing to put on
     * the page. The same fault from both ends, and one rule settles it.
     *
     * Nothing is lost by dropping them: every question that can actually be
     * answered — the user's own, a trigger's, one riding a routine's block —
     * is a point of its own with its own row, and the day rail still marks the
     * hour as missed.
     */
    if (point.questions.length === 0) continue;

    items.push({
      id: `${today}:${point.key}`,
      kind: point.kind === 'slot' ? 'check-in' : point.kind === 'ask' ? 'question' : 'trigger',
      title: point.kind === 'slot' ? `${point.label} check-in` : point.label,
      detail: detailOf(point.questions),
      date: today,
      time: point.time,
      status: point.status,
      target: { at: point.at, date: today },
      ...(point.kind === 'trigger' ? { triggerId: point.key.slice('trigger:'.length) } : {}),
      ...(point.kind === 'ask' ? { focusPromptId: pointPromptId(point.key) } : {}),
    });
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
    const came = dayKey(due);
    const late = came < today;
    items.push({
      id: `follow-up:${person.id}`,
      kind: 'follow-up',
      title: `Follow up with ${person.name}`,
      detail: `Met ${agoLabel(person.date)} · ${person.note}`,
      // Filed under today because that is when it is being asked. A follow-up
      // is answered by the check-in that is due now — it has no hour of its
      // own on a past day to be sent back to — so dating it by the nudge would
      // put it under a heading nothing about it belongs to.
      date: today,
      // Only a nudge that came due today keeps a clock. One from three weeks
      // ago showing "14:32" under Today would be a time that never happened;
      // the detail line above already says how long it has been.
      time: late ? undefined : clock(due),
      // A nudge walked past yesterday is not the same as one from an hour ago,
      // and the two tones are the app's existing way of saying so.
      status: late ? 'overdue' : 'missed',
      focusPromptId: `follow-up:${person.id}`,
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
    const written = dayKey(on);
    if (written >= today) continue;
    if (written < start) continue;
    // A task from last month is a list to go through, not a notification that
    // is still ringing.
    const age = daysBetween(written, today);
    if (age > WINDOW_DAYS) continue;

    items.push({
      id: `task:${task.id}`,
      kind: 'task',
      title: task.text,
      // The day it was written is the one fact this row needs about the past,
      // and it is said here rather than in a heading.
      detail: `Written ${agoLabel(written)}, still open`,
      // Still open is a fact about now, not about the day it was typed — and
      // it is closed right here rather than by reopening that day.
      date: today,
      // No clock, for the same reason as a late follow-up: the hour it was
      // written is not an hour of today.
      status: age > 1 ? 'overdue' : 'missed',
      taskId: task.id,
    });
  }

  /**
   * Latest hour first, and the clockless ones last.
   *
   * Everything is dated today now, so the hour is the whole ordering: the
   * check-in that just went by sits at the top, where the list is read. A
   * carried-over task or a stale follow-up has no hour of today to sort by and
   * settles under them, which is the right billing for a thing that has been
   * waiting since before this morning.
   */
  return items
    .filter((item) => !state.skipped?.[item.id])
    .sort((a, b) => (b.time ?? '').localeCompare(a.time ?? ''));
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
