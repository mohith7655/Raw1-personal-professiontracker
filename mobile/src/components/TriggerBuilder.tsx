import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { DayPicker } from './DayPicker';
import { LocationAccess } from './LocationAccess';
import { clampRadius } from './NewPlace';
import { Select } from './Select';
import { TimeField } from './TimeField';
import { toast } from './Toast';
import { spanLabel } from '../lib/triggers';
import { PLACES_SUPPORTED, hereNow } from '../places';
import { actions, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import {
  DEFAULT_PLACE_RADIUS,
  PLACE_FALLBACK,
  clampStay,
  daysLabel,
  type Place,
  type PlaceCrossing,
  type PlaceKind,
  type Trigger,
  type TriggerWhen,
} from '../types';

/**
 * Building a trigger from wherever one is wanted.
 *
 * A trigger is the answer to "when should this be asked?", and that question
 * is asked in one place and answered in another: you write "How was the gym?"
 * on the Questions screen and the only honest answer — *when I get to the
 * gym* — used to mean leaving the half-written question behind, going to
 * Triggers, building it, and coming back to find the form empty. So the two
 * kinds are offered here, in the form, and the trigger is made on the spot.
 *
 * Both kinds, deliberately. A picker offering only the triggers that already
 * exist is a control that says "no" on a fresh journal, and the commonest
 * moment to want a location trigger is the moment you have just written a
 * question about a place.
 *
 * The full editor is still on the Triggers screen and this does not try to be
 * it: no anchors, no radius, no picking which other questions ride along. Those
 * are things you tune once a trigger exists, and they are one tap away on a
 * trigger's own row. What is here is the whole of the sentence — a moment, the
 * days it counts on, and a name.
 *
 * `PlaceFields` is exported on its own because the question form asks the same
 * thing in a shorter sentence: a question's *own* "ask me here" is this half
 * with no name and no wrapper — see `QuestionsScreen`. One implementation, so
 * the two cannot drift into offering different waits or a different way to
 * save the place you are standing in.
 */

/** How long after arriving. Zero is the moment the fence reports the crossing. */
const WAITS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120];

export const NEW_PLACE = 'new';

/** The place half of a trigger, held as one value so it travels as one. */
export type PlaceWhen = {
  /** An id from `state.places`, or `NEW_PLACE` while none is chosen. */
  placeId: string;
  /** Which part of the visit raises it — see `PlaceCrossing`. */
  on: PlaceCrossing;
  /** Minutes to wait after the crossing. Zero asks on arrival. */
  after: number;
  /**
   * How close counts, in metres — `null` until someone has said.
   *
   * Null rather than 150, because those are different statements. A number
   * that was there when the form opened gets saved as though it were chosen,
   * and a fence is the one setting where a wrong guess is invisible: too tight
   * and the crossing is never reported, and nothing on screen ever says so.
   * Picking a saved place fills this in from that place, which is not a
   * default but the fence it already has.
   */
  radius: number | null;
};

export const emptyPlaceWhen = (placeId?: string): PlaceWhen => ({
  placeId: placeId ?? NEW_PLACE,
  on: 'arrive',
  after: 20,
  radius: null,
});

/** Whether a place answer is complete enough to build a fence out of. */
export const placeReady = (places: Place[], when: PlaceWhen): boolean =>
  places.some((p) => p.id === when.placeId);

/** "20m after arriving at Gym" — the same phrasing `describe` gives a saved one. */
export function placeLine(places: Place[], when: PlaceWhen): string | null {
  const place = places.find((p) => p.id === when.placeId);
  if (!place) return null;
  const wait = when.after > 0 ? `${spanLabel(when.after)} after ` : 'On ';
  if (when.on === 'stay') {
    // Off the place's own timer, so the line either names the length or says
    // the one thing wrong with this trigger: there is no length to wait for.
    const stay = clampStay(place.stayMinutes);
    if (stay === undefined) return `Set a time to spend at ${place.name} first`;
    return `${wait === 'On ' ? 'After ' : wait}${spanLabel(stay)} at ${place.name}`;
  }
  return `${wait}${when.on === 'arrive' ? 'arriving at' : 'leaving'} ${place.name}`;
}

