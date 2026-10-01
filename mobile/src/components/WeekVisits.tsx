import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spanLabel } from '../lib/triggers';
import { weekVisits } from '../lib/visits';
import { color, font, hairline, radius, space, type } from '../theme';
import { DAY_NAMES, type State } from '../types';
import { PlaceGlyph } from './PlaceGlyph';

/** Monday first, as the week is counted — see `weekOf`. */
const WEEK_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
/** `DAY_NAMES` counts from Sunday; the week here counts from Monday. */
const WEEK_NAMES = [...DAY_NAMES.slice(1), DAY_NAMES[0]];

/**
 * Where the week went, place by place: inside the Travel card, under the
 * day's own stops.
 *
 * The day's stops say where you were today; this says how often you went
 * anywhere this week — four times to the gym, once to the beach — which is
 * the question a travel log is usually opened to answer. Fed by both halves
 * of it, the fences around saved places and a Google Timeline export, so the
 * card's one import link fills both.
 *
 * A row is its icon, its name, a dot for each day it was visited, how many
 * times and for how long. The words are on the row's label.
 */
export function WeekVisits({ state, date }: { state: State; date: string }) {
  const rows = weekVisits(state.visits, state.places, new Date(`${date}T12:00:00`));
  if (rows.length === 0) return null;

  const total = rows.reduce((sum, row) => sum + row.count, 0);

  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <Text style={[type.eyebrow, styles.grow]}>This week</Text>
        <View style={styles.dots} importantForAccessibility="no-hide-descendants">
          {WEEK_INITIALS.map((initial, i) => (
            <Text key={i} style={styles.initial}>
              {initial}
            </Text>
          ))}
        </View>
        <Text style={[styles.count, styles.total]}>{total}×</Text>
        <View style={styles.time} />
      </View>

      {rows.map((row) => {
        const on = row.days.flatMap((visited, i) => (visited ? [WEEK_NAMES[i]] : []));
        return (
          <View
            key={row.key}
            style={styles.row}
            accessible
            accessibilityLabel={`${row.name}: ${row.count} ${row.count === 1 ? 'visit' : 'visits'} this week${
              row.minutes > 0 ? `, ${spanLabel(Math.round(row.minutes))} in all` : ''
            }, on ${on.join(', ')}`}
          >
            <View style={styles.icon}>
              <PlaceGlyph kind={row.kind} color={color.inkSoft} />
            </View>
            <Text style={[styles.name, styles.grow]} numberOfLines={1}>
              {row.name}
            </Text>
            <View style={styles.dots}>
              {row.days.map((visited, i) => (
                <View key={i} style={styles.dotCell}>
                  <View style={[styles.dot, visited && styles.dotOn]} />
                </View>
              ))}
            </View>
            <Text style={styles.count}>{row.count}×</Text>
            <Text style={styles.time}>{row.minutes > 0 ? spanLabel(Math.round(row.minutes)) : ''}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** The width of one day's column, shared by its initial and its dot. */
const DAY_W = space(3);
const DOT = space(1.5);

const styles = StyleSheet.create({
  root: {
    gap: space(2),
    paddingTop: space(3),
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  grow: { flex: 1, minWidth: 0 },
  icon: { width: space(6), alignItems: 'center' },
  name: { ...type.small, fontFamily: font.semibold, color: color.ink },
  dots: { flexDirection: 'row' },
  initial: { ...type.small, width: DAY_W, textAlign: 'center', color: color.inkFaint },
  dotCell: { width: DAY_W, alignItems: 'center' },
  dot: { width: DOT, height: DOT, borderRadius: radius.full, backgroundColor: color.sunken },
  dotOn: { backgroundColor: color.primary },
  count: { ...type.small, width: space(7), textAlign: 'right', fontFamily: font.semibold, color: color.ink },
  total: { color: color.inkSoft },
  time: { ...type.small, width: space(13), textAlign: 'right', color: color.inkSoft },
});
