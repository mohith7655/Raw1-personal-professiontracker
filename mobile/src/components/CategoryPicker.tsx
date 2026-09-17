import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { color, font, hairline, radius, type } from '../theme';
import type { Tag } from '../types';
import { TagGlyph } from './TagGlyph';
import { ThreeDotsMenu } from './ThreeDotsMenu';

/**
 * Which category a question is filed under, and the place new ones get made.
 *
 * A category is a top-level tag — see `Tag`. So this is a tag picker that shows
 * only the top of the tree, and the row of tags beneath it shows what lives
 * under whichever one is chosen. Nothing appears in both.
 *
 * The making is the point. A category is thought of at the moment the question
 * is written — you type "Did you stretch?" and only then notice this is the
 * third one about the body — and a picker that could only offer what already
 * existed would send you to the Tags screen, losing the half-written question
 * on the way. The field below the chips is that trip, collapsed into one line.
 *
 * Single-select, and it looks it. The tags below are chosen many at a time, so
 * the two have to be tellable apart before either is read: tags are round, a
 * category is a square-shouldered chip. Tapping the chosen one again clears it,
 * because "actually, nowhere" is an answer and a radio group with no way out is
 * a trap.
 */
export function CategoryPicker({
  categories,
  value,
  onChange,
  onCreate,
  onEdit,
}: {
  /** Top-level tags only — the caller decides what counts; see `categoriesOf`. */
  categories: Tag[];
  /** The chosen category's id, or undefined for uncategorised. */
  value: string | undefined;
  onChange: (categoryId: string | undefined) => void;
  /**
   * Makes one and returns it, so it can be chosen on the spot.
   *
   * Null means the name could not be used — in practice a duplicate, which the
   * store refuses rather than merging. The caller says so; this only has to
   * keep the field open so the name can be changed.
   */
  onCreate?: (label: string) => Tag | null;
  /** Optional callback to open category/tag manager */
  onEdit?: () => void;
}) {
  const [naming, setNaming] = React.useState(false);
  const [draft, setDraft] = React.useState('');

  const create = () => {
    // Guarded on `onCreate` as well as on the words: the field is only drawn
    // where making is offered, but nothing in the types said so.
    if (!draft.trim() || !onCreate) return;
    const made = onCreate(draft);
    if (!made) return;
    onChange(made.id);
    setDraft('');
    setNaming(false);
  };

  return (
    <View style={styles.root}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>Category</Text>
        {onEdit && (
          <ThreeDotsMenu
            size="sm"
            label="Category options"
            items={[
              {
                key: 'edit',
                label: 'Edit categories & tags',
                emoji: '🏷️',
                onPress: onEdit,
              },
            ]}
          />
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        keyboardShouldPersistTaps="handled"
      >
        {categories.map((category) => {
          const on = category.id === value;
          return (
            <Pressable
              key={category.id}
              onPress={() => onChange(on ? undefined : category.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Category ${category.label}`}
              style={({ pressed }) => [
                styles.chip,
                // The heading's own colour, washed out behind the word rather
                // than only drawn around it: a category is the drawer things
                // go in, and the chosen one should read as filled without
                // taking the colour off the label — see the tag chips, which
                // are outlined for the same reason at a lighter weight.
                on && { borderColor: category.color, backgroundColor: category.color + '1f' },
                pressed && styles.pressed,
              ]}
            >
              <TagGlyph name={category.icon} color={on ? category.color : color.inkFaint} size={13} />
              <Text
                style={[
                  styles.chipText,
                  { color: on ? category.color : color.inkSoft },
                  on && styles.chipTextOn,
                ]}
                numberOfLines={1}
              >
                {category.label}
              </Text>
            </Pressable>
          );
        })}

        {/* Last, and quieter than the categories themselves — this is the way
            to make one, not one of the things being chosen between. */}
        {onCreate && (
          <Pressable
            onPress={() => setNaming((open) => !open)}
            accessibilityRole="button"
            accessibilityLabel="Make a new category"
            accessibilityState={{ expanded: naming }}
            style={({ pressed }) => [styles.chip, styles.newChip, pressed && styles.pressed]}
          >
            <Text style={styles.newChipText}>{naming ? '− New' : '+ New'}</Text>
          </Pressable>
        )}
      </ScrollView>

      {onCreate && naming && (
        <View style={styles.namingRow}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Health, Work, Morning…"
            placeholderTextColor={color.inkFaint}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={create}
            style={styles.namingInput}
            accessibilityLabel="Name of the new category"
          />
          <Pressable
            onPress={create}
            disabled={!draft.trim()}
            accessibilityRole="button"
            style={[styles.add, !draft.trim() && styles.addOff]}
          >
            <Text style={styles.addText}>Add</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { marginTop: 14, gap: 6 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: { ...type.eyebrow, fontSize: 10, color: color.inkFaint },
  pressed: { opacity: 0.7 },
  row: { gap: 6, paddingRight: 4 },

  // Square shoulders, on purpose: the tags under this are pills.
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 10,
    paddingVertical: 7,
    maxWidth: 200,
  },
  chipText: { ...type.small, fontSize: 12 },
  chipTextOn: { fontFamily: font.semibold },

  newChip: { borderColor: color.primary },
  newChipText: { ...type.small, fontSize: 12, color: color.primaryInk, fontFamily: font.semibold },

  namingRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8, marginTop: 4 },
  namingInput: {
    ...type.body,
    fontSize: 14,
    flex: 1,
    minWidth: 0,
    color: color.ink,
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  add: {
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  addOff: { backgroundColor: color.inkFaint },
  addText: { ...type.button, fontSize: 13, color: color.onAccent },

});