/**
 * Which place, arriving or leaving, and how long after.
 *
 * The wait is what makes a place trigger usable rather than intrusive:
 * arriving somewhere is rarely the moment you want to be asked, and "twenty
 * minutes after I get to the gym" is the shape people actually describe.
 *
 * Saving a place is part of the control, not a prerequisite for it. A picker
 * that can only offer what already exists is a dead end on a journal that has
 * never saved one, and the moment someone writes a question about the gym is
 * the moment they are most likely to be standing in it.
 */
export function PlaceFields({
  value,
  onChange,
}: {
  value: PlaceWhen;
  onChange: (next: PlaceWhen) => void;
}) {
  const state = useStore();
  /** The name for a place being saved from here, and whether it is being saved. */
  const [placeName, setPlaceName] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const saving = state.places.length === 0 || value.placeId === NEW_PLACE;

  /**
   * The time to spend at the place being pointed at, if it has one.
   *
   * Read here so the "spend my time there" option can say what it will wait
   * for — or say that it will wait for nothing, which is the answer whenever
   * the place has no timer on it.
   */
  const stay = clampStay(state.places.find((p) => p.id === value.placeId)?.stayMinutes);

  /**
   * Saves where the phone is standing, and picks it.
   *
   * The one moment a place's coordinates are right is while you are in it. The
   * radius comes from the field below rather than from a default — it is the
   * one number about a place that cannot be sensed, only decided.
   */
  const useHere = async () => {
    const name = placeName.trim();
    if (!name) return toast('Give the place a name first.');
    setBusy(true);
    const at = await hereNow();
    setBusy(false);
    if (!at) return toast('No location fix. Allow location, then try again outdoors.');
    const metres = value.radius ?? DEFAULT_PLACE_RADIUS;
    const saved = actions.addPlace(name, '', at.latitude, at.longitude, metres, guessKind(name));
    onChange({ ...value, placeId: saved.id, radius: metres });
    setPlaceName('');
    toast(`Saved ${saved.name}, counting within ${metres}m.`);
  };

  return (
    <>
      {!PLACES_SUPPORTED && (
        <Text style={styles.note}>
          A browser cannot watch a place. Set it up here and it works once you open the phone app —
          this syncs either way.
        </Text>
      )}

      {/* Whether any of this can work at all. Foreground-only permission means
          a fence that is never reported while the app is closed, which is
          every crossing worth having — so it is said here, beside the control
          that depends on it, rather than left to be discovered by a trigger
          that never arrives. */}
      <LocationAccess />

      {/* Always rendered, including with nothing saved yet. Hidden until the
          first place existed, the screen gave no sign that picking one was
          even how this works — it opened straight onto a name field, which
          reads as "type a new place" being the only route. */}
      <Select
        label="Place"
        title="Which place?"
        value={value.placeId}
        options={[
          ...state.places.map((p) => ({ value: p.id, label: p.name, note: `${p.radius}m` })),
          { value: NEW_PLACE, label: 'Save where I am now…' },
        ]}
        onChange={(placeId) => {
          // A saved place brings its own fence with it: that is the size it
          // actually has, not a suggestion, so it is filled in rather than
          // left for the user to retype.
          const picked = state.places.find((p) => p.id === placeId);
          onChange({ ...value, placeId, radius: picked ? picked.radius : value.radius });
        }}
      />

      {saving && (
        <View style={styles.saveRow}>
          <TextInput
            value={placeName}
            onChangeText={setPlaceName}
            placeholder="What do you call it? “Gym”"
            placeholderTextColor={color.inkSoft}
            style={[styles.input, styles.saveInput]}
            accessibilityLabel="Name of the place to save"
          />
          <Pressable
            onPress={() => void useHere()}
            disabled={busy || !PLACES_SUPPORTED}
            accessibilityRole="button"
            accessibilityLabel="Save where I am now"
            style={[styles.small, (busy || !PLACES_SUPPORTED) && styles.smallOff]}
          >
            {busy ? (
              <ActivityIndicator color={color.onAccent} />
            ) : (
              <Text style={styles.smallText}>Save here</Text>
            )}
          </Pressable>
        </View>
      )}

      {/* Typed, never defaulted. The value belongs to the place — one fence per
          place, however many questions fire at it — so this is the same number
          the Questions place rows edit. */}
      <View style={styles.saveRow}>
        <Text style={styles.radiusLabel}>How close counts</Text>
        <TextInput
          value={value.radius === null ? '' : String(value.radius)}
          onChangeText={(text) => {
            const digits = text.replace(/[^0-9]/g, '');
            onChange({ ...value, radius: digits === '' ? null : Number(digits) });
          }}
          keyboardType="number-pad"
          placeholder={String(DEFAULT_PLACE_RADIUS)}
          placeholderTextColor={color.inkSoft}
          style={[styles.input, styles.radiusInput]}
          accessibilityLabel="How close counts, in metres"
        />
        <Text style={styles.radiusUnit}>m</Text>
      </View>

      <Select
        label="When I"
        title="Which part of the visit?"
        value={value.on}
        options={[
          { value: 'arrive', label: 'Get there' },
          { value: 'leave', label: 'Leave' },
          {
            value: 'stay',
            label: 'Spend my time there',
            // What it will actually wait for, or why it will wait for nothing.
            // A trigger that can never fire is worth saying before it is made,
            // not after a fortnight of silence.
            note: stay === undefined ? 'No time set on this place' : `After ${spanLabel(stay)}`,
          },
        ]}
        onChange={(on) => onChange({ ...value, on: on as PlaceCrossing })}
      />

      {value.on === 'stay' && stay === undefined && (
        <Text style={styles.note}>
          This place has no time to spend on it yet, so nothing would raise the question. Set one on
          the place — Triggers, then the place — and this starts working.
        </Text>
      )}

      <Select
        label="Ask after"
        title="How long after?"
        value={String(value.after)}
        options={WAITS.map((w) => ({ value: String(w), label: spanLabel(w) }))}
        onChange={(after) => onChange({ ...value, after: Number(after) })}
      />

      <Text style={styles.note}>
        The phone reports a crossing when it notices one, not the instant it happens — so every
        place trigger is &ldquo;shortly after&rdquo;.
      </Text>
    </>
  );
}

