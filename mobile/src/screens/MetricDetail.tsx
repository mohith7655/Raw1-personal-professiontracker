import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, DayHeading, EmptyState, Rule } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { SleepBars } from '../components/SleepBars';
import { hoursLabel, shortDate } from '../lib/date';
import { groupByDay } from '../lib/group';
import {
  EntryKind,
  flatEntries,
  METRIC_CAPTION,
  METRIC_TITLE,
  MetricKey,
  nightsIn,
  summaryRows,
} from '../lib/metrics';
import { deepRatio } from '../lib/sleep';
import { monthDays, monthLabel } from '../lib/month';
import { emotionsFor, entryCountFor, mealsFor, peopleFor, useStore } from '../store';
import { color, hairline, type } from '../theme';
import type { Domain, State } from '../types';

type Props = {
  domain: Domain;
  metric: MetricKey;
  year: number;
  month: number;
  onBack: () => void;
  onOpenDay: (date: string) => void;
};

const SLEEP_METRICS: MetricKey[] = ['nights', 'meanSleep', 'meanDeep'];
const ENTRY_KIND: Partial<Record<MetricKey, EntryKind>> = {
  meetings: 'Meeting',
  tasks: 'Task',
  ideas: 'Idea',
};

/** The full record behind one month-summary figure. */
export function MetricDetail({ domain, metric, year, month, onBack, onOpenDay }: Props) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const days = React.useMemo(() => monthDays(year, month), [year, month]);
  const headline =
    summaryRows(state, domain, days).find((r) => r.key === metric)?.value ?? '—';

  return (
    <View style={styles.root}>
      <ScreenHeader title={METRIC_TITLE[metric]} onBack={onBack} compact />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        showsVerticalScrollIndicator={false}
      >
        <Card style={styles.headline}>
          <Text style={styles.headlineMonth}>{monthLabel(year, month)}</Text>
          <Text style={styles.headlineValue}>{headline}</Text>
          <Text style={styles.headlineCaption}>{METRIC_CAPTION[metric]}</Text>
        </Card>

        {SLEEP_METRICS.includes(metric) ? (
          <SleepBody state={state} days={days} metric={metric} onOpenDay={onOpenDay} />
        ) : metric === 'meals' ? (
          <MealBody state={state} days={days} onOpenDay={onOpenDay} />
        ) : metric === 'moodDays' ? (
          <MoodBody state={state} days={days} onOpenDay={onOpenDay} />
        ) : metric === 'people' ? (
          <PeopleBody state={state} days={days} onOpenDay={onOpenDay} />
        ) : metric === 'activeDays' ? (
          <ActiveDaysBody state={state} days={days} onOpenDay={onOpenDay} />
        ) : (
          <RecordBody
            state={state}
            days={days}
            kind={ENTRY_KIND[metric]}
            showKind={metric === 'entries'}
            onOpenDay={onOpenDay}
          />
        )}
      </ScrollView>
    </View>
  );
}

// ── sleep ───────────────────────────────────────────────────────────────

function SleepBody({
  state,
  days,
  metric,
  onOpenDay,
}: {
  state: State;
  days: string[];
  metric: MetricKey;
  onOpenDay: (d: string) => void;
}) {
  const nights = nightsIn(state, days);
  if (!nights.length) {
    return (
      <Card style={styles.pad}>
        <EmptyState>No sleep recorded this month.</EmptyState>
      </Card>
    );
  }

  const deepFocus = metric === 'meanDeep';
  const sorted = [...nights].sort((a, b) =>
    deepFocus ? b.deep - a.deep : b.total - a.total,
  );
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];

  return (
    <>
      <Card style={styles.card}>
        <SleepBars nights={nights} height={180} />
        <Rule />
        <View style={styles.statRow}>
          <Stat label={deepFocus ? 'Deepest' : 'Longest'} value={shortDate(best.date)} />
          <Stat label={deepFocus ? 'Shallowest' : 'Shortest'} value={shortDate(worst.date)} />
          <Stat label="Spread" value={
            deepFocus
              ? `${(best.deep - worst.deep).toFixed(1)}h`
              : `${(best.total - worst.total).toFixed(1)}h`
          } />
        </View>
      </Card>

      <Text style={styles.listLabel}>Every night</Text>
      <Card>
        {[...nights].reverse().map((night, i) => (
          <Pressable
            key={night.date}
            onPress={() => onOpenDay(night.date)}
            style={[styles.row, i > 0 && styles.divider]}
          >
            <Text style={styles.rowDate}>{shortDate(night.date)}</Text>
            <Text style={styles.rowBody}>{hoursLabel(night.total)}</Text>
            <Text style={styles.rowMeta}>
              {hoursLabel(night.deep)} · {Math.round(deepRatio(night) * 100)}%
            </Text>
          </Pressable>
        ))}
      </Card>
    </>
  );
}

