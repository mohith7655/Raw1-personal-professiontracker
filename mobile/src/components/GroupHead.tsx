import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, font, hairline, type } from '../theme';
import type { Tag } from '../types';
import { Chevron } from './primitives';
import { TagGlyph } from './TagGlyph';
import { TagWord } from './TagWord';

/**
 * The heading over one category's questions.
 *
 * Only a heading. It used to carry a rename and a delete, from when a category
 * was its own small thing that existed nowhere else — a typo in one would
 * otherwise have been permanent. A category is a tag now, which means it is
 * also on meals and ideas and people, and a Delete on a list of questions is
 * the wrong place from which to take a label off all of them. Editing lives
 * where the tags do.
 *
 * It wears its own icon and colour, which is the whole reason a category is a
 * tag rather than a bare word: the heading over the questions and the label on
 * their answers are visibly the same thing.
 */
/**
 * A category, and a lid on the questions filed under it.
 *
 * The page holds both your questions and the app's now, which is a long
 * scroll to read past when you came for one heading. Shut by default: what
 * you are looking for is a category first and a question second, and the
 * count on the heading already answers "is there anything in here".
 *
 * A group with no heading cannot be shut — there is nothing to press — which
 * is the case where the journal has no categories at all and the list is one
 * plain run of questions. Nothing to fold there, and nowhere to put the lid.
 */
export function GroupHead({
  category,
  heading,
  count,
  open,
  onToggle,
}: {
  category: Tag | null;
  heading: string;
  count: number;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${heading}, ${count} ${count === 1 ? 'question' : 'questions'}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {/* The only colour on the row: the category itself, drawn the way a
          category is drawn on every screen — one solid pill, sized to its
          word. A tinted card, a tinted border, a tinted badge and a tinted
          title were four ways of saying the same thing; this is one. A group
          that is not a category keeps a quiet glyph and plain words. */}
      {category ? (
        <View style={styles.word}>
          <TagWord tag={category} heading size={13} />
        </View>
      ) : (
        <>
          <TagGlyph name="box" color={color.inkSoft} size={15} />
          <Text style={styles.text} numberOfLines={1}>
            {heading}
          </Text>
        </>
      )}
      {/* Plain, and set beside the heading rather than in a badge of its own:
          it is a fact about the group, and it is being read at a glance by
          somebody deciding whether to open it. */}
      <Text style={styles.count}>{count}</Text>
      <Chevron open={open} tint={color.inkFaint} size={14} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  /**
   * A heading with room to breathe, and a rule under it rather than a box
   * around it.
   *
   * It had become the box: a card with its own border, its own shadow, a
   * tinted fill in the category's colour, a glyph in a tinted square and a
   * count in a tinted pill. Every one of those is a container, and the thing
   * inside all of them is one word. Four categories then read as four filled
   * blocks stacked down the page, each heavier than the questions it was
   * introducing — the list looked like its own table of contents.
   *
   * A heading does not need a container. It needs to sit above what it names,
   * with air over it and a line under it, and to be quieter than the content.
   */
  row: {
    marginTop: 22,
    marginBottom: 2,
    paddingBottom: 9,
    paddingHorizontal: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  text: {
    ...type.small,
    fontSize: 13,
    fontFamily: font.semibold,
    color: color.ink,
    letterSpacing: 0.2,
    flex: 1,
  },
  /** Takes the row's spare width, but the pill in it keeps only its own. */
  word: { flex: 1, alignItems: 'flex-start' },
  count: { ...type.small, fontSize: 12, color: color.inkFaint },
  pressed: { opacity: 0.7 },
});
