import { buildTimeline } from '../timeline';
import { pendingPrompts } from '../prompts';
import { actions, getState, unloadStore } from '../../store';

/**
 * Which part of the day an answer came out of.
 *
 * A routine is a schedule, not a record, so it never becomes a row of its own.
 * What it leaves on the day is provenance: every answer it raised carries its
 * id, and the timeline can be read back by the routine that produced each one.
 */
beforeEach(() => {
  unloadStore();
});

const rowFor = (title: string) =>
  buildTimeline(getState()).find((event) => event.title === title);

describe('a question assigned to a routine', () => {
  it('offers the routine on the prompt it raises', () => {
    const morning = actions.addRoutine('Morning routine')!;
    const ask = actions.addAsk('What is the one thing today?', '00:01', 'task');
    actions.updateAsk(ask.id, { routineId: morning.id });

    const raised = pendingPrompts(getState()).find((p) => p.question === ask.question);
    expect(raised?.routineId).toBe(morning.id);
  });

  it('writes it onto the record the answer becomes', () => {
    const morning = actions.addRoutine('Morning routine')!;

    // What `CheckIn.fileEntry` does with `prompt.routineId` once the answer is
    // filed — the id, not the name, so renaming the routine keeps the link.
    actions.addTask('Draft the release notes', undefined, undefined, morning.id);

    expect(rowFor('Draft the release notes')?.routineId).toBe(morning.id);
  });

  it('leaves everything captured outside a routine unattributed', () => {
    // Most of the journal. A quick capture belongs to no part of the day, and
    // guessing one for it would invent the provenance the field exists to say.
    actions.addIdea('Rewrite the onboarding copy');

    expect(rowFor('Rewrite the onboarding copy')?.routineId).toBeUndefined();
  });

  it('survives the routine being renamed, and outlives it being deleted', () => {
    const morning = actions.addRoutine('Morning routine')!;
    actions.addMeal('Porridge', 'breakfast', undefined, undefined, morning.id);

    actions.updateRoutine(morning.id, { label: 'Early start' });
    expect(rowFor('Porridge')?.routineId).toBe(morning.id);

    // The row keeps the id either way; the screen resolves it to a name and
    // simply stops naming one when the routine is gone. What it must not do is
    // lose the meal along with the routine.
    actions.removeRoutine(morning.id);
    expect(rowFor('Porridge')).toBeDefined();
  });
});