// ── meals ───────────────────────────────────────────────────────────────

function MealBody({
  state,
  days,
  onOpenDay,
}: {
  state: State;
  days: string[];
  onOpenDay: (d: string) => void;
}) {
  // groupByDay already orders days newest-first while keeping each day's own
  // ascending order, so the flat list must not be reversed here.
  const meals = days.flatMap((d) => mealsFor(state, d).map((m) => ({ ...m, date: d })));
  const groups = groupByDay(meals, (m) => m.date);

  if (!groups.length) {
    return (
      <Card style={styles.pad}>
        <EmptyState>No meals logged this month.</EmptyState>
      </Card>
    );
  }

  return (
    <>
      {groups.map((day) => (
        <View key={day.key} style={styles.dayBlock}>
          <Pressable onPress={() => onOpenDay(day.key)}>
            <DayHeading label={day.label} count={day.items.length} />
          </Pressable>
          <Card>
            {day.items.map((meal, i) => (
              <View key={meal.id} style={[styles.row, i > 0 && styles.divider]}>
                <Text style={styles.rowTime}>{meal.time}</Text>
                <Text style={styles.rowBody}>{meal.text}</Text>
              </View>
            ))}
          </Card>
        </View>
      ))}
    </>
  );
}

// ── mood ────────────────────────────────────────────────────────────────

function MoodBody({
  state,
  days,
  onOpenDay,
}: {
  state: State;
  days: string[];
  onOpenDay: (d: string) => void;
}) {
  const tagged = days
    .map((d) => ({ date: d, tags: emotionsFor(state, d) }))
    .filter((d) => d.tags.length > 0)
    .reverse();

  if (!tagged.length) {
    return (
      <Card style={styles.pad}>
        <EmptyState>No moods recorded this month.</EmptyState>
      </Card>
    );
  }

  return (
    <>
      {tagged.map((day) => (
        <View key={day.date} style={styles.dayBlock}>
          <Pressable onPress={() => onOpenDay(day.date)}>
            <DayHeading label={shortDate(day.date)} count={day.tags.length} />
          </Pressable>
          <View style={styles.tagRow}>
            {day.tags.map((tag) => (
              <View key={tag} style={styles.tag}>
                <Text style={styles.tagText}>{tag}</Text>
              </View>
            ))}
          </View>
        </View>
      ))}
    </>
  );
}

// ── people ──────────────────────────────────────────────────────────────

function PeopleBody({
  state,
  days,
  onOpenDay,
}: {
  state: State;
  days: string[];
  onOpenDay: (d: string) => void;
}) {
  const people = days.flatMap((d) => peopleFor(state, d));
  const groups = groupByDay(people, (p) => p.date);

  if (!groups.length) {
    return (
      <Card style={styles.pad}>
        <EmptyState>No one new this month.</EmptyState>
      </Card>
    );
  }

  return (
    <>
      {groups.map((day) => (
        <View key={day.key} style={styles.dayBlock}>
          <Pressable onPress={() => onOpenDay(day.key)}>
            <DayHeading label={day.label} count={day.items.length} />
          </Pressable>
          <Card>
            {day.items.map((person, i) => (
              <View key={person.id} style={[styles.row, i > 0 && styles.divider]}>
                <Text style={styles.rowTime}>{person.time}</Text>
                <View style={styles.rowBody}>
                  <Text style={type.body}>{person.name}</Text>
                  <Text style={styles.kind} numberOfLines={2}>
                    {person.note}
                  </Text>
                </View>
                {person.followedUp && <Text style={styles.rowMeta}>✓</Text>}
              </View>
            ))}
          </Card>
        </View>
      ))}
    </>
  );
}

// ── active days ─────────────────────────────────────────────────────────

