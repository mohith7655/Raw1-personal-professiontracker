import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { FeelScale } from '../FeelScale';
import { ENERGY_FACES, ENERGY_WORDS, MOOD_FACES, MOOD_WORDS } from '../../types';

/**
 * The five-step scale both feelings are asked on.
 *
 * Its job is to be readable without being tapped. A row of pictures can say
 * which end of a scale it is on and still leave you unable to point at the
 * step someone means, which is why every step is named under its own face and
 * not only in the header once something is chosen.
 */

const energy = (value?: number, onChange: (next: number | undefined) => void = () => {}) =>
  render(
    <FeelScale
      label="Energy"
      faces={ENERGY_FACES}
      words={ENERGY_WORDS}
      value={value}
      onChange={onChange}
    />,
  );

describe('the feel scale', () => {
  it('draws every step with its own word under it', async () => {
    await energy();

    for (const face of ENERGY_FACES) expect(screen.getByText(face)).toBeOnTheScreen();
    for (const word of ENERGY_WORDS) expect(screen.getByText(word)).toBeOnTheScreen();
  });

  it('says nothing has been said until something has', async () => {
    await energy();
    expect(screen.getByText('Not said')).toBeOnTheScreen();
  });

  it('names the answer in the header once one is given', async () => {
    await energy(4);

    expect(screen.queryByText('Not said')).not.toBeOnTheScreen();
    // Twice over: under its own face, and again as the answer.
    expect(screen.getAllByText('High')).toHaveLength(2);
  });

  it('reports the step that was tapped', async () => {
    const chose: (number | undefined)[] = [];
    await energy(undefined, (next) => chose.push(next));

    await fireEvent.press(screen.getByLabelText('Energy: Max'));

    expect(chose).toEqual([5]);
  });

  it('clears on the step already chosen, which is the only way back', async () => {
    const chose: (number | undefined)[] = [];
    await energy(3, (next) => chose.push(next));

    await fireEvent.press(screen.getByLabelText('Energy: Okay'));

    expect(chose).toEqual([undefined]);
  });
});

/**
 * Energy is monkeys and mood is faces, and that is the point of the change.
 *
 * The two scales used to share `😐` in the middle, so the one row a glance
 * could confuse for the other was the row where they said different things.
 */
describe('the two scales side by side', () => {
  it('share no picture between them', () => {
    expect(ENERGY_FACES.filter((face) => MOOD_FACES.includes(face))).toEqual([]);
  });

  it('run five steps each, named end to end', () => {
    expect(ENERGY_FACES).toHaveLength(ENERGY_WORDS.length);
    expect(MOOD_FACES).toHaveLength(MOOD_WORDS.length);
    expect(ENERGY_WORDS[0]).toBe('Dead');
    expect(ENERGY_WORDS[4]).toBe('Max');
  });

  it('keeps the face and the word of a step together', async () => {
    await energy();

    // The word under a face belongs to that face: reading the third tile has
    // to give the third answer, or the labels are decoration.
    const okay = within(screen.getByLabelText('Energy: Okay'));
    expect(okay.getByText(ENERGY_FACES[2])).toBeOnTheScreen();
    expect(okay.getByText('Okay')).toBeOnTheScreen();
  });
});
