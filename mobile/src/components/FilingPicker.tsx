import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { color, font, hairline, radius, type } from '../theme';
import type { Tag } from '../types';
import { FilterRail } from './FilterRail';
import { TagGlyph } from './TagGlyph';
import { ThreeDotsMenu } from './ThreeDotsMenu';

/**
 * Where a question is filed: one category, then as many tags as you like.
 *
 * Both rows are out where you can see them. They used to be summary lines with
 * an Edit beside each — "Health", "Meal" — which reads as a form you have
 * finished filling in rather than a choice you can still change, and cost two
 * taps to correct one word. The chips themselves are the control now, and they
 * slide, so a long list stays one row deep.
 *
 * The order is the meaning. A tag only means anything inside its own category
 * — two people can both have "Sleep", one under Health and one under Work — so
 * choosing the heading first narrows the tags to the ones that belong to it.
 * With no category chosen every tag is offered, because a question filed
 * nowhere can still wear a label.
 *
 * On a question already saved the chips are shown but inert until Edit is
 * pressed. Filing is read far more often than it is changed, and a row of live
 * chips under a thumb that is scrolling past is a row that gets changed by
 * accident — the damage silent, because the chip that moved is the one the
 * finger was covering.
 */
export function FilingPicker({
  categories,
  tags,
  categoryId,
  tagIds,
  onCategory,
  onToggleTag,
  onCreateCategory,
  onCreateTag,
  onEdit,
  locked = true,
}: {
  /** Top-level tags only — the caller decides what counts; see `categoriesOf`. */
  categories: Tag[];
  /** Every tag that is not itself a category. */
  tags: Tag[];
  categoryId: string | undefined;
  tagIds: string[];
  onCategory: (categoryId: string | undefined) => void;
  onToggleTag: (tagId: string) => void;
  /**
   * Makes one and returns it, so it can be chosen on the spot.
   *
   * Null means the name could not be used — in practice a duplicate, which the
   * store refuses rather than merging. The caller says so; this only has to
   * keep the field open so the name can be changed.
   */
  onCreateCategory: (label: string) => Tag | null;
  onCreateTag: (label: string, parentId?: string) => Tag | null;
  /** Opens the full list, where a category or tag can be renamed or deleted. */
  onEdit?: () => void;
  /**
   * Whether the chips sit behind an Edit until they are asked for.
   *
   * The new-question form passes false: opening that section is already the
   * gesture that says you mean to file something, and asking twice for one
   * choice is asking once too often.
   */
  locked?: boolean;
}) {
  /** Which row has its "name it" field open — one at a time, or neither. */
  const [naming, setNaming] = React.useState<'category' | 'tag' | null>(null);
  const [draft, setDraft] = React.useState('');
  const [editing, setEditing] = React.useState(!locked);

  const stopEditing = () => {
    setEditing(false);
    setNaming(null);
    setDraft('');
  };

  const chosen = categories.find((c) => c.id === categoryId);

  /**
   * The tags on offer, narrowed to the chosen category.
   *
   * A tag already on the question stays in the row whatever heading it came
   * from: it is worn, so it has to be visible to be taken off again — a chip
   * that disappears when you pick a category has not been removed, and looks
   * like it has.
   */
  const offered = React.useMemo(() => {
    if (!chosen) return tags;
    return tags.filter((tag) => tag.parentId === chosen.id || tagIds.includes(tag.id));
  }, [tags, chosen, tagIds]);

  const open = (row: 'category' | 'tag') => {
    setNaming((was) => (was === row ? null : row));
    setDraft('');
  };

  const create = () => {
    const label = draft.trim();
    if (!label) return;
    if (naming === 'category') {
      const made = onCreateCategory(label);
      if (!made) return;
      onCategory(made.id);
    } else {
      // Filed under whatever the question is filed under, which is the answer
      // the row above is already showing — no second question about where it
      // goes.
      const made = onCreateTag(label, chosen?.id);
      if (!made) return;
      onToggleTag(made.id);
    }
    setDraft('');
    setNaming(null);
  };

  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <Text style={styles.label}>CATEGORY</Text>
        <View style={styles.headSpacer} />

        {locked && (
          <Pressable
            onPress={() => (editing ? stopEditing() : setEditing(true))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityState={{ expanded: editing }}
            accessibilityLabel={
              editing ? 'Done editing category and tags' : 'Edit category and tags'
            }
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <Text style={styles.edit}>{editing ? 'Done' : 'Edit'}</Text>
          </Pressable>
        )}

        {onEdit && (
          <ThreeDotsMenu
            size="sm"
            label="Filing options"
            items={[
              { key: 'edit', label: 'Edit categories & tags', emoji: '🏷️', onPress: onEdit },
            ]}
          />
        )}
      </View>

      <FilterRail>
        {categories.map((category) => {
          const on = category.id === categoryId;
          return (
            <Pressable
              key={category.id}
              // Tapping the chosen one again clears it: "actually, nowhere" is
              // an answer, and a radio group with no way out is a trap.
              onPress={() => onCategory(on ? undefined : category.id)}
              disabled={!editing}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: !editing }}
              accessibilityLabel={`Category ${category.label}`}
              style={({ pressed }) => [
                styles.chip,
                on && { backgroundColor: category.color, borderColor: category.color },
                // Locked, the ones not chosen step back: what it is filed
                // under is the only thing the row is saying.
                !editing && !on && styles.chipQuiet,
                pressed && styles.pressed,
              ]}
            >
              <TagGlyph name={category.icon} color={on ? '#ffffff' : category.color} size={12} />
              <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
                {category.label}
              </Text>
            </Pressable>
          );
        })}

        {editing && (
          <Pressable
            onPress={() => open('category')}
            accessibilityRole="button"
            accessibilityState={{ expanded: naming === 'category' }}
            accessibilityLabel="Make a new category"
            style={({ pressed }) => [styles.chip, styles.newChip, pressed && styles.pressed]}
          >
            <Text style={styles.newChipText}>{naming === 'category' ? '- New' : '+ New'}</Text>
          </Pressable>
        )}
      </FilterRail>

      {naming === 'category' && (
        <Namer
          draft={draft}
          onDraft={setDraft}
          onAdd={create}
          placeholder="Health, Work, Morning…"
          label="Name of the new category"
        />
      )}

      <View style={styles.head}>
        <Text style={styles.label}>TAGS</Text>
        {/* Which heading these belong to, on the row they belong to. Without
            it, a list that just got shorter says nothing about why. */}
        <Text style={styles.under} numberOfLines={1}>
          {chosen ? `under ${chosen.label}` : 'all tags'}
        </Text>
      </View>

      <FilterRail>
        {offered.map((tag) => {
          const on = tagIds.includes(tag.id);
          return (
            <Pressable
              key={tag.id}
              onPress={() => onToggleTag(tag.id)}
              disabled={!editing}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: !editing }}
              accessibilityLabel={`Tag ${tag.label}`}
              style={({ pressed }) => [
                styles.chip,
                on && { backgroundColor: tag.color, borderColor: tag.color },
                !editing && !on && styles.chipQuiet,
                pressed && styles.pressed,
              ]}
            >
              <TagGlyph name={tag.icon} color={on ? '#ffffff' : tag.color} size={12} />
              <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
                {tag.label}
              </Text>
            </Pressable>
          );
        })}

        {editing && (
          <Pressable
            onPress={() => open('tag')}
            accessibilityRole="button"
            accessibilityState={{ expanded: naming === 'tag' }}
            accessibilityLabel="Make a new tag"
            style={({ pressed }) => [styles.chip, styles.newChip, pressed && styles.pressed]}
          >
            <Text style={styles.newChipText}>{naming === 'tag' ? '- New' : '+ New'}</Text>
          </Pressable>
        )}
      </FilterRail>

      {naming === 'tag' && (
        <Namer
          draft={draft}
          onDraft={setDraft}
          onAdd={create}
          placeholder={chosen ? `New tag under ${chosen.label}…` : 'New tag…'}
          label="Name of the new tag"
        />
      )}
    </View>
  );
}

