/**
 * Where everything on the capture dial sits, and the proof that none of it
 * lands on anything else.
 *
 * The dial is two arcs swung out of the microphone in the bottom-right corner:
 * the seats you file with, and above them the questions the day is still
 * waiting on. Every position is a radius and an angle, and every size is
 * fixed — so whether two cards collide is arithmetic, not taste, and it should
 * never again be discovered by looking at a screenshot.
 *
 * Pure, and separate from the component, for exactly that: `noOverlaps` below
 * is checked in the tests for every number of seats and every number of
 * questions the dial can hold, which is the only way a change to one radius
 * cannot quietly push two cards through each other somewhere else.
 */

/** The arc, in degrees: 180° is due left of the microphone, 90° straight up. */
export const FROM = 184;
export const TO = 92;

/**
 * The seats' ring, and the same ring holding four.
 *
 * 102 is where three sit comfortably: their centres land 82 apart under
 * 66-point pills. A fourth — the assistant, which is permanent — puts four on
 * the same arc and the centres fall to 55, so the ring moves out to 136 and
 * the pills narrow to 62, which gets the gap back to 9.
 */
export const INNER_RADIUS = 102;
export const WIDE_RADIUS = 136;
export const SEAT_W = 66;
export const TIGHT_SEAT_W = 62;
export const SEAT_H = 40;

/**
 * The questions' ring, which has to move when the ring below it does.
 *
 * Both arcs run between the same two angles but hold different numbers of
 * things, so a question rarely sits directly above a seat — it sits between
 * two of them, and the distance that matters is the diagonal rather than the
 * difference in radius. That is what made a four-seat ring at 136 collide with
 * questions at 188 by nineteen points while the radii looked fifty apart.
 *
 * Going further out does not crowd the screen's right edge, which is the
 * constraint that fixed 188: the topmost card sits just past vertical, so a
 * longer radius carries it *left* rather than right. See `rightEdgeGap`.
 */
export const OUTER_RADIUS = 188;
export const WIDE_OUTER_RADIUS = 232;
export const ASK_W = 86;
export const ASK_H = 48;

/** The most the outer ring can hold, whatever the setting says. */
export const MAX_ASKS = 4;

/** A card, as a centre offset from the microphone and a size. */
export type Box = { x: number; y: number; w: number; h: number };

/**
 * One position on an arc.
 *
 * `x` grows leftwards and `y` upwards, both from the microphone's centre,
 * which is how the component then turns them into `right` and `bottom`.
 */
export function spotOn(index: number, count: number, radius: number, w: number, h: number): Box {
  const degrees = count > 1 ? FROM + ((TO - FROM) / (count - 1)) * index : (FROM + TO) / 2;
  const angle = (degrees * Math.PI) / 180;
  return { x: -radius * Math.cos(angle), y: radius * Math.sin(angle), w, h };
}

/** What a ring of `seats` is drawn at — see `WIDE_RADIUS`. */
export const ringRadiusFor = (seats: number) => (seats > 3 ? WIDE_RADIUS : INNER_RADIUS);
export const seatWidthFor = (seats: number) => (seats > 3 ? TIGHT_SEAT_W : SEAT_W);
/** And the ring above it, which moves with it — see `WIDE_OUTER_RADIUS`. */
export const askRadiusFor = (seats: number) => (seats > 3 ? WIDE_OUTER_RADIUS : OUTER_RADIUS);

/** Every card the dial draws, for one set of counts. */
export function dialBoxes(seats: number, asks: number): Box[] {
  const radius = ringRadiusFor(seats);
  const width = seatWidthFor(seats);
  const askRadius = askRadiusFor(seats);
  return [
    ...Array.from({ length: seats }, (_, i) => spotOn(i, seats, radius, width, SEAT_H)),
    ...Array.from({ length: asks }, (_, i) => spotOn(i, asks, askRadius, ASK_W, ASK_H)),
  ];
}

