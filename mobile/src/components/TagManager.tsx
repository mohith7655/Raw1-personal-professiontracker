import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TagGlyph } from './TagGlyph';
import { ThreeDotsMenu } from './ThreeDotsMenu';
import { toast } from './Toast';
import { questionCounts, usageLabel } from '../lib/tagUse';
import { actions, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import {
  tagsIn, categoriesOf, hashed, TAG_COLORS, type Tag } from '../types';

/**
 * Every tag and category at once, with what each is actually used on.
 *
 * The filter strips are horizontal and scroll, which is right for picking one
 * and wrong for seeing what you have: past the fourth chip the rest are off
 * screen, and nothing anywhere says which of them are carrying questions and
 * which were made once and forgotten. This is the other view of the same list —
 * all of it, vertical, each row saying how many questions it is on, and every
 * row editable where it sits.
 *
 * Reachable from the Questions screen and from inside a check-in, because the
 * moment you want a label is usually the moment you are answering something
 * that needs one, not an evening spent tidying a taxonomy.
 */
export function TagManager({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  // The questions' vocabulary. A routine's labels are managed on the screen
  // they are used on — see `TagScope`.
  const pool = React.useMemo(() => tagsIn(state.tags, 'question'), [state.tags]);
  const categories = React.useMemo(() => categoriesOf(pool), [pool]);
  const counts = React.useMemo(() => questionCounts(state), [state]);

  /** Which row is open for renaming, and the name being typed into it. */
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState('');
  const [confirming, setConfirming] = React.useState(false);

  /** Which category the "add a tag" field is open under; '' is the loose pile. */
  const [addingUnder, setAddingUnder] = React.useState<string | null>(null);
  const [newLabel, setNewLabel] = React.useState('');
  const [addingCategory, setAddingCategory] = React.useState(false);

  const closeEditor = () => {
    setEditingId(null);
    setDraft('');
    setConfirming(false);
  };

  /**
   * Opens a row to be edited — or straight onto the delete it asked for.
   *
   * The row's menu offers Delete as its own item, and landing on a rename box
   * after choosing Delete would make the reader hunt for the button they just
   * pressed. `deleting` opens the same editor already asking whether they meant
   * it, so the confirmation is the answer to the menu item rather than a
   * second decision.
   */
  const startEdit = (tag: Tag, deleting = false) => {
    if (editingId === tag.id && !deleting) return closeEditor();
    setAddingUnder(null);
    setAddingCategory(false);
    setEditingId(tag.id);
    setDraft(tag.label);
    setConfirming(deleting);
  };

  /** The two things that can be done to a row, wherever the row is drawn. */
  const rowMenu = (tag: Tag, noun: 'tag' | 'category') => (
    <ThreeDotsMenu
      size="sm"
      label={`Options for ${noun} ${tag.label}`}
      items={[
        { key: 'rename', label: 'Rename', emoji: '✎', onPress: () => startEdit(tag) },
        {
          key: 'delete',
          label: noun === 'category' ? 'Delete category' : 'Delete tag',
          emoji: '🗑️',
          destructive: true,
          onPress: () => startEdit(tag, true),
        },
      ]}
    />
  );

  /** A rename, refused on a name already taken — the rule `addTag` enforces. */
  const rename = () => {
    const label = draft.trim();
    const tag = state.tags.find((t) => t.id === editingId);
    if (!tag || !label) return;
    if (label === tag.label) return closeEditor();
    if (state.tags.some((t) => t.id !== tag.id && t.label.toLowerCase() === label.toLowerCase())) {
      toast(`You already have one called “${label}”.`);
      return;
    }
    actions.updateTag(tag.id, { label });
    toast(`Renamed to “${label}”.`);
    closeEditor();
  };

  /**
   * Deletes it, and says what became of what was under it.
   *
   * `removeTag` promotes a category's children rather than taking them with
   * it, and unfiles the questions that pointed at it. Both are worth saying:
   * a delete that quietly moves other things is the kind found out later.
   */
  const remove = () => {
    const tag = state.tags.find((t) => t.id === editingId);
    if (!tag) return;
    const orphans = state.tags.filter((t) => t.parentId === tag.id).length;
    const used = counts.get(tag.id) ?? 0;
    actions.removeTag(tag.id);
    closeEditor();
    toast(
      orphans > 0
        ? `“${tag.label}” deleted — ${orphans} tag${orphans === 1 ? '' : 's'} kept, now uncategorised.`
        : used > 0
          ? `“${tag.label}” deleted — ${usageLabel(used).toLowerCase()} unfiled.`
          : `“${tag.label}” deleted.`,
    );
  };

  const addTagUnder = (categoryId: string) => {
    const label = newLabel.trim();
    if (!label) return;
    const made = actions.addTag(
      label,
      'tag',
      TAG_COLORS[(state.tags.length + 1) % TAG_COLORS.length],
      categoryId || undefined,
    );
    if (!made) {
      toast(`You already have one called “${label}”.`);
      return;
    }
    setNewLabel('');
    setAddingUnder(null);
    toast(categoryId ? `Tag “${made.label}” added.` : `Tag “${made.label}” added, filed under N/A.`);
  };

  const addCategory = () => {
    const label = newLabel.trim();
    if (!label) return;
    const made = actions.addTag(label, 'box', TAG_COLORS[categories.length % TAG_COLORS.length]);
    if (!made) {
      toast(`You already have one called “${label}”.`);
      return;
    }
    setNewLabel('');
    setAddingCategory(false);
    toast(`Category “${made.label}” created.`);
  };

  /** The tags with no category of their own, kept at the foot under N/A. */
  const heads = new Set(categories.map((c) => c.id));
  const loose = state.tags.filter((t) => !heads.has(t.id) && !t.parentId);

  /** The rename-or-delete panel, identical wherever it opens. */
  const editor = (noun: 'category' | 'tag') => (
    <View style={styles.editor}>
      <View style={styles.editorRow}>
        <TextInput
          value={draft}
          onChangeText={(next) => {
            setDraft(next);
            setConfirming(false);
          }}
          placeholder={`Rename this ${noun}…`}
          placeholderTextColor={color.inkFaint}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={rename}
          style={styles.input}
          accessibilityLabel={`New name for this ${noun}`}
        />
        <Pressable
          onPress={rename}
          disabled={!draft.trim()}
          accessibilityRole="button"
          accessibilityLabel="Save new name"
          style={[styles.save, !draft.trim() && styles.saveOff]}
        >
          <Text style={styles.saveText}>Save</Text>
        </Pressable>
      </View>
      <View style={styles.editorActions}>
        <Pressable onPress={closeEditor} hitSlop={8} accessibilityRole="button">
          <Text style={styles.cancel}>Cancel</Text>
        </Pressable>
        <Pressable
          onPress={() => (confirming ? remove() : setConfirming(true))}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={confirming ? `Confirm deleting this ${noun}` : `Delete this ${noun}`}
        >
          <Text style={styles.delete}>
            {confirming
              ? noun === 'category'
                ? 'Sure? Tags inside are kept'
                : 'Sure?'
              : 'Delete'}
          </Text>
        </Pressable>
      </View>
    </View>
  );

  /** One tag under a heading — the same row whichever heading it is under. */
  const tagRow = (tag: Tag) => {
    const used = counts.get(tag.id) ?? 0;
    return (
      <View key={tag.id}>
        <Pressable
          onPress={() => startEdit(tag)}
          accessibilityRole="button"
          accessibilityLabel={`Edit tag ${tag.label} — ${usageLabel(used)}`}
          style={({ pressed }) => [styles.tagRow, pressed && styles.pressed]}
        >
          <Text style={[styles.tagLabel, { color: tag.color }]} numberOfLines={1}>
            {hashed(tag.label)}
          </Text>
          <Text style={[styles.count, used === 0 && styles.countNone]}>{usageLabel(used)}</Text>
          {rowMenu(tag, 'tag')}
        </Pressable>
        {editingId === tag.id && editor('tag')}
      </View>
    );
  };

  /** The "add a tag here" line at the foot of a heading. */
  const adder = (categoryId: string, under: string) =>
    addingUnder === categoryId ? (
      <View style={styles.editorRow}>
        <TextInput
          value={newLabel}
          onChangeText={setNewLabel}
          placeholder={`New tag under ${under}…`}
          placeholderTextColor={color.inkFaint}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => addTagUnder(categoryId)}
          style={styles.input}
          accessibilityLabel={`Name for the new tag under ${under}`}
        />
        <Pressable
          onPress={() => addTagUnder(categoryId)}
          disabled={!newLabel.trim()}
          accessibilityRole="button"
          accessibilityLabel="Add this tag"
          style={[styles.save, !newLabel.trim() && styles.saveOff]}
        >
          <Text style={styles.saveText}>Add</Text>
        </Pressable>
      </View>
    ) : (
      <Pressable
        onPress={() => {
          setAddingUnder(categoryId);
          setNewLabel('');
          setAddingCategory(false);
          closeEditor();
        }}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Add a tag under ${under}`}
        style={({ pressed }) => [styles.addRow, pressed && styles.pressed]}
      >
        <Text style={styles.addText}>+ Add a tag</Text>
      </Pressable>
    );

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.scrim}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />

        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.grip} />
          <View style={styles.head}>
            <Text style={styles.title}>Tags & categories</Text>
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button">
              <Text style={styles.done}>Done</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {categories.length === 0 && loose.length === 0 && (
              <Text style={styles.empty}>
                Nothing yet. A category is a heading — Health, Work — and tags are the finer
                labels filed under one.
              </Text>
            )}

            {categories.map((category) => {
              const used = counts.get(category.id) ?? 0;
              const children = state.tags.filter((t) => t.parentId === category.id);
              return (
                <View key={category.id} style={styles.group}>
                  <Pressable
                    onPress={() => startEdit(category)}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit category ${category.label} — ${usageLabel(used)}`}
                    style={({ pressed }) => [styles.categoryRow, pressed && styles.pressed]}
                  >
                    <Text style={styles.categoryIcon}>📁</Text>
                    <Text style={styles.categoryLabel} numberOfLines={1}>
                      {category.label}
                    </Text>
                    <Text style={[styles.count, used === 0 && styles.countNone]}>
                      {usageLabel(used)}
                    </Text>
                    {rowMenu(category, 'category')}
                  </Pressable>
                  {editingId === category.id && editor('category')}

                  {children.map(tagRow)}
                  {adder(category.id, category.label)}
                </View>
              );
            })}

            {/* The tags nobody filed. A heading of their own rather than a
                silent omission: they are pickable everywhere the others are,
                and a list that showed only filed tags would be lying about
                what you have. */}
            {loose.length > 0 && (
              <View style={styles.group}>
                <View style={styles.categoryRow}>
                  <Text style={styles.categoryIcon}>❓</Text>
                  <Text style={styles.categoryLabel}>No category</Text>
                </View>
                {loose.map(tagRow)}
                {adder('', 'no category')}
              </View>
            )}

            {addingCategory ? (
              <View style={styles.editorRow}>
                <TextInput
                  value={newLabel}
                  onChangeText={setNewLabel}
                  placeholder="New category name…"
                  placeholderTextColor={color.inkFaint}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={addCategory}
                  style={styles.input}
                  accessibilityLabel="Name for the new category"
                />
                <Pressable
                  onPress={addCategory}
                  disabled={!newLabel.trim()}
                  accessibilityRole="button"
                  accessibilityLabel="Add this category"
                  style={[styles.save, !newLabel.trim() && styles.saveOff]}
                >
                  <Text style={styles.saveText}>Add</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={() => {
                  setAddingCategory(true);
                  setNewLabel('');
                  setAddingUnder(null);
                  closeEditor();
                }}
                accessibilityRole="button"
                accessibilityLabel="Add a category"
                style={({ pressed }) => [styles.newCategory, pressed && styles.pressed]}
              >
                <Text style={styles.newCategoryText}>+ Add a category</Text>
              </Pressable>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { flex: 1, backgroundColor: 'rgba(17,24,39,0.35)' },
  sheet: {
    backgroundColor: color.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 8,
    maxHeight: '85%',
  },
  grip: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: color.line,
    marginBottom: 12,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
  },
  title: { ...type.h2, fontSize: 17 },
  done: { ...type.eyebrow, color: color.primary },

  list: { marginTop: 4 },
  listContent: { paddingBottom: 16, gap: 14 },
  empty: { ...type.small, color: color.inkSoft, paddingVertical: 20, textAlign: 'center' },

  group: {
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    backgroundColor: color.card,
    overflow: 'hidden',
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: color.surface,
  },
  categoryIcon: { fontSize: 13 },
  categoryLabel: { ...type.body, fontFamily: font.semibold, fontSize: 14, flex: 1 },

  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 24,
    paddingRight: 12,
    paddingVertical: 9,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  tagLabel: { ...type.small, fontFamily: font.medium, fontSize: 13, flex: 1 },

  // The number is the point of this view, so it is legible rather than faint —
  // except at nought, which is the one value worth reading as an absence.
  count: { ...type.small, fontSize: 11, color: color.inkSoft },
  countNone: { color: color.inkFaint },

  addRow: {
    paddingLeft: 24,
    paddingVertical: 9,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  addText: { ...type.small, fontSize: 12, color: color.primary },

  editor: {
    gap: 8,
    padding: 10,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
    backgroundColor: color.surface,
  },
  editorRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  editorActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  input: {
    ...type.body,
    fontSize: 13,
    flex: 1,
    color: color.ink,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  save: {
    backgroundColor: color.primary,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  saveOff: { backgroundColor: color.inkFaint },
  saveText: { ...type.button, fontSize: 13, color: color.onAccent },
  cancel: { ...type.eyebrow, color: color.inkSoft },
  delete: { ...type.eyebrow, color: color.danger },

  newCategory: {
    alignItems: 'center',
    paddingVertical: 13,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.primary,
    backgroundColor: color.card,
  },
  newCategoryText: { ...type.eyebrow, color: color.primary },

  pressed: { opacity: 0.6 },
});
