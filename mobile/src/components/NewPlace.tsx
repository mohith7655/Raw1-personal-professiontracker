import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card } from './primitives';
import { toast } from './Toast';
import { PLACES_SUPPORTED, findAddress, hereNow } from '../places';
import { actions } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import {
  DEFAULT_PLACE_RADIUS,
  PLACE_FALLBACK,
  PLACE_KINDS,
  PLACE_LABEL,
  type PlaceKind,
} from '../types';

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
  const [name, setName] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [kind, setKind] = React.useState<PlaceKind>(PLACE_FALLBACK);

  const save = (address: string, latitude: number, longitude: number) => {
    const place = actions.addPlace(
      name.trim() || address || 'Place',
      address,
      latitude,
      longitude,
      DEFAULT_PLACE_RADIUS,
      kind,
    );
    onSaved?.(place.id);
    setName('');
    setQuery('');
    setKind(PLACE_FALLBACK);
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
});
