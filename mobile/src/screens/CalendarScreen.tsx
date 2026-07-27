import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Card, SectionLabel } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { dayKey } from '../lib/date';
import { MetricKey, summaryRows } from '../lib/metrics';
import {
  addMonths,
  isFutureMonth,
  monthDays,
  monthGrid,
  monthLabel,
  WEEKDAYS,
} from '../lib/month';
import { entryCountFor, nightFor, personalCompletionFor, useStore } from '../store';
import { color, hairline, type } from '../theme';
import type { Domain, State } from '../types';

export type MonthCursor = { year: number; month: number };

type Props = {
  domain: Domain;
  /** Lifted so the month survives a trip into a day or metric view. */
  cursor: MonthCursor;
  onCursorChange: (cursor: MonthCursor) => void;
  onBack: () => void;
  onOpenDay: (date: string) => void;
  onOpenMetric: (metric: MetricKey) => void;
};

/** What a single cell shows: a headline figure and a 0–1 fill. */
type CellData = { value: string | null; fill: number };

function readCell(state: State, domain: Domain, date: string): CellData {
  if (domain === 'personal') {
    const night = nightFor(state, date);
    return {
      value: night ? night.total.toFixed(1) : null,
      fill: personalCompletionFor(state, date),
    };
  }
  const count = entryCountFor(state, date);
  return { value: count ? String(count) : null, fill: Math.min(1, count / 6) };
}

/**
 * Month view — a Samsung Health style calendar. Each day carries one figure
 * and a fill bar; tapping a day opens the full record for it.
 */
export function CalendarScreen({
  domain,
  cursor,
  onCursorChange,
  onBack,
  onOpenDay,
  onOpenMetric,
}: Props) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const weeks = React.useMemo(() => monthGrid(cursor.year, cursor.month), [cursor]);
  const accent = domain === 'personal' ? color.personal : color.professional;
  const today = dayKey();

  const next = addMonths(cursor.year, cursor.month, 1);
  const canGoForward = !isFutureMonth(next.year, next.month);

  const summary = React.useMemo(
    () => summaryRows(state, domain, monthDays(cursor.year, cursor.month)),
    [state, domain, cursor],
  );

  return (
    <View style={styles.root}>
      <ScreenHeader title={domain === 'personal' ? 'Personal' : 'Professional'} onBack={onBack} compact />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Month navigation */}
        <View style={styles.nav}>
          <Pressable
            onPress={() => onCursorChange(addMonths(cursor.year, cursor.month, -1))}
            hitSlop={14}
            accessibilityLabel="Previous month"
          >
            <Chevron direction="left" />
          </Pressable>

          <Text style={styles.monthLabel}>{monthLabel(cursor.year, cursor.month)}</Text>

          <Pressable
            onPress={() => canGoForward && onCursorChange(next)}
            disabled={!canGoForward}
            hitSlop={14}
            accessibilityLabel="Next month"
          >
            <Chevron direction="right" faded={!canGoForward} />
          </Pressable>
        </View>

        {/* Weekday spine */}
        <View style={styles.week}>
          {WEEKDAYS.map((d, i) => (
            <View key={i} style={styles.cellSlot}>
              <Text style={styles.weekday}>{d}</Text>
            </View>
          ))}
        </View>

        {/* Grid */}
        {weeks.map((week, wi) => (
          <View key={wi} style={styles.week}>
            {week.map((cell, ci) => {
              if (!cell) return <View key={ci} style={styles.cellSlot} />;

              const { value, fill } = readCell(state, domain, cell.key);
              const isToday = cell.key === today;
              const isFuture = cell.key > today;

              return (
                <View key={ci} style={styles.cellSlot}>
                  <Pressable
                    onPress={() => onOpenDay(cell.key)}
                    disabled={isFuture}
                    accessibilityRole="button"
                    accessibilityLabel={`${cell.day}, ${value ?? 'no data'}`}
                    style={[
                      styles.cell,
                      value !== null && styles.cellFilled,
                      isToday && { borderColor: color.primary },
                      isFuture && styles.cellFuture,
                    ]}
                  >
                    <Text style={[styles.day, isToday && styles.dayToday]}>{cell.day}</Text>
                    <Text style={[styles.value, !value && styles.valueEmpty]}>{value ?? '·'}</Text>
                    <View style={styles.barTrack}>
                      {fill > 0 && (
                        <View
                          style={[styles.barFill, { width: `${fill * 100}%`, backgroundColor: accent }]}
                        />
                      )}
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </View>
        ))}

        <Text style={styles.legend}>
          {domain === 'personal'
            ? 'Hours slept · bar shows daily completion'
            : 'Entries logged · bar shows relative volume'}
        </Text>

        {/* Month totals */}
        <SectionLabel style={styles.summaryLabel}>This month</SectionLabel>
        <Card>
          {summary.map((item, i) => (
            <Pressable
              key={item.key}
              onPress={() => onOpenMetric(item.key)}
              accessibilityRole="button"
              accessibilityLabel={`${item.label}, ${item.value}`}
              style={[styles.summaryRow, i > 0 && styles.summaryDivider]}
            >
              <Text style={styles.summaryKey}>{item.label}</Text>
              <Text style={styles.summaryValue}>{item.value}</Text>
              <Chevron direction="right" small />
            </Pressable>
          ))}
        </Card>
      </ScrollView>
    </View>
  );
}

function Chevron({
  direction,
  faded,
  small,
}: {
  direction: 'left' | 'right';
  faded?: boolean;
  small?: boolean;
}) {
  const size = small ? 12 : 18;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" opacity={faded ? 0.25 : small ? 0.4 : 1}>
      <Path
        d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}
        stroke={color.textDark}
        strokeWidth={small ? 2 : 1.25}
        fill="none"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 20 },

  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    marginBottom: 16,
  },
  monthLabel: { ...type.h3, fontSize: 22 },

  week: { flexDirection: 'row', gap: 5, marginBottom: 5 },
  cellSlot: { flex: 1 },
  weekday: {
    ...type.label,
    fontSize: 9,
    textAlign: 'center',
    color: 'rgba(26,29,32,0.35)',
    marginBottom: 6,
  },

  cell: {
    height: 60,
    paddingTop: 5,
    paddingHorizontal: 4,
    paddingBottom: 5,
    borderWidth: hairline.borderWidth,
    borderColor: 'transparent',
    justifyContent: 'space-between',
  },
  cellFilled: { borderColor: color.muted, backgroundColor: color.surface },
  cellFuture: { opacity: 0.35 },

  day: { ...type.dataXs, fontSize: 10, color: 'rgba(26,29,32,0.45)' },
  dayToday: { color: color.primary, fontFamily: 'JetBrainsMonoMedium' },
  value: { ...type.dataSm, fontSize: 13, color: color.textDark },
  valueEmpty: { color: 'rgba(26,29,32,0.2)' },

  barTrack: { height: 2, backgroundColor: 'rgba(26,29,32,0.08)' },
  barFill: { height: 2 },

  legend: { ...type.label, fontSize: 9, color: 'rgba(26,29,32,0.35)', marginTop: 14 },

  summaryLabel: { marginTop: 36 },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  summaryDivider: { borderTopWidth: hairline.borderWidth, borderTopColor: color.muted },
  summaryKey: { ...type.body, fontSize: 14, color: 'rgba(26,29,32,0.65)', flex: 1 },
  summaryValue: { ...type.dataSm },
});
