import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color, hairline, type } from '../theme';

/** Everywhere the four tabs do not go. */
export type Destination = 'timeline' | 'questions' | 'triggers' | 'calendar' | 'sleep' | 'account';

export const DESTINATIONS: { key: Destination; label: string; hint: string }[] = [
  {
    key: 'questions',
    label: 'Asking & reminders',
    hint: 'Every question, every nudge, and when each one happens',
  },
  {
    key: 'triggers',
    label: 'Triggers',
    hint: 'Questions raised by a moment you named — a time, or a place',
  },
  { key: 'timeline', label: 'Timeline', hint: 'Both horizons in one chronology' },
  { key: 'calendar', label: 'Month grid', hint: 'A figure and a fill bar per day' },
  { key: 'sleep', label: 'Sleep insights', hint: 'The last fortnight, night by night' },
  { key: 'account', label: 'Account', hint: 'Sign-in, Health Connect, reminders' },
];

/**
 * The rows themselves, without the container.
 *
 * Both the dashboard and the hamburger sheet show this list, and they show it
 * on the same white ground — so the rows are one component rather than two
 * that happen to match today. Whoever adds the sixth screen adds it once.
 */
export function DestinationRows({ onSelect }: { onSelect: (destination: Destination) => void }) {
  return (
    <>
      {DESTINATIONS.map((item, i) => (
        <Pressable
          key={item.key}
          onPress={() => onSelect(item.key)}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.item,
            i > 0 && styles.divided,
            pressed && styles.pressed,
          ]}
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
    </>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 15 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  itemText: { flex: 1 },
  label: { ...type.body, fontFamily: 'InterSemiBold' },
  pressed: { opacity: 0.6 },
});
