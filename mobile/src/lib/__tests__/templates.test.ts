import { actions, getState, unloadStore } from '../../store';

/**
 * Templates: named interviews, run when you have something to capture.
 *
 * Deliberately not `Ask`s. A question is scheduled — it has an hour, the days
 * it runs, a routine and triggers that raise it — and none of that is true
 * here. They share only the shape of "a list of questions". See `Template`.
 */
beforeEach(() => {
  unloadStore();
});

const only = () => getState().templates[0];

describe('making one', () => {
  it('is made by naming it, and starts with nothing in it', () => {
    const made = actions.addTemplate('New idea')!;

    // Not one blank question: a template with an empty step reads as a
    // template with a step, and the list of them is read by the count.
    expect(made.label).toBe('New idea');
    expect(made.questions).toEqual([]);
    expect(getState().templates).toHaveLength(1);
  });

  it('refuses a name that is only whitespace', () => {
    expect(actions.addTemplate('   ')).toBeNull();
    expect(getState().templates).toHaveLength(0);
  });

  it('files as an idea and speaks in the default voice until told otherwise', () => {
    const made = actions.addTemplate('New idea')!;

    expect(made.type).toBe('idea');
    expect(made.voice).toBe('alloy');
  });
});

describe('the questions inside one', () => {
  const withQuestions = (...questions: string[]) => {
    const made = actions.addTemplate('New idea')!;
    questions.forEach((q) => actions.addTemplateQuestion(made.id, q));
    return made;
  };

  it('keeps them in the order they were written, which is the interview', () => {
    withQuestions('What is it about?', 'What should we call it?');

    expect(only().questions).toEqual(['What is it about?', 'What should we call it?']);
  });

  it('ignores a question that is only whitespace', () => {
    const made = withQuestions('What is it about?');
    actions.addTemplateQuestion(made.id, '   ');

    expect(only().questions).toHaveLength(1);
  });

  it('rewords one in place', () => {
    const made = withQuestions('What is it?', 'What should we call it?');
    actions.setTemplateQuestion(made.id, 0, 'What is the idea about?');

    expect(only().questions[0]).toBe('What is the idea about?');
    expect(only().questions).toHaveLength(2);
  });

  it('takes one out when it is cleared, which is how it is deleted', () => {
    const made = withQuestions('What is it?', 'What should we call it?');
    actions.setTemplateQuestion(made.id, 0, '');

    // The row is a text box, and a box you have emptied has been emptied on
    // purpose. A ✕ beside it would be a second control saying the same thing.
    expect(only().questions).toEqual(['What should we call it?']);
  });

  it('moves one up and down its own spine', () => {
    const made = withQuestions('First', 'Second', 'Third');

    actions.moveTemplateQuestion(made.id, 2, -1);
    expect(only().questions).toEqual(['First', 'Third', 'Second']);

    actions.moveTemplateQuestion(made.id, 0, 1);
    expect(only().questions).toEqual(['Third', 'First', 'Second']);
  });

  it('does not move one off either end', () => {
    const made = withQuestions('First', 'Second');

    actions.moveTemplateQuestion(made.id, 0, -1);
    actions.moveTemplateQuestion(made.id, 1, 1);

    expect(only().questions).toEqual(['First', 'Second']);
  });
});

describe('changing and dropping one', () => {
  it('takes a different kind and a different voice', () => {
    const made = actions.addTemplate('Workout debrief')!;
    actions.updateTemplate(made.id, { type: 'task', voice: 'nova' });

    expect(only().type).toBe('task');
    expect(only().voice).toBe('nova');
  });

  it('drops it, and leaves the others alone', () => {
    const first = actions.addTemplate('New idea')!;
    actions.addTemplate('Workout debrief');

    actions.removeTemplate(first.id);

    expect(getState().templates.map((t) => t.label)).toEqual(['Workout debrief']);
  });

  it('schedules nothing, because a template is not a question', () => {
    const made = actions.addTemplate('New idea')!;
    actions.addTemplateQuestion(made.id, 'What is it about?');

    // The distinction the whole type exists for: a template is run because you
    // have an idea right now, so nothing about it belongs on a clock.
    expect(getState().asks).toHaveLength(0);
    expect(getState().triggers).toHaveLength(0);
  });
});
