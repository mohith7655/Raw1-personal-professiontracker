import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card } from './primitives';
import { TagRow } from './TagRow';
import { toast } from './Toast';
import { PLACES_SUPPORTED, findAddress, hereNow } from '../places';
import { actions, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import {
  DEFAULT_PLACE_RADIUS,
  MAX_PLACE_STARS,
  MIN_STAY_MINUTES,
  PLACE_FALLBACK,
  PLACE_KINDS,
  PLACE_LABEL,
  STAY_PRESETS,
  TAG_COLORS,
  categoriesOf,
  clampStars,
  clampStay,
  tagsIn,
  type PlaceKind,
} from '../types';
import { spanLabel } from '../lib/triggers';

export const MIN_RADIUS = 50;
export const MAX_RADIUS = 5000;

export function clampRadius(metres: number): number {
  if (!Number.isFinite(metres) || metres <= 0) return DEFAULT_PLACE_RADIUS;
  return Math.round(Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, metres)));
}

/**
 * Naming a place: what to call it and what sort it is.
 *
 * How close counts is deliberately not asked here. A radius is a number you
 * cannot guess standing still — it is a guess until you have walked the edge
 * and watched whether the phone noticed — and asking for it at the moment
 * someone is naming a place put the hardest field in the way of the easiest
 * one. It is set where the fence is actually chosen: on the question that
 * fires at it. New places take `DEFAULT_PLACE_RADIUS` until then.
 *
 * Lifted out of the Triggers screen so the check-in can offer it too. It was
 * only ever reachable from settings, which is the wrong moment for it — the
 * time you know a place is worth saving is the moment you are standing in it
 * answering a question about it, not an evening spent configuring geofences.
 * Both callers get the same card, and a place saved from either shows up in
 * the other; nothing here knows or cares which screen it is on.
 */
export function NewPlace({
  onSaved,
  compact = false,
}: {
  onSaved?: (placeId: string) => void;
  /**
   * Drops the card's own chrome, for a caller that already supplies it.
   *
   * The check-in nests this inside a question block that has its own frame,
   * and a card inside a card reads as two things rather than one.
   */
  compact?: boolean;
}) {
  const state = useStore();

  const [name, setName] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [kind, setKind] = React.useState<PlaceKind>(PLACE_FALLBACK);
  const [stars, setStars] = React.useState<number | undefined>(undefined);
  /**
   * Tags chosen before the place exists, held here until it does.
   *
   * The expanded row on the Triggers screen files a place by toggling tags
   * straight onto it, which this cannot do — there is no id to toggle against
   * until the address comes back. So the choice is kept on the form and
   * written with the rest of it in `save`, and the row and the form still put
   * the same tags on the same place.
   */
  const [tagIds, setTagIds] = React.useState<string[]>([]);

  /**
   * Place tags, and the headings they file under.
   *
   * The same two lists the Triggers screen hands its own `TagRow`: places have
   * their own vocabulary, so a tag written for a question is not offered here
   * and vice versa — see `tagsIn`.
   */
  const placeTags = tagsIn(state.tags, 'place');
  const placeCategories = categoriesOf(placeTags);

  const save = (address: string, latitude: number, longitude: number) => {
    const place = actions.addPlace(
      name.trim() || address || 'Place',
      address,
      latitude,
      longitude,
      DEFAULT_PLACE_RADIUS,
      kind,
    );
    // Written as a second edit rather than a seventh positional argument to
    // `addPlace`, which is already at six and reads worse with every one.
    //
    // No stay here. How long you mean to be somewhere is asked beside the
    // question that waits on it — see `PlaceStayField` on the Questions
    // screen. Standing in a doorway naming the place, there is nothing yet to
    // time it for.
    const rated = clampStars(stars);
    // Filtered against the tags that exist right now: one chosen here and
    // deleted from the Tags screen before the address came back would
    // otherwise be saved as an id pointing at nothing.
    const filed = tagIds.filter((id) => state.tags.some((tag) => tag.id === id));
    if (rated !== undefined || filed.length > 0) {
      actions.updatePlace(place.id, {
        ...(rated !== undefined ? { rating: rated } : {}),
        ...(filed.length > 0 ? { tagIds: filed } : {}),
      });
    }
    onSaved?.(place.id);
    setName('');
    setQuery('');
    setKind(PLACE_FALLBACK);
    setStars(undefined);
    setTagIds([]);
    toast(`Saved ${place.name} under ${PLACE_LABEL[kind]}.`);
  };

  const useHere = async () => {
    if (!name.trim()) return toast('Give the place a name first.');
    setBusy(true);
    const at = await hereNow();
    setBusy(false);
    if (!at) return toast('No location fix. Allow location, then try again outdoors.');
    save('', at.latitude, at.longitude);
  };

  const search = async () => {
    const wanted = query.trim();
    if (!name.trim()) return toast('Give the place a name first.');
    if (wanted.length < 3) return;
    setBusy(true);
    const hits = await findAddress(wanted);
    setBusy(false);
    if (hits.length === 0) return toast('Nothing found for that. Try a fuller address.');
    save(hits[0].address, hits[0].latitude, hits[0].longitude);
  };

  const Frame = compact ? View : Card;

  return (
    <Frame style={compact ? styles.bare : styles.newPlace}>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="What do you call it? “Gym”, “Office”"
        placeholderTextColor={color.inkFaint}
        style={styles.nameInput}
        accessibilityLabel="Name for this place"
      />

      <KindStrip name={name.trim() || 'This place'} value={kind} onChange={setKind} />

      <Text style={styles.stayHead}>WHAT I MAKE OF IT</Text>
      <StarStrip name={name.trim() || 'This place'} value={stars} onChange={setStars} />

      {/* Asked while the place is being named rather than only afterwards.
          Filing is a thought you have about somewhere at the moment you decide
          it is worth saving — coming back to an expanded row later to say the
          gym is under Health is the same work, done twice, and mostly not done
          at all. Same tags, same headings and same new-tag box as the row on
          the Triggers screen; the only difference is that this one has no
          place to write to yet. */}
      <Text style={styles.stayHead}>TAGS ON THIS PLACE</Text>
      <TagRow
        tags={placeTags}
        categories={placeCategories}
        chosen={tagIds}
        onToggle={(tagId) =>
          setTagIds((was) =>
            was.includes(tagId) ? was.filter((id) => id !== tagId) : [...was, tagId],
          )
        }
      />

      <Pressable
        onPress={() => void useHere()}
        disabled={busy || !PLACES_SUPPORTED}
        accessibilityRole="button"
        accessibilityLabel="Save this place where I am now"
        style={[styles.primaryBtn, (busy || !PLACES_SUPPORTED) && styles.primaryBtnOff]}
      >
        {busy ? (
          <ActivityIndicator color={color.onAccent} />
        ) : (
          <Text style={styles.primaryBtnText}>Use where I am now</Text>
        )}
      </Pressable>

      <View style={styles.newQuestion}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="…or search an address"
          placeholderTextColor={color.inkFaint}
          onSubmitEditing={() => void search()}
          style={[styles.nameInput, styles.newQuestionInput]}
          accessibilityLabel="Search for an address"
        />
        <Pressable
          onPress={() => void search()}
          disabled={busy || query.trim().length < 3}
          accessibilityRole="button"
          accessibilityLabel="Find this address"
          style={[styles.smallButton, (busy || query.trim().length < 3) && styles.smallButtonOff]}
        >
          <Text style={styles.smallButtonText}>Find</Text>
        </Pressable>
      </View>
    </Frame>
  );
}

