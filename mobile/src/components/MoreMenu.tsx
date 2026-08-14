import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { color, hairline, radius, type } from '../theme';

export type MoreDestination =
  | 'timeline'
  | 'questions'
  | 'calendar'
  | 'sleep'
  | 'account';

const ITEMS: { key: MoreDestination; label: string; hint: string }[] = [
  {
    key: 'questions',
    label: 'Asking & reminders',
    hint: 'Every question, every nudge, and when each one happens',
  },
  { key: 'timeline', label: 'Timeline', hint: 'Both horizons in one chronology' },
  { key: 'calendar', label: 'Month grid', hint: 'A figure and a fill bar per day' },
  { key: 'sleep', label: 'Sleep insights', hint: 'The last fortnight, night by night' },
  { key: 'account', label: 'Account', hint: 'Sign-in, Health Connect, reminders' },
];

/**
 * The way to everything the four tabs do not hold.
 *
 * These screens used to hang off a link list on the old dashboard. The tab bar
 * replaced that page, and without somewhere to put them they would simply have
 * become unreachable — the break schedule included, which is the opposite of
 * what a redesign should cost.
 */
export function MoreMenu({
  onClose,
  onSelect,
}: {
  onClose: () => void;
  onSelect: (destination: MoreDestination) => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      {/* Tapping away closes: the menu is a detour, never a place you are stuck. */}
      <Pressable
        style={styles.scrim}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close menu"
      />

      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.grip} />

        {ITEMS.map((item, i) => (
          <Pressable
            key={item.key}
            onPress={() => onSelect(item.key)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.item, i > 0 && styles.divided, pressed && styles.pressed]}
          >
            <View style={styles.itemText}>
              <Text style={styles.label}>{item.label}</Text>
              <Text style={type.small}>{item.hint}</Text>
            </View>
            <Svg width={18} height={18} viewBox="0 0 24 24">
              <Path
                d="M9 5l7 7-7 7"
                stroke={color.inkFaint}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </Svg>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 70 },
  scrim: { flex: 1, backgroundColor: 'rgba(17,24,39,0.35)' },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  grip: {
    width: 38,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: color.line,
    alignSelf: 'center',
    marginBottom: 6,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 15 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  itemText: { flex: 1 },
  label: { ...type.body, fontFamily: 'InterSemiBold' },
  pressed: { opacity: 0.6 },
});
