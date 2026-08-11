import React from 'react';
import { Pressable, StyleSheet, Text, View, ViewProps, ViewStyle } from 'react-native';
import { accentOf, color, hairline, radius, type, type Accent } from '../theme';

/**
 * The pieces every Horizon screen is assembled from.
 *
 * One card, one button, one empty state — so a metric on the health screen and
 * a task on the professional screen are recognisably the same kind of object,
 * and a screen is a choice of contents rather than a fresh set of shapes.
 */

/** White, 16px corners, one hairline, no shadow. */
export function Card({ style, children, ...rest }: ViewProps) {
  return (
    <View style={[styles.card, style]} {...rest}>
      {children}
    </View>
  );
}

/** Card with a title row and optional trailing element. */
export function Panel({
  title,
  right,
  children,
  style,
}: {
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return (
    <Card style={[styles.panel, style]}>
      <View style={styles.panelHead}>
        <Text style={type.eyebrow}>{title}</Text>
        {right}
      </View>
      {children}
    </Card>
  );
}

export function SectionTitle({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <Text style={[type.h2, styles.sectionTitle, style]}>{children}</Text>;
}

/**
 * What a card says when the thing it measures has never been recorded.
 *
 * The app shows nothing it was not given, so this is the honest floor: a named
 * card with no number in it, rather than a placeholder figure that reads as
 * data until you look twice.
 */
export function Blank({ children }: { children: React.ReactNode }) {
  return <Text style={styles.blank}>{children}</Text>;
}

export function Button({
  label,
  onPress,
  accent = 'primary',
  variant = 'solid',
  style,
}: {
  label: string;
  onPress: () => void;
  accent?: Accent;
  variant?: 'solid' | 'quiet' | 'outline';
  style?: ViewStyle;
}) {
  const tone = accentOf(accent);
  const solid = variant === 'solid';
  const quiet = variant === 'quiet';

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        solid && { backgroundColor: tone.base },
        quiet && { backgroundColor: tone.fixed },
        variant === 'outline' && styles.buttonOutline,
        pressed && styles.pressed,
        style,
      ]}
    >
      <Text
        style={[
          type.button,
          { color: solid ? color.onAccent : quiet ? tone.ink : color.ink },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** A small status word — "Good", "Balanced", "+4%". Never decorative. */
export function Pill({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'good' | 'accent';
}) {
  return (
    <View
      style={[
        styles.pill,
        tone === 'good' && { backgroundColor: '#d1fae5' },
        tone === 'accent' && { backgroundColor: color.primaryFixed },
      ]}
    >
      <Text
        style={[
          styles.pillText,
          tone === 'good' && { color: color.secondaryInk },
          tone === 'accent' && { color: color.primaryInk },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

/** Two cards side by side, each taking half the row. */
export function Row({ children, gap = 12 }: { children: React.ReactNode; gap?: number }) {
  return <View style={[styles.row, { gap }]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.card,
    borderRadius: radius.xl,
    ...hairline,
  },
  panel: { padding: 16, gap: 12 },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { marginBottom: 4 },

  blank: { ...type.small, color: color.inkFaint },

  button: {
    borderRadius: radius.lg,
    paddingVertical: 13,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonOutline: { borderWidth: hairline.borderWidth, borderColor: color.line },
  pressed: { opacity: 0.75 },

  pill: {
    borderRadius: radius.full,
    paddingVertical: 4,
    paddingHorizontal: 10,
    backgroundColor: color.surface,
  },
  pillText: { fontFamily: 'InterSemiBold', fontSize: 12, color: color.inkSoft },

  row: { flexDirection: 'row', alignItems: 'stretch' },
});
