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
};

const ignoreScroll = () => undefined;
const FloatingChromeScrollContext = React.createContext<FloatingChromeScroll>({
  onScroll: ignoreScroll,
});

/**
 * Shares one scroll direction between a tab's page and the controls fixed over
 * the app shell. The controls disappear after a deliberate downward move and
 * return as soon as the reader reverses direction or reaches the top.
 */
export function FloatingChromeProvider({
  children,
  onVisibilityChange,
}: {
  children: React.ReactNode;
  onVisibilityChange: (visible: boolean) => void;
}) {
  const lastY = React.useRef(0);
  const travel = React.useRef(0);
  const visible = React.useRef(true);

  const setVisible = React.useCallback(
    (next: boolean) => {
      if (visible.current === next) return;
      visible.current = next;
      onVisibilityChange(next);
    },
    [onVisibilityChange],
  );

  const onScroll = React.useCallback(
    (event: ScrollEvent) => {
      const nextY = Math.max(0, event.nativeEvent.contentOffset.y);
      const delta = nextY - lastY.current;
      lastY.current = nextY;

      // A pull back to the start should never leave the navigation missing.
      if (nextY <= 8) {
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
    [setVisible],
  );

  const value = React.useMemo(() => ({ onScroll }), [onScroll]);
  return (
    <FloatingChromeScrollContext.Provider value={value}>
      {children}
    </FloatingChromeScrollContext.Provider>
  );
}

/** The primary scroll listener, safe to use in a screen preview or unit test. */
export function useFloatingChromeScroll() {
  return React.useContext(FloatingChromeScrollContext);
}

/**
 * A single animation wrapper for every fixed control. It has no painted box
 * and does not intercept page gestures; only the navigation, nudge, and mic
 * inside it remain touchable.
 */
export function FloatingChrome({
  visible,
  children,
}: {
  visible: boolean;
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
    outputRange: [28, 0],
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
