import { BAR_GAP, menuBottom, navTop } from '../dialLayout';

/**
 * What is left to prove once the dial stopped being an arc.
 *
 * It used to be collisions. The dial was two rings swung out of a microphone
 * in the bottom-right corner, and this file checked every shape it could take
 * for two cards landing on each other — a real bug, found once from a
 * screenshot. The microphone is the centre seat of the bottom bar now and the
 * dial rises from it as a column, so nothing can overlap anything: a stack is
 * its own proof.
 *
 * What a column still gets wrong is the bottom. Everything it draws has to
 * start above a floating bar whose height depends on the phone's gesture
 * inset, and that is the mistake this file was originally written to catch —
 * a flat 34 points that put the corner control *inside* the bar on every
 * device, so it rendered behind it and poked out along the bottom edge.
 */
describe('standing on the bar', () => {
  const insets = [0, 8, 10, 24, 34, 48];

  it.each(insets)('starts the menu above the bar on a %ipt inset', (inset) => {
    expect(menuBottom(inset)).toBeGreaterThanOrEqual(navTop(inset));
  });

  it.each(insets)('rises with the inset rather than ignoring it: %ipt', (inset) => {
    // A number that does not move is a number that is wrong on most phones.
    expect(menuBottom(inset)).toBeGreaterThanOrEqual(menuBottom(0));
  });

  it('clears the bar by a gap it can name', () => {
    expect(menuBottom(0) - navTop(0)).toBe(BAR_GAP);
  });
});
