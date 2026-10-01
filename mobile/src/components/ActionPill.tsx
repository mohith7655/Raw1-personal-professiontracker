import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { color, radius, space } from '../theme';
import { CrossGlyph } from './CrossGlyph';
import { TickGlyph } from './TickGlyph';
import { TrashGlyph } from './TrashGlyph';

/**
 * The way out of a sheet, as a small pill with a glyph on it.
 *
 * Every sheet finished on its own button: a full-width blue "Done" bar here, a
 * grey "Done" strip there, "Save", "File it", "Set time", "Save as Idea" —
 * the widest thing on each screen, drawn a different way on every one, for
 * the one act they all share. This is that act, drawn once: a tick to keep,
 * a bin to throw away, a cross to leave without keeping. What the button
 * says in words goes on `accessibilityLabel`, where a screen reader finds it
 * and it costs no room.
 *
 * The tick is always solid blue with a white tick — the owner's call, 30 Sep:
 * it is the way forward on every sheet and should be the loudest thing at its
 * foot, where a pale wash made it read as a suggestion. A tick with nothing
 * to keep yet is `disabled`, faded, rather than paler. The bin rests on a wash
 * and fills solid when it is `armed`: pressed once, the next press deletes.
 * Lay them out in a `PillRow`.
 */
export function ActionPill({
  kind = 'done',
  armed = false,
  compact = false,
  disabled = false,
  onPress,
  accessibilityLabel,
  accessibilityHint,
}: {
  kind?: 'done' | 'delete' | 'cancel';
  /** The bin only: pressed once, so the next press deletes. */
  armed?: boolean;
  /**
   * Narrower and a little shorter, for pills that end a line of a record's own
   * controls rather than standing on a row of their own — so the entry
   * editor's four glyphs, the bin and the tick fit one line (30 Sep).
   */
  compact?: boolean;
  /** Nothing to do yet. Drawn faded, and the press goes nowhere. */
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
}) {
  const solid = kind === 'done' || (kind === 'delete' && armed);
  const tint = solid ? color.onAccent : kind === 'delete' ? color.dangerInk : color.inkSoft;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.pill,
        compact && styles.compact,
        styles[kind],
        kind === 'delete' && armed && styles.deleteArmed,
        disabled && styles.off,
        pressed && styles.pressed,
      ]}
    >
      {kind === 'delete' ? (
        <TrashGlyph tint={tint} />
      ) : kind === 'cancel' ? (
        <CrossGlyph tint={tint} />
      ) : (
        <TickGlyph tint={tint} />
      )}
    </Pressable>
  );
}

/** The compact pill's height; its corners are half of it. */
const COMPACT_H = 36;

const styles = StyleSheet.create({
  pill: {
    height: 40,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  done: { backgroundColor: color.primary },
  compact: { height: COMPACT_H, paddingHorizontal: space(3), borderRadius: COMPACT_H / 2 },
  delete: { backgroundColor: color.dangerSoft },
  /** Solid: the next press deletes. */
  deleteArmed: { backgroundColor: color.danger },
  cancel: { backgroundColor: color.sunken },
  off: { opacity: 0.45 },
  pressed: { opacity: 0.75 },
});
