/**
 * The few fixed measurements the capture dial is drawn against.
 *
 * It used to be a great deal more. The dial was two arcs swung out of a
 * microphone in the bottom-right corner, and this file held every radius and
 * angle plus the arithmetic proving no two cards overlapped — which was worth
 * having, because that collision had once been found by looking at a
 * screenshot.
 *
 * The microphone is not in the corner any more. It is the centre seat of the
 * bottom bar, and an arc centred there cannot be drawn: four question cards
 * fanned symmetrically above a centred point either run off both edges of a
 * 320-point screen or run through each other, whatever the radii. The proof is
 * the same arithmetic that used to live here, run over every fan and radius
 * worth trying.
 *
 * So the dial rises from the microphone as a column instead, centred on the
 * button that opened it, and a stack cannot collide with itself. What is left
 * here is what a column still has to know: how tall the bar below it is, so the
 * menu starts above it rather than behind it.
 */

/**
 * The tab bar's top edge, measured up from the bottom of the screen.
 *
 * The bar is a floating capsule, not a shelf: it sits `dockGap` above the safe
 * area and stands `pillHeight` plus its own padding tall. Anything the dial
 * puts above it has to start above this line — see `nav` in the theme, which
 * owns all three numbers.
 */
export const NAV_DOCK_GAP = 14;
export const NAV_BAR_H = 54;

export const navTop = (insetBottom: number) =>
  Math.max(insetBottom, 8) + NAV_DOCK_GAP + NAV_BAR_H;

/**
 * Where the menu's lowest row starts, measured up from the bottom.
 *
 * The gap was a flat 34 when the dial had a control pinned in the corner,
 * which is *inside* the bar on every device — the capsule rendered behind the
 * tab bar and poked out along the bottom edge of the screen. Measured off the
 * bar instead, so it clears whatever the phone's gesture inset turns out to
 * be. That corner control is a row of the menu now, so this is the only place
 * left that needs the number.
 */
export const BAR_GAP = 10;
export const menuBottom = (insetBottom: number) => navTop(insetBottom) + BAR_GAP;
