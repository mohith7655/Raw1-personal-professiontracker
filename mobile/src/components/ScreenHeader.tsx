import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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

/** Sticky screen header: back chevron, left-aligned title, 1px rule. */
export function ScreenHeader({ title, onBack, compact, right }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
      {onBack ? (
        <Pressable onPress={onBack} hitSlop={14} accessibilityRole="button" accessibilityLabel="Back">
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Path d="M15 5l-7 7 7 7" stroke={color.textDark} strokeWidth={1.25} fill="none" />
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
          stroke={color.textDark}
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
    backgroundColor: color.background,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  // Lets a long title give way to the trailing control rather than push it off.
  title: { flexShrink: 1 },
  right: { marginLeft: 'auto', paddingLeft: 12 },
  calendarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    borderRadius: radius.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  calendarLabel: { ...type.label, color: color.textDark },
});
