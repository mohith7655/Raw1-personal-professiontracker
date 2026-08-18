import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { DayCheckIns } from '../lib/prompts';
import { color, radius, type } from '../theme';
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
 */
export function WeekStrip({ days }: { days: DayCheckIns[] }) {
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
        {days.map((day) => (
          <View key={day.date} style={styles.day}>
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
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, paddingBottom: 12, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  total: { ...type.small, fontSize: 12 },

  row: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: 6, flex: 1 },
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
