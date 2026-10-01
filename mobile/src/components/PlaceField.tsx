import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  captureEntryLocation,
  placeAt,
  type EntryPlace,
  type PendingEntryLocation,
} from '../lib/entryLocation';
import { kindOfPlace } from '../lib/placeKinds';
import { CAN_LOCATE } from '../places';
import { useStore } from '../store';
import { color, hairline, layout, space, type } from '../theme';
import { PLACE_KINDS, type Place } from '../types';
import { BottomSheet } from './BottomSheet';
import { CrossGlyph } from './CrossGlyph';
import { FilterRail } from './FilterRail';
import { GearGlyph } from './GearGlyph';
import { HereGlyph } from './HereGlyph';
import { LocationGlyph } from './LocationGlyph';
import { MapGlyph } from './MapGlyph';
import { NewPlace } from './NewPlace';
import { PlaceGlyph } from './PlaceGlyph';
import { PlacePicker } from './PlacePicker';
import { toast } from './Toast';
import { useKeyboardHeight } from './useKeyboardHeight';

/** A chip's height; its corners are half of it. */
const CHIP = space(8);
/** The chips start under the pill, past the pin and its gap. */
const UNDER_PILL = space(7);
/** The most of the uncovered screen the new-place sheet may take. */
const TALLEST = 0.9;

/** Home, work and the gym ahead of the places an entry once happened to be at. */
const byKind = (a: Place, b: Place) =>
  PLACE_KINDS.indexOf(kindOfPlace(a)) - PLACE_KINDS.indexOf(kindOfPlace(b));

/**
 * Where an entry happened: one line to say it, and the places to say it with.
 *
 * Laid out as Samsung's reminder lays it out, the owner's reference (1 Oct):
 * a pin and a "Pick a place" pill, and under it the saved places as chips —
 * Home, Gym — then Current location, Custom, and a cog. The pill and Custom
 * both open a map (`PlacePicker`): the pill because it is the line's own
 * door, Custom because the row is where the eye goes looking for "somewhere
 * else" — the owner's call (2 Oct), after a row with no way to a map on it.
 * A saved place's chip is the place in one tap. Every entry form that takes
 * a location draws this, so there is one way to put a place on an entry.
 *
 * It replaced a pin that took a GPS fix the moment it was pressed and nothing
 * else, in three forms each with its own copy of the code. That could only
 * ever say "here": an entry about lunch written on the bus home was filed at
 * the bus stop, and a saved place could not be chosen at all, only stood in.
 *
 * Two lines with different lives. The first is the fact — what the entry is
 * at — and stays whenever there is one, so the form always says it back. The
 * chips under it are the offer, shown while the form's own pin is open
 * (`choosing`) and folded away once a place is taken. With neither, nothing
 * draws: a "Pick a place" nobody asked for is a form describing itself.
 */
