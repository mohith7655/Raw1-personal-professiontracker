import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { color, font, solid, type } from '../theme';
import { hashed, type Tag } from '../types';
import { TagGlyph } from './TagGlyph';

/**
 * A category or a label as it is read, rather than as it is chosen.
 *
 * The two are drawn differently on purpose, and the same way everywhere. A
 * category is a solid pill in its own colour, its icon and bare word in white:
 * it is the one thing on a row that says where the entry belongs, and a row
 * scanned for "Work" should find it before reading anything. A label is its
 * icon and its hashed word in its own colour with nothing behind them — there
 * can be several on a row, and a row of filled pills is a row of badges
 * competing with the words they sit on.
 *
 * One component because it was four copies — the question row, the timeline
 * row, the picker and the template row each drew the glyph and the word by
 * hand, at three sizes and two weights, and the template row had lost the
 * glyph altogether.
 *
 * `children` sit inside, after the word — the ✕ on a chosen category, which
 * belongs on the pill it takes off.
 */
export function TagWord({
  tag,
  heading = false,
  size = 11,
  style,
  accessibilityLabel,
  children,
}: {
  tag: Tag;
  /** A category: filled, and named without the hash. */
  heading?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  children?: React.ReactNode;
}) {
  const own = tag.color || color.inkSoft;
  const ink = heading ? color.onAccent : own;
  const line = Math.round(size * 1.5);
  return (
    <View
      style={[
        styles.root,
        heading && [styles.pill, solid(own), { borderRadius: line / 2 + PILL_PAD_V }],
        style,
      ]}
      accessibilityLabel={accessibilityLabel}
    >
      <TagGlyph name={tag.icon} color={ink} size={size} />
      <Text
        style={[styles.word, { fontSize: size, lineHeight: line, color: ink }]}
        numberOfLines={1}
      >
        {heading ? tag.label : hashed(tag.label)}
      </Text>
      {children}
    </View>
  );
}

const PILL_PAD_V = 2;

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 220 },
  /**
   * The radius is half the height rather than `radius.full`: 999 on a box
   * this small is dropped on the Android release build and the pill comes out
   * square.
   */
  pill: { paddingHorizontal: 8, paddingVertical: PILL_PAD_V, borderWidth: 0 },
  word: { ...type.small, fontFamily: font.semibold, flexShrink: 1 },
});
