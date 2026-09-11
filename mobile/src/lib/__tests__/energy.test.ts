import { energyAnswer, energyQuestions, withEnergyFaces } from '../energy';
import { actions, getState, unloadStore } from '../../store';

/**
 * The energy scale, written onto a record and read back off one.
 *
 * An energy answer used to be a star rating — "How is the energy level?: 3★" —
 * which is a count of something unnamed where what was wanted is a level. The
 * scale writes a face and a word now, and the records already carrying stars
 * are read back through the same scale rather than rewritten on disk.
 */
beforeEach(() => {
  unloadStore();
});

const ENERGY = 'How is the energy level?';

/** A detailed question with one step answered on the energy scale. */
const energyStep = (question = ENERGY) => {
  const ask = actions.addAsk('Evening debrief', '20:00', 'idea')!;
  actions.updateAsk(ask.id, {
    flowMode: 'flow',
    flowSteps: [{ id: 's1', question, responseFormat: 'energy' }],
  });
  return ask;
};

describe('energyAnswer', () => {
  it('says the level as a face and the word for it', () => {
    // Both halves. The face is what the row is read by; the word is what
    // survives being read out loud or landing in a font with no colour emoji.
    expect(energyAnswer(1)).toBe('😢 Dead');
    expect(energyAnswer(3)).toBe('😐 Okay');
    expect(energyAnswer(5)).toBe('😄 Max');
  });

  it('says nothing for a level the scale does not have', () => {
    // Rather than reaching past the end of the list and writing "undefined".
    expect(energyAnswer(0)).toBe('');
    expect(energyAnswer(6)).toBe('');
    expect(energyAnswer(2.5)).toBe('');
  });
});

describe('energyQuestions', () => {
  it('finds a step answered on the scale', () => {
    energyStep();
    expect(energyQuestions(getState())).toEqual([ENERGY]);
  });

  it('finds a question answered on the scale outright', () => {
    const ask = actions.addAsk('How is the energy level?', '20:00', 'idea')!;
    actions.updateAsk(ask.id, { responseFormat: 'energy' });

    expect(energyQuestions(getState())).toEqual([ENERGY]);
  });

  it('finds it among several formats, not only as the first', () => {
    const ask = actions.addAsk('How is the energy level?', '20:00', 'idea')!;
    actions.updateAsk(ask.id, {
      responseFormat: 'text',
      responseFormats: ['text', 'energy'],
    });

    expect(energyQuestions(getState())).toEqual([ENERGY]);
  });

  it('leaves out a question answered any other way', () => {
    const ask = actions.addAsk('How is the energy level?', '20:00', 'idea')!;
    actions.updateAsk(ask.id, { responseFormat: 'rating' });

    expect(energyQuestions(getState())).toEqual([]);
  });
});

describe('withEnergyFaces', () => {
  it('reads a record already written with stars back as the face', () => {
    energyStep();

    // The entry as the old rating step filed it, with an answer run on after
    // it the way a spoken one arrives.
    expect(
      withEnergyFaces(getState(), 'How is the energy level?: 3★. The mood was amazing.'),
    ).toBe('How is the energy level?: 😐 Okay. The mood was amazing.');
  });

  it('leaves the stars of a question that is not on the scale', () => {
    energyStep();

    // Marked energy is the whole of the licence to rewrite. Another question's
    // rating is a rating, and stays one.
    expect(withEnergyFaces(getState(), 'How hard was it?: 3★')).toBe('How hard was it?: 3★');
  });

  it('reads every star answer in an entry that holds several', () => {
    const ask = energyStep();
    actions.updateAsk(ask.id, {
      flowSteps: [
        { id: 's1', question: ENERGY, responseFormat: 'energy' },
        { id: 's2', question: 'And after lunch?', responseFormat: 'energy' },
      ],
    });

    expect(
      withEnergyFaces(getState(), `${ENERGY}: 1★\nAnd after lunch?: 5★`),
    ).toBe(`${ENERGY}: 😢 Dead\nAnd after lunch?: 😄 Max`);
  });

  it('reads a question whose wording is full of regular expression syntax', () => {
    energyStep('Energy (1-5)? [be honest]');

    // The wording is matched literally. Read as a pattern, the brackets and
    // the parentheses would match nothing and the row would keep its stars.
    expect(
      withEnergyFaces(getState(), 'Energy (1-5)? [be honest]: 4★'),
    ).toBe('Energy (1-5)? [be honest]: 🙂 High');
  });

  it('hands back a record with no stars in it untouched', () => {
    energyStep();
    const plain = 'Worked on the app, then had a call.';

    expect(withEnergyFaces(getState(), plain)).toBe(plain);
  });

  it('puts the stars back when the question stops being an energy one', () => {
    const ask = energyStep();
    const written = `${ENERGY}: 3★`;
    expect(withEnergyFaces(getState(), written)).toBe(`${ENERGY}: 😐 Okay`);

    actions.updateAsk(ask.id, {
      flowSteps: [{ id: 's1', question: ENERGY, responseFormat: 'rating' }],
    });

    // Nothing was written to disk, so the record still says what it said.
    expect(withEnergyFaces(getState(), written)).toBe(written);
  });
});