export function PlaceField({
  value,
  onChange,
  choosing,
  onChoosing,
}: {
  value: EntryPlace | null;
  onChange: (next: EntryPlace | null) => void;
  /** Whether the saved places are on offer — the form's pin toggles this. */
  choosing: boolean;
  onChoosing: (open: boolean) => void;
}) {
  const state = useStore();
  const insets = useSafeAreaInsets();
  const { height: viewport } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  const [locating, setLocating] = React.useState(false);
  const [mapping, setMapping] = React.useState(false);
  const [adding, setAdding] = React.useState(false);

  /**
   * A point inside a saved place's own radius is that place; any other is
   * held as a coordinate and saved with its entry — see `saveEntryLocation`.
   */
  const take = (at: PendingEntryLocation, unnamed: string) => {
    const known = placeAt(state.places, at);
    onChange(known ? { id: known.id, label: known.name } : { pending: at, label: at.address ?? unnamed });
    onChoosing(false);
  };

  const here = async () => {
    if (locating) return;
    setLocating(true);
    try {
      const at = await captureEntryLocation();
      if (!at) {
        toast('No location fix. Allow location, then try again outdoors.');
        return;
      }
      take(at, 'Current location');
    } finally {
      setLocating(false);
    }
  };

  if (!choosing && !value) return null;

  const chosenId = value && 'id' in value ? value.id : undefined;
  const at = value
    ? 'id' in value
      ? state.places.find((place) => place.id === value.id)
      : value.pending
    : undefined;
  const places = [...state.places].sort(byKind);

  return (
    <View style={styles.root}>
      <View style={styles.line}>
        <LocationGlyph size={20} tint={value ? color.primaryInk : color.inkSoft} />
        <Pressable
          onPress={() => setMapping(true)}
          accessibilityRole="button"
          accessibilityLabel={
            value ? `At ${value.label} — pick another place on the map` : 'Pick a place on the map'
          }
          style={({ pressed }) => [styles.pick, !!value && styles.pickSet, pressed && styles.pressed]}
        >
          <Text numberOfLines={1} style={[styles.pickText, !!value && styles.pickTextSet]}>
            {value?.label ?? 'Pick a place'}
          </Text>
        </Pressable>
        {value && (
          <Pressable
            onPress={() => onChange(null)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Clear the location ${value.label}`}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <CrossGlyph size={18} tint={color.inkSoft} />
          </Pressable>
        )}
      </View>

      {choosing && (
        <View style={styles.offer}>
          <FilterRail bare>
            {places.map((place) => {
              const on = place.id === chosenId;
              return (
                <Pressable
                  key={place.id}
                  onPress={() => {
                    onChange({ id: place.id, label: place.name });
                    onChoosing(false);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`At ${place.name}`}
                  style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}
                >
                  <PlaceGlyph kind={kindOfPlace(place)} color={on ? color.primaryInk : color.inkSoft} />
                  <Text numberOfLines={1} style={[styles.chipText, on && styles.chipTextOn]}>
                    {place.name}
                  </Text>
                </Pressable>
              );
            })}
            {/* Only where the device can be asked — see `CAN_LOCATE`. */}
            {CAN_LOCATE && (
              <Pressable
                onPress={() => void here()}
                disabled={locating}
                accessibilityRole="button"
                accessibilityLabel={locating ? 'Finding your current location' : 'Use your current location'}
                style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
              >
                <HereGlyph size={16} tint={locating ? color.primaryInk : color.inkSoft} />
                <Text style={styles.chipText}>{locating ? 'Finding…' : 'Current location'}</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => setMapping(true)}
              accessibilityRole="button"
              accessibilityLabel="Choose a place on the map"
              style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
            >
              <MapGlyph size={16} tint={color.inkSoft} />
              <Text style={styles.chipText}>Custom</Text>
            </Pressable>
            <Pressable
              onPress={() => setAdding(true)}
              accessibilityRole="button"
              accessibilityLabel="Save a new place"
              style={({ pressed }) => [styles.chip, styles.gear, pressed && styles.pressed]}
            >
              <GearGlyph size={16} tint={color.inkSoft} />
            </Pressable>
          </FilterRail>
        </View>
      )}

      {mapping && (
        <PlacePicker
          start={at ? { latitude: at.latitude, longitude: at.longitude } : undefined}
          onPick={(picked) => {
            setMapping(false);
            take(picked, 'Pinned place');
          }}
          onClose={() => setMapping(false)}
        />
      )}

      {/* Over the form rather than instead of it: leaving a half-written
          entry to go and name the gym would lose the entry. The new place
          joins the chips; choosing it is still a tap, since a place can be
          named from anywhere — an address searched from the office is not
          where this entry happened. */}
      {adding && (
        <BottomSheet
          onClose={() => setAdding(false)}
          closeLabel="Close the new place"
          sheetStyle={[
            styles.sheet,
            {
              paddingBottom: Math.max(insets.bottom, space(3)) + space(2),
              marginBottom: keyboard,
              maxHeight: Math.round(Math.max(viewport - keyboard, space(60)) * TALLEST),
            },
          ]}
        >
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.sheetBody}>
            <NewPlace compact onSaved={() => setAdding(false)} />
          </ScrollView>
        </BottomSheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space(1.5), paddingVertical: space(1) },
  line: { flexDirection: 'row', alignItems: 'center', gap: layout.controlGap },
  pick: {
    flexShrink: 1,
    height: CHIP,
    justifyContent: 'center',
    paddingHorizontal: space(3.5),
    borderRadius: CHIP / 2,
    backgroundColor: color.sunken,
  },
  pickSet: { backgroundColor: color.primaryFixed },
  pickText: { ...type.button, color: color.ink },
  pickTextSet: { color: color.primaryInk },
  offer: { marginLeft: UNDER_PILL },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    height: CHIP,
    paddingHorizontal: space(3),
    borderRadius: CHIP / 2,
    ...hairline,
    backgroundColor: color.card,
  },
  chipOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  chipText: { ...type.small, color: color.ink },
  chipTextOn: { color: color.primaryInk },
  /** The cog alone: a circle rather than a pill. */
  gear: { width: CHIP, paddingHorizontal: 0, justifyContent: 'center' },
  sheet: { paddingHorizontal: layout.pageGutter },
  sheetBody: { flexGrow: 0 },
  pressed: { opacity: 0.75 },
});
