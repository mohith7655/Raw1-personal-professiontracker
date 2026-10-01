import React from 'react';
import { Animated, PanResponder, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isPullDown, isPullUp, settleSheet } from '../lib/pull';
import { TRANSITION_MS, space } from '../theme';
import { BottomSheet } from './BottomSheet';
import { SheetPull, type SheetHandle } from './SheetPull';
import { useKeyboardHeight } from './useKeyboardHeight';

/** The fraction of the screen a new conversation occupies. */
const COMPACT_RATIO = 0.5;
/** Each completed exchange earns room for the next question and its answer. */
const GROWTH_RATIO = 0.08;
/** A long conversation can approach, but never cover, the whole app. */
const MAX_RATIO = 0.92;
const MAX_DEPTH = 6;
/** How short a drag down may squeeze the sheet before it lets go. */
const LOWEST = space(20);

/**
 * The height for a conversation at a given depth.
 *
 * Kept as a pure function so both the visual component and its test agree on
 * what "starts half-screen and grows" means. Depth is an exchange count, not
 * a text measurement: text wrapping must make a scroll view scroll, not make
 * a single long sentence unexpectedly cover the app.
 */
export function conversationSheetHeight(viewportHeight: number, depth: number): number {
  const boundedDepth = Math.max(0, Math.min(MAX_DEPTH, Math.floor(depth)));
  const ratio = Math.min(MAX_RATIO, COMPACT_RATIO + boundedDepth * GROWTH_RATIO);
  return Math.round(viewportHeight * ratio);
}

/**
 * A conversation above the current app, initially half-height and taller as
 * messages accrue. Both the assistant and a template interview use it, so a
 * person learns one spatial behaviour for both ways of talking to the app.
 *
 * Edge to edge, and pulled to the size wanted — the owner's call (1 Oct). Its
 * top pulls up to fill the screen, down from there back to its own size, and
 * down again to close: one step a swipe. The top is the grip and the header
 * of the screen inside, both handed the drag through `SheetPull`; the grip
 * also takes a tap to do the same, for whoever cannot drag. Filling the screen
 * stops at the status bar, because the header inside a sheet leaves the
 * notch's inset out — see `ScreenHeader`'s `inSheet`.
 */
export function ConversationSheet({
  depth,
  children,
  onClose,
}: {
  depth: number;
  children: React.ReactNode;
  /**
   * What the grip does when it is pulled down from the sheet's own size.
   *
   * Only where closing is just closing. The assistant leaves through its own
   * `leave`, which says what is being abandoned first, so it does not pass one
   * and its header does the closing.
   */
  onClose?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height: viewportHeight } = useWindowDimensions();
  /**
   * The keyboard takes the bottom of the screen, so the sheet takes what is
   * left of it.
   *
   * Both halves are needed. Lifting the sheet without shrinking it pushes its
   * header off the top; shrinking without lifting leaves it under the keys.
   * Between them the reply field sits directly above the keyboard, which is
   * where somebody typing into it is looking.
   */
  const keyboard = useKeyboardHeight();
  const room = Math.max(viewportHeight - keyboard, 240);
  const [full, setFull] = React.useState(false);
  const small = conversationSheetHeight(room, depth);
  const tallest = Math.max(small, room - insets.top);
  const target = full ? tallest : small;
  const height = React.useRef(new Animated.Value(target)).current;
  /** The latest sizes, for a drag handle made before they last changed. */
  const live = React.useRef({ full, small, tallest, target });
  live.current = { full, small, tallest, target };

  const glide = React.useCallback(
    (to: number) =>
      Animated.timing(height, { toValue: to, duration: TRANSITION_MS, useNativeDriver: false }).start(),
    [height],
  );

  React.useEffect(() => {
    glide(target);
  }, [glide, target]);

  const grab = React.useCallback(
    (close?: () => void) => {
      let from = 0;
      const claims = (gesture: { dx: number; dy: number }) => isPullDown(gesture) || isPullUp(gesture);
      return PanResponder.create({
        // On move, so a tap still reaches the chevron or the chip it landed on.
        onMoveShouldSetPanResponder: (_, gesture) => claims(gesture),
        onMoveShouldSetPanResponderCapture: (_, gesture) => claims(gesture),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          height.stopAnimation((at) => {
            from = at;
          });
        },
        // The sheet follows the finger, so where it will land is visible
        // before the finger lifts.
        onPanResponderMove: (_, gesture) =>
          height.setValue(Math.min(live.current.tallest, Math.max(LOWEST, from - gesture.dy))),
        onPanResponderRelease: (_, gesture) => {
          const now = live.current;
          const stop = settleSheet({
            full: now.full,
            from,
            small: now.small,
            dy: gesture.dy,
            vy: gesture.vy,
            closes: !!close,
          });
          if (stop === 'close') {
            close?.();
            // A way out that asks first (the assistant's) may stay open.
            glide(now.target);
            return;
          }
          setFull(stop === 'full');
          glide(stop === 'full' ? now.tallest : now.small);
        },
        onPanResponderTerminate: () => glide(live.current.target),
      });
    },
    [height, glide],
  );

  const toggle = React.useCallback(() => setFull((was) => !was), []);
  const handle = React.useMemo<SheetHandle>(() => ({ grab, full, toggle }), [grab, full, toggle]);

  return (
    <BottomSheet
      embedded
      flush
      onClose={onClose}
      pull={handle}
      sheetStyle={{ height, marginBottom: keyboard }}
    >
      <SheetPull.Provider value={handle}>{children}</SheetPull.Provider>
    </BottomSheet>
  );
}
