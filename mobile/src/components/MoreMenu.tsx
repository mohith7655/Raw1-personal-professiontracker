import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DestinationRows, type Destination } from './Destinations';
import { color, radius } from '../theme';

export type MoreDestination = Destination;

/**
 * The way to everything the four tabs do not hold.
 *
 * The Personal dashboard now lists these same destinations outright, so this
 * sheet is no longer the only door to them — but it is still the only one the
 * other three tabs have, which is why the hamburger stays.
 */
export function MoreMenu({
  onClose,
  onSelect,
}: {
  onClose: () => void;
  onSelect: (destination: MoreDestination) => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      {/* Tapping away closes: the menu is a detour, never a place you are stuck. */}
      <Pressable
        style={styles.scrim}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close menu"
      />

      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.grip} />
        <DestinationRows onSelect={onSelect} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 70 },
  scrim: { flex: 1, backgroundColor: 'rgba(17,24,39,0.35)' },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  grip: {
    width: 38,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: color.line,
    alignSelf: 'center',
    marginBottom: 6,
  },
});