/**
 * The two chips that decide which kind of moment is being described.
 *
 * Exported because the question form asks the same question in its own words —
 * "at a time" or "at a place" — and two controls that look different would
 * read as two different mechanisms rather than one asked twice.
 */
export function WhenKind({
  value,
  onChange,
  labels,
}: {
  value: 'time' | 'place';
  onChange: (kind: 'time' | 'place') => void;
  /** What the two options are called here. */
  labels: { time: string; place: string };
}) {
  return (
    <View style={styles.kinds}>
      {(['time', 'place'] as const).map((option) => {
        const chosen = option === value;
        return (
          <Pressable
            key={option}
            onPress={() => onChange(option)}
            accessibilityRole="radio"
            accessibilityState={{ checked: chosen }}
            accessibilityLabel={labels[option]}
            style={({ pressed }) => [
              styles.kind,
              chosen && styles.kindOn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.kindText, chosen && styles.kindTextOn]}>{labels[option]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function TriggerBuilder({
  onMade,
  onCancel,
}: {
  /** The finished trigger, so the caller can attach whatever prompted it. */
  onMade: (trigger: Trigger) => void;
  onCancel: () => void;
}) {
  const state = useStore();

  const [kind, setKind] = React.useState<'time' | 'place'>('time');
  const [label, setLabel] = React.useState('');
  const [days, setDays] = React.useState<number[] | undefined>(undefined);
  const [time, setTime] = React.useState('18:00');
  // Seeded with the first place *and its fence*: the radius shown has to be
  // the one that place actually has, or the field reads as blank-because-unset
  // for somewhere already set up.
  const [where, setWhere] = React.useState<PlaceWhen>(() => {
    const first = state.places[0];
    return { ...emptyPlaceWhen(first?.id), radius: first ? first.radius : null };
  });

  const ready = kind === 'time' || placeReady(state.places, where);

  const save = () => {
    if (!ready) return;
    const when: TriggerWhen =
      kind === 'time'
        ? { kind: 'time', time }
        : { kind: 'place', placeId: where.placeId, on: where.on, after: where.after };

    // A distance typed here belongs to the place, the same as everywhere else
    // it is asked for — otherwise it is a field that quietly does nothing.
    const place = state.places.find((p) => p.id === where.placeId);
    if (kind === 'place' && place && where.radius !== null && where.radius !== place.radius) {
      actions.updatePlace(place.id, { radius: clampRadius(where.radius) });
    }

    const named = label.trim() || defaultLabel(when, place?.name);
    onMade(actions.addTrigger(named, when, [], { days }));
  };

  /** The sentence so far, so the choice is never made blind. */
  const line =
    kind === 'time'
      ? `${daysLabel(days)} at ${time}`
      : (placeLine(state.places, where) ?? 'Pick a place, or save the one you are standing in') +
        (placeReady(state.places, where) ? ` · ${daysLabel(days)}` : '');

  return (
    <View style={styles.root}>
      <Text style={styles.line} numberOfLines={2}>
        {line}
      </Text>

      <WhenKind
        value={kind}
        onChange={setKind}
        labels={{ time: 'A time of day', place: 'A place' }}
      />

      {kind === 'time' ? (
        <TimeField label="At" title="What time?" value={time} onChange={setTime} />
      ) : (
        <PlaceFields value={where} onChange={setWhere} />
      )}

      <DayPicker label="On" days={days} onChange={setDays} />

      <TextInput
        value={label}
        onChangeText={setLabel}
        placeholder={`Call it — “${kind === 'time' ? 'After work' : 'At the gym'}”`}
        placeholderTextColor={color.inkSoft}
        style={styles.input}
        accessibilityLabel="Name for this trigger"
      />

      <View style={styles.actions}>
        <Pressable onPress={onCancel} accessibilityRole="button" style={styles.ghost}>
          <Text style={styles.ghostText}>Cancel</Text>
        </Pressable>
        <Pressable
          onPress={save}
          disabled={!ready}
          accessibilityRole="button"
          style={[styles.primary, !ready && styles.primaryOff]}
        >
          <Text style={styles.primaryText}>Add trigger</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** A name for a trigger the user did not name, read off what it does. */
export function defaultLabel(when: TriggerWhen, placeName: string | undefined): string {
  if (when.kind === 'time') return `At ${when.time}`;
  const place = placeName ?? 'a place';
  if (when.on === 'stay') {
    // Named off the intention rather than the clock: the number lives on the
    // place and would go stale in a label the moment it was changed.
    return when.after && when.after > 0
      ? `${when.after} min after my time at ${place}`
      : `After my time at ${place}`;
  }
  const action = when.on === 'arrive' ? 'Arriving at' : 'Leaving';
  if (when.after && when.after > 0) {
    return `${when.after} min after ${action.toLowerCase()} ${place}`;
  }
  return `${action} ${place}`;
}

/**
 * What sort of place a name suggests, for one saved in passing.
 *
 * Only ever a default — the kind is a heading in a list, and the place's own
 * row is where it gets corrected. Guessing beats leaving it blank: a place
 * saved mid-question is exactly the one nobody goes back to file, and "Gym"
 * meaning the gym is not much of a leap.
 */
function guessKind(name: string): PlaceKind {
  const word = name.toLowerCase();
  if (/\b(home|flat|house|apartment)\b/.test(word)) return 'home';
  if (/\b(work|office|desk|studio)\b/.test(word)) return 'work';
  if (/\b(gym|climb|pool|court|pitch)\b/.test(word)) return 'gym';
  if (/\b(cafe|café|coffee|restaurant|canteen|kitchen)\b/.test(word)) return 'food';
  if (/\b(park|beach|trail|woods|garden)\b/.test(word)) return 'outdoors';
  return PLACE_FALLBACK;
}

const styles = StyleSheet.create({
  radiusLabel: { ...type.body, flex: 1, color: color.ink },
  radiusInput: { width: 84, textAlign: 'center' },
  radiusUnit: { ...type.small, color: color.inkSoft },
  root: {
    marginTop: 8,
    padding: 12,
    gap: 8,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  line: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.ink },
  note: { ...type.small, fontSize: 11, lineHeight: 16 },

  kinds: { flexDirection: 'row', gap: 6 },
  kind: {
    flex: 1,
    alignItems: 'center',
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingVertical: 9,
  },
  kindOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  kindText: { ...type.small, fontSize: 12, color: color.inkSoft },
  kindTextOn: { color: color.primaryInk, fontFamily: font.semibold },

  input: {
    ...type.body,
    fontSize: 14,
    backgroundColor: color.surface,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  saveRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  saveInput: { flex: 1, minWidth: 0 },
  small: {
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  smallOff: { backgroundColor: color.inkFaint },
  smallText: { ...type.button, fontSize: 13, color: color.onAccent },

  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  ghost: {
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  ghostText: { ...type.button, fontSize: 13, color: color.ink },
  primary: {
    flex: 1,
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    alignItems: 'center',
    paddingVertical: 11,
  },
  primaryOff: { backgroundColor: color.inkFaint },
  primaryText: { ...type.button, fontSize: 13, color: color.onAccent },

  pressed: { opacity: 0.7 },
});
