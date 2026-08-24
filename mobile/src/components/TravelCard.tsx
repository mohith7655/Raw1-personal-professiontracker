import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { apiBase } from '../ai';
import { color, hairline, radius, type } from '../theme';
import type { State, Visit } from '../types';
import { visitsFor } from '../store';
import { Card } from './ui';

/**
 * Where the day went.
 *
 * Not Google's Timeline — there is no API that returns it, and there has never
 * been one. This is the journal's own, built from the two things the app
 * already has: the fences it holds around your saved places, which say where
 * you were and when, and Health Connect's distance, which says how far you
 * moved in total. Between them they answer the question the Timeline answers,
 * for the places you have told the app you care about.
 *
 * What it cannot do is name a place you never saved. That is a real limit and
 * the card says so rather than showing an empty map and letting it read as a
 * day spent indoors.
 */
export function TravelCard({ state, date, distance }: { state: State; date: string; distance?: number }) {
  const visits = visitsFor(state, date);
  const km = distance !== undefined ? distance / 1000 : null;

  /**
   * One request per set of stops, not per render.
   *
   * The URL is the cache key at every layer below this — the Image component's,
   * the platform's, and the function's own max-age — so it has to be stable
   * for as long as the stops are.
   */
  const mapUrl = React.useMemo(() => {
    if (visits.length === 0) return null;
    const points = visits.map((v) => `${v.latitude.toFixed(5)},${v.longitude.toFixed(5)}`).join('|');
    const base = apiBase();
    // Null means an installed build with no server configured; there is no
    // same-origin to fall back to and a broken image is worse than none.
    if (base === null) return null;
    return `${base}/api/staticmap?points=${encodeURIComponent(points)}&w=640&h=300&scale=2`;
  }, [visits]);

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text style={type.eyebrow}>Travel</Text>
        <Text style={styles.count}>
          {km !== null ? `${km.toFixed(1)} km` : '—'}
          {visits.length > 0 ? ` · ${visits.length} ${visits.length === 1 ? 'stop' : 'stops'}` : ''}
        </Text>
      </View>

      {mapUrl ? (
        <Image
          source={{ uri: mapUrl }}
          style={styles.map}
          resizeMode="cover"
          accessibilityLabel={`Map of ${visits.length} places visited`}
        />
      ) : null}

      {visits.length === 0 ? (
        <Text style={styles.empty}>
          {km !== null && km > 0
            ? `${km.toFixed(1)} km moved, but none of it near a place you have saved. Save the places you go and they will show up here.`
            : 'Nothing recorded. Places are logged when you cross a fence you set up in Triggers.'}
        </Text>
      ) : (
        visits.map((visit, index) => (
          <Stop key={visit.id} visit={visit} first={index === 0} />
        ))
      )}
    </Card>
  );
}

function Stop({ visit, first }: { visit: Visit; first: boolean }) {
  return (
    <View style={[styles.stop, !first && styles.divided]}>
      <Text style={styles.when}>{visit.arrived}</Text>
      <View style={styles.stopBody}>
        <Text style={styles.name} numberOfLines={1}>
          {visit.name}
        </Text>
        <Text style={styles.span}>
          {/* An open visit is not an error — it is where you still are. */}
          {visit.left ? `until ${visit.left} · ${spanOf(visit)}` : 'still there'}
        </Text>
      </View>
    </View>
  );
}

/** How long a closed visit lasted, in whichever unit reads plainly. */
function spanOf(visit: Visit): string {
  if (!visit.left) return '';
  const [ah, am] = visit.arrived.split(':').map(Number);
  const [lh, lm] = visit.left.split(':').map(Number);
  // A visit that ran past midnight comes back negative; add the day back.
  const minutes = (lh * 60 + lm - (ah * 60 + am) + 1440) % 1440;
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

const styles = StyleSheet.create({
  card: { padding: 14, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { ...type.small, fontSize: 11 },

  map: {
    width: '100%',
    height: 150,
    borderRadius: radius.md,
    backgroundColor: color.surface,
  },

  empty: { ...type.small, color: color.inkSoft },

  stop: { flexDirection: 'row', gap: 10, paddingTop: 10 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  when: { ...type.small, fontSize: 11, color: color.inkFaint, width: 40, paddingTop: 2 },
  stopBody: { flex: 1, gap: 1 },
  name: { ...type.body, fontFamily: 'InterSemiBold', fontSize: 14 },
  span: { ...type.small, fontSize: 11, color: color.inkSoft },
});
