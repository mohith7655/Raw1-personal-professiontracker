import { ENERGY_WORDS, MOOD_FACES, type State } from '../types';

/**
 * The energy scale, as a question is answered on it and as it is read back.
 *
 * An energy answer used to be written by the generic 1–5 rating, which put
 * "How is the energy level?: 3★" on the record. Three stars out of five is a
 * count of something unnamed: it says how much was given without saying what
 * was being measured, and it reads back as arithmetic rather than as a level.
 * The rest of the app answers a scale with a face for exactly that reason —
 * see the note on `Ask.optionEmoji`: "A face is recognised instead of read,
 * which is the same reason the two scales are faces and not numbers."
 *
 * Kept free of the store and of the components: the check-in writes these
 * strings and the timeline reads them, and the two must not be able to
 * disagree about the shape.
 */

/**
 * The five faces an energy answer is given and read back with.
 *
 * `MOOD_FACES` rather than `ENERGY_FACES`. The monkeys are the glyph the
 * pinned `withEnergy` scale has always drawn and they stay there; what goes on
 * the record is a face, where 🙈 through 🦍 is a joke that has to be learned
 * before the row can be read. One line to change if that judgement moves.
 */
export const ENERGY_ANSWER_FACES = MOOD_FACES;

/** Whether a level is one of the five the scale has. */
const onScale = (level: number): boolean => Number.isInteger(level) && level >= 1 && level <= 5;

/**
 * What an energy answer says on the record: "😐 Okay".
 *
 * Both halves, and always both. The face is what the row is read by at a
 * glance; the word is what survives being read out loud, searched for, or
 * landed in a font with no colour emoji — and a record that is only a glyph is
 * one that cannot be any of those things.
 */
export function energyAnswer(level: number): string {
  if (!onScale(level)) return '';
  return `${ENERGY_ANSWER_FACES[level - 1]} ${ENERGY_WORDS[level - 1]}`;
}

/**
 * Every question wording that is now answered on the energy scale.
 *
 * Both the question itself and the steps inside a detailed one, because a flow
 * step is where this is most often reached for: "How is the energy level?" is
 * a step of a longer debrief far more often than it is a question on its own.
 *
 * Wordings rather than ids, because what this is matched against is a line of
 * prose on a record that never wrote down which question made it.
 */
export function energyQuestions(state: State): string[] {
  const found = new Set<string>();
  for (const ask of state.asks) {
    const formats = ask.responseFormats?.length ? ask.responseFormats : [ask.responseFormat];
    if (formats.includes('energy')) found.add(ask.question.trim());
    for (const step of ask.flowSteps ?? []) {
      const stepFormats = step.responseFormats?.length
        ? step.responseFormats
        : [step.responseFormat];
      if (stepFormats.includes('energy')) found.add(step.question.trim());
    }
  }
  found.delete('');
  return [...found];
}

/** Everything a regular expression would read as syntax, made literal. */
const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Reads the stars of an energy answer back as the face it would be written
 * with today.
 *
 * For the records already written. An entry keeps the words it was filed with
 * and nothing else — not the question that produced it, not the format that
 * question had — so the only honest way to recognise an old energy answer is
 * to look for the wording of a question that is answered on the scale *now*,
 * with a star rating behind it. That is exact rather than a guess: nothing is
 * rewritten unless the reader has marked that very question as an energy one.
 *
 * Nothing is written back to disk. The record still says "3★", and dropping
 * the energy format from the question puts the row back to saying so — which
 * is the property that makes doing this at read time the right call rather
 * than a migration.
 */
export function withEnergyFaces(state: State, text: string): string {
  if (!text.includes('★')) return text;

  let out = text;
  for (const question of energyQuestions(state)) {
    out = out.replace(
      new RegExp(`${literal(question)}:\\s*([1-5])★`, 'g'),
      (whole: string, level: string) => {
        const said = energyAnswer(Number(level));
        return said ? `${question}: ${said}` : whole;
      },
    );
  }
  return out;
}
