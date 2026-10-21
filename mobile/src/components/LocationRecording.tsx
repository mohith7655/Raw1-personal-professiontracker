import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { syncGeofences } from '../places';
import { DISCOVER_SUPPORTED } from '../places/discover';
import { actions, getState, useStore } from '../store';
import { color, layout, type } from '../theme';
import { LocationAccess } from './LocationAccess';

export function LocationRecording() {
  const state = useStore();
  if (!DISCOVER_SUPPORTED) return <Text style={type.bodyMuted}>Record location on your Android or iOS device.</Text>;
  return <View style={styles.root}>
    <View style={styles.row}>
      <Text style={[type.body, styles.label]}>Record location history</Text>
      <Switch value={!!state.trackLocation} accessibilityLabel="Record location history"
        onValueChange={(on) => { actions.setTrackLocation(on); void syncGeofences(getState()); }}
        trackColor={{ true: color.primary, false: color.line }} thumbColor={color.surface} />
    </View>
    <Text style={type.small}>On-device history · 31 days · Uses background location and battery</Text>
    {state.trackLocation && <LocationAccess />}
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: layout.controlGap },
  row: { flexDirection: 'row', alignItems: 'center', gap: layout.controlGap },
  label: { flex: 1 },
});
