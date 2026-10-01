import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Polyline, Rect } from 'react-native-svg';
import { Card } from './primitives';
import { Blank, Pill, StatGrid, type Stat } from './ui';
import { toast } from './Toast';
import { dayKey, hoursLabel } from '../lib/date';
import { band, baselineOf, heartRateForDisplay, readiness } from '../lib/health';
import { rangeDays } from '../lib/range';
import { hydrationFor, metricsFor, nightFor, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import { GLASS_ML, type State } from '../types';
import { actions } from '../store';
import { syncSleep } from '../sleepSync';
import { ConnectHealth } from './ConnectHealth';

/**
 * What the watch measured, read against your own history.
 *
 * Nothing here is a population norm or a round number someone chose. The score
 * compares today with your last fortnight, the labels next to heart rate and
 * HRV say where today sits against your own baseline, and an unmeasured figure
 * is greyed rather than dressed up as a reading.
 *
 * A section rather than the screen it used to be. Health was a fourth tab, and
 * the split never held: the tab bar offered "Personal" and "Health" as two
 * different parts of a life, where in practice they are one day — the mood you
 * recorded and the pulse the watch recorded are the same Tuesday, and reading
 * one without the other meant crossing the app to compare them. Steps and
 * sleep were on both, drawn differently, which is the tell.
 *
 * So it draws itself into the caller's scroller rather than owning one, and
 * owns no page furniture: the heading and the day belong to the page it is a
 * part of. See `PersonalDashboard`, its only caller.
 */
export function HealthStatus({ onOpenAccount }: { onOpenAccount: () => void }) {
  const state = useStore();
  const today = dayKey();

  const body = metricsFor(state, today);
  const night = nightFor(state, today);
  const score = readiness(state, today);
  const water = hydrationFor(state, today);
  const sync = state.sleepSync;
  const [syncing, setSyncing] = React.useState(false);

  const refreshHealth = React.useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const count = await syncSleep();
      toast(count > 0 ? `Synced ${count} night${count > 1 ? 's' : ''} + metrics` : 'Health data refreshed');
    } catch {
      toast('Sync failed — check Health Connect permissions');
    } finally {
      setSyncing(false);
    }
  }, [syncing]);

  const week = React.useMemo(() => rangeDays('week'), []);
  const steps = week.map((date) => ({ date, value: metricsFor(state, date)?.steps ?? 0 }));
  const nights = week.map((date) => nightFor(state, date)?.total ?? 0);

  const hrBase = baselineOf(state, (m) => m.restingHr);
  const avgHrBase = baselineOf(state, (m) => m.avgHr);
  const hrvBase = baselineOf(state, (m) => m.hrv);
  const heartRate = heartRateForDisplay(body);
  const heartRateBase = heartRate.source === 'resting' ? hrBase : avgHrBase;

  const measured = !!body || !!night;

  // Quantities that can honestly be zero, and rates that cannot.
  const num = (v: number | undefined, digits = 0) => (v === undefined ? '0' : v.toFixed(digits));
  const rate = (v: number | undefined, digits = 0) => (v === undefined ? '—' : v.toFixed(digits));

  const detail: Stat[] = [
    { key: 'distance', label: 'Distance', value: num((body?.distance ?? 0) / 1000, 2), unit: 'km' },
    { key: 'floors', label: 'Floors', value: num(body?.floors) },
    { key: 'active', label: 'Active', value: num(body?.activeCalories), unit: 'kcal' },
    { key: 'burned', label: 'Burned', value: num(body?.totalCalories), unit: 'kcal' },
    { key: 'exercise', label: 'Exercise', value: num(body?.exerciseMinutes), unit: 'min' },
    { key: 'deep', label: 'Deep sleep', value: hoursLabel(night?.deep ?? 0), off: !night },
    {
      key: 'range',
      label: 'HR range',
      value:
        body?.minHr !== undefined && body?.maxHr !== undefined
          ? `${Math.round(body.minHr)}–${Math.round(body.maxHr)}`
          : '—',
      unit: 'bpm',
      off: body?.minHr === undefined,
    },
    { key: 'avg', label: 'Average HR', value: rate(body?.avgHr), unit: 'bpm', off: body?.avgHr === undefined },
    { key: 'spo2', label: 'SpO₂', value: rate(body?.spo2, 1), unit: '%', off: body?.spo2 === undefined },
    { key: 'still', label: 'Longest still', value: num(body?.longestStill), unit: 'min' },
    { key: 'bed', label: 'Asleep', value: night?.bed ?? '—', off: !night },
    { key: 'wake', label: 'Awake', value: night?.wake ?? '—', off: !night },
  ];

  return (
    <>
      {/* The section's own heading, and the one control that belongs to it.

          The refresh sits up here rather than on a card because it is about
          all of them at once — every figure below came from the same read, and
          a button on one card would claim only that card's number. */}
      <View style={styles.head}>
        <Text style={styles.sectionLabel}>Health</Text>
        <Pressable
          onPress={refreshHealth}
          disabled={syncing}
          style={({ pressed }) => [styles.refreshBtn, pressed && styles.pressed, syncing && styles.refreshBtnSyncing]}
          accessibilityRole="button"
          accessibilityLabel="Refresh health data from Samsung Health"
        >
          {syncing ? (
            <ActivityIndicator size="small" color={color.primary} />
          ) : (
            <Svg width={15} height={15} viewBox="0 0 24 24">
              <Path
                d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4"
                stroke={color.primary}
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </Svg>
          )}
          <Text style={[styles.refreshText, syncing && styles.refreshTextSyncing]}>
            {syncing ? 'Syncing…' : sync.lastAt ? `Synced ${relative(sync.lastAt)}` : 'Sync now'}
          </Text>
        </Pressable>
      </View>

      {/* The offer itself, where the empty charts are — rather than a notice
          pointing at a switch on another screen. It draws nothing once the
          watch is connected, refused, or already granted. */}
      {!measured && <ConnectHealth missing="Nothing measured yet." />}

      {/* Still the way through to the settings, for a connection that exists
          and is not working — which is the case the Account screen's grant
          list is actually for. Only once the offer above has stopped being
          the more useful of the two. */}
      {!measured && (sync.enabled || sync.declined || sync.off) && (
        <Pressable onPress={onOpenAccount} accessibilityRole="button">
          <Card style={styles.notice}>
            <Text style={type.small}>
              Nothing measured yet. Check what Health Connect is sharing in Account.
            </Text>
          </Card>
        </Pressable>
      )}

      {/* Always present, but it will not print a number without a baseline
          to compare against — see the dash below. */}
      <Card style={styles.panel}>
        <View style={styles.scoreHead}>
          <Text style={type.eyebrow}>Readiness</Text>
          {score && score.delta !== null && score.delta !== 0 && (
            <Pill
              label={`${score.delta > 0 ? '↑' : '↓'} ${score.delta > 0 ? '+' : ''}${score.delta}`}
              tone={score.delta > 0 ? 'good' : 'neutral'}
            />
          )}
        </View>
        <View style={styles.scoreRow}>
          {/* A dash, not a zero. Zero is a real and terrible score, so
              printing it for "no history yet" would be a false alarm. */}
          <Text style={[styles.scoreValue, !score && styles.off]}>
            {score ? score.score : '—'}
          </Text>
          <Text style={styles.scoreDenom}>/100</Text>
        </View>
        <Text style={score ? styles.scoreSummary : type.small}>
          {score
            ? score.summary
            : 'Needs a few days of sleep or heart data before it can compare today with your usual.'}
        </Text>
        {score && (
          <Text style={styles.scoreNote}>
            Measured against your own last two weeks.
          </Text>
        )}
      </Card>

      <Card style={styles.panel}>
        <View style={styles.panelHead}>
          <View style={styles.headLeft}>
            <WalkIcon />
            <Text style={type.eyebrow}>Steps</Text>
          </View>
          <Text style={type.small}>Goal {state.goals.steps.toLocaleString()}</Text>
        </View>
        <Text style={[type.metric, body?.steps === undefined && styles.off]}>
          {(body?.steps ?? 0).toLocaleString()}
        </Text>
        <StepBars data={steps} goal={state.goals.steps} />
      </Card>

      <Card style={styles.panel}>
        <View style={styles.panelHead}>
          <View style={styles.headLeft}>
            <MoonIcon />
            <Text style={type.eyebrow}>Sleep</Text>
          </View>
          {night && nights.filter(Boolean).length >= 3 && (
            <Text style={type.small}>{sleepBand(nights, night.total)}</Text>
          )}
        </View>
        <View style={styles.sleepRow}>
          <View>
            <Text style={[type.metric, !night && styles.off]}>
              {hoursLabel(night?.total ?? 0)}
            </Text>
            <Text style={type.small}>{hoursLabel(night?.deep ?? 0)} deep</Text>
          </View>
          {nights.filter(Boolean).length >= 2 && <Sparkline values={nights} />}
        </View>

        {/* When you went down and when you got up — the half of a night the
            measured card never carried.

            Personal drew its own sleep card for exactly these two clock times,
            beside this one's hours and trend. Two cards about one night, each
            with the half the other was missing. The hours are what a week is
            compared on and the clock times are what a single night is read by,
            so the card that owns sleep now prints both. */}
        {night && (
          <View style={styles.sleepClock}>
            <SleepStat label="Bed" value={night.bed} />
            <View style={styles.sleepDivider} />
            <SleepStat label="Woke" value={night.wake} />
          </View>
        )}
      </Card>

      {/* Samsung Health can write a normal pulse without also writing a resting
          pulse. The card prefers resting heart rate but uses that real average
          rather than calling a connected watch empty. */}
      <View style={styles.pair}>
        <Card style={[styles.panel, styles.half]}>
          <View style={styles.headLeft}>
            <HeartIcon />
            <Text style={type.eyebrow}>Heart rate</Text>
          </View>
          <View style={styles.unitRow}>
            <Text style={[type.metricSm, heartRate.value === undefined && styles.off]}>
              {heartRate.value ?? '—'}
            </Text>
            <Text style={type.unit}>bpm</Text>
          </View>
          <Text style={type.small}>
            {heartRate.source === null
              ? 'Heart rate'
              : heartRateBase === null
                ? heartRate.source === 'resting' ? 'Resting' : 'Average'
                : `${heartRate.source === 'resting' ? 'Resting' : 'Average'} · usually ${Math.round(heartRateBase)}`}
          </Text>
        </Card>

        <Card style={[styles.panel, styles.half]}>
          <View style={styles.headLeft}>
            <PulseIcon />
            <Text style={type.eyebrow}>HRV</Text>
          </View>
          <View style={styles.unitRow}>
            <Text style={[type.metricSm, body?.hrv === undefined && styles.off]}>
              {body?.hrv ?? '—'}
            </Text>
            <Text style={type.unit}>ms</Text>
          </View>
          <Text style={type.small}>
            {body?.hrv === undefined || hrvBase === null
              ? 'Variability'
              : band(Math.max(0, Math.min(1, 0.5 + ((body.hrv - hrvBase) / hrvBase) * 2)))}
          </Text>
        </Card>
      </View>

      {/* Everything else the watch handed over. One card rather than nine,
          because these are read together or not at all. */}
      <Card style={styles.panel}>
        <View style={styles.headLeft}>
          <PulseIcon />
          <Text style={type.eyebrow}>Everything else today</Text>
        </View>
        <StatGrid stats={detail} />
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

      {/* The one card that is an input as well as a reading. */}
      <Card style={styles.panel}>
        <View style={styles.panelHead}>
          <View style={styles.headLeft}>
            <DropIcon />
            <Text style={type.eyebrow}>Hydration</Text>
          </View>
          <Pressable
            onPress={() => actions.addWater()}
            accessibilityRole="button"
            accessibilityLabel={`Add ${GLASS_ML} millilitres of water`}
            style={({ pressed }) => [styles.add, pressed && styles.pressed]}
          >
            <Svg width={18} height={18} viewBox="0 0 24 24">
              <Path
                d="M12 5v14M5 12h14"
                stroke={color.primaryInk}
                strokeWidth={2.2}
                strokeLinecap="round"
                fill="none"
              />
            </Svg>
          </Pressable>
        </View>

        <View style={styles.unitRow}>
          <Text style={type.metric}>{(water / 1000).toFixed(1)}</Text>
          <Text style={type.unit}>/ {(state.goals.hydrationMl / 1000).toFixed(1)} L</Text>
        </View>
        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              {
                width: `${Math.min(100, (water / state.goals.hydrationMl) * 100)}%`,
                backgroundColor: color.water,
              },
            ]}
          />
        </View>
        {water === 0 && <Blank>Tap + to log a {GLASS_ML}ml glass.</Blank>}
      </Card>
    </>
  );
}

