import React from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { color, hairline, radius, type } from '../theme';

type Props = {
  title: string;
  /**
   * Omitted when the screen is a tab rather than somewhere you were pushed to.
   * A back chevron with nowhere to go is a promise the shell cannot keep.
   */
  onBack?: () => void;
  /** Sleep Insights runs a longer title at a smaller size. */
  compact?: boolean;
  /** Optional trailing control, pinned to the right edge. */
  right?: React.ReactNode;
};

/** How far the header has to be pulled before it counts as going back. */
const PULL_BACK = 48;

/**
 * Whether a drag on the header is a pull downward at all.
 *
 * Deliberately hard to trigger by accident: a tap has no travel, a sideways
 * drag fails the ratio, and the page's own scrolling starts above the header
 * rather than on it. Nothing is claimed until the finger has moved, and moved
 * mostly down.
 */
export function isPullDown(gesture: { dx: number; dy: number }): boolean {
  return gesture.dy > 14 && gesture.dy > Math.abs(gesture.dx) * 1.35;
}

/** Whether a gesture is a horizontal swipe towards back (swiping right). */
export function isSwipeBack(gesture: { dx: number; dy: number }): boolean {
  return gesture.dx > 30 && gesture.dx > Math.abs(gesture.dy) * 1.5;
}

/** Whether a pull or swipe travelled far enough to be a way out rather than a twitch. */
export function pullsBack(gesture: { dx: number; dy: number }): boolean {
  return (isPullDown(gesture) && gesture.dy >= PULL_BACK) || (isSwipeBack(gesture) && gesture.dx >= 36);
}

/** Sticky screen header: back chevron, left-aligned title, 1px rule. */
export function ScreenHeader({ title, onBack, compact, right }: Props) {
  const insets = useSafeAreaInsets();

  /**
   * Pulling the header down or swiping right goes back, the same as the chevron.
   *
   * The chevron stays and this is added beside it, not instead of it: a
   * gesture nobody has been told about is not a way out on its own, and the
   * top-left corner is a long reach on a tall phone. Two ways to the same
   * place, and the visible one still works.
   *
   * Claimed on move rather than on touch-down, so a tap still reaches whatever
   * it landed on — the chevron, the ⋮ menu, a calendar button.
   */
  const pull = React.useMemo(() => {
    if (!onBack) return null;

    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => isPullDown(gesture) || isSwipeBack(gesture),
      onMoveShouldSetPanResponderCapture: (_, gesture) => isPullDown(gesture) || isSwipeBack(gesture),
      // Once it is the gesture it stays the gesture: a drag begun over the
      // title otherwise hands the responder away the moment the platform
      // decides it might be selecting text.
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, gesture) => {
        if (pullsBack(gesture)) onBack();
      },
    });
  }, [onBack]);

  return (
    <View
      {...(pull?.panHandlers ?? {})}
      accessibilityHint={onBack ? 'Pull this header down to go back.' : undefined}
      style={[
        styles.header,
        compact && styles.compactHeader,
        { paddingTop: insets.top + (compact ? 10 : 16) },
      ]}
    >
      {onBack ? (
        <Pressable onPress={onBack} hitSlop={14} accessibilityRole="button" accessibilityLabel="Back">
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Path d="M15 5l-7 7 7 7" stroke={color.ink} strokeWidth={1.25} fill="none" />
          </Svg>
        </Pressable>
      ) : null}
      <Text style={[compact ? type.h3 : type.h2, styles.title]} numberOfLines={1}>
        {title}
      </Text>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

/** Trailing header control that opens the month view. */
export function CalendarButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel="Open calendar"
      style={styles.calendarBtn}
    >
      <Svg width={16} height={16} viewBox="0 0 24 24">
        <Path
          d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4"
          stroke={color.ink}
          strokeWidth={1.25}
          fill="none"
        />
      </Svg>
      <Text style={styles.calendarLabel}>Month</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingBottom: 16,
    backgroundColor: color.surface,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  /** Interview runs keep the question and answer controls in view on a phone. */
  compactHeader: { gap: 10, paddingBottom: 10 },
  // Lets a long title give way to the trailing control rather than push it off.
  title: { flexShrink: 1 },
  right: { marginLeft: 'auto', paddingLeft: 12 },
  calendarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  calendarLabel: { ...type.eyebrow, color: color.ink },
});
