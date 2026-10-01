import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, font, space, type } from '../theme';
import { FEEL_SCALE } from '../types';
import { CrossGlyph } from './CrossGlyph';

/**
 * One of the two scales, as five faces on one line.
 *
 * Faces rather than numbers because the question is not arithmetic — nobody
 * holds a considered opinion about whether today was a 3 or a 4, but everyone
 * recognises their own face in a row of five. The number is what gets stored;
 * the face is what gets asked.
 *
 * Once a face is chosen the other four go, and the one left names itself
 * ("😐 Okay"). The row was five bordered tiles, each with its word under it,
 * and every other face stayed on screen dimmed after an answer — the owner's
 * call was that a settled answer should look settled, and five tiles a scale
 * made two scales the tallest thing on a sheet. The word the tiles carried is
 * not lost: it is on the answer, where "which step did I pick?" is asked, and
 * on every face's accessibility label.
 *
 * Tapping the answer (it carries a ✕ to say so) takes it back, and the five
 * return. That is both the way
 * to change your mind and the way to un-answer by accident — there is no other
 * way to empty a control that has no empty state.
 */
export function FeelScale({
  label,
  faces,
  words,
  value,
  onChange,
  inline = false,
}: {
  label: string;
  faces: string[];
  words: string[];
  /** 1–5, or undefined when unanswered. */
  value: number | undefined;
  onChange: (next: number | undefined) => void;
  /** Two already-set scales can share a line when their answer pills are compact. */
  inline?: boolean;
}) {
  return (
    <View style={[styles.root, inline && styles.rootInline]}>
      <Text style={[styles.label, inline && styles.labelInline]} numberOfLines={1}>
        {label}
      </Text>

      {value !== undefined ? (
        <Pressable
          onPress={() => onChange(undefined)}
          accessibilityRole="radio"
          accessibilityState={{ selected: true }}
          accessibilityLabel={`${label}: ${words[value - 1]}`}
          accessibilityHint="Takes the answer back, to choose again"
          hitSlop={6}
          style={({ pressed }) => [styles.answer, inline && styles.answerInline, pressed && styles.pressed]}
        >
          <Text style={styles.answerFace}>{faces[value - 1]}</Text>
          <Text style={[styles.answerWord, inline && styles.answerWordInline]} numberOfLines={1}>
            {words[value - 1]}
          </Text>
          {/* Says the answer comes off. Without it the pill read as a
              settled label, and nothing hinted that tapping it brings the
              five faces back. The whole pill is the target, not only this. */}
          <CrossGlyph size={16} tint={color.primaryInk} />
        </Pressable>
      ) : (
        <View style={styles.faces}>
          {FEEL_SCALE.map((step) => (
            <Pressable
              key={step}
              onPress={() => onChange(step)}
              accessibilityRole="radio"
              accessibilityState={{ selected: false }}
              accessibilityLabel={`${label}: ${words[step - 1]}`}
              style={({ pressed }) => [styles.face, pressed && styles.facePressed]}
            >
              <Text style={styles.faceText}>{faces[step - 1]}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** A face's tap target: a circle, with the glyph set well inside it. */
const FACE = 36;
const ANSWER = 32;

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: space(2), minHeight: FACE },
  /** The selected pills fit together; the full five-face choices keep their roomy row. */
  rootInline: { flex: 1, minWidth: 0, gap: space(1) },
  // Wide enough for "Energy" and "How was it" to line their faces up.
  label: { ...type.eyebrow, color: color.inkFaint, width: 72 },
  labelInline: { width: 42 },

  faces: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space(1) },
  face: {
    width: FACE,
    height: FACE,
    borderRadius: FACE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  facePressed: { backgroundColor: color.sunken },
  faceText: { fontSize: 20, lineHeight: 26 },

  /** The answer: its face, its word and its ✕, on the accent's own fill. */
  answer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    height: ANSWER,
    paddingLeft: space(2),
    paddingRight: space(2),
    borderRadius: ANSWER / 2,
    backgroundColor: color.primaryFixed,
  },
  answerInline: { flex: 1, minWidth: 0, gap: space(1), paddingHorizontal: space(1) },
  answerFace: { fontSize: 17, lineHeight: 22 },
  answerWord: { ...type.small, fontFamily: font.semibold, color: color.primaryInk },
  answerWordInline: { flexShrink: 1 },
  pressed: { opacity: 0.75 },
});
