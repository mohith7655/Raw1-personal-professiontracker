import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { CheckIn } from '../CheckIn';
import { actions, getState, ideasFor, unloadStore } from '../../store';
import { dayKey } from '../../lib/date';
import type { Prompt } from '../../lib/prompts';

/**
 * "Nothing" is an answer; Skip is a refusal. They used to be the same button.
 *
 * Both were wired to `onSkip`, so the one labelled "Nothing" — offered as
 * `Answer: Nothing` to a screen reader — filed no record and left the footer
 * saying the question was still unanswered. Saying nothing happened today is a
 * thing that happened, and the page has to take it as one.
 */

const IDEA: Prompt = {
  id: 'idea',
  question: 'Any idea worth keeping?',
  domain: 'personal',
  type: 'idea',
};

beforeEach(() => {
  unloadStore();
});

async function openCheckIn() {
  const onDone = jest.fn();
  await render(
    <CheckIn prompts={[IDEA]} onDone={onDone} onDismiss={jest.fn()} onStopAsking={jest.fn()} />,
  );
  return { onDone };
}

const ideasToday = () => ideasFor(getState(), dayKey());

describe('CheckIn — nothing happened', () => {
  it('starts with the question unanswered', async () => {
    await openCheckIn();
    expect(screen.getByText('0 of 1 answered')).toBeOnTheScreen();
  });

  it('counts Nothing as an answer', async () => {
    await openCheckIn();
    await fireEvent.press(screen.getByLabelText('Answer: Nothing'));

    expect(screen.getByText('1 of 1 answered')).toBeOnTheScreen();
  });

  it('files Nothing as the answer at Done', async () => {
    const { onDone } = await openCheckIn();
    await fireEvent.press(screen.getByLabelText('Answer: Nothing'));
    await fireEvent.press(screen.getByText('Done'));

    expect(ideasToday().map((i) => i.text)).toEqual(['Nothing']);
    expect(onDone).toHaveBeenCalled();
  });

  it('still treats Skip as a refusal, and files nothing', async () => {
    await openCheckIn();
    await fireEvent.press(screen.getByLabelText('Skip this question for today'));

    expect(screen.getByText('0 of 1 answered')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Done'));
    expect(ideasToday()).toEqual([]);
  });

  it('drops the Nothing button once something has been written', async () => {
    await openCheckIn();
    await fireEvent.changeText(
      screen.getByPlaceholderText('Write or speak your answer...'),
      'Two things about the router',
    );

    // Nothing is the shorthand for a blank, so it has no business sitting next
    // to a filled-in field.
    expect(screen.queryByLabelText('Answer: Nothing')).not.toBeOnTheScreen();
    expect(screen.getByText('1 of 1 answered')).toBeOnTheScreen();
  });
});

/**
 * Where an answer files is shown here, and settled here.
 *
 * The picker used to open blank on every answer, so a question filed under
 * Health · #Tasks when it was written asked for both again at the moment of
 * answering it — work already done, presented as still to do. Then it opened
 * already filled in, but still live: the whole rail of headings and every
 * label under them, under a question being answered.
 *
 * Now it is read. The filing arrives already decided — from the question, the
 * trigger that raised it and the routine that trigger is in — and a live row
 * under the answer box only ever added the chance to undo that by brushing
 * past it. Where a question files is a decision about the question, made where
 * the question is.
 */
describe('CheckIn — a question that is already filed', () => {
  const filed = () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const tasks = actions.addTag('Tasks', 'tag', '#222', health.id)!;
    return { health, tasks };
  };

  const openFiled = async (tagIds: string[]) => {
    const onDone = jest.fn();
    await render(
      <CheckIn
        prompts={[{ ...IDEA, tagIds }]}
        onDone={onDone}
        onDismiss={jest.fn()}
        onStopAsking={jest.fn()}
      />,
    );
    return { onDone };
  };

  it('opens with the heading it is already filed under', async () => {
    const { health, tasks } = filed();
    await openFiled([health.id, tasks.id]);

    expect(screen.getByLabelText('Category Health')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Select Category')).not.toBeOnTheScreen();
  });

  it('shows the labels it carries, as labels rather than as controls', async () => {
    const { health, tasks } = filed();
    await openFiled([health.id, tasks.id]);

    expect(screen.getByLabelText('Filed under Tasks')).toBeOnTheScreen();
    // Not the tickable version of the same word, which is the one that gets
    // tapped by a thumb on its way to the answer box.
    expect(screen.queryByLabelText('Tag Tasks')).not.toBeOnTheScreen();
  });

  it('files the answer under them without being asked again', async () => {
    const { health, tasks } = filed();
    await openFiled([health.id, tasks.id]);
    await fireEvent.press(screen.getByLabelText('Answer: Nothing'));
    await fireEvent.press(screen.getByText('Done'));

    expect(ideasToday()[0]?.tagIds).toEqual([health.id, tasks.id]);
  });

  it('keeps them when something else on the draft is touched first', async () => {
    const { health, tasks } = filed();
    await openFiled([health.id, tasks.id]);

    // The first edit used to start from a blank draft and drop the labels the
    // picker was showing.
    await fireEvent.press(screen.getByLabelText('Answer: Nothing'));
    await fireEvent.press(screen.getByText('Done'));

    expect(ideasToday()[0]?.tagIds).toContain(tasks.id);
  });

  it('offers no way to take a label off, or to let the heading go', async () => {
    const { health } = filed();
    await openFiled([health.id]);

    // The ✕ on the heading and the lock that would bring the row back to life
    // are both gone: this page shows the filing, and there is no way in.
    expect(screen.queryByLabelText('Clear the category Health')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Edit category and tags')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Manage tags')).not.toBeOnTheScreen();
  });

  it('files the answer under what it showed, untouched', async () => {
    const { health, tasks } = filed();
    await openFiled([health.id, tasks.id]);
    await fireEvent.press(screen.getByLabelText('Answer: Nothing'));
    await fireEvent.press(screen.getByText('Done'));

    // What the row shows is what gets filed. Nothing on this page can move it,
    // so the two cannot disagree.
    expect(ideasToday()[0]?.tagIds).toEqual([health.id, tasks.id]);
  });

  it('says so plainly on a question filed under nothing', async () => {
    filed();
    await openFiled([]);

    // Rather than the row of headings with none of them on, which is the
    // question being asked of somebody who is not being asked anything — and
    // asked here, where the answer is the only thing being asked for.
    expect(screen.getByText('Not filed under a category')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Category Health')).not.toBeOnTheScreen();
  });
});

/**
 * Answering a question that offers choices.
 *
 * A check-in arrives while you are doing something else and is answered
 * half-looking. Three same-shaped pills of grey text have to be read to be
 * used; a glyph beside the words is recognised instead — the same reason the
 * two scales are faces rather than numbers.
 *
 * And how many may be taken was never said. Choices have always accepted as
 * many as you tapped, which is right for "what was in it" and wrong for
 * "which meal was this" — so the writer decides, and the row says which.
 */
describe('CheckIn — the choices on a question', () => {
  const MEAL = (over: Partial<Prompt> = {}): Prompt => ({
    id: 'meal',
    question: 'What did you eat?',
    domain: 'personal',
    type: 'meal',
    responseFormat: 'choice',
    options: ['Ate out', 'Home cooked', 'Skipped it'],
    ...over,
  });

  const openWith = async (prompt: Prompt) =>
    render(
      <CheckIn
        prompts={[prompt]}
        onDone={jest.fn()}
        onDismiss={jest.fn()}
        onStopAsking={jest.fn()}
      />,
    );

  const chosen = (label: string) =>
    screen.getByLabelText(label).props.accessibilityState?.checked;

  it('shows the glyph the writer put on a choice', async () => {
    await openWith(MEAL({ optionEmoji: { 'Ate out': '🍕', 'Home cooked': '🥗' } }));

    expect(screen.getByText('🍕')).toBeOnTheScreen();
    expect(screen.getByText('🥗')).toBeOnTheScreen();
    // A choice the writer left plain stays plain rather than getting a stand-in.
    expect(screen.getByLabelText('Skipped it')).toBeOnTheScreen();
  });

  it('takes as many as you tap, and says so', async () => {
    await openWith(MEAL());

    expect(screen.getByText('Select any that apply')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Ate out'));
    await fireEvent.press(screen.getByLabelText('Home cooked'));

    expect(chosen('Ate out')).toBe(true);
    expect(chosen('Home cooked')).toBe(true);
  });

  it('replaces rather than adds where only one may be picked', async () => {
    await openWith(MEAL({ choiceMode: 'one' }));

    expect(screen.getByText('Pick one')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Ate out'));
    await fireEvent.press(screen.getByLabelText('Home cooked'));

    // The second answer is the answer, not a second one.
    expect(chosen('Ate out')).toBe(false);
    expect(chosen('Home cooked')).toBe(true);
  });

  it('lets a single pick be taken back', async () => {
    await openWith(MEAL({ choiceMode: 'one' }));

    await fireEvent.press(screen.getByLabelText('Ate out'));
    await fireEvent.press(screen.getByLabelText('Ate out'));

    // An answer given by accident needs a way back that is not picking a
    // different lie, and on a single-pick row there is no other one.
    expect(chosen('Ate out')).toBe(false);
  });

  it('still takes several on a question written before the setting existed', async () => {
    await openWith(MEAL({ choiceMode: undefined }));

    await fireEvent.press(screen.getByLabelText('Ate out'));
    await fireEvent.press(screen.getByLabelText('Home cooked'));

    expect(chosen('Ate out')).toBe(true);
    expect(chosen('Home cooked')).toBe(true);
  });
});