function ActiveDaysBody({
  state,
  days,
  onOpenDay,
}: {
  state: State;
  days: string[];
  onOpenDay: (d: string) => void;
}) {
  const active = days
    .map((d) => ({ date: d, count: entryCountFor(state, d) }))
    .filter((d) => d.count > 0)
    .reverse();

  if (!active.length) {
    return (
      <Card style={styles.pad}>
        <EmptyState>Nothing filed this month.</EmptyState>
      </Card>
    );
  }

  const max = Math.max(...active.map((d) => d.count));

  return (
    <Card>
      {active.map((day, i) => (
        <Pressable
          key={day.date}
          onPress={() => onOpenDay(day.date)}
          style={[styles.row, i > 0 && styles.divider]}
        >
          <Text style={styles.rowDate}>{shortDate(day.date)}</Text>
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${(day.count / max) * 100}%` }]} />
          </View>
          <Text style={styles.rowMeta}>{day.count}</Text>
        </Pressable>
      ))}
    </Card>
  );
}

// ── meetings / tasks / ideas / everything ───────────────────────────────

function RecordBody({
  state,
  days,
  kind,
  showKind,
  onOpenDay,
}: {
  state: State;
  days: string[];
  kind?: EntryKind;
  showKind: boolean;
  onOpenDay: (d: string) => void;
}) {
  const entries = flatEntries(state, days, kind ? [kind] : undefined);
  const groups = groupByDay(entries, (e) => e.date);

  if (!groups.length) {
    return (
      <Card style={styles.pad}>
        <EmptyState>Nothing recorded this month.</EmptyState>
      </Card>
    );
  }

  return (
    <>
      {groups.map((day) => (
        <View key={day.key} style={styles.dayBlock}>
          <Pressable onPress={() => onOpenDay(day.key)}>
            <DayHeading label={day.label} count={day.items.length} />
          </Pressable>
          <Card>
            {day.items.map((entry, i) => (
              <View key={entry.id} style={[styles.row, i > 0 && styles.divider]}>
                <Text style={styles.rowTime}>{entry.time}</Text>
                <View style={styles.rowBody}>
                  <Text style={[type.body, entry.closed && styles.struck]}>{entry.text}</Text>
                  {showKind && <Text style={styles.kind}>{entry.kind}</Text>}
                </View>
              </View>
            ))}
          </Card>
        </View>
      ))}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 24 },
  card: { padding: 16 },
  pad: { padding: 16 },
  dayBlock: { marginBottom: 20 },
  divider: { borderTopWidth: hairline.borderWidth, borderTopColor: color.muted },

  headline: { padding: 20, marginBottom: 28 },
  headlineMonth: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.4)' },
  headlineValue: { ...type.data, fontSize: 40, lineHeight: 46, marginTop: 8 },
  headlineCaption: { ...type.body, fontSize: 14, color: 'rgba(26,29,32,0.6)', marginTop: 6 },

  statRow: { flexDirection: 'row', gap: 28, paddingTop: 16 },
  stat: {},
  statLabel: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.4)' },
  statValue: { ...type.dataSm, marginTop: 4 },

  listLabel: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.4)', marginTop: 32, marginBottom: 10 },

  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, padding: 16 },
  rowDate: { ...type.dataXs, fontSize: 11, color: 'rgba(26,29,32,0.55)', width: 52, marginTop: 3 },
  rowTime: { ...type.dataXs, fontSize: 11, color: 'rgba(26,29,32,0.4)', marginTop: 3 },
  rowBody: { ...type.body, flex: 1 },
  rowMeta: { ...type.dataXs, fontSize: 11, color: 'rgba(26,29,32,0.45)', marginTop: 3 },
  struck: { color: 'rgba(26,29,32,0.4)', textDecorationLine: 'line-through' },
  kind: { ...type.label, fontSize: 9, color: 'rgba(26,29,32,0.35)', marginTop: 4 },

  barTrack: { flex: 1, height: 6, backgroundColor: 'rgba(26,29,32,0.08)', marginTop: 7 },
  barFill: { height: 6, backgroundColor: color.professional },

  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: color.personal,
    borderWidth: hairline.borderWidth,
    borderColor: color.personal,
  },
  tagText: { ...type.label, color: color.textLight },
});
