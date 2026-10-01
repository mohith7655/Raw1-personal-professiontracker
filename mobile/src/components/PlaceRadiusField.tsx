import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { actions } from '../store';
import { color, font, hairline, space, type } from '../theme';
import type { Place } from '../types';
import { clampRadius } from './NewPlace';
import { toast } from './Toast';

/**
 * How close counts, edited where the fence is actually chosen.
 *
 * This is the only place in the app that asks for it. It used to be set twice
 * on the Triggers screen — once while naming a place, once per saved row — and
 * neither moment is the one where the number means anything: a radius only
 * makes sense next to the question that will fire at it. Standing in a place
 * naming it, you have no idea yet whether 50m or 500m is right.
 *
 * The value belongs to the place, not to this question, so editing it here
 * changes it everywhere the place is used. That is the intent — there is one
 * fence per place, not one per question asked at it.
 */
export function PlaceRadiusField({ place, on }: { place: Place; on: boolean }) {
  const [text, setText] = React.useState(String(place.radius));

  // Follow the store if the place changes underneath us — another question's
  // row edits the same number.
  React.useEffect(() => {
    setText(String(place.radius));
  }, [place.radius]);

  const commit = () => {
    const next = clampRadius(Number(text));
    setText(String(next));
    if (next !== place.radius) {
      actions.updatePlace(place.id, { radius: next });
      toast(`${place.name} now counts within ${next}m.`);
    }
  };

  // A small pill reading "150 m", the number the field inside it: four
  // digits wide and no wider. It was a box as wide as the web's default input
  // — twenty characters for a three-digit number — and it cut the place's own
  // name down to "The o…" (the owner's call, 30 Sep).
  return (
    <View style={[styles.pill, on && styles.pillOn]}>
      <TextInput
        value={text}
        onChangeText={setText}
        onBlur={commit}
        onSubmitEditing={commit}
        keyboardType="number-pad"
        returnKeyType="done"
        maxLength={4}
        style={[styles.input, on && styles.inkOn]}
        accessibilityLabel={`How close counts for ${place.name}, in metres`}
      />
      <Text style={[styles.unit, on && styles.inkOn]}>m</Text>
    </View>
  );
}

/** The height of the pill; its corners are half of it. */
const PILL_H = 28;

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(0.5),
    height: PILL_H,
    paddingHorizontal: space(2.5),
    borderRadius: PILL_H / 2,
    ...hairline,
    backgroundColor: color.card,
  },
  pillOn: { borderColor: color.primary },
  input: {
    ...type.small,
    // Four digits, and fixed: a field left to size itself is twenty
    // characters wide on the web.
    width: space(8),
    padding: 0,
    textAlign: 'right',
    color: color.ink,
  },
  unit: { ...type.small, color: color.inkSoft },
  inkOn: { fontFamily: font.semibold, color: color.primaryInk },
});
