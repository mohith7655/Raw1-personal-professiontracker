import React from 'react';
import * as FileSystem from 'expo-file-system';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, font, hairline, radius, type } from '../theme';
import { MOOD_FACES, type State, type Trip, type Visit } from '../types';
import { actions, tripsFor, visitsFor } from '../store';
import { parseTimeline } from '../lib/timelineImport';
import { isOpenVisit, placeKey, weekVisits } from '../lib/visits';
import { clockNow } from '../lib/date';
import { toast } from './Toast';
import { Card } from './primitives';
import { StaticMap } from './StaticMap';
import { WeekVisits } from './WeekVisits';
import { LocationTime } from './LocationTime';

/**
 * Where the day went.
 *
 * Visits and imported trips sit beside the optional GPS history breakdown.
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
 *
 * Opt-in GPS history adds observed time and location goals through LocationTime;
 * it does not pretend each coordinate is a journal visit or an imported trip.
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

export function TravelCard({ state, date, distance, onManagePlaces }: { state: State; date: string; distance?: number; onManagePlaces?: () => void }) {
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

  /** The stay a place is timed for, if it is — see `Place.stayMinutes`. */
  const goalOf = (placeId: string) => state.places.find((p) => p.id === placeId)?.stayMinutes;
  /** What it was rated, if it has been — see `Place.rating`. */
  const ratingOf = (placeId: string) => state.places.find((p) => p.id === placeId)?.rating;
  /** How many times this week, by place — the same count `WeekVisits` lists. */
  const week = new Map(
    weekVisits(state.visits, state.places, new Date(`${date}T12:00:00`)).map((row) => [row.key, row.count]),
  );

  /**
   * Redraws while a timed stay is still running, and only then.
   *
   * The count beside an open visit is worked out from the clock, so without
   * this it would be right when the card mounted and quietly wrong for the
   * rest of the visit — which is the one thing a timer must not be. Half a
   * minute is fine for a figure shown to the minute, and there is no interval
   * at all on a day with nothing open or nothing timed.
   */
  const timing = visits.some((v) => isOpenVisit(v) && goalOf(v.placeId) !== undefined);
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (!timing) return;
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [timing]);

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

      <LocationTime state={state} date={date} onManagePlaces={onManagePlaces} />

      <Pressable
        onPress={() => void importFile()}
        accessibilityRole="button"
        style={({ pressed }) => [styles.import, pressed && styles.pressed]}
      >
        <Text style={styles.importText}>Import a Google Timeline export →</Text>
      </Pressable>

      {visits.length > 0 && (
        <StaticMap
          points={visits}
          label={`Map of ${visits.length} places visited`}
          style={styles.map}
        />
      )}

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
              <Stop
                key={row.visit.id}
                visit={row.visit}
                goal={goalOf(row.visit.placeId)}
                rating={ratingOf(row.visit.placeId)}
                weekCount={week.get(placeKey(row.visit, state.places))}
                first={index === 0}
              />
            ) : (
              <Leg key={row.trip.id} trip={row.trip} first={index === 0} />
            ),
          )
      )}

      {/* The week, place by place, under the day — see `WeekVisits`. */}
      <WeekVisits state={state} date={date} />
    </Card>
  );
}

/**
 * One stop, and how it went against the time you meant to spend there.
 *
 * The goal is only ever named beside a real figure, never on its own: a stop
 * that says "45m of 1h" is a fact about the visit, where one that said "1h
 * goal" would be repeating a setting back at you in the place a record of what
 * happened is supposed to be.
 */
