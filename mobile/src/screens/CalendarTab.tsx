import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Card, StatGrid, type Stat } from '../components/ui';
import { clockNow, dayKey, hoursLabel, shortDate } from '../lib/date';
import { emotionLabel } from '../lib/emotion';
import { addMonths, isFutureMonth, monthDays, monthGrid, monthLabel, WEEKDAYS } from '../lib/month';
import {
  emotionsFor,
  hydrationFor,
  ideasFor,
  mealsFor,
  meetingsFor,
  metricsFor,
  nightFor,
  peopleFor,
  tasksFor,
  useStore,
} from '../store';
import { color, hairline, radius, type } from '../theme';
import type { State } from '../types';

/**
 * The month, and one day of it in full.
 *
 * The grid's job is to show where the record is thick and where it is thin, so
 * a day carries a dot per horizon that has something in it — blue for the
 * personal side, emerald for the professional. Two dots means both. No dot
 * means nothing was written, which is a fact worth being able to see from a
 * month away.
 *
 * Everything below the grid describes the selected day only, and only the parts
 * of it that exist.
 */
export function CalendarTab({ onOpenDay }: { onOpenDay?: (date: string) => void }) {
  const state = useStore();
  const today = dayKey();

  const [cursor, setCursor] = React.useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selected, setSelected] = React.useState<string>(today);

  const weeks = React.useMemo(() => monthGrid(cursor.year, cursor.month), [cursor]);
  const next = addMonths(cursor.year, cursor.month, 1);
  const canGoForward = !isFutureMonth(next.year, next.month);

  // Bars are scaled against the best day of the visible month rather than a
  // goal, because the app has never been told what a good day is. A number
  // measured against your own month is true; one measured against an invented
  // target is a claim nobody made.
  const peaks = React.useMemo(() => {
    const days = monthDays(cursor.year, cursor.month);
    let steps = 0;
    let sleep = 0;
    for (const date of days) {
      steps = Math.max(steps, metricsFor(state, date)?.steps ?? 0);
      sleep = Math.max(sleep, nightFor(state, date)?.total ?? 0);
    }
    return { steps, sleep };
  }, [state, cursor]);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.head}>
        <Text style={type.h1}>{monthLabel(cursor.year, cursor.month)}</Text>
        <View style={styles.nav}>
          <Arrow
            direction="left"
            onPress={() => setCursor(addMonths(cursor.year, cursor.month, -1))}
          />
          <Arrow
            direction="right"
            disabled={!canGoForward}
            onPress={() => canGoForward && setCursor(next)}
          />
        </View>
      </View>

      <Card style={styles.grid}>
        <View style={styles.week}>
          {WEEKDAYS.map((d, i) => (
            <View key={i} style={styles.cell}>
              <Text style={styles.weekday}>{d}</Text>
            </View>
          ))}
        </View>

        {weeks.map((week, wi) => (
          <View key={wi} style={styles.week}>
            {week.map((cell, ci) => {
              if (!cell) return <View key={ci} style={styles.cell} />;

              const marks = marksFor(state, cell.key);
              const on = cell.key === selected;
              const future = cell.key > today;

              return (
                <View key={ci} style={styles.cell}>
                  <Pressable
                    onPress={() => {
                      setSelected(cell.key);
                      onOpenDay?.(cell.key);
                    }}
                    disabled={future}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${cell.day}${marks.length ? ', has entries' : ''}`}
                    style={[styles.day, on && styles.daySelected, future && styles.dayFuture]}
                  >
                    <Text
                      style={[
                        styles.dayNum,
                        cell.key === today && !on && styles.dayToday,
                        on && styles.dayNumSelected,
                      ]}
                    >
                      {cell.day}
                    </Text>
                  </Pressable>

                  {/* Under the cell, so the selected fill never covers them. */}
                  <View style={styles.dots}>
                    {marks.map((tint) => (
                      <View key={tint} style={[styles.dot, { backgroundColor: tint }]} />
                    ))}
                  </View>
                </View>
              );
            })}
          </View>
        ))}
      </Card>

      <Text style={[type.h2, styles.summaryTitle]}>Summary: {shortDate(selected)}</Text>

      <DaySummary state={state} date={selected} peaks={peaks} />
    </ScrollView>
  );
}

/** Which horizons wrote anything on a day. Order fixed so dots never swap. */
function marksFor(state: State, date: string): string[] {
  const personal =
    !!nightFor(state, date) ||
    emotionsFor(state, date).length > 0 ||
    mealsFor(state, date).length > 0 ||
    peopleFor(state, date).length > 0 ||
    !!metricsFor(state, date);

  const professional =
    tasksFor(state, date).length > 0 ||
    ideasFor(state, date).length > 0 ||
    meetingsFor(state, date).length > 0;

  const marks: string[] = [];
  if (personal) marks.push(color.primary);
  if (professional) marks.push(color.secondary);
  return marks;
}

function DaySummary({
  state,
  date,
  peaks,
}: {
  state: State;
  date: string;
  peaks: { steps: number; sleep: number };
}) {
  const night = nightFor(state, date);
  const body = metricsFor(state, date);
  const moods = emotionsFor(state, date);
  const meals = mealsFor(state, date);
  const people = peopleFor(state, date);
  const meetings = meetingsFor(state, date);
  const tasks = tasksFor(state, date);
  const ideas = ideasFor(state, date);

  const entries = [
    ...meals.map((m) => ({ id: m.id, at: m.time, kind: 'Meal', text: m.text })),
    ...people.map((p) => ({ id: p.id, at: p.time, kind: 'Person', text: p.name })),
    ...meetings.map((m) => ({ id: m.id, at: m.time, kind: 'Meeting', text: m.title })),
    ...tasks.map((t) => ({ id: t.id, at: clockNow(new Date(t.ts)), kind: 'Task', text: t.text })),
    ...ideas.map((i) => ({ id: i.id, at: clockNow(new Date(i.ts)), kind: 'Idea', text: i.text })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const water = hydrationFor(state, date);

  // Quantities that can honestly be zero, and rates that cannot. A resting
  // pulse of 0 is not a low reading, so those hold a dash instead.
  const num = (v: number | undefined, digits = 0) =>
    v === undefined ? '0' : v.toFixed(digits);
  const rate = (v: number | undefined, digits = 0) =>
    v === undefined ? '—' : v.toFixed(digits);

  const activity: Stat[] = [
    { key: 'distance', label: 'Distance', value: num((body?.distance ?? 0) / 1000, 2), unit: 'km' },
    { key: 'floors', label: 'Floors', value: num(body?.floors) },
    { key: 'active', label: 'Active', value: num(body?.activeCalories), unit: 'kcal' },
    { key: 'total', label: 'Burned', value: num(body?.totalCalories), unit: 'kcal' },
    { key: 'exercise', label: 'Exercise', value: num(body?.exerciseMinutes), unit: 'min' },
    { key: 'water', label: 'Water', value: (water / 1000).toFixed(1), unit: 'L' },
  ];

  const vitals: Stat[] = [
    { key: 'resting', label: 'Resting HR', value: rate(body?.restingHr), unit: 'bpm', off: body?.restingHr === undefined },
    { key: 'avg', label: 'Average HR', value: rate(body?.avgHr), unit: 'bpm', off: body?.avgHr === undefined },
    { key: 'range', label: 'HR range', value: body?.minHr !== undefined && body?.maxHr !== undefined ? `${Math.round(body.minHr)}–${Math.round(body.maxHr)}` : '—', unit: 'bpm', off: body?.minHr === undefined },
    { key: 'hrv', label: 'HRV', value: rate(body?.hrv, 1), unit: 'ms', off: body?.hrv === undefined },
    { key: 'spo2', label: 'SpO₂', value: rate(body?.spo2, 1), unit: '%', off: body?.spo2 === undefined },
    { key: 'still', label: 'Longest still', value: num(body?.longestStill), unit: 'min' },
  ];

  if (!night && !body && moods.length === 0 && entries.length === 0 && water === 0) {
    return (
      <Card style={styles.emptyCard}>
        <Text style={type.bodyMuted}>Nothing recorded on this day.</Text>
      </Card>
    );
  }

  return (
    <View style={styles.summary}>
      <Card style={styles.panel}>
        <View style={styles.panelHead}>
          <PulseIcon />
          <Text style={type.eyebrow}>Health</Text>
        </View>

        <Meter
          label="Steps"
          value={(body?.steps ?? 0).toLocaleString()}
          fill={peaks.steps > 0 ? (body?.steps ?? 0) / peaks.steps : 0}
          tint={color.primary}
          off={body?.steps === undefined}
        />
        <Meter
          label="Sleep"
          value={hoursLabel(night?.total ?? 0)}
          fill={peaks.sleep > 0 ? (night?.total ?? 0) / peaks.sleep : 0}
          tint={color.secondary}
          off={!night}
        />
        <Text style={styles.scaleNote}>Bars show the share of your best day this month.</Text>

        {/* The night in full, which the bar alone cannot carry. */}
        {night && (
          <View style={styles.sleepDetail}>
            <Text style={type.small}>
              {hoursLabel(night.deep)} deep · asleep {night.bed}, up {night.wake}
              {night.source === 'health' ? ' · from the watch' : ''}
            </Text>
          </View>
        )}

        <View style={styles.divider} />
        <Text style={styles.groupLabel}>Movement</Text>
        <StatGrid stats={activity} />

        <View style={styles.divider} />
        <Text style={styles.groupLabel}>Heart and breathing</Text>
        <StatGrid stats={vitals} />

        {body?.breaks && body.breaks.length > 0 && (
          <>
            <View style={styles.divider} />
            <Text style={styles.groupLabel}>
              Breaks · {body.breaks.length} away from the desk
            </Text>
            {body.breaks.map((b) => (
              <View key={`${b.start}-${b.end}`} style={styles.breakRow}>
                <Text style={styles.breakWhen}>
                  {b.start}–{b.end}
                </Text>
                <Text style={type.small}>{b.minutes} min</Text>
              </View>
            ))}
          </>
        )}
      </Card>

      {moods.length > 0 && (
        <Card style={styles.panel}>
          <View style={styles.panelHead}>
            <FaceIcon tone={moodTone(moods)} size={16} />
            <Text style={type.eyebrow}>Mood</Text>
          </View>
          <View style={styles.moodBody}>
            <FaceIcon tone={moodTone(moods)} size={54} />
            <Text style={styles.moodText}>{moods.map(emotionLabel).join(' & ')}</Text>
          </View>
        </Card>
      )}

      {entries.length > 0 && (
        <Card style={styles.panel}>
          <View style={styles.panelHead}>
            <Svg width={16} height={16} viewBox="0 0 24 24">
              <Path
                d="M4 7h16M4 12h16M4 17h10"
                stroke={color.inkSoft}
                strokeWidth={1.8}
                strokeLinecap="round"
                fill="none"
              />
            </Svg>
            <Text style={type.eyebrow}>Entries</Text>
          </View>

          {entries.map((entry, i) => (
            <View key={entry.id} style={[styles.entry, i > 0 && styles.divided]}>
              <Text style={styles.entryTime}>{entry.at}</Text>
              <View style={styles.entryBody}>
                <Text style={type.body} numberOfLines={2}>
                  {entry.text}
                </Text>
                <Text style={styles.entryKind}>{entry.kind}</Text>
              </View>
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}

/** Label, value, and a bar underneath — the row from the summary card. */
function Meter({
  label,
  value,
  fill,
  tint,
  off,
}: {
  label: string;
  value: string;
  fill: number;
  tint: string;
  /** Nothing was measured: the figure holds the row's shape, quietly. */
  off?: boolean;
}) {
  const pct = Math.max(0.04, Math.min(1, fill));
  return (
    <View style={styles.meter}>
      <View style={styles.meterHead}>
        <Text style={type.body}>{label}</Text>
        <Text style={[styles.meterValue, off && styles.dim]}>{value}</Text>
      </View>
      <View style={styles.track}>
        {!off && <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: tint }]} />}
      </View>
    </View>
  );
}

/**
 * Which face the day's tags add up to.
 *
 * The eight canonical tags split four and four. A day carrying both gets the
 * flat face rather than being rounded to whichever came first — "tired but
 * happy" is a real shape of day and should not be filed as either one.
 */
const HEAVY = new Set(['ANXIETY', 'TIRED', 'RESTLESS', 'LOW']);

function moodTone(tags: string[]): 'good' | 'mixed' | 'low' {
  const heavy = tags.filter((t) => HEAVY.has(t)).length;
  if (heavy === 0) return 'good';
  if (heavy === tags.length) return 'low';
  return 'mixed';
}

function FaceIcon({ tone, size }: { tone: 'good' | 'mixed' | 'low'; size: number }) {
  const tint = tone === 'good' ? color.secondary : tone === 'low' ? color.warn : color.inkSoft;
  const mouth =
    tone === 'good'
      ? 'M8.5 14.5a4.5 4.5 0 0 0 7 0'
      : tone === 'low'
        ? 'M8.5 16a4.5 4.5 0 0 1 7 0'
        : 'M8.5 15h7';

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={9.2} stroke={tint} strokeWidth={1.7} fill="none" />
      <Circle cx={9} cy={10} r={1.05} fill={tint} />
      <Circle cx={15} cy={10} r={1.05} fill={tint} />
      <Path d={mouth} stroke={tint} strokeWidth={1.7} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

function PulseIcon() {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24">
      <Path
        d="M3 12h4l2.5-6 4 12 2.5-6H21"
        stroke={color.inkSoft}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

function Arrow({
  direction,
  onPress,
  disabled,
}: {
  direction: 'left' | 'right';
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={direction === 'left' ? 'Previous month' : 'Next month'}
      style={({ pressed }) => [styles.arrow, disabled && styles.arrowOff, pressed && styles.pressed]}
    >
      <Svg width={18} height={18} viewBox="0 0 24 24">
        <Path
          d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}
          stroke={color.ink}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: color.surface },
  content: { padding: 16, gap: 16, paddingBottom: 120 },

  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  nav: { flexDirection: 'row', gap: 8 },
  arrow: {
    width: 40,
    height: 36,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowOff: { opacity: 0.35 },
  pressed: { opacity: 0.7 },

  grid: { padding: 12, gap: 2 },
  week: { flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center' },
  weekday: { ...type.small, fontFamily: 'InterSemiBold', fontSize: 11, color: color.inkFaint },

  day: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  daySelected: { backgroundColor: color.primary },
  dayFuture: { opacity: 0.3 },
  dayNum: { ...type.body, fontSize: 14, color: color.ink },
  dayToday: { color: color.primary, fontFamily: 'InterBold' },
  dayNumSelected: { color: color.onAccent, fontFamily: 'InterSemiBold' },

  // Fixed height so rows stay aligned whether or not a day carries dots.
  dots: { flexDirection: 'row', gap: 3, height: 8, alignItems: 'center' },
  dot: { width: 5, height: 5, borderRadius: radius.full },

  summaryTitle: { marginTop: 8 },
  summary: { gap: 12 },
  panel: { padding: 16, gap: 14 },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },

  emptyCard: { padding: 20 },

  meter: { gap: 8 },
  meterHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  meterValue: { ...type.body, fontFamily: 'InterBold', color: color.ink },
  track: { height: 6, borderRadius: radius.full, backgroundColor: '#eef0f2', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full },
  scaleNote: { ...type.small, fontSize: 12, color: color.inkFaint },
  dim: { color: color.inkFaint },

  sleepDetail: { marginTop: 2 },
  divider: { height: hairline.borderWidth, backgroundColor: color.line, marginVertical: 4 },
  groupLabel: { ...type.eyebrow, fontSize: 10.5, color: color.inkFaint },


  breakRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  breakWhen: { ...type.body, fontSize: 14, fontFamily: 'InterSemiBold' },

  moodBody: { alignItems: 'center', gap: 10, paddingVertical: 6 },
  moodText: { ...type.body, fontFamily: 'InterSemiBold' },

  entry: { flexDirection: 'row', gap: 12, paddingVertical: 10 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  entryTime: { ...type.small, width: 46, paddingTop: 2 },
  entryBody: { flex: 1 },
  entryKind: { ...type.small, fontSize: 12, color: color.inkFaint, marginTop: 1 },
});
