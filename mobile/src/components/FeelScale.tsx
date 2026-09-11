import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, font, hairline, radius, type } from '../theme';
import { FEEL_SCALE } from '../types';

/**
 * One of the two scales, as five faces.
 *
 * Faces rather than numbers because the question is not arithmetic — nobody
 * holds a considered opinion about whether today was a 3 or a 4, but everyone
 * recognises their own face in a row of five. The number is what gets stored;
 * the face is what gets asked.
 *
 * Tapping the chosen face again clears it. An answer given by accident needs a
 * way back that is not picking a different lie, and there is no other way to
 * un-answer a control that has no empty state.
 */
export function FeelScale({
  label,
  faces,
  words,
  value,
  onChange,
}: {
  label: string;
  faces: string[];
  words: string[];
  /** 1–5, or undefined when unanswered. */
  value: number | undefined;
  onChange: (next: number | undefined) => void;
}) {
  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.word}>{value ? words[value - 1] : 'Not said'}</Text>
      </View>

      <View style={styles.row}>
        {FEEL_SCALE.map((step) => {
          const on = value === step;
          return (
            <Pressable
              key={step}
              onPress={() => onChange(on ? undefined : step)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${label}: ${words[step - 1]}`}
              style={({ pressed }) => [
                styles.face,
                on && styles.faceOn,
                pressed && styles.pressed,
              ]}
            >
              {/* Dimmed rather than hidden when another is chosen: the scale
                  has to stay readable as a scale, or changing your mind means
                  guessing where the other faces were. */}
              <Text style={[styles.emoji, value !== undefined && !on && styles.faded]}>
                {faces[step - 1]}
              </Text>
              {/* The word under the face, not only in the header.
                  A picture says which end of the scale it is on and not which
                  step it is: told they picked "High", nobody can point at the
                  monkey that meant it. The header still names the answer; this
                  names the options, which is the half that was missing. */}
              <Text
                numberOfLines={1}
                style={[
                  styles.faceWord,
                  on && styles.faceWordOn,
                  value !== undefined && !on && styles.faded,
                ]}
              >
                {words[step - 1]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  label: { ...type.eyebrow, color: color.inkFaint },
  word: { ...type.small, fontFamily: font.semibold, color: color.primaryInk },

  row: { flexDirection: 'row', gap: 6 },
  face: {
    // Padding rather than a square: the tile is now as tall as what is in it,
    // and a fixed aspect ratio would crop the word off the bottom on a narrow
    // phone where five tiles across are not five tiles tall.
    flex: 1,
    minHeight: 52,
    paddingVertical: 7,
    gap: 1,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceOn: { borderColor: color.primary, borderWidth: 2, backgroundColor: color.primaryFixed },
  emoji: { fontSize: 24 },
  faceWord: { ...type.small, fontSize: 9, lineHeight: 12, color: color.inkSoft },
  faceWordOn: { fontFamily: font.semibold, color: color.primaryInk },
  faded: { opacity: 0.35 },
  pressed: { opacity: 0.7 },
});
