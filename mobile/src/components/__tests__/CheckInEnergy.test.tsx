import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { CheckIn } from '../CheckIn';
import { actions, feelFor, getState, ideasFor, unloadStore } from '../../store';
import { dayKey } from '../../lib/date';
import { buildTimeline } from '../../lib/timeline';
import type { Prompt } from '../../lib/prompts';

/**
 * Answering a question on the energy scale.
 *
 * The scale used to be reached by setting a question to the generic 1–5
 * rating, which filed "How is the energy level?: 3★" — a count of something
 * unnamed. Energy is its own format now, answered with the five faces the rest
 * of the app asks a scale with, and what it writes is the level.
 */
const ENERGY = 'How is the energy level?';

beforeEach(() => {
  unloadStore();
});

const asked = (over: Partial<Prompt> = {}): Prompt => ({
  id: 'energy',
  question: ENERGY,
  domain: 'personal',
  type: 'idea',
  responseFormat: 'energy',
  ...over,
});

const open = async (prompt: Prompt = asked()) => {
  const onDone = jest.fn();
  await render(
    <CheckIn prompts={[prompt]} onDone={onDone} onDismiss={jest.fn()} onStopAsking={jest.fn()} />,
  );
  return { onDone };
};

const ideasToday = () => ideasFor(getState(), dayKey());

describe('a question answered on the energy scale', () => {
  it('asks it with the five faces rather than a row of stars', async () => {
    await open();

    expect(screen.getByLabelText('Energy: Okay')).toBeOnTheScreen();
    expect(screen.queryByText('3★')).not.toBeOnTheScreen();
  });

  it('files the level, not a number out of five', async () => {
    await open();
    await fireEvent.press(screen.getByLabelText('Energy: Okay'));
    await fireEvent.press(screen.getByLabelText('Done'));

    expect(ideasToday().map((i) => i.text)).toEqual(['Energy: 😐 Okay']);
  });

  it('counts as an answer, so the footer can be finished', async () => {
    await open();
    expect(screen.getByText(/· 0 answered$/)).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Energy: High'));
    expect(screen.getByText(/· 1 answered$/)).toBeOnTheScreen();
  });

  it('also lands on the day, since a day’s energy is a day’s energy', async () => {
    await open();
    await fireEvent.press(screen.getByLabelText('Energy: Max'));

    expect(feelFor(getState(), dayKey()).energy).toBe(5);
  });

  it('leaves the record alone on a question that only pins the scale', async () => {
    // `withEnergy` asks about energy *alongside* whatever the question really
    // asks. Writing it onto the entry too would put a level on the end of
    // every meal note.
    await open(asked({ responseFormat: 'text', withEnergy: true }));
    await fireEvent.changeText(screen.getByPlaceholderText('Write or speak your answer...'), 'Had breakfast');
    await fireEvent.press(screen.getByLabelText('Next question'));
    await fireEvent.press(screen.getByLabelText('Energy: Okay'));
    await fireEvent.press(screen.getByLabelText('Done'));

    // The day has the level; the entry does not. ("Answered" is what this
    // page has always filed for a question whose only answer was a scale.)
    expect(feelFor(getState(), dayKey()).energy).toBe(3);
    expect(ideasToday().map((i) => i.text)).toEqual(['Had breakfast']);
  });

  it('reaches the page when it is one of several formats', async () => {
    // The list used to be declared on a prompt and never filled in, so only
    // the first format of a question ever reached this page.
    await open(asked({ responseFormat: 'text', responseFormats: ['text', 'energy'] }));

    expect(screen.getByLabelText('Energy: Okay')).toBeOnTheScreen();
  });
});

describe('a step of a flow answered on the energy scale', () => {
  const flow = asked({
    responseFormat: 'text',
    flowMode: 'flow',
    flowSteps: [{ id: 's1', question: ENERGY, responseFormat: 'energy' }],
  });

  it('writes the level into the line the step owns', async () => {
    await open(flow);
    await fireEvent.press(screen.getByLabelText(`${ENERGY}: Okay`));
    await fireEvent.press(screen.getByLabelText('Done'));

    expect(ideasToday().map((i) => i.text)).toEqual([`${ENERGY}: 😐 Okay`]);
  });
});

describe('the records already written with stars', () => {
  it('reads them back as the face, once the question is on the scale', async () => {
    const ask = actions.addAsk('Evening debrief', '20:00', 'idea')!;
    actions.updateAsk(ask.id, {
      flowMode: 'flow',
      flowSteps: [{ id: 's1', question: ENERGY, responseFormat: 'energy' }],
    });
    // The entry exactly as the old rating step filed it.
    actions.addIdea(`${ENERGY}: 3★. The mood was amazing.`);

    const row = buildTimeline(getState()).find((e) => e.kind === 'Idea');
    expect(row?.title).toBe(`${ENERGY}: 😐 Okay. The mood was amazing.`);

    // And nothing was rewritten on disk.
    expect(getState().ideas[0].text).toContain('3★');
  });
});
