import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenHeader } from '../components/ScreenHeader';
import { TagGlyph } from '../components/TagGlyph';
import { toast } from '../components/Toast';
import { Card } from '../components/ui';
import { ThreeDotsMenu } from '../components/ThreeDotsMenu';
import { syncAsks } from '../notify';
import { actions, getState, useStore } from '../store';
import { color, font, hairline, lift, radius, type } from '../theme';
import {
  TAG_COLORS,
  TAG_ICONS,
  categoriesOf,
  hashed,
  isCategory,
  type EntryType,
  type Tag,
} from '../types';

const DEFAULT_ASK_TIME = '20:00';
const DEFAULT_ASK_TYPE: EntryType = 'idea';

export function TagsScreen({ onBack }: { onBack: () => void }) {
  const state = useStore();
  const insets = useSafeAreaInsets();

  const [label, setLabel] = React.useState('');
  const [icon, setIcon] = React.useState<string>(TAG_ICONS[0]);
  const [tone, setTone] = React.useState<string>(TAG_COLORS[0]);
  const [editing, setEditing] = React.useState<Tag | null>(null);
  const [composing, setComposing] = React.useState(false);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [parentId, setParentId] = React.useState<string | null>(null);

  /** Top-level parent categories */
  const categories = React.useMemo(() => categoriesOf(state.tags), [state.tags]);
  const tagCount = state.tags.length - categories.length;

  const page = React.useRef<ScrollView>(null);
  const formY = React.useRef(0);

  const open = React.useCallback(() => {
    setComposing(true);
    requestAnimationFrame(() =>
      page.current?.scrollTo({ y: Math.max(0, formY.current - 12), animated: true }),
    );
  }, []);

  const reset = () => {
    setEditing(null);
    setLabel('');
    setIcon(TAG_ICONS[0]);
    setTone(TAG_COLORS[0]);
    setParentId(null);
    setComposing(false);
  };

  const save = () => {
    const name = label.trim();
    if (!name) return;

    if (editing) {
      actions.updateTag(editing.id, {
        label: name,
        icon,
        color: tone,
        parentId: parentId ?? undefined,
      });
      toast(`${name} updated`);
      reset();
      return;
    }

    if (actions.addTag(name, icon, tone, parentId ?? undefined) === null) {
      toast(`You already have a tag called ${name}`);
      return;
    }
    toast(`${name} added`);
    reset();
  };

  const edit = (tag: Tag) => {
    setEditing(tag);
    setLabel(tag.label);
    setIcon(tag.icon);
    setTone(tag.color);
    setParentId(tag.parentId ?? null);
    open();
  };

  const isSubTag = parentId !== null;

  const handleSelectMode = (mode: 'category' | 'tag') => {
    if (mode === 'category') {
      setParentId(null);
    } else {
      const available = categories.filter(
        (c) => c.id !== editing?.id && !descends(state.tags, c, editing),
      );
      setParentId(available[0]?.id ?? null);
    }
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Tags" onBack={onBack} />
      <ScrollView
        ref={page}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header Bar */}
        <View style={styles.listHead}>
          <Text style={styles.sectionTitle}>Your Categories</Text>
          <View style={styles.badgePill}>
            <Text style={styles.badgeText}>
              {categories.length} {categories.length === 1 ? 'Category' : 'Categories'} ·{' '}
              {tagCount} {tagCount === 1 ? 'Tag' : 'Tags'}
            </Text>
          </View>
        </View>

        {state.tags.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              No categories or tags created yet. Create a category to organize your tags, journal entries, and questions.
            </Text>
            <View style={styles.sampleBox}>
              <View style={styles.sampleRow}>
                <TagGlyph name="box" color={color.primaryInk} size={16} />
                <Text style={styles.sampleParent}>Work</Text>
                <View style={styles.tagChip}>
                  <Text style={styles.tagChipText}>Category</Text>
                </View>
              </View>
              {['Deep work', 'Meetings'].map((child) => (
                <View key={child} style={[styles.sampleRow, styles.sampleChild]}>
                  <View style={styles.guideLine} />
                  <Text style={styles.sampleText}>{child}</Text>
                  <Text style={styles.sampleTagNote}>Tag</Text>
                </View>
              ))}
            </View>
          </Card>
        ) : (
          <Card style={styles.listCard}>
            {ordered(state.tags).map(({ tag, depth }, index) => (
              <TagRowItem
                key={tag.id}
                tag={tag}
                depth={depth}
                first={index === 0}
                open={openId === tag.id}
                onToggle={() => setOpenId((current) => (current === tag.id ? null : tag.id))}
                onEdit={() => edit(tag)}
                onRemoved={() => {
                  if (openId === tag.id) setOpenId(null);
                  if (editing?.id === tag.id) reset();
                }}
              />
            ))}
          </Card>
        )}

        {/* Form Card */}
        <View
          onLayout={(event) => {
            formY.current = event.nativeEvent.layout.y;
          }}
        >
          {composing ? (
            <Card style={styles.formCard}>
              <View style={styles.formHeader}>
                <Text style={styles.formTitle}>
                  {editing
                    ? `Edit ${parentId ? 'Tag' : 'Category'}`
                    : `Create ${parentId ? 'Tag' : 'Category'}`}
                </Text>
                <Pressable onPress={reset} hitSlop={8}>
                  <Text style={styles.closeBtn}>✕</Text>
                </Pressable>
              </View>

              {/* Segmented Switcher: Category vs Tag */}
              <View style={styles.segmentedContainer}>
                <Pressable
                  onPress={() => handleSelectMode('category')}
                  style={[styles.segmentTab, !isSubTag && styles.segmentActive]}
                >
                  <Text style={[styles.segmentText, !isSubTag && styles.segmentTextActive]}>
                    Category
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => handleSelectMode('tag')}
                  style={[styles.segmentTab, isSubTag && styles.segmentActive]}
                >
                  <Text style={[styles.segmentText, isSubTag && styles.segmentTextActive]}>
                    Tag
                  </Text>
                </Pressable>
              </View>

              {/* Parent Category Selector when creating/editing a Tag under a Category */}
              {isSubTag && (
                <View style={styles.parentSection}>
                  <Text style={styles.fieldLabel}>FILE UNDER CATEGORY</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chipStrip}
                    keyboardShouldPersistTaps="handled"
                  >
                    {categories
                      .filter(
                        (candidate) =>
                          candidate.id !== editing?.id && !descends(state.tags, candidate, editing),
                      )
                      .map((candidate) => {
                        const selected = parentId === candidate.id;
                        return (
                          <Pressable
                            key={candidate.id}
                            onPress={() => setParentId(candidate.id)}
                            style={[
                              styles.parentChip,
                              selected && {
                                borderColor: candidate.color,
                                backgroundColor: candidate.color + '14',
                              },
                            ]}
                          >
                            <TagGlyph name={candidate.icon} color={candidate.color} size={14} />
                            <Text
                              style={[
                                styles.parentChipText,
                                { color: selected ? candidate.color : color.inkSoft },
                              ]}
                            >
                              under {candidate.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                  </ScrollView>
                </View>
              )}

              {/* Name Input */}
              <View style={styles.nameContainer}>
                <View style={[styles.iconBoxPreview, { backgroundColor: tone + '18' }]}>
                  <TagGlyph name={icon} color={tone} size={18} />
                </View>
                <TextInput
                  value={label}
                  onChangeText={setLabel}
                  placeholder={parentId ? 'Tag name (e.g. deep work)...' : 'Category name (e.g. Work)...'}
                  placeholderTextColor={color.inkFaint}
                  style={[styles.nameInput, { color: tone }]}
                  autoCapitalize="none"
                  returnKeyType="done"
                  onSubmitEditing={save}
                />
              </View>

              {/* Color Swatches */}
              <View style={styles.pickerSection}>
                <Text style={styles.fieldLabel}>COLOUR</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.swatchStrip}
                  keyboardShouldPersistTaps="handled"
                >
                  {TAG_COLORS.map((swatch) => {
                    const active = swatch === tone;
                    return (
                      <Pressable
                        key={swatch}
                        onPress={() => setTone(swatch)}
                        style={styles.colorWrapper}
                      >
                        <View
                          style={[
                            styles.colorDot,
                            { backgroundColor: swatch },
                            active && styles.colorDotActive,
                          ]}
                        />
                        {active && (
                          <View style={[styles.colorRing, { borderColor: swatch }]} />
                        )}
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              {/* Icon Swatches — headings only.
                  A tag is written with a hash and shows no icon anywhere, so
                  offering one here would be a control that changes nothing a
                  reader will ever see. */}
              {!isSubTag && (
              <View style={styles.pickerSection}>
                <Text style={styles.fieldLabel}>ICON</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.swatchStrip}
                  keyboardShouldPersistTaps="handled"
                >
                  {TAG_ICONS.map((name) => {
                    const active = name === icon;
                    return (
                      <Pressable
                        key={name}
                        onPress={() => setIcon(name)}
                        style={[
                          styles.iconChip,
                          active && {
                            borderColor: tone,
                            backgroundColor: tone + '15',
                          },
                        ]}
                      >
                        <TagGlyph
                          name={name}
                          color={active ? tone : color.inkFaint}
                          size={16}
                        />
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
              )}

              {/* Form Buttons */}
              <View style={styles.formActions}>
                <Pressable onPress={reset} style={styles.cancelBtn}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={save}
                  disabled={!label.trim()}
                  style={[styles.saveBtn, !label.trim() && styles.saveBtnDisabled]}
                >
                  <Text style={styles.saveBtnText}>
                    {editing ? 'Save Changes' : parentId ? 'Add Tag' : 'Add Category'}
                  </Text>
                </Pressable>
              </View>
            </Card>
          ) : (
            <Pressable
              onPress={open}
              style={({ pressed }) => [styles.newBtnContainer, pressed && styles.pressed]}
            >
              <Text style={styles.newBtnPlus}>+</Text>
              <Text style={styles.newBtnLabel}>Add Category or Tag</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function TagRowItem({
  tag,
  depth,
  first,
  open,
  onToggle,
  onEdit,
  onRemoved,
}: {
  tag: Tag;
  depth: number;
  first: boolean;
  open: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onRemoved: () => void;
}) {
  const state = useStore();
  const [assigning, setAssigning] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  const [asking, setAsking] = React.useState(false);
  const [question, setQuestion] = React.useState('');

  React.useEffect(() => {
    if (open) return;
    setAssigning(false);
    setAdding(false);
    setAsking(false);
  }, [open]);

  const category = isCategory(state.tags, tag);
  const under = state.tags.filter((t) => t.parentId === tag.id);
  const carrying = taggableTargets(state).filter((target) =>
    target.kind === 'ask' && category
      ? target.categoryId === tag.id
      : targetHasTag(state, target, tag),
  ).length;

  const addChild = () => {
    const name = draft.trim();
    if (!name) return;
    const made = actions.addTag(name, 'tag', tag.color, tag.id);
    if (!made) {
      toast(`You already have a label called ${name}`);
      return;
    }
    setDraft('');
    setAdding(false);
    toast(`${name} added under ${tag.label}`);
  };

  const addQuestion = () => {
    const text = question.trim();
    if (!text) return;
    const made = actions.addAsk(text, DEFAULT_ASK_TIME, DEFAULT_ASK_TYPE);
    actions.toggleAskLabel(made.id, tag.id);
    setQuestion('');
    setAsking(false);
    void syncAsks(getState());
    toast(`Asked at ${DEFAULT_ASK_TIME} daily, under ${tag.label}.`);
  };

  const remove = () => {
    const kind = category ? 'Category' : 'Tag';
    actions.removeTag(tag.id);
    onRemoved();
    toast(
      under.length > 0
        ? `${tag.label} removed · ${under.length} ${under.length === 1 ? 'tag' : 'tags'} now on their own`
        : `${kind} ${tag.label} removed`,
    );
  };

  const summary = [
    category && under.length > 0
      ? `${under.length} ${under.length === 1 ? 'tag' : 'tags'}`
      : null,
    carrying > 0 ? `${carrying} ${carrying === 1 ? 'question' : 'questions'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={[styles.rowBlock, !first && depth === 0 && styles.rowDivided]}>
      <Pressable
        style={[
          styles.row,
          depth > 0 && styles.rowChildIndent,
        ]}
        onPress={onToggle}
      >
        {depth > 0 && <View style={[styles.treeGuideLine, { backgroundColor: tag.color + '60' }]} />}
        {/* Only the headings wear one. A tag is written with a hash and needs
            no second mark saying it is a tag. */}
        {depth === 0 && <TagGlyph name={tag.icon} color={tag.color} size={18} />}
        <View style={styles.rowBody}>
          <Text
            style={[
              styles.rowLabel,
              depth > 0 ? styles.childLabel : styles.categoryLabel,
              { color: tag.color },
            ]}
            numberOfLines={1}
          >
            {depth > 0 ? hashed(tag.label) : tag.label}
          </Text>
        </View>
        {summary ? <Text style={styles.rowCountBadge}>{summary}</Text> : null}
        <Text style={[styles.chevron, open && styles.chevronOpen]}>⌄</Text>
      </Pressable>

      {/* Expanded Action Bar */}
      {open && (
        <View style={[styles.actionsRow, depth > 0 && styles.actionsChildIndent]}>
          <ThreeDotsMenu
            size="sm"
            label={`Options for ${tag.label}`}
            items={[{ key: 'edit', label: 'Edit', emoji: '✎', onPress: onEdit }]}
          />
          {category && (
            <Pressable onPress={() => setAdding((was) => !was)} style={styles.actionPill}>
              <Text style={styles.actionPillText}>{adding ? '− Tag' : '+ Tag'}</Text>
            </Pressable>
          )}
          <Pressable onPress={() => setAsking((was) => !was)} style={styles.actionPill}>
            <Text style={styles.actionPillText}>{asking ? '− Question' : '+ Question'}</Text>
          </Pressable>
          <Pressable onPress={() => setAssigning((was) => !was)} style={styles.actionPill}>
            <Text style={styles.actionPillText}>
              {carrying > 0 ? `Assign (${carrying})` : 'Assign'}
            </Text>
          </Pressable>
          <Pressable onPress={remove} style={[styles.actionPill, styles.actionPillDanger]}>
            <Text style={styles.actionDangerText}>Delete</Text>
          </Pressable>
        </View>
      )}

      {open && adding && (
        <View style={[styles.addRow, depth > 0 && styles.addRowChildIndent]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={`Tag name under ${tag.label}...`}
            placeholderTextColor={color.inkFaint}
            autoFocus
            autoCapitalize="none"
            returnKeyType="done"
            onSubmitEditing={addChild}
            style={styles.addInput}
          />
          <Pressable
            onPress={addChild}
            disabled={!draft.trim()}
            style={[styles.addButton, !draft.trim() && styles.addButtonOff]}
          >
            <Text style={styles.addButtonText}>Add Tag</Text>
          </Pressable>
        </View>
      )}

      {open && asking && (
        <View style={[styles.addRow, depth > 0 && styles.addRowChildIndent]}>
          <TextInput
            value={question}
            onChangeText={setQuestion}
            placeholder={`Question under ${tag.label}...`}
            placeholderTextColor={color.inkFaint}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={addQuestion}
            style={styles.addInput}
          />
          <Pressable
            onPress={addQuestion}
            disabled={!question.trim()}
            style={[styles.addButton, !question.trim() && styles.addButtonOff]}
          >
            <Text style={styles.addButtonText}>Add Question</Text>
          </Pressable>
        </View>
      )}

      {open && assigning && <AppliesAll tag={tag} depth={depth} />}
    </View>
  );
}

function ordered(tags: Tag[]): { tag: Tag; depth: number }[] {
  const out: { tag: Tag; depth: number }[] = [];
  const has = (id: string) => tags.some((t) => t.id === id);

  const walk = (parent: string | undefined, depth: number) => {
    for (const tag of tags) {
      const under = tag.parentId && has(tag.parentId) ? tag.parentId : undefined;
      if (under !== parent) continue;
      out.push({ tag, depth });
      walk(tag.id, depth + 1);
    }
  };

  walk(undefined, 0);
  return out;
}

function descends(tags: Tag[], candidate: Tag, tag: Tag | null): boolean {
  if (!tag) return false;
  const seen = new Set<string>();
  let walk = candidate.parentId;
  while (walk && !seen.has(walk)) {
    if (walk === tag.id) return true;
    seen.add(walk);
    walk = tags.find((t) => t.id === walk)?.parentId;
  }
  return false;
}

type TaggableKind = 'ask' | 'meal' | 'person' | 'idea' | 'task' | 'meeting' | 'place';
type TaggableTarget = {
  id: string;
  label: string;
  kind: TaggableKind;
  categoryId?: string;
  tagIds?: string[];
};

function taggableTargets(state: ReturnType<typeof useStore>): TaggableTarget[] {
  return [
    ...state.asks.map((item) => ({ id: item.id, label: item.question, kind: 'ask' as const, categoryId: item.categoryId, tagIds: item.tagIds })),
    ...state.meals.map((item) => ({ id: item.id, label: `Meal · ${item.text}`, kind: 'meal' as const, tagIds: item.tagIds })),
    ...state.people.map((item) => ({ id: item.id, label: `Person · ${item.name}`, kind: 'person' as const, tagIds: item.tagIds })),
    ...state.ideas.map((item) => ({ id: item.id, label: `Idea · ${item.text}`, kind: 'idea' as const, tagIds: item.tagIds })),
    ...state.tasks.map((item) => ({ id: item.id, label: `Task · ${item.text}`, kind: 'task' as const, tagIds: item.tagIds })),
    ...state.meetings.map((item) => ({ id: item.id, label: `Meeting · ${item.title}`, kind: 'meeting' as const, tagIds: item.tagIds })),
    ...state.places.map((item) => ({ id: item.id, label: `Place · ${item.name}`, kind: 'place' as const, tagIds: item.tagIds })),
  ];
}

function targetHasTag(state: ReturnType<typeof useStore>, target: TaggableTarget, tag: Tag): boolean {
  if ((target.tagIds ?? []).includes(tag.id)) return true;
  if (!isCategory(state.tags, tag)) return false;
  return (target.tagIds ?? []).some((id) => state.tags.find((candidate) => candidate.id === id)?.parentId === tag.id);
}

function AppliesAll({ tag, depth = 0 }: { tag: Tag; depth?: number }) {
  const state = useStore();
  const targets = taggableTargets(state);
  const category = isCategory(state.tags, tag);
  if (targets.length === 0) {
    return (
      <View style={[styles.appliesContainer, depth > 0 && { paddingLeft: 28 }]}>
        <Text style={styles.appliesEmpty}>Nothing to tag yet. Add a question or journal entry first.</Text>
      </View>
    );
  }
  return (
    <View style={[styles.appliesContainer, depth > 0 && { paddingLeft: 28 }]}>
      <Text style={styles.appliesTitle}>
        {category ? `Tap an item to file under ${tag.label}:` : `Tap an item to tag with ${tag.label}:`}
      </Text>
      <View style={styles.appliesChipGroup}>
        {targets.map((target) => {
          const on = target.kind === 'ask' && category ? target.categoryId === tag.id : targetHasTag(state, target, tag);
          return (
            <Pressable
              key={`${target.kind}:${target.id}`}
              onPress={() => target.kind === 'ask' ? actions.toggleAskLabel(target.id, tag.id) : actions.toggleTagOnEntry({ kind: target.kind, id: target.id }, tag.id)}
              style={({ pressed }) => [
                styles.targetChip,
                on && { borderColor: tag.color, backgroundColor: tag.color + '12' },
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.targetChipText,
                  { color: on ? tag.color : color.inkSoft },
                  on && styles.targetChipTextActive,
                ]}
                numberOfLines={1}
              >
                {target.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: 16, gap: 16 },

  // List Header
  listHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  sectionTitle: { ...type.h3, fontSize: 17 },
  badgePill: {
    backgroundColor: color.line,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  badgeText: { ...type.small, fontSize: 11, fontFamily: font.semibold, color: color.inkSoft },

  // Cards
  listCard: { borderRadius: radius.xl, overflow: 'hidden' },
  emptyCard: { padding: 20, gap: 12 },
  emptyText: { ...type.bodyMuted, fontSize: 14 },

  // Sample Box
  sampleBox: { gap: 8, marginTop: 8, paddingLeft: 4 },
  sampleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sampleChild: { paddingLeft: 20, position: 'relative' },
  sampleParent: { ...type.body, fontFamily: font.semibold },
  sampleText: { ...type.small, color: color.inkSoft },
  sampleTagNote: { ...type.small, fontSize: 10, color: color.inkFaint },
  tagChip: {
    backgroundColor: color.primaryFixed,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  tagChipText: { ...type.small, fontSize: 10, fontFamily: font.semibold, color: color.primaryInk },
  guideLine: {
    position: 'absolute',
    left: 8,
    top: -2,
    bottom: 8,
    width: 2,
    backgroundColor: color.line,
    borderRadius: 1,
  },

  // Row Item
  rowBlock: { paddingBottom: 0 },
  rowDivided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    position: 'relative',
  },
  rowChildIndent: { paddingLeft: 34 },
  treeGuideLine: {
    position: 'absolute',
    left: 20,
    top: 0,
    bottom: 0,
    width: 2,
    borderRadius: 1,
  },
  rowBody: { flex: 1 },
  rowLabel: { ...type.body },
  categoryLabel: { fontFamily: font.semibold, fontSize: 15 },
  childLabel: { fontFamily: font.medium, fontSize: 14 },
  rowCountBadge: {
    ...type.small,
    fontSize: 11,
    color: color.inkFaint,
    backgroundColor: color.surface,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  chevron: { ...type.small, fontSize: 12, color: color.inkFaint, marginLeft: 2 },
  chevronOpen: { transform: [{ rotate: '180deg' }] },

  // Row Action Buttons
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
    marginTop: -2,
  },
  actionsChildIndent: { paddingLeft: 34 },
  actionPill: {
    backgroundColor: color.surface,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  actionPillText: { ...type.small, fontSize: 12, fontFamily: font.medium, color: color.ink },
  actionPillDanger: { borderColor: color.overdueFixed, backgroundColor: color.dangerSoft },
  actionDangerText: { ...type.small, fontSize: 12, fontFamily: font.medium, color: color.danger },

  // Inline Add Inputs
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  addRowChildIndent: { paddingLeft: 34 },
  addInput: {
    ...type.small,
    flex: 1,
    color: color.ink,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  addButton: {
    backgroundColor: color.primary,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 9,
    justifyContent: 'center',
  },
  addButtonOff: { backgroundColor: color.inkFaint },
  addButtonText: { ...type.button, fontSize: 12, color: color.onAccent },

  // Applies Container
  appliesContainer: { paddingHorizontal: 16, paddingBottom: 14, gap: 8 },
  appliesTitle: { ...type.eyebrow, fontSize: 10, color: color.inkSoft },
  appliesEmpty: { ...type.small, color: color.inkFaint },
  appliesChipGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  targetChip: {
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  targetChipText: { ...type.small, fontSize: 11 },
  targetChipTextActive: { fontFamily: font.semibold },

  // Composer / Form Card
  formCard: { padding: 18, gap: 16, borderRadius: radius.xl },
  formHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  formTitle: { ...type.h3, fontSize: 16 },
  closeBtn: { fontSize: 16, color: color.inkFaint, padding: 4 },

  // Segmented Switcher
  segmentedContainer: {
    flexDirection: 'row',
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    padding: 3,
  },
  segmentTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: radius.md - 2,
  },
  segmentActive: {
    backgroundColor: color.card,
    ...lift.card,
  },
  segmentText: { ...type.small, fontSize: 13, fontFamily: font.medium, color: color.inkSoft },
  segmentTextActive: { fontFamily: font.semibold, color: color.ink },

  // Parent Category Section
  parentSection: { gap: 8 },
  chipStrip: { gap: 8, paddingRight: 4, alignItems: 'center' },
  parentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  parentChipText: { ...type.small, fontSize: 12, fontFamily: font.medium },

  // Input Box
  nameContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 4,
    backgroundColor: color.surface,
  },
  iconBoxPreview: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameInput: {
    flex: 1,
    ...type.body,
    fontFamily: font.semibold,
    paddingVertical: 8,
  },

  // Picker Sections
  pickerSection: { gap: 8 },
  fieldLabel: { ...type.eyebrow, fontSize: 10, color: color.inkSoft },
  swatchStrip: { gap: 10, paddingRight: 4, alignItems: 'center' },

  // Color Dots
  colorWrapper: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  colorDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  colorDotActive: {
    transform: [{ scale: 0.9 }],
  },
  colorRing: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
  },

  // Icon Chips
  iconChip: {
    width: 38,
    height: 38,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Form Footer Actions
  formActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelBtn: {
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: { ...type.button, fontSize: 14, color: color.ink },
  saveBtn: {
    flex: 1,
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnDisabled: { backgroundColor: color.inkFaint },
  saveBtnText: { ...type.button, fontSize: 14, color: color.onAccent },

  // Floating Trigger Button
  newBtnContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.xl,
    paddingVertical: 14,
    paddingHorizontal: 20,
    ...lift.card,
  },
  newBtnPlus: { fontSize: 18, color: color.primary, fontFamily: font.bold, marginTop: -2 },
  newBtnLabel: { ...type.button, fontSize: 14, color: color.ink, fontFamily: font.semibold },
  pressed: { opacity: 0.7 },
});