/** The one line a new category or tag is made on. */
function Namer({
  draft,
  onDraft,
  onAdd,
  placeholder,
  label,
}: {
  draft: string;
  onDraft: (next: string) => void;
  onAdd: () => void;
  placeholder: string;
  label: string;
}) {
  return (
    <View style={styles.namingRow}>
      <TextInput
        value={draft}
        onChangeText={onDraft}
        placeholder={placeholder}
        placeholderTextColor={color.inkFaint}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={onAdd}
        style={styles.namingInput}
        accessibilityLabel={label}
      />
      <Pressable
        onPress={onAdd}
        disabled={!draft.trim()}
        accessibilityRole="button"
        style={[styles.add, !draft.trim() && styles.addOff]}
      >
        <Text style={styles.addText}>Add</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 6 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 2,
    minHeight: 28,
  },
  headSpacer: { flex: 1 },
  label: {
    ...type.eyebrow,
    fontSize: 10,
    letterSpacing: 1,
    color: '#64748b',
    fontFamily: font.semibold,
  },
  under: { ...type.small, fontSize: 11, color: color.inkFaint, flex: 1 },
  edit: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.primaryInk },
  // Flat inside the rail, filled when it is on — the same chip the filter
  // strips use, so a category reads the same wherever it is being chosen.
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: 'transparent',
    backgroundColor: 'transparent',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: { ...type.small, fontSize: 12, fontFamily: font.medium, color: '#475569' },
  chipQuiet: { opacity: 0.45 },
  chipTextOn: { fontFamily: font.semibold, color: '#ffffff' },
  // Quieter than the things being chosen between: this is how you make one.
  newChip: { borderColor: '#cbd5e1' },
  newChipText: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.primaryInk },
  pressed: { opacity: 0.7 },
  namingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  namingInput: {
    flex: 1,
    ...type.body,
    fontSize: 13,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    color: color.ink,
  },
  add: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: color.primary,
  },
  addOff: { opacity: 0.4 },
  addText: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: '#ffffff' },
});
