import React from 'react';
import {
  Animated,
  NativeScrollEvent,
  NativeSyntheticEvent,
  StyleSheet,
} from 'react-native';

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

type FloatingChromeScroll = {
  /** Attach this to a screen's primary vertical ScrollView. */
  onScroll: (event: ScrollEvent) => void;
  /**
   * How much of the top of the page the app header is standing on.
   *
   * The header floats over the page rather than sitting above it, so that it
   * can leave on a downward read like the rest of the chrome. A page clears it
   * with top padding on its scroll *content*, never on the scroller itself:
   * padding the scroller would fix the gap in place and leave a blank band
   * where the header had been. Padded content scrolls up underneath it.
   */
  headerInset: number;
};

const ignoreScroll = () => undefined;
const FloatingChromeScrollContext = React.createContext<FloatingChromeScroll>({
  onScroll: ignoreScroll,
  headerInset: 0,
});

/**
 * How long a page has to sit still before it hands the controls back.
 *
 * Long enough that they do not flicker back between two flicks of a long
 * read, short enough that nobody wonders where the microphone went. Reaching
 * for it is the commonest reason to stop scrolling in the first place, so a
 * still page is the strongest signal there is that the reading is over.
 */
const REST_MS = 2000;

/**
 * How close to the end still counts as the end.
 *
 * A few pixels of overscroll slack, so the last card does not have to be
 * pixel-flush with the viewport for the page to count as finished.
 */
const FOOT = 24;

/**
 * Shares one scroll direction between a tab's page and the controls at the foot
 * of the app shell. The top wordmark follows that direction too, but stays
 * hidden at the end of a downward read until the reader reverses or returns to
 * the top.
 *
 * The bottom controls come back four ways: the reader reverses direction,
 * reaches the top, reaches the *bottom*, or simply stops. A page scrolled to
 * its end has nothing left to read, so
 * holding the controls off it only means the one thing left to do — navigate
 * away, or say something — has to be bought with a pointless upward flick.
 * The same goes for a page left still: hiding is a bet that somebody is busy
 * reading, and two seconds of nothing settles that bet.
 */
