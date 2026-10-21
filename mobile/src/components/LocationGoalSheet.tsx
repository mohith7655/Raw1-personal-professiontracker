import React from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { locationTargetLabel } from '../lib/locationTime';
import { actions, useStore } from '../store';
import { color, hairline, layout, radius, space, type } from '../theme';
import { PLACE_KINDS, type LocationGoal, type LocationTarget } from '../types';
import { ActionPill } from './ActionPill';
import { BottomSheet } from './BottomSheet';
import { FilterRail } from './FilterRail';
import { PillRow } from './PillRow';
import { ScreenHeader } from './ScreenHeader';
import { useKeyboardHeight } from './useKeyboardHeight';

export function LocationGoalSheet({ goal, onClose }: { goal?: LocationGoal; onClose: () => void }) {
  const state = useStore();
  const [target, setTarget] = React.useState<LocationTarget>(goal?.target ?? 'outside');
  const [direction, setDirection] = React.useState<LocationGoal['direction']>(goal?.direction ?? 'at-least');
  const [hours, setHours] = React.useState(goal ? String(goal.minutes / 60) : '1');
  const [armed, setArmed] = React.useState(false);
  const keyboard = useKeyboardHeight();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const close = () => { Keyboard.dismiss(); onClose(); };
  const minutes = Math.round(Number(hours.replace(',', '.')) * 60);
  const valid = Number.isFinite(minutes) && minutes >= 1 && minutes <= 1440;
  const targets: LocationTarget[] = ['outside', ...PLACE_KINDS, ...state.places.map((place) => `place:${place.id}` as const)];
  return <BottomSheet onClose={close} closeLabel="Dismiss location time goal" sheetStyle={{
    marginBottom: keyboard || insets.bottom,
    maxHeight: height - (keyboard || insets.bottom) - insets.top - space(3),
  }}>
    <ScreenHeader title="Time goal" inSheet onBack={close} />
    <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Text style={type.eyebrow}>Where</Text>
      <FilterRail>{targets.map((value) => <Pressable key={value} accessibilityRole="radio"
        accessibilityLabel={`Location goal: ${locationTargetLabel(value, state.places)}`}
        accessibilityState={{ selected: target === value }} onPress={() => setTarget(value)}
        style={[styles.chip, target === value && styles.chosen]}>
        <Text style={type.small}>{value.startsWith('place:') ? 'At ' : ''}{locationTargetLabel(value, state.places)}</Text>
      </Pressable>)}</FilterRail>
      <View style={styles.row}>{(['at-least', 'at-most'] as const).map((value) => <Pressable key={value}
        accessibilityRole="radio" accessibilityLabel={value === 'at-least' ? 'Spend at least' : 'Spend at most'}
        accessibilityState={{ selected: direction === value }} onPress={() => setDirection(value)}
        style={[styles.chip, direction === value && styles.chosen]}>
        <Text style={type.small}>{value === 'at-least' ? 'At least' : 'At most'}</Text>
      </Pressable>)}</View>
      <View style={styles.row}>
        <TextInput accessibilityLabel="Location goal hours per day" value={hours} onChangeText={setHours}
          keyboardType="decimal-pad" style={styles.number} selectTextOnFocus />
        <Text style={type.body}>hours / day</Text>
      </View>
      {!valid && <Text style={type.small}>Choose 1 minute to 24 hours.</Text>}
    </ScrollView>
    <PillRow style={styles.footer}>
      <ActionPill kind="cancel" accessibilityLabel="Cancel location time goal" onPress={close} />
      {goal && <ActionPill kind="delete" armed={armed} accessibilityLabel={armed ? 'Confirm delete location time goal' : 'Delete location time goal'}
        onPress={() => { if (!armed) setArmed(true); else { actions.removeLocationGoal(goal.id); close(); } }} />}
      <ActionPill disabled={!valid} accessibilityLabel="Save location time goal" onPress={() => {
        actions.saveLocationGoal({ target, direction, minutes }, goal?.id); close();
      }} />
    </PillRow>
  </BottomSheet>;
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { padding: layout.pageGutter, gap: layout.sectionGap },
  row: { flexDirection: 'row', alignItems: 'center', gap: layout.controlGap },
  chip: { paddingHorizontal: space(3), paddingVertical: space(2), borderRadius: radius.full, ...hairline },
  chosen: { backgroundColor: color.primaryFixed, borderColor: color.primary },
  number: { ...type.h2, ...hairline, borderRadius: radius.md, padding: layout.controlGap, minWidth: space(20), color: color.ink },
  footer: { paddingBottom: layout.sectionGap },
});
