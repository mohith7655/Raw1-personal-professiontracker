import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card } from './primitives';
import { AfterFiling } from './AfterFiling';
import { EntryFiling } from './EntryFiling';
import { FilterRail } from './FilterRail';
import { PlaceGlyph } from './PlaceGlyph';
import { toast } from './Toast';
import { CAN_LOCATE, findAddress, hereNow } from '../places';
import { actions, useStore } from '../store';
import { color, font, hairline, radius, space, type } from '../theme';
import {
  DEFAULT_PLACE_RADIUS,
  MAX_PLACE_STARS,
  PLACE_KINDS,
  PLACE_LABEL,
  STAY_PRESETS,
  clampStars,
  clampStay,
  type PlaceKind,
} from '../types';
import { isFiled } from '../lib/filing';
import { kindFromName } from '../lib/placeKinds';
import { spanLabel } from '../lib/triggers';
import { VoiceField } from './VoiceField';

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
  /**
   * The kind tapped, or undefined while the name is left to suggest one.
   *
   * Typing "Beach walk" lights the tree without being asked, so the place
   * lands under its kind on the Places menu rather than under Other with the
   * rest; a tap on any kind, Other included, is kept over the guess.
   */
  const [kind, setKind] = React.useState<PlaceKind | undefined>(undefined);
  const kindNow = kind ?? kindFromName(name);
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

  const save = (address: string, latitude: number, longitude: number) => {
    const place = actions.addPlace(
      name.trim() || address || 'Place',
      address,
      latitude,
      longitude,
      DEFAULT_PLACE_RADIUS,
      kindNow,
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
    setKind(undefined);
    setStars(undefined);
    setTagIds([]);
    toast(`Saved ${place.name} under ${PLACE_LABEL[kindNow]}.`);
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
      <EntryFiling scope="place" tagIds={tagIds} onChange={setTagIds} />
      {/* Everything after the filing, faded until it is filed. */}
      <AfterFiling filed={isFiled(state, tagIds, 'place')} style={styles.bare}>
      <VoiceField
        value={name}
        onChangeText={setName}
        placeholder="What do you call it? “Gym”, “Office”"
        placeholderTextColor={color.inkFaint}
        boxed
        style={styles.nameInput}
        accessibilityLabel="Name for this place"
      />

      <KindStrip name={name.trim() || 'This place'} value={kindNow} onChange={setKind} />

      <Text style={styles.stayHead}>WHAT I MAKE OF IT</Text>
      <StarStrip name={name.trim() || 'This place'} value={stars} onChange={setStars} />

      <Pressable
        onPress={() => void useHere()}
        disabled={busy || !CAN_LOCATE}
        accessibilityRole="button"
        accessibilityLabel="Save this place where I am now"
        style={[styles.primaryBtn, (busy || !CAN_LOCATE) && styles.primaryBtnOff]}
      >
        {busy ? (
          <ActivityIndicator color={color.onAccent} />
        ) : (
          <Text style={styles.primaryBtnText}>Use where I am now</Text>
        )}
      </Pressable>

      <View style={styles.newQuestion}>
        <VoiceField
          value={query}
          onChangeText={setQuery}
          placeholder="…or search an address"
          placeholderTextColor={color.inkFaint}
          onSubmitEditing={() => void search()}
          boxed
          rowStyle={styles.newQuestionInput}
          style={styles.nameInput}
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
      </AfterFiling>
    </Frame>
  );
}

/**
 * What sort of place it is: a mark for each kind, and the chosen one's word.
 *
 * Marks rather than eight words (RULES "Icons first, minimal text"): a row of
 * Home Work Gym Food… ran off the card and was read word by word, where a
 * house and a dumbbell are seen. The chosen kind says its name, so the strip
 * still says what was picked; the others say theirs on their labels.
 */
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
    <FilterRail bare>
      {PLACE_KINDS.map((kind) => {
        const on = value === kind;
        return (
          <Pressable
            key={kind}
            onPress={() => onChange(kind)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`Mark ${name} as ${PLACE_LABEL[kind]}`}
            style={[styles.routineChip, styles.kindChip, on && styles.routineChipOn]}
          >
            <PlaceGlyph kind={kind} color={on ? color.primaryInk : color.inkSoft} />
            {on && (
              <Text style={[styles.routineChipText, styles.routineChipTextOn]}>{PLACE_LABEL[kind]}</Text>
            )}
          </Pressable>
        );
      })}
    </FilterRail>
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
  /** What the place is called, for the chips' labels. */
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

  const own = typed !== '';

  return (
    <View style={styles.stay}>
      {/* Chips alone: the caller puts the word Stay in front. It had a
          heading, a second row reading "Or set your own", and a paragraph on
          what a stay starts — see RULES "Icons first, minimal text". */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.stayRail}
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
            Off
          </Text>
        </Pressable>

        {STAY_PRESETS.map((minutes) => {
          const on = !own && value === minutes;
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
        {/* Any other stay, typed into the last chip itself. */}
        <View style={[styles.routineChip, styles.stayField, own && styles.routineChipOn]}>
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
            placeholder="…"
            placeholderTextColor={color.inkFaint}
            style={[styles.stayInput, own && styles.routineChipTextOn]}
            accessibilityLabel={`Minutes to spend at ${name}`}
          />
          <Text style={[styles.routineChipText, own && styles.routineChipTextOn]}>m</Text>
        </View>
      </ScrollView>
    </View>
  );
}

/** A kind chip's height. */
const KIND_CHIP = space(8);

const styles = StyleSheet.create({
  newPlace:{ padding: 16, gap: 12, borderRadius: radius.xl, backgroundColor: color.card },
  bare: { gap: 12 },
  nameInput: { ...type.body, fontFamily: font.semibold, color: color.ink },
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
  /** A kind's chip: one height whether it holds a mark alone or a mark and its word. */
  kindChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1.5),
    height: KIND_CHIP,
    // Half the height rather than `radius.full`, which Android release builds drop.
    borderRadius: KIND_CHIP / 2,
    paddingVertical: 0,
  },

  stayHead: { ...type.small, fontSize: 10, fontFamily: font.semibold, color: color.inkFaint, letterSpacing: 0.6 },
  starRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stars: { flexDirection: 'row', gap: 4 },
  star: { fontSize: 22, color: color.inkFaint, lineHeight: 26 },
  starLit: { color: color.primary },
  starWord: { ...type.small, fontSize: 11, color: color.inkSoft },
  stay: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  stayRail: { flex: 1 },
  /** The last chip, holding a field instead of a word. */
  stayField: { flexDirection: 'row', alignItems: 'center', gap: space(0.5), paddingVertical: 0 },
  stayInput: {
    ...type.small,
    // Fixed: a field left to size itself is twenty characters wide on the web.
    width: space(8),
    paddingVertical: space(1.5),
    paddingHorizontal: 0,
    textAlign: 'right',
    color: color.inkSoft,
  },
});