/** One clock time off a night, under the hours it bounds. */
function SleepStat({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Text style={styles.sleepStatLabel}>{label}</Text>
      <Text style={styles.sleepStatValue}>{value}</Text>
    </View>
  );
}

/** Seven columns, one per day, with today marked. Bars are real or absent. */
function StepBars({ data, goal }: { data: { date: string; value: number }[]; goal: number }) {
  const today = dayKey();
  const peak = Math.max(goal, ...data.map((d) => d.value));
  const labels = data.map((d) => new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' }));

  return (
    <View style={styles.bars}>
      {data.map((d, i) => {
        const on = d.date === today;
        return (
          <View key={d.date} style={styles.barCol}>
            <View style={styles.barTrack}>
              {d.value > 0 && (
                <View
                  style={[
                    styles.bar,
                    {
                      height: `${Math.max(4, (d.value / peak) * 100)}%`,
                      backgroundColor: on ? color.primary : color.primaryFixed,
                    },
                  ]}
                />
              )}
            </View>
            <Text style={[styles.barLabel, on && styles.barLabelOn]}>{labels[i]}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** A week of nights as a line. Zero-nights break it rather than reading as 0h. */
function Sparkline({ values }: { values: number[] }) {
  const width = 90;
  const height = 34;
  const max = Math.max(...values, 1);
  const points = values
    .map((v, i) => (v > 0 ? `${(i / (values.length - 1)) * width},${height - (v / max) * height}` : null))
    .filter(Boolean)
    .join(' ');

  return (
    <Svg width={width} height={height}>
      <Polyline
        points={points}
        fill="none"
        stroke={color.sleep}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function sleepBand(week: number[], todayTotal: number): string {
  const logged = week.filter((v) => v > 0);
  const mean = logged.reduce((a, b) => a + b, 0) / logged.length;
  if (todayTotal >= mean * 1.08) return 'Above usual';
  if (todayTotal <= mean * 0.92) return 'Below usual';
  return 'Usual';
}

function relative(at: number): string {
  const mins = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

const stroke = { strokeWidth: 1.8, fill: 'none' } as const;

const WalkIcon = () => (
  <Svg width={15} height={15} viewBox="0 0 24 24">
    <Circle cx={13} cy={4.4} r={1.9} fill={color.primary} />
    <Path d="M9 21l2.4-5.6 1-4.4 3.6 2 1.6 3.4M9.4 11.2l3-2.4 2.6 1 2.4 1.4" stroke={color.primary} {...stroke} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const MoonIcon = () => (
  <Svg width={15} height={15} viewBox="0 0 24 24">
    <Path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.4 8.4 0 1 0 20 14.2z" stroke={color.sleep} {...stroke} strokeLinejoin="round" />
  </Svg>
);

const HeartIcon = () => (
  <Svg width={15} height={15} viewBox="0 0 24 24">
    <Path d="M12 20s-7-4.4-7-9.2A4 4 0 0 1 12 8a4 4 0 0 1 7-1.2c0 4.8-7 13.2-7 13.2z" fill={color.heart} />
  </Svg>
);

const PulseIcon = () => (
  <Svg width={15} height={15} viewBox="0 0 24 24">
    <Path d="M3 12h4l2.5-6 4 12 2.5-6H21" stroke={color.secondary} {...stroke} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const DropIcon = () => (
  <Svg width={15} height={15} viewBox="0 0 24 24">
    <Path d="M12 3.5s6 6.6 6 10.4A6 6 0 0 1 6 13.9C6 10.1 12 3.5 12 3.5z" fill={color.water} />
  </Svg>
);

const styles = StyleSheet.create({
  /** A section heading and its control on one line, not a page header. */
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  sectionLabel: { ...type.eyebrow },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.primaryFixed,
    backgroundColor: color.primaryFixed + '25',
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  refreshBtnSyncing: {
    opacity: 0.8,
  },
  refreshText: {
    ...type.small,
    fontSize: 12,
    fontFamily: font.semibold,
    color: color.primary,
  },
  refreshTextSyncing: {
    color: color.inkSoft,
  },

  panel: { padding: 16, gap: 10 },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headLeft: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  notice: { padding: 14 },
  divider: { height: hairline.borderWidth, backgroundColor: color.line, marginVertical: 4 },
  groupLabel: { ...type.eyebrow, fontSize: 10.5, color: color.inkFaint },
  breakRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  breakWhen: { ...type.body, fontSize: 14, fontFamily: font.semibold },
  // An unmeasured figure: present so the card keeps its shape, quiet
  // enough that it cannot be mistaken for a reading.
  off: { color: color.inkFaint },

  scoreHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  scoreValue: { fontFamily: font.bold, fontSize: 40, lineHeight: 46, color: color.primary },
  scoreDenom: { ...type.unit, fontSize: 15 },
  scoreSummary: { ...type.body, color: color.primaryInk },
  scoreNote: { ...type.small, fontSize: 12, color: color.inkFaint },

  bars: { flexDirection: 'row', gap: 6, marginTop: 4 },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  barTrack: { height: 62, width: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: radius.sm, minHeight: 3 },
  barLabel: { ...type.small, fontSize: 11, color: color.inkFaint },
  barLabelOn: { color: color.primary, fontFamily: font.semibold },

  sleepRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  sleepClock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingTop: 10,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  sleepDivider: { width: hairline.borderWidth, height: 22, backgroundColor: color.line },
  sleepStatLabel: { ...type.eyebrow, fontSize: 10, color: color.inkFaint },
  sleepStatValue: { ...type.body, fontFamily: font.semibold },

  pair: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
  unitRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },

  add: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: color.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  track: { height: 6, borderRadius: radius.full, backgroundColor: color.sunken, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full },
});
