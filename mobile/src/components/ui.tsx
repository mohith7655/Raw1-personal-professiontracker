import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { color, font, radius, type } from '../theme';

/**
 * The small read-only pieces a measure is shown in: a status word, a grid of
 * figures, and what a card says when there is no figure.
 *
 * The card they sit on is `Card` in `primitives`. This file had a second one,
 * identical, and a `Panel`, `Button`, `Row` and `SectionTitle` nothing
 * rendered — a sheet ends on `ActionPill`s in a `PillRow`, not on a button.
 */

/**
 * What a card says when the thing it measures has never been recorded.
 *
 * The app shows nothing it was not given, so this is the honest floor: a named
 * card with no number in it, rather than a placeholder figure that reads as
 * data until you look twice.
 */
export function Blank({ children }: { children: React.ReactNode }) {
  return <Text style={styles.blank}>{children}</Text>;
}

/** A small status word — "Good", "Balanced", "+4%". Never decorative. */
export function Pill({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'good' | 'accent';
}) {
  return (
    <View
      style={[
        styles.pill,
        tone === 'good' && { backgroundColor: color.secondaryFixed },
        tone === 'accent' && { backgroundColor: color.primaryFixed },
      ]}
    >
      <Text
        style={[
          styles.pillText,
          tone === 'good' && { color: color.secondaryInk },
          tone === 'accent' && { color: color.primaryInk },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export type Stat = {
  key: string;
  label: string;
  value: string;
  unit?: string;
  /** Nothing was measured: the figure holds the cell's shape, quietly. */
  off?: boolean;
};

/**
 * Three across: enough measures per row to scan down a column, wide enough for
 * a number and its unit without either wrapping.
 */
export function StatGrid({ stats }: { stats: Stat[] }) {
  return (
    <View style={styles.statGrid}>
      {stats.map((stat) => (
        <View key={stat.key} style={styles.stat}>
          <View style={styles.statValueRow}>
            <Text style={[styles.statValue, stat.off && styles.statOff]}>{stat.value}</Text>
            {stat.unit ? <Text style={styles.statUnit}>{stat.unit}</Text> : null}
          </View>
          <Text style={styles.statLabel} numberOfLines={1}>
            {stat.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  blank: { ...type.small, color: color.inkFaint },

  pill: {
    borderRadius: radius.full,
    paddingVertical: 4,
    paddingHorizontal: 10,
    backgroundColor: color.surface,
  },
  pillText: { fontFamily: font.semibold, fontSize: 12, color: color.inkSoft },

  statGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  stat: { width: '33.33%', paddingRight: 8 },
  statValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  statValue: { fontFamily: font.bold, fontSize: 17, color: color.ink },
  statOff: { color: color.inkFaint },
  statUnit: { ...type.small, fontSize: 11.5, color: color.inkSoft },
  statLabel: { ...type.small, fontSize: 11.5, color: color.inkSoft, marginTop: 1 },
});
