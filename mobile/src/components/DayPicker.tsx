import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, hairline, radius, type } from '../theme';
import { DAY_INITIALS, DAY_NAMES, daysLabel } from '../types';

/**
 * Which days a question or a trigger runs on.
 *
 * Seven circles rather than a list of presets, because the presets people
 * actually want are not the ones a menu would offer — weekdays and weekends
 * are two of them, and the third is whatever their week happens to look like.
 * The two common cases are still one tap each, as shortcuts under the row.
 *
 * All seven on and all seven off mean the same thing here: every day. That is
 * deliberate. A question set to run on no days is switched off, and there is
 * already a switch for that — one control saying two things is how you end up
 * with a question that is on, has a time, and never arrives.
 */
export function DayPicker({
  days,
  onChange,
  label = 'Ask on',
}: {
  days: number[] | undefined;
  onChange: (next: number[] | undefined) => void;
  /** What the row is choosing days for. Not everything using this is a question. */
  label?: string;
}) {
  const every = !days || days.length === 0 || days.length === 7;

  const toggle = (day: number) => {
    const current = every ? [0, 1, 2, 3, 4, 5, 6] : days;
    const next = current.includes(day)
      ? current.filter((d) => d !== day)
      : [...current, day].sort();
    // Back to undefined rather than a full array, so "every day" is stored the
    // way it was before any of this existed.
    onChange(next.length === 0 || next.length === 7 ? undefined : next);
  };

  const set = (next: number[] | undefined) => onChange(next);

  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.summary}>{daysLabel(days)}</Text>
      </View>

      <View style={styles.row}>
        {DAY_INITIALS.map((initial, day) => {
          const on = every || days.includes(day);
          return (
            <Pressable
              key={day}
              onPress={() => toggle(day)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={DAY_NAMES[day]}
              style={({ pressed }) => [
                styles.day,
                on && styles.dayOn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.dayText, on && styles.dayTextOn]}>{initial}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.shortcuts}>
        <Shortcut label="Every day" onPress={() => set(undefined)} />
        <Shortcut label="Weekdays" onPress={() => set([1, 2, 3, 4, 5])} />
        <Shortcut label="Weekends" onPress={() => set([0, 6])} />
      </View>
    </View>
  );
}

function Shortcut({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.shortcut, pressed && styles.pressed]}
    >
      <Text style={styles.shortcutText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8, marginTop: 4 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { ...type.body },
  summary: { ...type.small, color: color.primaryInk, fontFamily: 'InterSemiBold' },

  row: { flexDirection: 'row', gap: 6 },
  day: {
    flex: 1,
    aspectRatio: 1,
    maxHeight: 40,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayOn: { backgroundColor: color.primary, borderColor: color.primary },
  dayText: { ...type.small, fontSize: 12, fontFamily: 'InterSemiBold', color: color.inkSoft },
  dayTextOn: { color: color.onAccent },

  shortcuts: { flexDirection: 'row', gap: 8 },
  shortcut: {
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  shortcutText: { ...type.small, fontSize: 11, color: color.inkSoft },
  pressed: { opacity: 0.7 },
});
