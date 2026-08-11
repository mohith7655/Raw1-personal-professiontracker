import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { dayKey, hoursLabel, rowDate } from '../lib/date';
import { emotionLabel } from '../lib/emotion';
import { addMonths, isFutureMonth, monthDays, monthLabel } from '../lib/month';
import { emotionsFor, mealsFor, metricsFor, nightFor, tasksFor, useStore } from '../store';
import { color, hairline, type } from '../theme';

type Props = {
  onOpenDay: (date: string) => void;
};

/**
 * The month as a table: one row per day, one column per thing tracked.
 *
 * A calendar grid has room for a single figure per cell, so it can show that a
 * day happened but not what was in it. This trades the shape of the month for
 * its contents — sleep, mood, meals and tasks side by side, read down the page
 * like a log, with a day's full record one tap away.
 *
 * Days with nothing in them are still listed. A gap is information: a table
 * that quietly omitted its empty days would read as an unbroken run of
 * records and overstate how much is actually there.
 */
export function DayTable({ onOpenDay }: Props) {
  const state = useStore();
  const today = dayKey();
  const [cursor, setCursor] = React.useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  // Newest first, and never ahead of today — a row for tomorrow could only
  // ever say "nothing", which is not a fact about the journal.
  const rows = React.useMemo(
    () => monthDays(cursor.year, cursor.month).filter((d) => d <= today).reverse(),
    [cursor.year, cursor.month, today],
  );

  const recorded = rows.filter(
    (date) =>
      nightFor(state, date) ||
      metricsFor(state, date) ||
      emotionsFor(state, date).length > 0 ||
      mealsFor(state, date).length > 0 ||
      tasksFor(state, date).length > 0,
  ).length;

  const next = addMonths(cursor.year, cursor.month, 1);
  const canGoForward = !isFutureMonth(next.year, next.month);

  return (
    <View>
      <View style={styles.nav}>
        <Text style={styles.month}>{monthLabel(cursor.year, cursor.month)}</Text>
        <Pressable
          onPress={() => setCursor(addMonths(cursor.year, cursor.month, -1))}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          style={styles.navBtn}
        >
          <Chevron direction="left" />
        </Pressable>
        <Pressable
          onPress={() => canGoForward && setCursor(next)}
          disabled={!canGoForward}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Next month"
          style={[styles.navBtn, !canGoForward && styles.navBtnOff]}
        >
          <Chevron direction="right" />
        </Pressable>
      </View>

      <View style={styles.headRow}>
        <Text style={[styles.head, styles.colDate]}>Date</Text>
        <Text style={[styles.head, styles.colSleep]}>Sleep</Text>
        <Text style={[styles.head, styles.colSteps]}>Steps</Text>
        <Text style={[styles.head, styles.colMood]}>Mood</Text>
        <Text style={[styles.head, styles.colNum]}>Tasks</Text>
      </View>

      {rows.length === 0 ? (
        <Text style={styles.empty}>Nothing in this month yet.</Text>
      ) : (
        rows.map((date) => {
          const night = nightFor(state, date);
          const moods = emotionsFor(state, date);
          const tasks = tasksFor(state, date);
          const done = tasks.filter((t) => t.done).length;
          const steps = metricsFor(state, date)?.steps;
          const isToday = date === today;

          return (
            <Pressable
              key={date}
              onPress={() => onOpenDay(date)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${date}`}
              style={[styles.row, isToday && styles.rowToday]}
            >
              <Text style={[styles.cell, styles.colDate, isToday && styles.cellToday]}>
                {rowDate(date)}
              </Text>
              <Text style={[styles.cell, styles.colSleep, !night && styles.cellNone]}>
                {night ? hoursLabel(night.total) : '—'}
              </Text>
              <Text style={[styles.cell, styles.colSteps, steps === undefined && styles.cellNone]}>
                {steps === undefined ? '—' : steps.toLocaleString()}
              </Text>
              <Text
                style={[styles.cell, styles.colMood, !moods.length && styles.cellNone]}
                numberOfLines={1}
              >
                {moods.length ? moods.map(emotionLabel).join(', ') : '—'}
              </Text>
              <Text style={[styles.cell, styles.colNum, !tasks.length && styles.cellNone]}>
                {tasks.length ? `${done}/${tasks.length}` : '—'}
              </Text>
            </Pressable>
          );
        })
      )}

      <Text style={styles.foot}>
        {recorded} of {rows.length} day{rows.length === 1 ? '' : 's'} recorded
      </Text>
    </View>
  );
}

function Chevron({ direction }: { direction: 'left' | 'right' }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}
        stroke={color.textDark}
        strokeWidth={1.75}
        fill="none"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 16 },
  month: { ...type.body, flex: 1 },
  navBtn: {
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  navBtnOff: { opacity: 0.3 },

  headRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
    paddingBottom: 8,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  head: { ...type.label, color: color.textMuted },

  row: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  // Today is marked by weight on its own date, not a fill: a highlighted row
  // in a table of numbers reads as "this value matters", which is not the claim.
  rowToday: {},
  cell: { ...type.dataSm },
  cellToday: { fontWeight: '700' },
  cellNone: { color: color.textMuted },

  colDate: { width: 58 },
  colSleep: { width: 62 },
  colSteps: { width: 58, textAlign: 'right' },
  colMood: { flex: 1 },
  colNum: { width: 42, textAlign: 'right' },

  empty: { ...type.body, color: color.textMuted, marginTop: 16 },
  foot: { ...type.dataXs, color: color.textMuted, marginTop: 12 },
});
