import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { bareLabel } from '../lib/filing';
import { color, font, hairline, solid, space, type } from '../theme';
import { hashed, type Tag } from '../types';
import { FilterRail } from './FilterRail';
import { TagGlyph } from './TagGlyph';

/**
 * The two rails a list is narrowed by: its categories, then the tags on offer
 * under the lit one.
 *
 * Questions and both halves of the Library narrow their lists this way, and
 * it was drawn inline on Questions — the Library would have been its second
 * copy. The host decides what is on offer and what each chip counts, because
 * only it knows what "under this category" means for its list: Questions
 * reads a tag's parent, the Library reads what its things were filed under.
 *
 * Chips are drawn the way categories and tags are drawn everywhere: a lit
 * category solid in its own colour, a lit tag its own ink and icon with
 * nothing behind it, and All — which is neither — in full ink.
 *
 * Nothing but the two words above the rails. A filter that could also make or
 * delete what it filters by would be two controls wearing one chip; that is
 * the Tags screen's job.
 */
export function FilingFilter({
  categories,
  tags,
  counts,
  total,
  category,
  tag,
  onCategory,
  onTag,
  noCategories,
  noTags,
}: {
  categories: Tag[];
  /** The tags on offer, already narrowed to the lit category. */
  tags: Tag[];
  /** How many things each chip is on, by its id. */
  counts: Map<string, number>;
  /** How many there are in all, for the categories' All. */
  total: number;
  /** The lit category's id, or `all`. */
  category: string;
  /** The lit tag's id, or `all`. */
  tag: string;
  /** A new category clears the tag too — see `onTag` — since the tags on offer are that category's own. */
  onCategory: (id: string) => void;
  onTag: (id: string) => void;
  /** What the categories rail says when there are none. */
  noCategories: string;
  /** What the tags rail says when there are none to offer. */
  noTags: string;
}) {
  return (
    <View style={styles.root}>
      <View style={styles.section}>
        <Text style={styles.label}>Categories</Text>
        <FilterRail>
          {categories.length === 0 && <Text style={styles.empty}>{noCategories}</Text>}
          {/* The way back to the whole list, said in one word. Tapping the lit
              chip clears it too, but that is a gesture you have to already
              know; this is the one that can be read. */}
          <Chip
            label="All"
            accessibilityLabel="Show All"
            on={category === 'all'}
            count={total}
            onPress={() => {
              onCategory('all');
              onTag('all');
            }}
          />
          {categories.map((cat) => (
            <Chip
              key={cat.id}
              tag={cat}
              heading
              label={bareLabel(cat.label)}
              accessibilityLabel={`Show ${bareLabel(cat.label)}`}
              on={category === cat.id}
              count={counts.get(cat.id) ?? 0}
              onPress={() => {
                onCategory(category === cat.id ? 'all' : cat.id);
                onTag('all');
              }}
            />
          ))}
        </FilterRail>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Tags</Text>
        <FilterRail>
          {tags.length === 0 && <Text style={styles.empty}>{noTags}</Text>}
          <Chip
            label="All"
            accessibilityLabel="Show tag All"
            on={tag === 'all'}
            onPress={() => onTag('all')}
          />
          {tags.map((t) => (
            <Chip
              key={t.id}
              tag={t}
              // "hash gym" read aloud is worse than "gym"; the hash is how the
              // label is drawn, not part of its name.
              label={hashed(bareLabel(t.label))}
              accessibilityLabel={`Show tag ${bareLabel(t.label)}`}
              on={tag === t.id}
              count={counts.get(t.id) ?? 0}
              onPress={() => onTag(tag === t.id ? 'all' : t.id)}
            />
          ))}
        </FilterRail>
      </View>
    </View>
  );
}

/** One chip on a rail: the glyph, the word, and how many it is on. */
function Chip({
  tag,
  heading = false,
  label,
  accessibilityLabel,
  on,
  count,
  onPress,
}: {
  /** Absent for All, which has no colour or glyph of its own. */
  tag?: Tag;
  heading?: boolean;
  label: string;
  accessibilityLabel: string;
  on: boolean;
  count?: number;
  onPress: () => void;
}) {
  const fill = on && heading && tag ? tag.color : undefined;
  const filled = !!fill;
  const ink = fill ? color.onAccent : on && tag ? tag.color : undefined;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.chip, fill ? solid(fill) : null, pressed && styles.pressed]}
    >
      {tag && <TagGlyph name={tag.icon} color={ink ?? color.inkFaint} size={12} />}
      <Text style={[styles.word, on && styles.wordOn, ink ? { color: ink } : null]}>{label}</Text>
      {count !== undefined && (
        <Text style={[styles.count, on && styles.countOn, filled && styles.onSolid]}>{count}</Text>
      )}
    </Pressable>
  );
}

/** The height of a chip; its corners are half of it. */
const CHIP_H = 30;

const styles = StyleSheet.create({
  /**
   * A rule under the two rails rather than a panel around them: they are not
   * part of the list, and a line says so for less than a box of boxes would.
   */
  root: {
    marginBottom: space(2.5),
    paddingBottom: space(3.5),
    gap: space(3.5),
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  section: { gap: space(2) },
  /** The app's own words for the rows, so `type.eyebrow` sets them in capitals. */
  label: { ...type.eyebrow, color: color.inkFaint },
  /**
   * Half the height rather than `radius.full`: a radius of 999 on a box this
   * small is dropped on the Android release build and the pill comes out
   * square.
   */
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    // Nothing behind a chip until it is a chosen category — see `solid`.
    backgroundColor: 'transparent',
    borderRadius: CHIP_H / 2,
    height: CHIP_H,
    paddingHorizontal: space(3),
  },
  word: { ...type.small, fontFamily: font.medium, color: color.inkSoft },
  wordOn: { fontFamily: font.semibold, color: color.ink },
  count: { ...type.small, color: color.inkFaint },
  countOn: { color: color.inkSoft },
  onSolid: { color: color.onAccent },
  empty: { ...type.small, color: color.inkFaint, paddingHorizontal: space(0.5), paddingVertical: space(1.5) },
  pressed: { opacity: 0.75 },
});