function Stop({
  visit,
  goal,
  rating,
  weekCount,
  first,
}: {
  visit: Visit;
  goal?: number;
  /** What the place was rated, if it has been — see `Place.rating`. */
  rating?: number;
  /**
   * How many times it was visited this week, this one included — asked for
   * on the row itself (30 Sep), rather than only in the week's list below.
   */
  weekCount?: number;
  first: boolean;
}) {
  const spent = isOpenVisit(visit) ? minutesOpen(visit) : null;
  const met = goal !== undefined && spent !== null && spent >= goal;
  return (
    <View style={[styles.stop, !first && styles.divided]}>
      <Text style={styles.when}>{visit.arrived}</Text>
      <View style={styles.stopBody}>
        <View style={styles.stopName}>
          <Text style={styles.name} numberOfLines={1}>
            {visit.name}
          </Text>
          {/* The opinion belongs to the place and travels with it, so a day
              spent somewhere you rated says so without being asked again. */}
          {rating ? <Text style={styles.starsRead}>{'★'.repeat(rating)}</Text> : null}
          {/* A trained hour, said as one.
              The fence can only say you were in the building; this is on the
              row because somebody answered the gym's own question — see
              `WorkoutNudge` — and a workout is the reason the stop is worth
              looking at at all. */}
          {visit.workout ? (
            <Text style={styles.workout} numberOfLines={1}>
              🏋 {visit.workoutMinutes !== undefined ? `${visit.workoutMinutes}m` : 'workout'}
              {visit.workoutFeel ? ` · ${MOOD_FACES[visit.workoutFeel - 1]}` : ''}
            </Text>
          ) : null}
        </View>
        <Text style={[styles.span, met && styles.spanMet]}>
          {/* An open visit is not an error — it is where you still are. */}
          {visit.left
            ? `until ${visit.left} · ${spanOf(visit)}${goal !== undefined ? ` of ${shortSpan(goal)}` : ''}`
            : visit.recordedAt !== undefined
              ? `Recorded at ${clockNow(new Date(visit.recordedAt))}`
            : goal !== undefined && spent !== null
              ? `still there · ${shortSpan(spent)} of ${shortSpan(goal)}${met ? ' ✓' : ''}`
              : 'still there'}
          {weekCount ? <Text style={styles.weekCount}>{` · ${weekCount}× this week`}</Text> : null}
        </Text>
        {visit.purpose && <Text style={styles.workout}>
          {visit.purpose === 'both' ? 'Personal & professional' : visit.purpose === 'professional' ? 'Professional' : 'Personal'}
        </Text>}
        {visit.journalNote ? <Text style={styles.empty}>{visit.journalNote}</Text> : null}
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

/** Minutes, in whichever unit reads plainly: "45m", "2h", "1h 30m". */
function shortSpan(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  if (whole < 60) return `${whole}m`;
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** How long a closed visit lasted, in whichever unit reads plainly. */
function spanOf(visit: Visit): string {
  if (!visit.left) return '';
  const [ah, am] = visit.arrived.split(':').map(Number);
  const [lh, lm] = visit.left.split(':').map(Number);
  // A visit that ran past midnight comes back negative; add the day back.
  return shortSpan((lh * 60 + lm - (ah * 60 + am) + 1440) % 1440);
}

/**
 * How long an open visit has been running.
 *
 * Built from the day and the clock time together rather than from the clock
 * alone, so a stay that began yesterday reads as the twenty hours it is rather
 * than wrapping into a plausible-looking two.
 */
function minutesOpen(visit: Visit): number {
  const began = new Date(`${visit.date}T${visit.arrived}`);
  if (Number.isNaN(began.getTime())) return 0;
  return Math.max(0, (Date.now() - began.getTime()) / 60000);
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
  importText: { ...type.small, fontSize: 11, fontFamily: font.semibold, color: color.primaryInk },
  pressed: { opacity: 0.6 },
  leg: { ...type.small, fontSize: 13, color: color.inkSoft, fontFamily: font.medium },

  stop: { flexDirection: 'row', gap: 10, paddingTop: 10 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  when: { ...type.small, fontSize: 11, color: color.inkFaint, width: 40, paddingTop: 2 },
  stopBody: { flex: 1, gap: 1 },
  stopName: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { ...type.body, fontFamily: font.semibold, fontSize: 14, flexShrink: 1 },
  /** Quiet and small: it labels the row, it is not the row. */
  workout: { ...type.small, fontSize: 11, fontFamily: font.semibold, color: color.primaryInk },
  starsRead: { ...type.small, fontSize: 10, color: color.primary },
  span: { ...type.small, fontSize: 11, color: color.inkSoft },
  /** A stay that has reached the time asked for, said once and quietly. */
  spanMet: { color: color.primaryInk, fontFamily: font.semibold },
  /** How often this week — the one figure on the line worth finding at a glance. */
  weekCount: { fontFamily: font.semibold, color: color.primaryInk },
});
