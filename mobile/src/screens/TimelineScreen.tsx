import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, DayHeading, EmptyState, Rule } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { daysAgo } from '../lib/date';
import { groupByDay } from '../lib/group';
import { buildTimeline, TimelineEvent, TimelineKind, totalsOf } from '../lib/timeline';
import { useStore } from '../store';
import { color, hairline, radius, type } from '../theme';

type Range = 7 | 30 | 0;

const RANGES: { value: Range; label: string }[] = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 0, label: 'All' },
];

const KIND_ORDER: TimelineKind[] = ['Sleep', 'Emotion', 'Meal', 'Meeting', 'Task', 'Idea'];

/**
 * One chronology across both horizons.
 *
 * The domain split is preserved per event — sage node for personal, slate for
 * professional — so the separation the app is built on survives being read as
 * a single stream.
 */
export function TimelineScreen({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const [range, setRange] = React.useState<Range>(7);

  const events = React.useMemo(() => {
    const all = buildTimeline(state);
    if (range === 0) return all;
    const cutoff = daysAgo(range - 1);
    return all.filter((e) => e.date >= cutoff);
  }, [state, range]);

  const totals = React.useMemo(() => totalsOf(events, state), [events, state]);
  const days = React.useMemo(() => groupByDay(events, (e) => e.date), [events]);

  return (
    <View style={styles.root}>
      <ScreenHeader title="Timeline" onBack={onBack} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Range */}
        <View style={styles.segmented}>
          {RANGES.map((r) => {
            const on = r.value === range;
            return (
              <Pressable
                key={r.label}
                onPress={() => setRange(r.value)}
                style={[styles.segment, on && styles.segmentOn]}
              >
                <Text style={[styles.segmentText, on && styles.segmentTextOn]}>{r.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Totals */}
        <Card style={styles.totalsCard}>
          <View style={styles.totalsHead}>
            <View>
              <Text style={styles.totalsValue}>{totals.events}</Text>
              <Text style={styles.totalsCaption}>
                entries across {totals.days} {totals.days === 1 ? 'day' : 'days'}
              </Text>
            </View>
            {totals.sleepNights > 0 && (
              <View style={styles.alignEnd}>
                <Text style={styles.totalsSub}>
                  {(totals.sleepHours / totals.sleepNights).toFixed(1)}h
                </Text>
                <Text style={styles.totalsCaption}>mean sleep</Text>
              </View>
            )}
          </View>

          <Rule style={styles.totalsRule} />

          <View style={styles.breakdown}>
            {KIND_ORDER.map((kind) => (
              <View key={kind} style={styles.breakdownItem}>
                <View style={styles.breakdownHead}>
                  <View
                    style={[
                      styles.dot,
                      {
                        backgroundColor:
                          kind === 'Sleep' || kind === 'Emotion' || kind === 'Meal'
                            ? color.personal
                            : color.professional,
                      },
                    ]}
                  />
                  <Text style={styles.breakdownLabel}>{kind}</Text>
                </View>
                <Text style={styles.breakdownValue}>{totals.byKind[kind]}</Text>
              </View>
            ))}
          </View>
        </Card>

        {/* Feed */}
        {days.length === 0 ? (
          <Card style={styles.pad}>
            <EmptyState>Nothing recorded in this range.</EmptyState>
          </Card>
        ) : (
          days.map((day) => (
            <View key={day.key} style={styles.dayBlock}>
              <DayHeading label={day.label} count={day.items.length} />
              {day.items.map((event, i) => (
                <EventRow key={event.id} event={event} last={i === day.items.length - 1} />
              ))}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

function EventRow({ event, last }: { event: TimelineEvent; last: boolean }) {
  const accent = event.domain === 'personal' ? color.personal : color.professional;

  return (
    <View style={styles.event}>
      <Text style={styles.eventTime}>{event.time || '—'}</Text>

      {/* Spine: continuous 1px rule with a square node per event */}
      <View style={styles.spine}>
        <View style={[styles.spineLine, last && styles.spineLineLast]} />
        <View style={[styles.node, { borderColor: accent, backgroundColor: accent }]} />
      </View>

      <View style={styles.eventBody}>
        <Text style={styles.eventKind}>{event.kind}</Text>
        <Text style={[type.body, styles.eventTitle, event.closed && styles.closed]}>
          {event.title}
        </Text>
        {event.detail && <Text style={styles.eventDetail}>{event.detail}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 20 },
  pad: { padding: 16 },

  segmented: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  segment: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    borderRadius: radius.sm,
  },
  segmentOn: { backgroundColor: color.primary, borderColor: color.primary },
  segmentText: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.55)' },
  segmentTextOn: { color: color.textLight },

  totalsCard: { padding: 20, marginBottom: 32 },
  totalsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  alignEnd: { alignItems: 'flex-end' },
  totalsValue: { ...type.data, fontSize: 40, lineHeight: 44 },
  totalsSub: { ...type.data, fontSize: 20 },
  totalsCaption: { ...type.dataXs, color: 'rgba(26,29,32,0.45)', marginTop: 4 },
  totalsRule: { marginVertical: 18 },

  breakdown: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  breakdownItem: { width: '33.33%' },
  breakdownHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6 },
  breakdownLabel: { ...type.label, fontSize: 9, color: 'rgba(26,29,32,0.45)' },
  breakdownValue: { ...type.dataSm, marginTop: 4 },

  dayBlock: { marginBottom: 28 },
  event: { flexDirection: 'row' },
  eventTime: {
    ...type.dataXs,
    fontSize: 11,
    color: 'rgba(26,29,32,0.4)',
    width: 44,
    paddingTop: 12,
  },
  spine: { width: 18, alignItems: 'center' },
  spineLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: hairline.borderWidth,
    backgroundColor: color.muted,
  },
  // The rule stops at the final node so a day reads as closed.
  spineLineLast: { bottom: undefined, height: 18 },
  node: {
    width: 7,
    height: 7,
    marginTop: 14,
    borderWidth: 1,
  },
  eventBody: { flex: 1, paddingLeft: 12, paddingVertical: 10, paddingBottom: 14 },
  eventKind: { ...type.label, fontSize: 9, color: 'rgba(26,29,32,0.35)' },
  eventTitle: { marginTop: 3 },
  eventDetail: { ...type.dataXs, fontSize: 11, color: 'rgba(26,29,32,0.45)', marginTop: 4 },
  closed: { color: 'rgba(26,29,32,0.4)', textDecorationLine: 'line-through' },
});
