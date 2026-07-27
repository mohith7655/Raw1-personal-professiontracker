import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sleepInsight } from '../ai';
import { Chronogram } from '../components/Chronogram';
import { Card, EmptyState, Rule, SectionLabel } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { SleepBars } from '../components/SleepBars';
import { hoursLabel, shortDate } from '../lib/date';
import { average, DEEP, deepRatio, stageSeries } from '../lib/sleep';
import { useStore } from '../store';
import { color, hairline, type } from '../theme';
import type { Night } from '../types';

/** Sleep Insights — the chronogram screen behind the Personal sleep card. */
export function SleepInsights({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const nights = state.nights.slice(-14);
  const [selectedDate, setSelectedDate] = React.useState<string | null>(null);

  const night: Night | undefined =
    nights.find((n) => n.date === selectedDate) ?? nights[nights.length - 1];

  if (!night) {
    return (
      <View style={styles.root}>
        <ScreenHeader title="Sleep Insights" onBack={onBack} compact />
        <View style={styles.emptyScreen}>
          <EmptyState>No sleep logged yet.</EmptyState>
        </View>
      </View>
    );
  }

  const cycles = stageSeries(night).filter((s) => s.level === DEEP).length;
  const avgTotal = average(nights, (n) => n.total);
  const avgDeep = average(nights, (n) => n.deep);
  const delta = night.total - avgTotal;

  return (
    <View style={styles.root}>
      <ScreenHeader title="Sleep Insights" onBack={onBack} compact />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Night picker */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.picker}
        >
          {nights
            .slice()
            .reverse()
            .map((n) => {
              const on = n.date === night.date;
              return (
                <Pressable
                  key={n.date}
                  onPress={() => setSelectedDate(n.date)}
                  style={[styles.pickerItem, on && styles.pickerItemOn]}
                >
                  <Text style={[styles.pickerText, on && styles.pickerTextOn]}>
                    {shortDate(n.date)}
                  </Text>
                </Pressable>
              );
            })}
        </ScrollView>

        {/* Chronogram */}
        <SectionLabel style={styles.sectionGap}>Chronogram</SectionLabel>
        <Card style={styles.card}>
          <View style={styles.headRow}>
            <View>
              <Text style={type.data}>{night.total.toFixed(1)}h</Text>
              <Text style={styles.caption}>
                {night.bed} → {night.wake}
              </Text>
            </View>
            <Text style={styles.caption}>
              {delta >= 0 ? '+' : '−'}
              {Math.abs(delta).toFixed(1)}h vs. 14-night mean
            </Text>
          </View>

          <View style={styles.chartWrap}>
            <Chronogram night={night} height={220} />
          </View>

          <Rule />
          <View style={styles.statRow}>
            <Stat label="Deep" value={hoursLabel(night.deep)} />
            <Stat label="Share" value={`${Math.round(deepRatio(night) * 100)}%`} />
            <Stat label="Deep runs" value={String(cycles)} />
          </View>
        </Card>

        {/* AI note — rendered only when the model finds a real pattern */}
        <PatternNote nights={nights} />

        {/* 14-night comparison */}
        <SectionLabel style={styles.sectionGap}>Deep vs. total</SectionLabel>
        <Card style={styles.card}>
          <SleepBars nights={nights} height={180} />
          <Rule />
          <View style={styles.statRow}>
            <Stat label="Mean total" value={`${avgTotal.toFixed(1)}h`} />
            <Stat label="Mean deep" value={`${avgDeep.toFixed(1)}h`} />
            <Stat
              label="Mean share"
              value={`${avgTotal ? Math.round((avgDeep / avgTotal) * 100) : 0}%`}
            />
          </View>
        </Card>
      </ScrollView>
    </View>
  );
}

/**
 * Conditional AI observation.
 *
 * The endpoint is allowed to answer "nothing worth saying", and most nights it
 * does. Nothing renders here unless the sleep log actually contains a pattern
 * — no placeholder, no "analysing…", no empty card.
 */
function PatternNote({ nights }: { nights: Night[] }) {
  const [note, setNote] = React.useState<string | null>(null);

  const signature = nights.map((n) => `${n.date}:${n.total}:${n.deep}`).join('|');

  React.useEffect(() => {
    let cancelled = false;
    setNote(null);
    sleepInsight(nights).then((text) => {
      if (!cancelled) setNote(text);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  if (!note) return null;

  return (
    <Card style={styles.noteCard}>
      <Text style={styles.noteLabel}>Pattern</Text>
      <Text style={styles.noteText}>{note}</Text>
    </Card>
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
  content: { paddingTop: 24 },
  emptyScreen: { padding: 16, paddingTop: 32 },
  sectionGap: { marginTop: 32, paddingHorizontal: 16 },

  picker: { paddingHorizontal: 16, gap: 8 },
  pickerItem: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
  },
  pickerItemOn: { backgroundColor: color.primary, borderColor: color.primary },
  pickerText: { ...type.dataXs, color: 'rgba(26,29,32,0.55)' },
  pickerTextOn: { color: color.textLight },

  card: { padding: 16, marginHorizontal: 16 },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  chartWrap: { marginTop: 20, marginBottom: 12 },
  caption: { ...type.dataXs, color: 'rgba(26,29,32,0.45)', marginTop: 4, maxWidth: 150, textAlign: 'right' },

  statRow: { flexDirection: 'row', paddingTop: 16, gap: 32 },
  stat: {},
  statLabel: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.4)' },
  statValue: { ...type.dataSm, marginTop: 4 },

  noteCard: {
    marginTop: 16,
    marginHorizontal: 16,
    padding: 16,
    borderLeftWidth: 2,
    borderLeftColor: color.personal,
  },
  noteLabel: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.4)' },
  noteText: { ...type.body, marginTop: 8 },
});
