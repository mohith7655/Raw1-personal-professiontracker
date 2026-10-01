import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Where a sheet's `ActionPill`s sit: side by side, in the middle.
 *
 * Centred rather than pushed to one edge, because the pills are the end of
 * whatever the sheet was asking, and the eye comes down the middle of it.
 * A quiet word beside them — "Show all", "Stop asking me these" — sits in the
 * row too, or directly under it.
 */
export function PillRow({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.row, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 10,
  },
});
