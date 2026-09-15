import {
  MAX_ASKS,
  cornerBottom,
  cornerSeatGap,
  navTop,
  clearance,
  dialBoxes,
  rightEdgeGap,
  ringRadiusFor,
  seatWidthFor,
  spotOn,
  tightestGap,
} from '../dialLayout';

/**
 * Nothing on the dial lands on anything else.
 *
 * This was discovered from a screenshot: the assistant's seat sitting across a
 * question card, because four seats on the arc pushed the ring out to where
 * the questions already were — and the two radii looked fifty apart, so the
 * collision was diagonal and invisible to reasoning about them one at a time.
 *
 * Arithmetic rather than taste, and checked for every shape the dial can take,
 * so a change to one radius cannot quietly push two cards through each other
 * somewhere nobody is looking.
 */

/** Points of daylight required between any two cards. */
const MARGIN = 6;

const shapes: [number, number][] = [];
for (let seats = 1; seats <= 4; seats += 1) {
  for (let asks = 0; asks <= MAX_ASKS; asks += 1) shapes.push([seats, asks]);
}

describe('every shape the dial can take', () => {
  it.each(shapes)('keeps daylight between every card: %i seats, %i questions', (seats, asks) => {
    const gap = tightestGap(seats, asks);
    // Infinity when there is only one card, which cannot collide with itself.
    expect(gap === Infinity || gap >= MARGIN).toBe(true);
  });

  it.each(shapes)('stays on the screen: %i seats, %i questions', (seats, asks) => {
    const edge = rightEdgeGap(seats, asks);
    expect(edge === Infinity || edge >= 8).toBe(true);
  });
});

describe('the ring that holds four', () => {
  it('moves out, because four will not fit where three do', () => {
    // Four 66-point pills at 102 put their centres 55 apart. They overlap.
    expect(ringRadiusFor(3)).toBe(102);
    expect(ringRadiusFor(4)).toBeGreaterThan(ringRadiusFor(3));
    expect(seatWidthFor(4)).toBeLessThan(seatWidthFor(3));
  });

  it('leaves a ring of three exactly where it was', () => {
    // A dial with two kinds on it should not be drawn further from the thumb
    // to leave room for a seat that is not there.
    for (const seats of [1, 2, 3]) {
      expect(ringRadiusFor(seats)).toBe(102);
      expect(seatWidthFor(seats)).toBe(66);
    }
  });

  it('takes the questions with it', () => {
    // The collision that started this: the seats moved and the questions did
    // not, so a four-seat ring ran straight through them.
    const seatBox = spotOn(3, 4, ringRadiusFor(4), seatWidthFor(4), 40);
    const askBox = dialBoxes(4, 4)[4];
    expect(clearance(seatBox, askBox)).toBeGreaterThan(0);
  });
});

describe('the first seat on the ring', () => {
  it('is the one nearest the thumb', () => {
    // The assistant is drawn first, and first on this arc means lowest —
    // where a thumb already holding the microphone reaches without moving.
    const [first, second] = dialBoxes(3, 0);
    expect(first.y).toBeLessThan(second.y);
  });
});

/**
 * The corner control, which shares the bottom of the screen with the tab bar.
 *
 * Also found from a screenshot: "Edit" pinned at a flat 34 points, which is
 * inside the bar on every phone — so it rendered behind the tab bar and poked
 * out along the bottom edge of the screen.
 */
describe('the control in the corner', () => {
  const insets = [0, 8, 10, 24, 34, 48];

  it.each(insets)('clears the tab bar on a phone with a %ipt inset', (inset) => {
    expect(cornerBottom(inset)).toBeGreaterThanOrEqual(navTop(inset));
  });

  it.each(insets)('rises with the inset rather than ignoring it: %ipt', (inset) => {
    // A number that does not move is a number that is wrong on most phones.
    expect(cornerBottom(inset)).toBeGreaterThanOrEqual(cornerBottom(0));
  });

  /** "✎ Edit" at 12pt semibold, plus its padding. Measured generously. */
  const EDIT_W = 72;

  it.each([320, 360, 390, 412])('keeps off the ring on a %ipt-wide screen', (width) => {
    for (const seats of [1, 2, 3, 4]) {
      expect(cornerSeatGap(seats, 0, width, EDIT_W)).toBeGreaterThanOrEqual(0);
    }
  });
});
