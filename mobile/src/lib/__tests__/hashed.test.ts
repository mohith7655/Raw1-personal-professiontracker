import { hashed } from '../../types';

/**
 * How a tag reads on screen: a hash, then the label.
 *
 * Only tags, never the categories above them — a category is the heading a
 * group of labels is filed under, and hashing both would flatten a hierarchy
 * the whole filing model rests on. That rule lives at the call sites; what is
 * checked here is the shape of the label itself.
 */
describe('hashed', () => {
  it('puts a hash in front of a label', () => {
    expect(hashed('gym')).toBe('#gym');
  });

  it('does not double a hash somebody typed themselves', () => {
    expect(hashed('#gym')).toBe('#gym');
  });

  it('leaves an empty label empty rather than making a lone hash', () => {
    expect(hashed('')).toBe('');
    expect(hashed('   ')).toBe('');
  });

  it('trims what it is given, so the hash sits against the word', () => {
    expect(hashed('  gym  ')).toBe('#gym');
  });

  it('keeps a label that is several words as one tag', () => {
    expect(hashed('meals child')).toBe('#meals child');
  });

  it('is stable applied twice, since a rendered label can be re-rendered', () => {
    expect(hashed(hashed('gym'))).toBe('#gym');
  });

  /**
   * A tag is written the way a hashtag is written.
   *
   * Labels typed on different days came out as "#Sleep #meal #Workout" — the
   * same kind of thing in three shapes, which reads as three kinds of thing.
   * Lower case is the one form that does not depend on how carefully somebody
   * was typing.
   */
  describe('case', () => {
    it('draws a tag in lower case however it was typed', () => {
      expect(hashed('Sleep')).toBe('#sleep');
      expect(hashed('WORKOUT')).toBe('#workout');
      expect(hashed('Deep Work')).toBe('#deep work');
    });

    it('folds the case of a hash somebody typed themselves too', () => {
      expect(hashed('#Habits')).toBe('#habits');
    });

    it('is still stable applied twice', () => {
      expect(hashed(hashed('Sleep'))).toBe('#sleep');
    });

    it('changes only what is drawn, never what is stored', () => {
      // The label is the user's word. This is how it is shown, and renaming a
      // tag still offers back exactly what they typed — see `TagsScreen`.
      const label = 'Deep Work';
      expect(hashed(label)).toBe('#deep work');
      expect(label).toBe('Deep Work');
    });
  });
});
