import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { color, hairline, radius, type } from '../theme';
import type { Tag } from '../types';
import { TagGlyph } from './TagGlyph';

/**
 * The answer that means "file this tag nowhere".
 *
 * A sentinel rather than `undefined`, because the picker has to tell "none, on
 * purpose" apart from "not answered yet" — the first is a choice and the
 * second is what holds the Add button shut.
 */
export const NO_CATEGORY = 'none';

/**
 * The user's tags, as things to put on a record.
 *
 * Horizontal row of tags with support for choosing existing tags and creating
 * new tags on the fly.
 */
export function TagRow({
  tags,
  chosen,
  onToggle,
  onCreate,
  categories,
  counts,
}: {
  tags: Tag[];
  chosen: string[];
  /**
   * How many questions wear each tag, keyed by id.
   *
   * Optional because the number only means something where the list being
   * counted is the one on screen. On the Questions page it is the same figure
   * the filter chips above already show, so the same tag reads the same in
   * both places; inside a check-in it would be a fact about a screen you are
   * not on.
   */
  counts?: Map<string, number>;
  onToggle: (tagId: string) => void;
  /**
   * Optional callback to create a new tag on the spot.
   */
  onCreate?: (label: string, categoryId?: string) => Tag | null;
  categories?: Tag[];
}) {
  const [naming, setNaming] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  /**
   * Where the new tag files: a category id, `NO_CATEGORY`, or undefined for
   * not answered yet.
   *
   * Asked rather than assumed. This used to fall through to whichever category
   * happened to be first, so a tag landed under a heading nobody chose and
   * nothing on screen said so — and a tag only means anything inside its own
   * category, which makes the wrong one worse than none at all.
   */
  const [selectedCatId, setSelectedCatId] = React.useState<string | undefined>(undefined);

  if (tags.length === 0 && !onCreate) return null;

  const parents = categories ?? [];
  /** Nothing to choose between is nothing to ask: no categories, no question. */
  const filed = parents.length === 0 || selectedCatId !== undefined;
  const ready = draft.trim().length > 0 && filed;

  const create = () => {
    if (!ready || !onCreate) return;
    const made = onCreate(draft.trim(), selectedCatId === NO_CATEGORY ? undefined : selectedCatId);
    if (made) {
      onToggle(made.id);
      setDraft('');
      setNaming(false);
      setSelectedCatId(undefined);
    }
  };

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
          /**
           * The heading this tag is filed under.
           *
           * Resolved from the list being rendered rather than stored on the
           * chip, so a tag refiled elsewhere reads correctly the next time the
           * row is drawn. `N/A` rather than a blank for one filed nowhere: it
           * is the word the rest of the app uses for uncategorised, and an
           * absent line would make the chips different heights for a reason
           * nobody could see.
           *
           * Worth the second line because a tag only means anything inside its
           * own category — two people can both have "Sleep", one under Health
           * and one under Work, and the chips were identical.
           */
          const under = tag.parentId
            ? (parents.find((c) => c.id === tag.parentId)?.label ??
               tags.find((t) => t.id === tag.parentId)?.label)
            : undefined;
          return (
            <Pressable
              key={tag.id}
              onPress={() => onToggle(tag.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={under ? `${tag.label}, under ${under}` : `${tag.label}, uncategorised`}
              style={({ pressed }) => [
                styles.chip,
                on && { borderColor: tag.color, backgroundColor: color.surface },
                pressed && styles.pressed,
              ]}
            >
              {/* One line, and the same shape as the filter chips at the top
                  of the Questions page. These used to carry the tag's
                  category on a second line, which made the same tag two
                  different objects depending on where you met it — a chip up
                  there, a two-line card down here. The heading a tag lives
                  under is still read out, and is still what the row above is
                  narrowed by. */}
              <TagGlyph name={tag.icon} color={on ? tag.color : color.inkFaint} size={13} />
              <Text
                style={[styles.text, { color: on ? tag.color : color.inkSoft }, on && styles.on]}
                numberOfLines={1}
              >
                {tag.label}
              </Text>
              {counts && (
                <Text style={[styles.count, on && { color: tag.color }]}>
                  {counts.get(tag.id) ?? 0}
                </Text>
              )}
            </Pressable>
          );
        })}

        {onCreate && (
          <Pressable
            onPress={() => {
              setNaming((open) => !open);
              // Every tag asks where it goes, including the second one made in
              // the same sitting — a remembered answer is one nobody re-read.
              setSelectedCatId(undefined);
            }}
            accessibilityRole="button"
            accessibilityLabel="Make a new tag"
            accessibilityState={{ expanded: naming }}
            style={({ pressed }) => [styles.chip, styles.newChip, pressed && styles.pressed]}
          >
            <Text style={styles.newChipText}>{naming ? '− New Tag' : '+ New Tag'}</Text>
          </Pressable>
        )}
      </ScrollView>

      {naming && onCreate && (
        <View style={styles.namingSection}>
          {parents.length > 0 && (
            <View style={{ gap: 4, marginBottom: 4 }}>
              <Text style={styles.catPickerLabel}>
                {filed ? 'CATEGORY FOR THIS TAG' : 'PICK A CATEGORY FOR THIS TAG'}
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {parents.map((cat) => {
                  const active = selectedCatId === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setSelectedCatId(cat.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`File under ${cat.label}`}
                      style={[
                        styles.chip,
                        active && { borderColor: color.primary, backgroundColor: color.primaryFixed },
                        { paddingHorizontal: 10, paddingVertical: 4 },
                      ]}
                    >
                      <Text style={[styles.text, active && styles.on]}>
                        📁 {cat.label}
                      </Text>
                    </Pressable>
                  );
                })}

                {/* "Nowhere" is an answer, and has to be tappable to count as
                    one — otherwise the only way past a required question is to
                    file the tag somewhere it does not belong. */}
                <Pressable
                  onPress={() => setSelectedCatId(NO_CATEGORY)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: selectedCatId === NO_CATEGORY }}
                  accessibilityLabel="File under no category"
                  style={[
                    styles.chip,
                    selectedCatId === NO_CATEGORY && {
                      borderColor: color.primary,
                      backgroundColor: color.primaryFixed,
                    },
                    { paddingHorizontal: 10, paddingVertical: 4 },
                  ]}
                >
                  <Text style={[styles.text, selectedCatId === NO_CATEGORY && styles.on]}>
                    ❓ None
                  </Text>
                </Pressable>
              </ScrollView>
            </View>
          )}

          <View style={styles.namingRow}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Tag name (e.g. Exercise, Habit)…"
              placeholderTextColor={color.inkFaint}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={create}
              style={styles.namingInput}
              accessibilityLabel="Name of the new tag"
            />
            <Pressable
              onPress={create}
              disabled={!ready}
              accessibilityRole="button"
              style={[styles.addBtn, !ready && styles.addBtnOff]}
            >
              <Text style={styles.addBtnText}>Add Tag</Text>
            </Pressable>
          </View>
        </View>
      )}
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
  // The same weight the filter chips give their count: a number beside the
  // name, not a second thing to read.
  count: { ...type.small, fontSize: 11, color: color.inkFaint, fontFamily: 'InterSemiBold' },
  on: { fontFamily: 'InterSemiBold' },
  newChip: { borderColor: color.primary },
  newChipText: { ...type.small, fontSize: 12, color: color.primaryInk, fontFamily: 'InterSemiBold' },
  namingSection: { gap: 6, marginTop: 6 },
  catPickerLabel: { ...type.eyebrow, fontSize: 9, color: color.inkFaint },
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
  addBtn: {
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  addBtnOff: { backgroundColor: color.inkFaint },
  addBtnText: { ...type.button, fontSize: 13, color: color.onAccent },
  pressed: { opacity: 0.7 },
});
