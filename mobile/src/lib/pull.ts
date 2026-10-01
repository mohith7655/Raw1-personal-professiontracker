/**
 * What a drag on the top of a screen or a sheet means.
 *
 * In one place because three things read a finger by it — the header that
 * pulls back (`ScreenHeader`), the strip that pulls a sheet closed
 * (`PullToClose`) and the conversation sheet that pulls up to fill the screen
 * (`ConversationSheet`) — and a pull that closes one has to close the others.
 */

type Drag = { dx: number; dy: number };

/** How far a pull has to travel before it counts: back, closed, or a size up or down. */
const PULL_TRAVEL = 48;
/** Fast enough to count however short it was, in points per millisecond. */
const FLICK = 0.5;

/**
 * Whether a drag is a pull downward at all.
 *
 * Deliberately hard to trigger by accident: a tap has no travel, a sideways
 * drag fails the ratio, and a page's own scrolling starts below the header
 * rather than on it. Nothing is claimed until the finger has moved, and moved
 * mostly down.
 */
export function isPullDown(gesture: Drag): boolean {
  return gesture.dy > 14 && gesture.dy > Math.abs(gesture.dx) * 1.35;
}

/** The same pull, upward — a conversation sheet asked to fill the screen. */
export function isPullUp(gesture: Drag): boolean {
  return isPullDown({ dx: gesture.dx, dy: -gesture.dy });
}

/** Whether a gesture is a horizontal swipe towards back (swiping right). */
export function isSwipeBack(gesture: Drag): boolean {
  return gesture.dx > 30 && gesture.dx > Math.abs(gesture.dy) * 1.5;
}

/** Whether a pull downward travelled far enough to be a way out — see `PullToClose`. */
export function pullsDown(gesture: Drag): boolean {
  return isPullDown(gesture) && gesture.dy >= PULL_TRAVEL;
}

/** Whether a pull or swipe travelled far enough to be a way out rather than a twitch. */
export function pullsBack(gesture: Drag): boolean {
  return pullsDown(gesture) || (isSwipeBack(gesture) && gesture.dx >= 36);
}

export type SheetStop = 'full' | 'small' | 'close';

/**
 * Where a conversation sheet comes to rest when a drag on its top lets go.
 *
 * Up fills the screen. Down from full drops it back to its own size, and down
 * from its own size closes it — the owner's call (1 Oct): one swipe for each
 * step, never straight from full to gone on a short pull. A pull long enough
 * to carry a full sheet well below its own size is meant as both steps, so it
 * closes. Where nothing closes it (`closes` false) the bottom stop is small.
 * A drag that went neither far nor fast stays where it was.
 */
export function settleSheet({
  full,
  from,
  small,
  dy,
  vy,
  closes,
}: {
  full: boolean;
  /** The sheet's height when the drag began. */
  from: number;
  /** Its own size: what it is when not filling the screen. */
  small: number;
  dy: number;
  vy: number;
  closes: boolean;
}): SheetStop {
  const up = dy <= -PULL_TRAVEL || (dy < 0 && vy <= -FLICK);
  const down = dy >= PULL_TRAVEL || (dy > 0 && vy >= FLICK);
  if (up) return 'full';
  if (!down) return full ? 'full' : 'small';
  if (full && from - dy >= small - PULL_TRAVEL) return 'small';
  return closes ? 'close' : 'small';
}