/**
 * How far apart two cards are, at their closest.
 *
 * Negative means they overlap, by that much. Measured on the axis with the
 * most room, which is the standard test for two axis-aligned rectangles: they
 * intersect only when they overlap on *both*.
 */
export function clearance(a: Box, b: Box): number {
  return Math.max(
    Math.abs(a.x - b.x) - (a.w + b.w) / 2,
    Math.abs(a.y - b.y) - (a.h + b.h) / 2,
  );
}

/** The tightest gap anywhere on a dial holding these counts. */
export function tightestGap(seats: number, asks: number): number {
  const boxes = dialBoxes(seats, asks);
  let worst = Infinity;
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      worst = Math.min(worst, clearance(boxes[i], boxes[j]));
    }
  }
  return worst;
}

/**
 * How near the outer ring comes to the right edge of the screen.
 *
 * The one edge the dial can actually run off: it is anchored in the bottom
 * right, and the topmost question sits nearly due north of the microphone with
 * its own half-width pointing at that edge. The microphone's centre is 47
 * points in from it — 18 of padding plus half of a 58-point button.
 */
export const MIC_FROM_RIGHT = 47;

export function rightEdgeGap(seats: number, asks: number): number {
  const askRadius = askRadiusFor(seats);
  let worst = Infinity;
  for (let i = 0; i < asks; i += 1) {
    const box = spotOn(i, asks, askRadius, ASK_W, ASK_H);
    worst = Math.min(worst, MIC_FROM_RIGHT + box.x - box.w / 2);
  }
  return worst;
}

/**
 * The tab bar's top edge, measured up from the bottom of the screen.
 *
 * The bar is a floating capsule, not a shelf: it sits `dockGap` above the safe
 * area and stands `pillHeight` plus its own padding tall. Anything the dial
 * puts in the bottom corner has to start above this line — see `nav` in the
 * theme, which owns all three numbers.
 */
export const NAV_DOCK_GAP = 14;
export const NAV_BAR_H = 54;

export const navTop = (insetBottom: number) =>
  Math.max(insetBottom, 8) + NAV_DOCK_GAP + NAV_BAR_H;

/**
 * Where the corner control sits.
 *
 * It was a flat 34, which is *inside* the bar on every device — the capsule
 * rendered behind the tab bar and poked out along the bottom edge of the
 * screen. Measured off the bar instead, so it clears whatever the phone's
 * gesture inset turns out to be.
 */
export const CORNER_GAP = 10;
export const cornerBottom = (insetBottom: number) => navTop(insetBottom) + CORNER_GAP;

/**
 * How near the corner control comes to the nearest seat on the ring.
 *
 * They share a corner of the screen, so the narrower the phone the closer the
 * ring swings to the capsule. Positive is daylight.
 *
 * `screenW` matters here and nowhere else on the dial: every other position is
 * measured from the microphone, which is anchored to the right edge, while the
 * capsule is anchored to the left.
 */
export function cornerSeatGap(
  seats: number,
  insetBottom: number,
  screenW: number,
  cornerW: number,
  cornerH = 32,
  cornerLeft = 20,
): number {
  const radius = ringRadiusFor(seats);
  const width = seatWidthFor(seats);
  const seat = spotOn(0, seats, radius, width, SEAT_H);
  // The seat's left edge, as a distance from the left of the screen.
  const seatLeft = screenW - (MIC_FROM_RIGHT + seat.x) - width / 2;
  const across = seatLeft - (cornerLeft + cornerW);

  // Clear horizontally is clear, whatever the heights do.
  if (across >= 0) return across;

  // Otherwise they must miss each other vertically. The microphone's centre is
  // 111 above the bottom plus whatever the inset adds — see `fabBottom`.
  const micCentre = Math.max(insetBottom, 10) + 111;
  const seatBottom = micCentre + seat.y - SEAT_H / 2;
  return seatBottom - (cornerBottom(insetBottom) + cornerH);
}
