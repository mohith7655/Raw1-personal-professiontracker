import React from 'react';
import { Animated, useWindowDimensions } from 'react-native';
import { TRANSITION_MS } from '../theme';
import { BottomSheet } from './BottomSheet';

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
export function conversationSheetHeight(
  viewportHeight: number,
  depth: number,
  compactRatio = COMPACT_RATIO,
): number {
  const boundedDepth = Math.max(0, Math.min(MAX_DEPTH, Math.floor(depth)));
  const startingRatio = Math.max(0, Math.min(MAX_RATIO, compactRatio));
  const ratio = Math.min(MAX_RATIO, startingRatio + boundedDepth * GROWTH_RATIO);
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
  compactRatio,
}: {
  depth: number;
  children: React.ReactNode;
  /** A dense editor can start shorter without changing conversation screens. */
  compactRatio?: number;
}) {
  const { height: viewportHeight } = useWindowDimensions();
  const targetHeight = conversationSheetHeight(viewportHeight, depth, compactRatio);
  const animatedHeight = React.useRef(new Animated.Value(targetHeight)).current;

  React.useEffect(() => {
    Animated.timing(animatedHeight, {
      toValue: targetHeight,
      duration: TRANSITION_MS,
      useNativeDriver: false,
    }).start();
  }, [animatedHeight, targetHeight]);

  return (
    <BottomSheet embedded sheetStyle={{ height: animatedHeight }}>
      {children}
    </BottomSheet>
  );
}
