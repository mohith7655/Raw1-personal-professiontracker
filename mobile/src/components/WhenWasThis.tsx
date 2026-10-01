import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dayAt, dayKey, rowDate } from '../lib/date';
import { color, font, hairline, radius, space, type } from '../theme';
import { TimeField } from './TimeField';

/** A day and a minute on it — what an answer is filed at. */
export type Moment = { date: string; time: string };

/**
 * "When was this?" — the moment a late answer is filed at.
 *
 * Asked of a missed question, typed in the check-in or said into the voice
 * sheet from the rail's microphone, and already set to the minute the question
 * was for, so the usual answer is to leave it: breakfast was at breakfast. A
 * question from an earlier day offers the days since as well — yesterday's
 * breakfast answered this morning is still yesterday's — where a question from
 * earlier today needs only the hour.
 *
 * One control for both, because the two are one act: answering a question
 * late. A spoken answer that filed at the question's hour without saying so,
 * beside a typed one that asked, was the same answer filed two ways.
 */
export function WhenWasThis({
  asked,
  value,
  onChange,
}: {
  /** The moment the question was asked for: where the choice starts and the days run from. */
  asked: Moment;
  value: Moment;
  onChange: (next: Moment) => void;
}) {
  const days = daysSince(asked.date);
  return (
    <View style={styles.root}>
      <Text style={styles.label}>When was this?</Text>
      <View style={styles.row}>
        {days.length > 1 &&
          days.map((day) => {
            const on = day === value.date;
            return (
              <Pressable
                key={day}
                onPress={() => onChange({ ...value, date: day })}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`Save it on ${dayWord(day)}`}
                style={({ pressed }) => [styles.day, on && styles.dayOn, pressed && styles.pressed]}
              >
                <Text style={[styles.dayText, on && styles.dayTextOn]}>{dayWord(day)}</Text>
              </Pressable>
            );
          })}
        <TimeField
          compact
          label="Save it at"
          title="When was this?"
          value={value.time}
          onChange={(time) => onChange({ ...value, time })}
        />
      </View>
    </View>
  );
}

/** The days from `from` to today, at most a week of them — the check-in's reach. */
function daysSince(from: string): string[] {
  const today = dayKey();
  const out: string[] = [];
  for (let back = 6; back >= 0; back--) {
    const day = dayAt(-back);
    if (day >= from && day <= today) out.push(day);
  }
  return out;
}

/** "Today", "Yesterday", else "Mon 28". */
function dayWord(day: string): string {
  if (day === dayKey()) return 'Today';
  if (day === dayAt(-1)) return 'Yesterday';
  return rowDate(day);
}

/** The day chips wear the time button's own shape, so the row reads as one. */
const styles = StyleSheet.create({
  root: { marginTop: space(3), gap: space(1.5) },
  label: { ...type.eyebrow, color: color.inkSoft },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2) },
  day: {
    ...hairline,
    borderRadius: radius.md,
    paddingHorizontal: space(3),
    paddingVertical: space(2),
  },
  dayOn: { backgroundColor: color.primarySoft, borderColor: color.primary },
  dayText: { ...type.small, color: color.inkSoft },
  dayTextOn: { fontFamily: font.semibold, color: color.primaryInk },
  pressed: { opacity: 0.75 },
});
