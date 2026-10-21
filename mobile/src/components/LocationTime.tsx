import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { locationGoalProgress, locationTargetLabel, locationTime } from '../lib/locationTime';
import { saidMinutes } from '../lib/visits';
import { color, font, hairline, layout, radius, space, type } from '../theme';
import { PLACE_LABEL, type LocationGoal, type State } from '../types';
import { LocationGoalSheet } from './LocationGoalSheet';
import { LocationRecording } from './LocationRecording';
import { StaticMap } from './StaticMap';

export function LocationTime({ state, date, onManagePlaces }: { state: State; date: string; onManagePlaces?: () => void }) {
  const [period, setPeriod] = React.useState<'day' | 'week'>('day');
  const [editing, setEditing] = React.useState<LocationGoal | 'new' | null>(null);
  const [route, setRoute] = React.useState(false);
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => { const id = setInterval(tick, 60_000); return () => clearInterval(id); }, []);
  const time = locationTime(state.locationHistory ?? [], state.places, date, period);
  const home = time.trackedMinutes ? time.kinds.home / time.trackedMinutes * 100 : 0;
  const minutes = (value: number) => saidMinutes(Math.round(value));
  // Static-map URLs stay bounded; the complete timestamped trail remains stored.
  const stride = Math.max(1, Math.ceil(time.points.length / 40));
  const routePoints = time.points.filter((_, index) => index % stride === 0 || index === time.points.length - 1);
  return <View style={styles.root}>
    <View style={styles.heading}>
      <Text style={[type.eyebrow, styles.grow]}>Time by place</Text>
      {(['day', 'week'] as const).map((value) => <Pressable key={value} accessibilityRole="radio"
        accessibilityLabel={`Location time ${value}`} accessibilityState={{ selected: period === value }}
        onPress={() => setPeriod(value)} style={[styles.chip, period === value && styles.chosen]}>
        <Text style={type.small}>{value === 'day' ? 'Day' : 'Week'}</Text>
      </Pressable>)}
    </View>
    <LocationRecording />
    <Text style={styles.meta}>{minutes(time.trackedMinutes)} recorded · {minutes(time.unrecordedMinutes)} unrecorded</Text>
    {time.trackedMinutes > 0 ? <>
      {time.homeKnown ? <View style={styles.heading}>
        <Text style={[type.body, styles.grow]}>Home {Math.round(home)}%</Text>
        <Text style={type.body}>Away {100 - Math.round(home)}%</Text>
      </View> : <Text style={styles.meta}>Mark your home in Places to compare home and away.</Text>}
      <Text style={styles.meta}>% of recorded time</Text>
      {time.rows.map((row) => <View key={row.kind} style={styles.stat}>
        <View style={styles.heading}>
          <Text style={[type.body, styles.grow]}>{PLACE_LABEL[row.kind]}</Text>
          <Text style={type.small}>{minutes(row.minutes)} · {row.percentage.toFixed(1)}%</Text>
        </View>
        <View style={styles.bar}><View style={[styles.fill, { width: `${row.percentage}%` }]} /></View>
      </View>)}
      <Pressable accessibilityRole="button" accessibilityLabel="Show recorded location route" onPress={() => setRoute(!route)}>
        <Text style={styles.link}>{route ? 'Hide route' : 'Recorded route'} · {time.points.length} fixes</Text>
      </Pressable>
      {route && <StaticMap points={routePoints} label="Recorded location route" style={styles.map} />}
    </> : <Text style={styles.meta}>No recorded time yet. Percentages appear after consecutive location fixes.</Text>}
    <View style={styles.heading}>
      <Text style={[type.eyebrow, styles.grow]}>Location goals</Text>
      {onManagePlaces && <Pressable accessibilityRole="button" accessibilityLabel="Manage home gym and other places" onPress={onManagePlaces}>
        <Text style={styles.link}>Places</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel="Add location time goal" onPress={() => setEditing('new')} style={styles.chip}>
        <Text style={styles.link}>＋</Text>
      </Pressable>
    </View>
    {(state.locationGoals ?? []).map((goal) => {
      const progress = locationGoalProgress(goal, time);
      const label = locationTargetLabel(goal.target, state.places);
      return <Pressable key={goal.id} accessibilityRole="button" accessibilityLabel={`Edit ${label} location time goal`}
        onPress={() => setEditing(goal)} style={styles.stat}>
        <View style={styles.heading}>
          <Text style={[type.body, styles.grow]}>{label}</Text>
          <Text style={styles.meta}>{goal.direction === 'at-least' ? 'At least' : 'At most'} {minutes(goal.minutes)} / day</Text>
        </View>
        <Text style={styles.meta}>{!progress.known ? 'Waiting for recorded location and place setup'
          : `${minutes(progress.actual)} of ${minutes(progress.target)}${period === 'week' ? ` · ${time.days} days` : ''} · ${progress.met ? goal.direction === 'at-least' ? 'Met' : 'Within limit' : goal.direction === 'at-least' ? 'In progress' : 'Over limit'}`}</Text>
        <View style={styles.bar}><View style={[styles.fill, {
          width: `${progress.known && progress.target ? Math.min(100, progress.actual / progress.target * 100) : 0}%`,
          backgroundColor: goal.direction === 'at-most' && progress.known && !progress.met ? color.danger : color.good,
        }]} /></View>
      </Pressable>;
    })}
    {!state.locationGoals?.length && <Text style={styles.meta}>Set a daily minimum or limit for home, outside, gym or a saved place.</Text>}
    {editing && <LocationGoalSheet goal={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: layout.sectionGap, borderTopWidth: hairline.borderWidth, borderTopColor: color.line, paddingTop: layout.sectionGap },
  heading: { flexDirection: 'row', alignItems: 'center', gap: layout.controlGap },
  grow: { flex: 1 },
  chip: { paddingHorizontal: space(2.5), paddingVertical: space(1.5), borderRadius: radius.full, ...hairline },
  chosen: { backgroundColor: color.primaryFixed, borderColor: color.primary },
  meta: { ...type.small, color: color.inkSoft },
  link: { ...type.small, color: color.primaryInk, fontFamily: font.semibold },
  stat: { gap: space(1) },
  bar: { height: space(1.5), backgroundColor: color.sunken, borderRadius: radius.full, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: color.primary, borderRadius: radius.full },
  map: { height: space(48), borderRadius: radius.lg },
});
