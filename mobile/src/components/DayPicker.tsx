import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, font, hairline, radius, type } from '../theme';
import { DAY_INITIALS, DAY_NAMES } from '../types';

/**
 * Which days a question or a trigger runs on.
 *
 * Seven circles and nothing else. There were three shortcut chips under the
 * row — Every day, Weekdays, Weekends — and they were a second control for
 * something the circles already do in at most three taps, in a form where
 * every other row is a single control. The presets people actually want are
 * not the ones a menu offers anyway: weekdays and weekends are two of them,
 * and the third is whatever their own week looks like.
 *
 * All seven on and all seven off mean the same thing here: every day. That is
 * deliberate. A question set to run on no days is switched off, and there is
 * already a switch for that — one control saying two things is how you end up
 * with a question that is on, has a time, and never arrives.
 */
export function DayPicker({
  days,
  onChange,
  label,
}: {
  days: number[] | undefined;
  onChange: (next: number[] | undefined) => void;
  /**
   * A word or two over the circles, where nothing else on the screen names
   * them. Absent, the circles stand alone — a question's card already heads
   * them "Asked on". There was always a heading and a summary ("Every day")
   * beside it, which the lit circles already say.
   */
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

  return (
    <View style={styles.root}>
      {label && <Text style={styles.label}>{label}</Text>}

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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8, marginTop: 4 },
  label: { ...type.body },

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
  dayText: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.inkSoft },
  dayTextOn: { color: color.onAccent },

  pressed: { opacity: 0.7 },
});
