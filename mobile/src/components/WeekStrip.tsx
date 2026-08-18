import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { shortDate } from '../lib/date';
import type { DayCheckIns } from '../lib/prompts';
import { color, hairline, radius, type } from '../theme';
import { Card } from './ui';

/**
 * Seven days of check-ins, oldest first.
 *
 * The rail above it answers "where am I in today". This answers "have I been
 * keeping this up", which is the question a journal is actually for and the one
 * a single day cannot show. Each day is a column of five segments — one per
 * slot — filled from the bottom, so a run of good days reads as a rising block
 * and a gap reads as a gap.
 *
 * Deliberately not a score. There is no streak, no percentage and no
 * congratulation: five filled segments is a fact about the day, and dressing it
 * up as an achievement is what turns a journal into something you perform.
 *
 * Given `onSelect` it also becomes the week's day picker. It was already the
 * only place showing seven days at once, and a second row of date chips beside
 * it would have been the same week drawn twice — one row you read and one row
 * you tap. The column you are looking at is the column you are reading about.
 */
export function WeekStrip({
  days,
  selected,
  onSelect,
}: {
  days: DayCheckIns[];
  /** The day the rest of the screen is showing, outlined here. */
  selected?: string;
  /** Omitted where the strip is only a summary — then nothing is tappable. */
  onSelect?: (date: string) => void;
}) {
  const total = days.reduce((sum, d) => sum + d.done, 0);

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text style={type.eyebrow}>Last seven days</Text>
        <Text style={styles.total}>
          {total} {total === 1 ? 'check-in' : 'check-ins'}
        </Text>
      </View>

      <View style={styles.row}>
        {days.map((day) => {
          const on = day.date === selected;
          return (
            <Pressable
              key={day.date}
              onPress={onSelect ? () => onSelect(day.date) : undefined}
              disabled={!onSelect}
              accessibilityRole={onSelect ? 'button' : undefined}
              accessibilityState={onSelect ? { selected: on } : undefined}
              accessibilityLabel={`${shortDate(day.date)}. ${day.done} of ${day.total} check-ins.`}
              style={({ pressed }) => [
                styles.day,
                on && styles.dayOn,
                pressed && onSelect && styles.pressed,
              ]}
            >
              <View style={styles.stack}>
                {/* Top segment first: the column fills upward. */}
                {Array.from({ length: day.total }, (_, i) => day.total - 1 - i).map((level) => (
                  <View
                    key={level}
                    style={[
                      styles.segment,
                      level < day.done && styles.segmentOn,
                      level < day.done && day.isToday && styles.segmentToday,
                    ]}
                  />
                ))}
              </View>
              <Text style={[styles.initial, day.isToday && styles.initialToday]}>
                {day.initial}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, paddingBottom: 12, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  total: { ...type.small, fontSize: 12 },

  row: { flexDirection: 'row', justifyContent: 'space-between' },
  day: {
    alignItems: 'center',
    gap: 6,
    flex: 1,
    paddingVertical: 6,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: 'transparent',
  },
  // The day being read, not the day it is: today keeps its accent inside the
  // column, so the two can be the same column or different ones without
  // either becoming ambiguous.
  dayOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  pressed: { opacity: 0.6 },
  stack: { gap: 2, alignItems: 'center' },
  segment: {
    width: 14,
    height: 7,
    borderRadius: 2,
    backgroundColor: color.line,
  },
  segmentOn: { backgroundColor: color.secondaryFixed },
  // Today is the one column still in progress, so it takes the live accent
  // rather than the settled green the finished days wear.
  segmentToday: { backgroundColor: color.primaryFixed },
  initial: { ...type.small, fontSize: 10.5, color: color.inkFaint },
  initialToday: { color: color.primary, fontFamily: 'InterSemiBold' },
});
