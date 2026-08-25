import React from 'react';
import * as FileSystem from 'expo-file-system';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { apiBase } from '../ai';
import { color, hairline, radius, type } from '../theme';
import type { State, Trip, Visit } from '../types';
import { actions, tripsFor, visitsFor } from '../store';
import { parseTimeline } from '../lib/timelineImport';
import { toast } from './Toast';
import { Card } from './ui';

/**
 * Where the day went.
 *
 * Fed from two sources, and they are not equally good.
 *
 * The app's own is live: the fences around your saved places record an arrival
 * and a departure as they happen, with no help from anyone. It is honest and
 * it is thin — it can only ever see places you have saved, and it knows
 * nothing about the moving in between.
 *
 * A Google Timeline export is the other half. It has the places you never
 * saved, and the driving, walking and distances between them, which is the
 * part no geofence can reconstruct. It is not live and never will be: Google
 * has never exposed a Timeline API and moved the data on-device in 2024, so a
 * file the user exports is the only route to it. Imported records are merged
 * by id, so re-importing the same file changes nothing, and the app's own
 * visits are never overwritten — they are what this phone saw, rather than
 * what Google inferred.
 */
/**
 * The file picker, fetched at the moment it is needed rather than on load.
 *
 * `expo-document-picker` is a native module, and an app updated over the air
 * runs new JavaScript inside whatever binary is already installed. Held at the
 * top of this file, its absence from an older build is not a broken button —
 * it is a bundle that throws while loading, which is a white screen with no
 * way back but a reinstall. Deferred, the same absence costs exactly the one
 * thing that needs it, and says so.
 */
async function filePicker(): Promise<typeof import('expo-document-picker') | null> {
  try {
    return await import('expo-document-picker');
  } catch {
    return null;
  }
}

export function TravelCard({ state, date, distance }: { state: State; date: string; distance?: number }) {
  const visits = visitsFor(state, date);
  const trips = tripsFor(state, date);
  /**
   * Google's own figure wins when there is one.
   *
   * Health Connect measures distance the body moved — steps, mostly — where a
   * Timeline export measures distance travelled, car included. For a day spent
   * driving they disagree by an order of magnitude, and the one that matches
   * what this card is called is Google's.
   */
  const travelled = trips.reduce((sum, trip) => sum + trip.metres, 0);
  const km = trips.length > 0 ? travelled / 1000 : distance !== undefined ? distance / 1000 : null;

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

  /**
   * Reads the file the user exported from Google Maps.
   *
   * Everything about this is deliberate about not pretending: it is a file
   * they went and fetched, it is dated the moment it was taken, and it says
   * how much it found. An import that silently succeeded would be
   * indistinguishable from one that parsed nothing.
   */
  const importFile = async () => {
    const picker = await filePicker();
    if (!picker) {
      toast('Importing needs a newer build of the app');
      return;
    }

    try {
      const picked = await picker.getDocumentAsync({
        type: ['application/json', 'application/zip', '*/*'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]) return;

      const asset = picked.assets[0];
      if (asset.name?.toLowerCase().endsWith('.zip')) {
        toast('Unzip the export first — this reads the .json inside it');
        return;
      }

      const raw = await FileSystem.readAsStringAsync(asset.uri);
      const parsed = parseTimeline(raw);
      if (parsed.visits.length === 0 && parsed.trips.length === 0) {
        toast('Nothing in that file looked like a Timeline');
        return;
      }

      const added = actions.importTimeline(parsed);
      toast(`${added.visits} places, ${added.trips} trips imported`);
    } catch {
      toast('Could not read that file');
    }
  };

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text style={type.eyebrow}>Travel</Text>
        <Text style={styles.count}>
          {km !== null ? `${km.toFixed(1)} km` : '—'}
          {visits.length > 0 ? ` · ${visits.length} ${visits.length === 1 ? 'stop' : 'stops'}` : ''}
        </Text>
      </View>

      <Pressable
        onPress={() => void importFile()}
        accessibilityRole="button"
        style={({ pressed }) => [styles.import, pressed && styles.pressed]}
      >
        <Text style={styles.importText}>Import a Google Timeline export →</Text>
      </Pressable>

      {mapUrl ? (
        <Image
          source={{ uri: mapUrl }}
          style={styles.map}
          resizeMode="cover"
          accessibilityLabel={`Map of ${visits.length} places visited`}
        />
      ) : null}

      {visits.length === 0 && trips.length === 0 ? (
        <Text style={styles.empty}>
          {km !== null && km > 0
            ? `${km.toFixed(1)} km moved, but none of it near a place you have saved. Save the places you go, or import a Timeline export.`
            : 'Nothing recorded. Places are logged when you cross a fence you set up in Triggers, or imported from Google.'}
        </Text>
      ) : (
        // Stops and the moving between them, in one clock order — which is how
        // the day happened and how Google's own timeline reads it.
        [...visits.map((v) => ({ at: v.arrived, visit: v })), ...trips.map((t) => ({ at: t.start, trip: t }))]
          .sort((a, b) => a.at.localeCompare(b.at))
          .map((row, index) =>
            'visit' in row ? (
              <Stop key={row.visit.id} visit={row.visit} first={index === 0} />
            ) : (
              <Leg key={row.trip.id} trip={row.trip} first={index === 0} />
            ),
          )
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

/**
 * A stretch of moving between two stops.
 *
 * Quieter than a stop, and indented, because it is the connective tissue: what
 * you did is where you were, and how you got there is how you got there.
 */
function Leg({ trip, first }: { trip: Trip; first: boolean }) {
  const minutes = (toMinutes(trip.end) - toMinutes(trip.start) + 1440) % 1440;
  const km = trip.metres / 1000;
  return (
    <View style={[styles.stop, !first && styles.divided]}>
      <Text style={styles.when}>{trip.start}</Text>
      <View style={styles.stopBody}>
        <Text style={styles.leg} numberOfLines={1}>
          {trip.mode} · {km < 1 ? `${Math.round(trip.metres)} m` : `${km.toFixed(1)} km`}
        </Text>
        <Text style={styles.span}>
          {minutes} min · until {trip.end}
        </Text>
      </View>
    </View>
  );
}

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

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

  import: { paddingVertical: 4 },
  importText: { ...type.small, fontSize: 11, fontFamily: 'InterSemiBold', color: color.primaryInk },
  pressed: { opacity: 0.6 },
  leg: { ...type.small, fontSize: 13, color: color.inkSoft, fontFamily: 'InterMedium' },

  stop: { flexDirection: 'row', gap: 10, paddingTop: 10 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  when: { ...type.small, fontSize: 11, color: color.inkFaint, width: 40, paddingTop: 2 },
  stopBody: { flex: 1, gap: 1 },
  name: { ...type.body, fontFamily: 'InterSemiBold', fontSize: 14 },
  span: { ...type.small, fontSize: 11, color: color.inkSoft },
});
