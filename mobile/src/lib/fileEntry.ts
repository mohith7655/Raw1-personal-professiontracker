import { armFollowUp } from '../notify';
import { actions } from '../store';
import type { EntryType, MealKind } from '../types';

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
  } = {},
): void {
  const { on, tagIds, routineId, mealKind, aside } = opts;
  switch (type) {
    case 'meal':
      actions.addMeal(text, mealKind, on, tagIds, routineId, aside);
      return;
    case 'person': {
      const person = actions.addPerson(text, undefined, on, tagIds, routineId, aside);
      void armFollowUp(person);
      return;
    }
    case 'task':
      actions.addTask(text, on, tagIds, routineId, aside);
      return;
    case 'meeting':
      actions.addMeeting(text, on, tagIds, routineId, aside);
      return;
    // An idea is the fallback as well as a kind of its own: `emotion` and
    // `sleep` are answered on their own scales and never reach here, and a
    // kind this does not know is still something the person said.
    case 'idea':
    default:
      actions.addIdea(text, on, tagIds, routineId, aside);
  }
}
