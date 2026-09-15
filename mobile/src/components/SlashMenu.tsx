import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Command } from '../lib/commands';
import { color, font, hairline, lift, radius, type } from '../theme';

/**
 * What typing `/` offers, above the field it was typed in.
 *
 * A list rather than a grid of icons: every row is a sentence about what it
 * does, and the reason to open this at all is usually not knowing what there
 * is. Icons would make it pretty and make the second question — "which of
 * these sets a deadline" — unanswerable without tapping one.
 *
 * ── Why the first row is marked ─────────────────────────────────────────
 * Because the fastest way through is not to aim at all: type `/dea`, press
 * return, done. The mark says which one return will take, so the keyboard
 * route and the tapping route agree about what is about to happen — and
 * somebody who types the whole word never has to look at the list.
 *
 * ── Why it sits above and not over ──────────────────────────────────────
 * The field stays visible and stays editable while this is open. A palette
 * that covers what you are typing makes you type blind, and narrowing a list
 * is exactly the moment you want to see the characters going in.
 */
export function SlashMenu({
  commands,
  onPick,
}: {
  commands: Command[];
  onPick: (command: Command) => void;
}) {
  if (commands.length === 0) {
    return (
      <View style={styles.root}>
        <Text style={styles.none}>No command by that name.</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.list}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {commands.map((command, at) => (
          <Pressable
            key={command.key}
            onPress={() => onPick(command)}
            accessibilityRole="button"
            accessibilityLabel={`${command.label}. ${command.hint}.`}
            style={({ pressed }) => [
              styles.row,
              at === 0 && styles.first,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.words}>
              <Text style={styles.label}>{command.label}</Text>
              <Text style={styles.hint} numberOfLines={1}>
                {command.hint}
              </Text>
            </View>
            {/* The thing you type to get here, said back — so the list teaches
                its own shortcuts to somebody who came in by tapping. */}
            <Text style={styles.key}>/{command.key}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/** How many rows are worth showing before it becomes a page. */
const MAX_HEIGHT = 232;

const styles = StyleSheet.create({
  root: {
    marginBottom: 8,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    overflow: 'hidden',
    ...lift.raised,
  },
  list: { maxHeight: MAX_HEIGHT },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  /**
   * The one return will take. A tinted ground rather than a border, because a
   * border on the first row of a bordered list is two lines saying different
   * things in the same place.
   */
  first: { backgroundColor: color.surface, borderTopWidth: 0 },
  words: { flex: 1, gap: 1 },
  label: { ...type.body, fontFamily: font.semibold, color: color.ink },
  hint: { ...type.small, fontSize: 11, color: color.inkFaint },
  key: { ...type.small, fontSize: 11, fontFamily: font.semibold, color: color.primary },
  none: { ...type.small, color: color.inkFaint, paddingHorizontal: 14, paddingVertical: 12 },
  pressed: { opacity: 0.6 },
});
