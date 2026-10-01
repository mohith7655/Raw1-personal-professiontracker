import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { FeelScale } from '../FeelScale';
import { ENERGY_FACES, ENERGY_WORDS, MOOD_FACES, MOOD_WORDS } from '../../types';

/**
 * The five-step scale both feelings are asked on.
 *
 * Unanswered, it is five faces on one line. Answered, it is the one face that
 * was chosen, named — the other four go, so a settled answer looks settled.
 * If the answer stopped naming itself, a row of pictures would say which end
 * of the scale it was on and leave nobody able to say which step; if the
 * other faces stayed, the scale would never look answered.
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
  it('offers all five faces until something has been said, each named for a screen reader', async () => {
    await energy();

    for (const face of ENERGY_FACES) expect(screen.getByText(face)).toBeOnTheScreen();
    for (const word of ENERGY_WORDS) {
      expect(screen.getByLabelText(`Energy: ${word}`).props.accessibilityState).toMatchObject({
        selected: false,
      });
    }
  });

  it('keeps only the chosen face once one is given, and names it', async () => {
    await energy(4);

    expect(screen.getByText(ENERGY_FACES[3])).toBeOnTheScreen();
    expect(screen.getByText('High')).toBeOnTheScreen();
    for (const face of ENERGY_FACES.filter((_, i) => i !== 3)) {
      expect(screen.queryByText(face)).not.toBeOnTheScreen();
    }
    expect(screen.getByLabelText('Energy: High').props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it('marks the answer with a cross, since tapping it takes the answer off', async () => {
    await energy(4);

    const answer = within(screen.getByLabelText('Energy: High'));
    expect(answer.getAllByTestId('cross-glyph')).toHaveLength(1);
  });

  it('draws no cross while nothing is chosen', async () => {
    await energy();
    expect(screen.queryAllByTestId('cross-glyph')).toHaveLength(0);
  });

  it('reports the step that was tapped', async () => {
    const chose: (number | undefined)[] = [];
    await energy(undefined, (next) => chose.push(next));

    await fireEvent.press(screen.getByLabelText('Energy: Max'));

    expect(chose).toEqual([5]);
  });

  it('takes the answer back when it is tapped, which is the only way back', async () => {
    const chose: (number | undefined)[] = [];
    await energy(3, (next) => chose.push(next));

    await fireEvent.press(screen.getByLabelText('Energy: Okay'));

    expect(chose).toEqual([undefined]);
  });

  it('brings all five back once the answer is taken back, to choose again', async () => {
    const Held = () => {
      const [value, setValue] = React.useState<number | undefined>(2);
      return (
        <FeelScale
          label="Energy"
          faces={ENERGY_FACES}
          words={ENERGY_WORDS}
          value={value}
          onChange={setValue}
        />
      );
    };
    await render(<Held />);
    expect(screen.queryByText(ENERGY_FACES[4])).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Energy: Low'));
    await fireEvent.press(screen.getByLabelText('Energy: Max'));

    expect(screen.getByText('Max')).toBeOnTheScreen();
    expect(screen.queryByText(ENERGY_FACES[1])).not.toBeOnTheScreen();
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

  it('keeps the face and the word of an answer together', async () => {
    await energy(3);

    // The word on the answer belongs to its face: choosing the third face has
    // to read back as the third answer, or the word is decoration.
    const okay = within(screen.getByLabelText('Energy: Okay'));
    expect(okay.getByText(ENERGY_FACES[2])).toBeOnTheScreen();
    expect(okay.getByText('Okay')).toBeOnTheScreen();
  });
});
