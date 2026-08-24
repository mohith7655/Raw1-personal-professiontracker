import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { color, hairline, radius, type } from '../theme';
import type { Tag } from '../types';
import { TagGlyph } from './TagGlyph';

/**
 * The user's tags, as things to put on a record.
 *
 * Horizontal, because the list is theirs and there is no telling how long it
 * gets — a column would push the answer off the page for anyone with more than
 * a handful, and this sits under an input someone is mid-sentence in.
 *
 * Chosen and unchosen differ by weight, not by fill: the tag's colour belongs
 * to its word everywhere in the app, and a filled chip here would be the one
 * place that promise breaks. A chosen tag gets its own colour as a border and
 * a heavier word; an unchosen one is the same word, quieter.
 */
export function TagRow({
  tags,
  chosen,
  onToggle,
}: {
  tags: Tag[];
  chosen: string[];
  onToggle: (tagId: string) => void;
}) {
  if (tags.length === 0) return null;

  return (
    <View style={styles.root}>
      <Text style={styles.label}>Tags</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        keyboardShouldPersistTaps="handled"
      >
        {tags.map((tag) => {
          const on = chosen.includes(tag.id);
          return (
            <Pressable
              key={tag.id}
              onPress={() => onToggle(tag.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={tag.label}
              style={({ pressed }) => [
                styles.chip,
                on && { borderColor: tag.color },
                pressed && styles.pressed,
              ]}
            >
              <TagGlyph name={tag.icon} color={on ? tag.color : color.inkFaint} size={13} />
              <Text
                style={[styles.text, { color: on ? tag.color : color.inkSoft }, on && styles.on]}
                numberOfLines={1}
              >
                {tag.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { marginTop: 14, gap: 6 },
  label: { ...type.eyebrow, fontSize: 10, color: color.inkFaint },
  row: { gap: 6, paddingRight: 4 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  text: { ...type.small, fontSize: 12 },
  on: { fontFamily: 'InterSemiBold' },
  pressed: { opacity: 0.7 },
});
