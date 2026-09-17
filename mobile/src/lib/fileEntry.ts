import { armDeadline, armFollowUp } from '../notify';
import { actions } from '../store';
import type { Dated, EntrySource, EntryType, MealKind } from '../types';

/** The journal collections that can own a saved place. */
export type ObjectTimelineKind = 'Meal' | 'Person' | 'Meeting' | 'Task' | 'Idea';

/**
 * The collection an entry lands in after `fileEntry` resolves its kind.
 *
 * Sleep and emotion do not reach this function in normal use. Should one
 * arrive from an older caller, `fileEntry` stores it as an Idea, so the place
 * must follow that same fallback rather than silently being lost.
 */
export function objectTimelineKindFor(type: EntryType): ObjectTimelineKind {
  switch (type) {
    case 'meal':
      return 'Meal';
    case 'person':
      return 'Person';
    case 'meeting':
      return 'Meeting';
    case 'task':
      return 'Task';
    case 'idea':
    case 'emotion':
    case 'sleep':
    default:
      return 'Idea';
  }
}

/**
 * What an answer becomes once it is filed.
 *
 * One rule, because there are two places that answer a question now — the
 * check-in, and a template run as an interview — and "an idea files as an
 * Idea, a name files as a Person and arms its follow-up" is a fact about the
 * journal rather than about either screen. Two copies of it would drift the
 * moment a kind was added.
 *
 * `person` is the one that is more than a write: a name filed without the
 * nudge that brings it back is a contact list, and the whole point of keeping
 * it is being asked about them again. See `armFollowUp`.
 *
 * Returns the id it was written under, for a caller that has something to hang
 * off it — the tasks a meeting left you owing name the meeting. See
 * `Task.fromId`. Undefined only for a kind whose store action mints nothing
 * worth naming.
 */
export function fileEntry(
  type: EntryType,
  text: string,
  opts: {
    on?: string;
    tagIds?: string[];
    routineId?: string;
    mealKind?: MealKind;
    /**
     * A line added by hand after the capture — see `Idea.aside`.
     *
     * Carried through every kind rather than only the ones that seemed likely
     * to want it: a template files as whichever kind it was set to, and a note
     * that survives on an Idea and vanishes on a Meal would be a field that
     * works or does not depending on a setting made weeks earlier.
     */
    aside?: string;
    /**
     * When it is owed, and everything that hangs off that hour — see `Dated`.
     *
     * Only a task and an idea can carry one, which is the same pair the
     * journal keeps a deadline on anywhere else: a meal is a thing that
     * happened and a person's own nudge is the follow-up armed below. Passed
     * for any kind and quietly dropped by the rest, so a caller that collects
     * a deadline does not have to know which kinds will use it.
     */
    owed?: Dated;
    /**
     * Who is filing this — see `EntrySource`.
     *
     * Left off by everything a person is sitting in front of, which is what
     * the store's default already assumes. The two screens that pass it are
     * the ones where the words arrived as speech: the assistant's questions
     * and a template run as an interview. Both look exactly like a typed
     * answer once they are filed, and that is the confusion this settles.
     */
    source?: EntrySource;
  } = {},
): string {
  const { on, tagIds, routineId, mealKind, aside, owed, source } = opts;
  switch (type) {
    case 'meal':
      return actions.addMeal(text, mealKind, on, tagIds, routineId, aside, source).id;
    case 'person': {
      const person = actions.addPerson(text, undefined, on, tagIds, routineId, aside, source);
      void armFollowUp(person);
      return person.id;
    }
    case 'task': {
      const task = actions.addTask(text, on, tagIds, routineId, aside, owed, source);
      // A deadline with nothing scheduled against it is a note to yourself,
      // which is a different promise from the one the sheet made.
      void armDeadline(task);
      return task.id;
    }
    case 'meeting':
      return actions.addMeeting(text, on, tagIds, routineId, aside, source).id;
    // An idea is the fallback as well as a kind of its own: `emotion` and
    // `sleep` are answered on their own scales and never reach here, and a
    // kind this does not know is still something the person said.
    case 'idea':
    default: {
      const idea = actions.addIdea(text, on, tagIds, routineId, aside, owed, source);
      void armDeadline(idea);
      return idea.id;
    }
  }
}

/**
 * The kinds that can be owed by an hour.
 *
 * The two the journal keeps a `Dated` on, which is the rule `fileEntry` itself
 * enforces above: a meal is a thing that happened, and a person's own nudge is
 * the follow-up it arms. It lives here rather than beside each control that
 * asks, because it was written out three times — in the spoken intake, in the
 * interview's filing card, and in the row of tools under the microphone — and
 * a kind added to one of those copies is a deadline silently dropped by the
 * other two.
 */
export const OWEABLE = new Set<EntryType>(['task', 'idea']);