export function KindStrip({
  name,
  value,
  onChange,
}: {
  name: string;
  value: PlaceKind;
  onChange: (kind: PlaceKind) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.pickStrip}
      keyboardShouldPersistTaps="handled"
    >
      {PLACE_KINDS.map((kind) => {
        const on = value === kind;
        return (
          <Pressable
            key={kind}
            onPress={() => onChange(kind)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${name} is a ${PLACE_LABEL[kind]}`}
            style={[styles.routineChip, on && styles.routineChipOn]}
          >
            <Text style={[styles.routineChipText, on && styles.routineChipTextOn]}>
              {PLACE_LABEL[kind]}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** What each score means, said in words so the strip is not five silent shapes. */
const STAR_WORDS = ['Poor', 'Fair', 'Good', 'Great', 'Favourite'];

/**
 * What you make of a place, one star to five.
 *
 * Tapping the star a place already has clears the rating rather than setting
 * the same one again. Every scale like this needs a way back to "no opinion",
 * and a separate clear button beside five stars is more chrome than the
 * control itself — where tapping the lit star to put it out is the gesture
 * people already try.
 *
 * The word beside the stars is not decoration. Four stars out of five is a
 * number anyone can read and nobody can calibrate; "Great" is what it was for.
 */
export function StarStrip({
  name,
  value,
  onChange,
}: {
  /** What the place is called, for the labels a screen reader reads out. */
  name: string;
  /** One to five, or undefined for a place with no opinion on it. */
  value?: number;
  onChange: (stars: number | undefined) => void;
}) {
  const rated = clampStars(value);
  return (
    <View style={styles.starRow}>
      <View style={styles.stars}>
        {Array.from({ length: MAX_PLACE_STARS }, (_, i) => i + 1).map((star) => {
          const lit = rated !== undefined && star <= rated;
          return (
            <Pressable
              key={star}
              onPress={() => onChange(rated === star ? undefined : star)}
              hitSlop={6}
              accessibilityRole="radio"
              accessibilityState={{ selected: rated === star }}
              accessibilityLabel={
                rated === star
                  ? `Clear the rating on ${name}`
                  : `Rate ${name} ${star} out of ${MAX_PLACE_STARS}`
              }
            >
              <Text style={[styles.star, lit && styles.starLit]}>{lit ? '★' : '☆'}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.starWord}>
        {rated === undefined ? 'Not rated' : STAR_WORDS[rated - 1]}
      </Text>
    </View>
  );
}

/**
 * How long you mean to stay, for one place.
 *
 * Presets and a box, because the two answer different halves of the same
 * question. The chips are every stay anyone routinely means — half an hour, an
 * hour, an afternoon — and cover the case where the point is to decide
 * quickly. The box is for the stay that is none of those, which is the reason
 * the strip can stay short instead of trying to list every number.
 *
 * `No timer` is first and is a real answer, not an empty state: most places
 * are somewhere you go, not somewhere you are spending a measured amount of
 * time in, and the row has to be able to say so.
 *
 * What is typed is committed as it is typed and only pulled into range when
 * the field is left. Clamping per keystroke means someone reaching for 45
 * watches a 4 become a 5 under their thumb — the same reason the radius field
 * beside it takes what it is given and settles up later.
 */
export function StayStrip({
  name,
  value,
  onChange,
}: {
  /** What the place is called, for the sentence underneath. */
  name: string;
  /** Minutes, or undefined for a place that is not timed. */
  value?: number;
  onChange: (minutes: number | undefined) => void;
}) {
  // Seeded only from a stay the chips cannot say, so choosing 30m does not
  // leave a stale "40" sitting in the box next to it.
  const [typed, setTyped] = React.useState(
    value !== undefined && !STAY_PRESETS.includes(value) ? String(value) : '',
  );

  const pick = (minutes: number | undefined) => {
    setTyped('');
    onChange(minutes);
  };

  return (
    <View style={styles.stay}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pickStrip}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={() => pick(undefined)}
          accessibilityRole="radio"
          accessibilityState={{ selected: value === undefined }}
          accessibilityLabel={`Do not time how long I spend at ${name}`}
          style={[styles.routineChip, value === undefined && styles.routineChipOn]}
        >
          <Text style={[styles.routineChipText, value === undefined && styles.routineChipTextOn]}>
            No timer
          </Text>
        </Pressable>

        {STAY_PRESETS.map((minutes) => {
          const on = value === minutes;
          return (
            <Pressable
              key={minutes}
              onPress={() => pick(minutes)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Spend ${spanLabel(minutes)} at ${name}`}
              style={[styles.routineChip, on && styles.routineChipOn]}
            >
              <Text style={[styles.routineChipText, on && styles.routineChipTextOn]}>
                {spanLabel(minutes)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.stayRow}>
        <Text style={styles.stayLabel}>Or set your own</Text>
        <TextInput
          value={typed}
          onChangeText={(text) => {
            const digits = text.replace(/[^0-9]/g, '').slice(0, 4);
            setTyped(digits);
            onChange(digits === '' ? undefined : Number(digits));
          }}
          onEndEditing={() => {
            const settled = clampStay(typed === '' ? undefined : Number(typed));
            setTyped(settled === undefined ? '' : String(settled));
            onChange(settled);
          }}
          keyboardType="number-pad"
          placeholder="mins"
          placeholderTextColor={color.inkFaint}
          style={styles.stayInput}
          accessibilityLabel={`Minutes to spend at ${name}`}
        />
        <Text style={styles.stayUnit}>min</Text>
      </View>

      <Text style={styles.stayNote}>
        {value === undefined
          ? `${name} is not timed — arriving starts nothing, and a question set to ask after your time here has nothing to wait for.`
          : `Getting to ${name} starts the clock. ${spanLabel(clampStay(value) ?? MIN_STAY_MINUTES)} later the phone says your time is up — along with any question set to ask after your time here — and leaving before that calls both off.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  newPlace: { padding: 16, gap: 12, borderRadius: radius.xl, backgroundColor: color.card },
  bare: { gap: 12 },
  nameInput: {
    ...type.body,
    fontFamily: font.semibold,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: color.surface,
    color: color.ink,
  },
  primaryBtn: {
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnOff: { opacity: 0.4 },
  primaryBtnText: { ...type.button, color: color.onAccent, fontSize: 14 },
  newQuestion: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  newQuestionInput: { flex: 1 },
  smallButton: {
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  smallButtonOff: { backgroundColor: color.inkFaint },
  smallButtonText: { ...type.button, fontSize: 12, color: color.onAccent },
  pickStrip: { gap: 6, marginVertical: 4 },
  routineChip: {
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  routineChipOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  routineChipText: { ...type.small, fontSize: 11, color: color.inkSoft },
  routineChipTextOn: { fontFamily: font.semibold, color: color.primaryInk },

  stayHead: { ...type.small, fontSize: 10, fontFamily: font.semibold, color: color.inkFaint, letterSpacing: 0.6 },
  starRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stars: { flexDirection: 'row', gap: 4 },
  star: { fontSize: 22, color: color.inkFaint, lineHeight: 26 },
  starLit: { color: color.primary },
  starWord: { ...type.small, fontSize: 11, color: color.inkSoft },
  stay: { gap: 6 },
  stayRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stayLabel: { ...type.small, fontSize: 11, color: color.inkSoft, flex: 1 },
  stayInput: {
    ...type.body,
    fontSize: 14,
    fontFamily: font.semibold,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 72,
    textAlign: 'right',
    backgroundColor: color.surface,
    color: color.ink,
  },
  stayUnit: { ...type.small, fontSize: 11, color: color.inkSoft },
  stayNote: { ...type.small, fontSize: 11, color: color.inkSoft },
});
