import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { syncGeofences } from '../places';
import { DISCOVER_SUPPORTED } from '../places/discover';
import { actions, getState, useStore } from '../store';
import { color, layout, type } from '../theme';
import { Card } from './primitives';
import { toast } from './Toast';
import { LocationAccess } from './LocationAccess';
import { ensurePermission } from '../notify';
import { LocationRecording } from './LocationRecording';

/** The opt-in lives beside its cost; accepting a notification starts questions. */
export function DiscoverPlacesCard() {
  const { discoverPlaces, trackLocation } = useStore();
  if (!DISCOVER_SUPPORTED) return null;
  return (
    <Card style={styles.card}>
      <LocationRecording />
      <View style={styles.heading}>
        <Text style={[type.body, styles.title]}>Offer to record new places</Text>
        <Switch value={!!discoverPlaces} accessibilityLabel="Offer to record new places"
          onValueChange={(next) => {
            actions.setDiscoverPlaces(next);
            if (next) void ensurePermission();
            void syncGeofences(getState());
            toast(next ? 'Watching for new places.' : 'No longer watching for new places.');
          }} trackColor={{ true: color.primary, false: color.line }} thumbColor={color.surface} />
      </View>
      <Text style={type.bodyMuted}>
        After ten minutes at a new location, a notification offers to journal it.
        Add to journal asks about the place, your visit and who you met before saving.
        No silences that spot for a fortnight.
      </Text>
      {discoverPlaces && !trackLocation && <LocationAccess />}
      <Text style={type.bodyMuted}>
        Uses background location and more battery than saved-place fences.
        Android shows a standing notice while it runs.
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: layout.pageGutter, gap: layout.controlGap },
  heading: { flexDirection: 'row', alignItems: 'center', gap: layout.controlGap },
  title: { flex: 1 },
});