export function FloatingChromeProvider({
  children,
  onVisibilityChange,
  onHeaderVisibilityChange,
  headerInset = 0,
}: {
  children: React.ReactNode;
  onVisibilityChange: (visible: boolean) => void;
  /** The top wordmark follows scroll direction, independently of bottom controls. */
  onHeaderVisibilityChange?: (visible: boolean) => void;
  /** The measured height of the app header, for pages to clear. Zero until it
   *  has been laid out once, and in any test that renders a page on its own. */
  headerInset?: number;
}) {
  const lastY = React.useRef(0);
  const travel = React.useRef(0);
  const headerTravel = React.useRef(0);
  const visible = React.useRef(true);
  const headerVisible = React.useRef(true);
  const resting = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const setVisible = React.useCallback(
    (next: boolean) => {
      if (visible.current === next) return;
      visible.current = next;
      onVisibilityChange(next);
    },
    [onVisibilityChange],
  );

  const setHeaderVisible = React.useCallback(
    (next: boolean) => {
      if (headerVisible.current === next) return;
      headerVisible.current = next;
      onHeaderVisibilityChange?.(next);
    },
    [onHeaderVisibilityChange],
  );

  /**
   * Restarts the clock on a still page.
   *
   * Called from every scroll event rather than from a momentum-end callback,
   * because only one of the four screens would have to forget to wire that up
   * for the controls to go missing on it for good. The last event to arrive is
   * the one that decides when the page went quiet, whether it ended under a
   * finger or at the end of a fling.
   */
  const restartResting = React.useCallback(() => {
    if (resting.current) clearTimeout(resting.current);
    resting.current = setTimeout(() => {
      resting.current = null;
      travel.current = 0;
      setVisible(true);
    }, REST_MS);
  }, [setVisible]);

  // A page left mid-scroll on the way out would otherwise wake a timer holding
  // a `setVisible` for a provider nobody is rendering any more.
  React.useEffect(
    () => () => {
      if (resting.current) clearTimeout(resting.current);
    },
    [],
  );

  const onScroll = React.useCallback(
    (event: ScrollEvent) => {
      const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
      const nextY = Math.max(0, contentOffset.y);
      const delta = nextY - lastY.current;
      lastY.current = nextY;

      restartResting();

      // At the top, restore both the wordmark and the navigation.
      if (nextY <= 8) {
        travel.current = 0;
        headerTravel.current = 0;
        setHeaderVisible(true);
        setVisible(true);
        return;
      }

      // The wordmark is pinned to the top edge. It leaves on a downward read
      // and comes back as soon as the reader reverses direction; reaching the
      // page end or pausing only restores the bottom controls.
      if (Math.abs(delta) >= 0.5) {
        if (headerTravel.current !== 0 && Math.sign(headerTravel.current) !== Math.sign(delta)) {
          headerTravel.current = 0;
        }
        headerTravel.current += delta;
        if (headerTravel.current >= 12) {
          headerTravel.current = 0;
          setHeaderVisible(false);
        } else if (headerTravel.current <= -12) {
          headerTravel.current = 0;
          setHeaderVisible(true);
        }
      }

      // Nor should reaching the end of the page. Measured rather than assumed,
      // and skipped entirely where the event did not carry both figures —
      // a synthetic scroll in a test carries an offset and nothing else, and
      // treating a missing height as zero would put every page at its end.
      if (
        layoutMeasurement &&
        contentSize &&
        contentSize.height > 0 &&
        nextY + layoutMeasurement.height >= contentSize.height - FOOT
      ) {
        travel.current = 0;
        setVisible(true);
        return;
      }

      // Scroll events can report fractions while a finger is resting. They are
      // noise rather than a direction change.
      if (Math.abs(delta) < 0.5) return;

      // The controls earn their way out with a short downward run, but a
      // reader looking back up should not have to spend another 12px finding
      // the way out of the page again.
      if (delta < 0 && !visible.current) {
        travel.current = 0;
        setVisible(true);
        return;
      }

      if (travel.current !== 0 && Math.sign(travel.current) !== Math.sign(delta)) {
        travel.current = 0;
      }
      travel.current += delta;

      // Twelve pixels keeps a small correction from making the controls flicker
      // but responds well before a card has passed by.
      if (travel.current >= 12) {
        travel.current = 0;
        setVisible(false);
      } else if (travel.current <= -12) {
        travel.current = 0;
        setVisible(true);
      }
    },
    [restartResting, setHeaderVisible, setVisible],
  );

  const value = React.useMemo(
    () => ({ onScroll, headerInset }),
    [headerInset, onScroll],
  );
  return (
    <FloatingChromeScrollContext.Provider value={value}>
      {children}
    </FloatingChromeScrollContext.Provider>
  );
}

/**
 * What a page needs from the chrome standing over it: the scroll listener to
 * attach, and the header height to clear. Safe to use in a screen preview or
 * unit test, where it reports no header and ignores the scrolling.
 */
export function useFloatingChromeScroll() {
  return React.useContext(FloatingChromeScrollContext);
}

/**
 * A single animation wrapper for every fixed control. It has no painted box
 * and does not intercept page gestures; only the header, navigation, nudge and
 * mic inside it remain touchable.
 */
export function FloatingChrome({
  visible,
  travel = 28,
  children,
}: {
  visible: boolean;
  /**
   * How far the chrome slides as it goes, and which way.
   *
   * Positive is downward, which is the way out for anything sitting at the
   * foot of the screen — 28px is enough to read as leaving without the bar
   * travelling the whole height of the gesture area. The header passes its own
   * height, negated: less and the wordmark hangs half off the top edge instead
   * of going away, which is the one thing it was asked not to do.
   */
  travel?: number;
  children: React.ReactNode;
}) {
  const progress = React.useRef(new Animated.Value(visible ? 1 : 0)).current;

  React.useEffect(() => {
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [progress, visible]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [travel, 0],
  });

  return (
    <Animated.View
      pointerEvents={visible ? 'box-none' : 'none'}
      style={[
        StyleSheet.absoluteFill,
        { opacity: progress, transform: [{ translateY }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}
