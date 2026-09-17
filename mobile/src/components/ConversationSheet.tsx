import React from 'react';
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native';
import { lift, radius, TRANSITION_MS } from '../theme';

/** The fraction of the screen a new conversation occupies. */
const COMPACT_RATIO = 0.5;
/** Each completed exchange earns room for the next question and its answer. */
const GROWTH_RATIO = 0.08;
/** A long conversation can approach, but never cover, the whole app. */
const MAX_RATIO = 0.92;
const MAX_DEPTH = 6;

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
 */
export function ConversationSheet({
  depth,
  children,
}: {
  depth: number;
  children: React.ReactNode;
}) {
  const { height: viewportHeight } = useWindowDimensions();
  const targetHeight = conversationSheetHeight(viewportHeight, depth);
  const animatedHeight = React.useRef(new Animated.Value(targetHeight)).current;

  React.useEffect(() => {
    Animated.timing(animatedHeight, {
      toValue: targetHeight,
      duration: TRANSITION_MS,
      useNativeDriver: false,
    }).start();
  }, [animatedHeight, targetHeight]);

  return (
    <View style={styles.overlay}>
      <Animated.View style={[styles.sheet, { height: animatedHeight }]}>{children}</Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  /** Covers the app so its controls cannot be used behind a live conversation. */
  overlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    zIndex: 30,
  },
  sheet: {
    overflow: 'hidden',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    ...lift.float,
  },
});
