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
});
