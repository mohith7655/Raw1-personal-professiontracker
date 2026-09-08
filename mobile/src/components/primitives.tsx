import React from 'react';
import { Animated, StyleSheet, Text, View, ViewProps, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color, hairline, radius, type } from '../theme';

/**
 * The disclosure arrow, everywhere one is drawn.
 *
 * There were three: a `ChevronIcon` inside the Questions screen, and a private
 * `Chevron` in each of `Select` and `TimeField` — the second of which carried
 * a comment saying it was "the same chevron the Select rows wear", which is
 * the tell. Three copies at two sizes and two colours, all meaning "this
 * opens".
 *
 * Rotated rather than swapped for a second path when it opens, so the two
 * states are one control in two positions rather than two glyphs.
 */
export function Chevron({
  open = false,
  tint = color.inkFaint,
  size = 16,
}: {
  open?: boolean;
  tint?: string;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d={open ? 'M18 15l-6-6-6 6' : 'M6 9l6 6 6-6'}
        stroke={tint}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * The surface everything sits on: white, 16px corners, one hairline.
 *
 * This was a second, different card. `primitives.Card` painted `surface` grey
 * with square corners; `ui.Card` painted white with a 16px radius — the same
 * name, the same import shape, two objects that look nothing alike, and
 * thirteen screens on one against ten on the other. Which card a screen got
 * came down to which file its author happened to import from, and that is
 * exactly what the reader sees when the app looks like several apps.
 *
 * One definition now, matching the system's documented card, so a row on the
 * Timeline and a row on Health are the same object.
 */
export function Card({ style, children, ...rest }: ViewProps) {
  return (
    <View style={[styles.card, style]} {...rest}>
      {children}
    </View>
  );
}

export function SectionLabel({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <Text style={[type.eyebrow, styles.sectionLabel, style]}>{children}</Text>;
}

export function Rule({ style }: { style?: ViewStyle }) {
  return <View style={[styles.rule, style]} />;
}

/**
 * Date spine for grouped logs: label, a hairline spanning the gap, count.
 * Deliberately lighter than SectionLabel so a day never outranks its section.
 */
export function DayHeading({
  label,
  count,
  style,
}: {
  label: string;
  count?: number | string;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.dayHeading, style]}>
      <Text style={styles.dayLabel}>{label}</Text>
      <View style={styles.dayRule} />
      {count !== undefined && <Text style={styles.dayCount}>{count}</Text>}
    </View>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <Text style={styles.empty}>{children}</Text>;
}

/** Skeleton rectangles with 1px borders, slow-pulsing between 0.5 and 1.0. */
export function Skeleton({ height, style }: { height: number; style?: ViewStyle }) {
  const pulse = React.useRef(new Animated.Value(1)).current;

  React.useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.5, duration: 800, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 800, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return <Animated.View style={[styles.skeleton, { height, opacity: pulse }, style]} />;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.card,
    borderRadius: radius.xl,
    ...hairline,
  },
  sectionLabel: {
    color: color.inkSoft,
    marginBottom: 12,
  },
  rule: {
    height: hairline.borderWidth,
    backgroundColor: color.line,
  },
  dayHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  dayLabel: { ...type.eyebrow },
  dayRule: { flex: 1, height: hairline.borderWidth, backgroundColor: color.line },
  dayCount: { ...type.small, color: color.inkFaint },
  empty: {
    ...type.small,
    color: color.inkFaint,
  },
  // A card that has not arrived yet, so it is shaped like one.
  skeleton: {
    ...hairline,
    borderRadius: radius.xl,
    backgroundColor: color.sunken,
  },
});
