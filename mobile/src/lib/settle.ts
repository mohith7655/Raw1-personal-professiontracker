import { cancelFollowUp, settleTask } from '../notify';
import { actions, getState } from '../store';
import type { TimelineEvent } from './timeline';

/**
 * The claim a record makes about the future, and how to close it.
 *
 * Three of the seven kinds make one. A task gets done, a meeting is attended,
 * a person is followed up — and the other four are records of something that
 * already happened, with nothing left owing. `null` is one of those four.
 *
 * Here rather than in the sheet it used to live in, because the thing that
 * settles a claim is now the box on the row: a checkbox two taps deep inside
 * an edit sheet is a checkbox nobody ticks, and ticking one off is the most
 * frequent thing anybody does to a task. The sheet is for correcting a record;
 * this is for finishing one, and they are not the same act.
 *
 * Impure, like `fileEntry` beside it: closing a claim writes to the journal and
 * takes back whatever the phone had queued against it. What belongs to the
 * caller is the words — the screen reader's sentence and the toast's — because
 * only the caller knows whether it has room to print them.
 */
type Settlement = {
  /** What ticking the box would do, as a sentence a screen reader can read. */
  label: string;
  /** What to say once it is done. */
  said: string;
  run: () => void;
};

export function settlementOf(event: TimelineEvent): Settlement | null {
  switch (event.kind) {
    case 'Task':
      return {
        label: event.closed ? 'Mark as not done' : 'Mark as done',
        said: event.closed ? 'Task reopened' : 'Task done',
        // Ticked off, its nudges taken back, and the next one armed where it
        // repeats — all three in one place. See `settleTask`.
        run: () => void settleTask(event.rowId),
      };
    case 'Meeting':
      return {
        label: event.closed ? 'Mark as not attended' : 'Mark as attended',
        said: event.closed ? 'Meeting reopened' : 'Meeting attended',
        run: () => actions.toggleAttended(event.rowId),
      };
    case 'Person':
      return {
        label: event.closed ? 'Mark as not followed up' : 'Mark as followed up',
        said: event.closed ? 'Follow-up reopened' : 'Followed up',
        run: () => {
          const person = getState().people.find((p) => p.id === event.rowId);
          // Closing it cancels the nudge that was still coming; reopening it
          // does not re-arm one, because the day it would have landed on has
          // very likely gone.
          if (!event.closed) void cancelFollowUp(person?.reminderId);
          actions.closeFollowUp(event.rowId, !event.closed);
        },
      };
    default:
      return null;
  }
}
