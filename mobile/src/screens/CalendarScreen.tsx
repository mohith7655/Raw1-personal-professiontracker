import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Card, SectionLabel } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { dayKey } from '../lib/date';
import { addMonths, isFutureMonth, monthGrid, monthLabel, WEEKDAYS } from '../lib/month';
import {
  emotionsFor,
  entryCountFor,
  ideasFor,
  mealsFor,
  meetingsFor,
  nightFor,
  personalCompletionFor,
  tasksFor,
  useStore,
} from '../store';
import { color, hairline, type } from '../theme';
import type { Domain, State } from '../types';

type Props = {
  domain: Domain;
  onBack: () => void;
  onOpenDay: (date: string) => void;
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
export function CalendarScreen({ domain, onBack, onOpenDay }: Props) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const now = new Date();
  const [cursor, setCursor] = React.useState({ year: now.getFullYear(), month: now.getMonth() });

  const weeks = React.useMemo(() => monthGrid(cursor.year, cursor.month), [cursor]);
  const accent = domain === 'personal' ? color.personal : color.professional;
  const today = dayKey();

  const next = addMonths(cursor.year, cursor.month, 1);
  const canGoForward = !isFutureMonth(next.year, next.month);

  const summary = React.useMemo(
    () => monthSummary(state, domain, weeks.flat()),
    [state, domain, weeks],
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
            onPress={() => setCursor(addMonths(cursor.year, cursor.month, -1))}
            hitSlop={14}
            accessibilityLabel="Previous month"
          >
            <Chevron direction="left" />
          </Pressable>

          <Text style={styles.monthLabel}>{monthLabel(cursor.year, cursor.month)}</Text>

          <Pressable
            onPress={() => canGoForward && setCursor(next)}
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
        <Card style={styles.summaryCard}>
          {summary.map((item, i) => (
            <View key={item.label} style={[styles.summaryRow, i > 0 && styles.summaryDivider]}>
              <Text style={styles.summaryKey}>{item.label}</Text>
              <Text style={styles.summaryValue}>{item.value}</Text>
            </View>
          ))}
        </Card>
      </ScrollView>
    </View>
  );
}

function monthSummary(state: State, domain: Domain, cells: (null | { key: string })[]) {
  const days = cells.filter(Boolean).map((c) => (c as { key: string }).key);

  if (domain === 'personal') {
    const nights = days.map((d) => nightFor(state, d)).filter(Boolean) as NonNullable<
      ReturnType<typeof nightFor>
    >[];
    const avg = nights.length ? nights.reduce((s, n) => s + n.total, 0) / nights.length : 0;
    const deep = nights.length ? nights.reduce((s, n) => s + n.deep, 0) / nights.length : 0;
    return [
      { label: 'Nights logged', value: String(nights.length) },
      { label: 'Mean sleep', value: nights.length ? `${avg.toFixed(1)}h` : '—' },
      { label: 'Mean deep', value: nights.length ? `${deep.toFixed(1)}h` : '—' },
      { label: 'Meals', value: String(days.reduce((s, d) => s + mealsFor(state, d).length, 0)) },
      {
        label: 'Days with a mood',
        value: String(days.filter((d) => emotionsFor(state, d).length > 0).length),
      },
    ];
  }

  return [
    { label: 'Entries', value: String(days.reduce((s, d) => s + entryCountFor(state, d), 0)) },
    { label: 'Meetings', value: String(days.reduce((s, d) => s + meetingsFor(state, d).length, 0)) },
    { label: 'Tasks', value: String(days.reduce((s, d) => s + tasksFor(state, d).length, 0)) },
    { label: 'Ideas', value: String(days.reduce((s, d) => s + ideasFor(state, d).length, 0)) },
    {
      label: 'Active days',
      value: String(days.filter((d) => entryCountFor(state, d) > 0).length),
    },
  ];
}

function Chevron({ direction, faded }: { direction: 'left' | 'right'; faded?: boolean }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" opacity={faded ? 0.25 : 1}>
      <Path
        d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}
        stroke={color.textDark}
        strokeWidth={1.25}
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
  summaryCard: {},
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  summaryDivider: { borderTopWidth: hairline.borderWidth, borderTopColor: color.muted },
  summaryKey: { ...type.body, fontSize: 14, color: 'rgba(26,29,32,0.65)' },
  summaryValue: { ...type.dataSm },
});
