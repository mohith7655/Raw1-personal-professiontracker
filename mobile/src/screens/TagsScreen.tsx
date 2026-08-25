import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenHeader } from '../components/ScreenHeader';
import { TagGlyph } from '../components/TagGlyph';
import { toast } from '../components/Toast';
import { Card } from '../components/ui';
import { actions, useStore } from '../store';
import { color, hairline, radius, type } from '../theme';
import { TAG_COLORS, TAG_ICONS, type Tag } from '../types';

/**
 * The user's own labels.
 *
 * The app names records by shape — meal, idea, person — and that vocabulary is
 * fixed, because the storage depends on it. This is the other vocabulary: what
 * you call a thing. "Knowledge", "eating out", "deep work" are not shapes, and
 * nothing here needs to know what any of them mean.
 *
 * A tag is a word, an icon and a colour, and the colour dresses the word only.
 * A row tinted end to end reads as a status — overdue, failing, urgent — and a
 * tag is a name, not a verdict.
 */
export function TagsScreen({ onBack }: { onBack: () => void }) {
  const state = useStore();
  const insets = useSafeAreaInsets();

  const [label, setLabel] = React.useState('');
  const [icon, setIcon] = React.useState<string>(TAG_ICONS[0]);
  const [tone, setTone] = React.useState<string>(TAG_COLORS[0]);
  /** The tag being edited, or null while the form is making a new one. */
  const [editing, setEditing] = React.useState<Tag | null>(null);
  /** The tag this one sits under, or null for a top-level tag. */
  const [parentId, setParentId] = React.useState<string | null>(null);

  const reset = () => {
    setEditing(null);
    setLabel('');
    setIcon(TAG_ICONS[0]);
    setTone(TAG_COLORS[0]);
    setParentId(null);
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

    // Null means the name is taken — see the store. Said plainly here rather
    // than silently merging into the tag that already holds it.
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
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Tags" onBack={onBack} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Card style={styles.card}>
          <Text style={type.eyebrow}>{editing ? 'Edit tag' : 'New tag'}</Text>

          <View style={styles.previewRow}>
            <TagGlyph name={icon} color={tone} />
            {/* The colour on the word and nowhere else — this row is the
                promise the rest of the app has to keep. */}
            <Text style={[styles.preview, { color: tone }]} numberOfLines={1}>
              {label.trim() || 'Your tag'}
            </Text>
            {/* Said at the top, where the tag is being drawn, rather than only
                at the control three sections below it. */}
            {parentId ? (
              <Text style={styles.under} numberOfLines={1}>
                under {state.tags.find((t) => t.id === parentId)?.label}
              </Text>
            ) : null}
          </View>

          <TextInput
            value={label}
            onChangeText={setLabel}
            placeholder="knowledge, eating out, deep work…"
            placeholderTextColor={color.inkFaint}
            style={styles.input}
            autoCapitalize="none"
            returnKeyType="done"
            onSubmitEditing={save}
          />

          <Text style={styles.groupLabel}>Icon</Text>
          <View style={styles.grid}>
            {TAG_ICONS.map((name) => (
              <Pressable
                key={name}
                onPress={() => setIcon(name)}
                accessibilityRole="button"
                accessibilityLabel={`Icon ${name}`}
                accessibilityState={{ selected: name === icon }}
                style={[styles.swatch, name === icon && { borderColor: tone }]}
              >
                <TagGlyph name={name} color={name === icon ? tone : color.inkFaint} />
              </Pressable>
            ))}
          </View>

          <Text style={styles.groupLabel}>Colour</Text>
          <View style={styles.grid}>
            {TAG_COLORS.map((swatch) => (
              <Pressable
                key={swatch}
                onPress={() => setTone(swatch)}
                accessibilityRole="button"
                accessibilityLabel={`Colour ${swatch}`}
                accessibilityState={{ selected: swatch === tone }}
                style={[styles.swatch, swatch === tone && { borderColor: swatch }]}
              >
                {/* The letter, not a filled chip: the colour is only ever going
                    to appear on text, so the picker shows it as text. */}
                <Text style={[styles.swatchLetter, { color: swatch }]}>A</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.groupLabel}>Parent tag</Text>
          {/* The control was a row of names under the words "Sits under", which
              says what it does only to someone who already knows. The heading
              names the thing, and the line says what each half of the choice
              means — including that not choosing is a real answer and the one
              most tags want. */}
          <Text style={styles.hint}>
            {state.tags.length === 0 || (state.tags.length === 1 && editing)
              ? 'Leave as None. Once you have a second tag, this is where you file it under the first.'
              : 'None makes a top-level tag. Picking one makes this a child of it, listed underneath.'}
          </Text>
          <View style={styles.grid}>
            <Pressable
              onPress={() => setParentId(null)}
              accessibilityRole="button"
              accessibilityLabel="No parent — a top-level tag"
              accessibilityState={{ selected: parentId === null }}
              style={[styles.parent, parentId === null && { borderColor: tone }]}
            >
              <Text style={[styles.parentText, parentId === null && { color: tone }]}>
                None · top level
              </Text>
            </Pressable>
            {/* A tag cannot sit under itself or under anything below it — the
                store refuses the loop, and offering it here would be offering
                something that silently does nothing. */}
            {state.tags
              .filter((candidate) => candidate.id !== editing?.id && !descends(state.tags, candidate, editing))
              .map((candidate) => (
                <Pressable
                  key={candidate.id}
                  onPress={() => setParentId(candidate.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: parentId === candidate.id }}
                  style={[styles.parent, parentId === candidate.id && { borderColor: candidate.color }]}
                >
                  <Text
                    style={[
                      styles.parentText,
                      { color: parentId === candidate.id ? candidate.color : color.inkSoft },
                    ]}
                    numberOfLines={1}
                  >
                    {candidate.label}
                  </Text>
                </Pressable>
              ))}
          </View>

          <View style={styles.actions}>
            {editing ? (
              <Pressable onPress={reset} accessibilityRole="button" style={styles.ghost}>
                <Text style={styles.ghostText}>Cancel</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={save}
              disabled={!label.trim()}
              accessibilityRole="button"
              style={[styles.save, !label.trim() && styles.saveOff]}
            >
              <Text style={styles.saveText}>{editing ? 'Save' : 'Add tag'}</Text>
            </Pressable>
          </View>
        </Card>

        <View style={styles.listHead}>
          <Text style={type.eyebrow}>Your tags</Text>
          <Text style={styles.count}>{state.tags.length}</Text>
        </View>

        {state.tags.length === 0 ? (
          <Card style={styles.empty}>
            <Text style={styles.emptyText}>
              No tags yet. A tag is what you call a thing — the app already knows what shape it is.
            </Text>
            {/* Drawn rather than described. "Tags can be nested" is a sentence
                nobody pictures; two rows under a third is the whole idea, and
                it is the same shape the real list takes once there is one. */}
            <View style={styles.sample}>
              <View style={styles.sampleRow}>
                <TagGlyph name="box" color={color.inkFaint} size={14} />
                <Text style={styles.sampleParent}>Work</Text>
              </View>
              {['Deep work', 'Meetings'].map((child) => (
                <View key={child} style={[styles.sampleRow, styles.sampleChild]}>
                  <Text style={styles.branch}>└</Text>
                  <TagGlyph name="tag" color={color.inkFaint} size={13} />
                  <Text style={styles.sampleText}>{child}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.emptyText}>
              Make one, then make another and set “Sits under” to the first.
            </Text>
          </Card>
        ) : (
          <Card style={styles.list}>
            {ordered(state.tags).map(({ tag, depth }, index) => (
              // A rule only between families, never between a parent and its
              // own children — a line through the middle of a group is what
              // made the child read as an unrelated tag that happened to be
              // indented, rather than as part of what is above it.
              <View key={tag.id} style={[styles.rowBlock, index > 0 && depth === 0 && styles.divided]}>
              <View style={[styles.row, depth > 0 && { paddingLeft: 14 + depth * 18 }]}>
                {/* A child is drawn under its parent and indented, so the two
                    read as one thing and its kinds rather than as three words
                    that happen to be adjacent. */}
                {depth > 0 && <Text style={styles.branch}>└─</Text>}
                <TagGlyph name={tag.icon} color={tag.color} />
                <Pressable
                  style={styles.rowBody}
                  onPress={() => edit(tag)}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${tag.label}`}
                >
                  <Text
                    style={[styles.rowLabel, depth > 0 && styles.rowChild, { color: tag.color }]}
                    numberOfLines={1}
                  >
                    {tag.label}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    actions.removeTag(tag.id);
                    if (editing?.id === tag.id) reset();
                    toast(`${tag.label} removed`);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${tag.label}`}
                  hitSlop={10}
                >
                  <Text style={styles.remove}>Remove</Text>
                </Pressable>
              </View>

              {/* What this tag is on. Managed from here rather than from each
                  question and trigger, because attaching one label to six
                  things is one job, and doing it from the other side is six. */}
              <Applies tag={tag} depth={depth} />
              </View>
            ))}
          </Card>
        )}
      </ScrollView>
    </View>
  );
}

/**
 * The tags as a tree, flattened back into rows with their depth.
 *
 * Parents first, each followed by its own children — which is the order the
 * list has to be drawn in, and the only place the nesting is worked out.
 * Orphans, whose parent was deleted out from under them mid-render, are shown
 * at the top level rather than dropped.
 */
function ordered(tags: Tag[]): { tag: Tag; depth: number }[] {
  const out: { tag: Tag; depth: number }[] = [];
  const has = (id: string) => tags.some((t) => t.id === id);

  const walk = (parent: string | undefined, depth: number) => {
    for (const tag of tags) {
      const under = tag.parentId && has(tag.parentId) ? tag.parentId : undefined;
      if (under !== parent) continue;
      out.push({ tag, depth });
      // Depth is capped only by the store's loop guard; nothing here needs a
      // limit, because a tree with no cycles always terminates.
      walk(tag.id, depth + 1);
    }
  };

  walk(undefined, 0);
  return out;
}

/**
 * Whether `candidate` sits somewhere below `tag`.
 *
 * Used to keep a tag from being offered its own descendant as a parent, which
 * would make a loop the store would then refuse — better not to offer it than
 * to offer it and do nothing.
 */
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

/**
 * The questions and triggers a tag is attached to.
 *
 * Both lists in one place because they are the same decision — "this label
 * belongs on that" — and splitting them by what kind of thing it is would make
 * the user hold the distinction the app already knows.
 */
function Applies({ tag, depth = 0 }: { tag: Tag; depth?: number }) {
  const state = useStore();
  const targets = [
    ...state.asks.map((ask) => ({ kind: 'ask' as const, id: ask.id, label: ask.question })),
    ...state.triggers.map((t) => ({ kind: 'trigger' as const, id: t.id, label: t.label })),
    // The two daily reminders. Not records with ids of their own, so they are
    // addressed by which one they are.
    { kind: 'reminder' as const, id: 'morning', label: state.reminders.morningLabel || 'Morning' },
    { kind: 'reminder' as const, id: 'evening', label: state.reminders.eveningLabel || 'Evening' },
  ];

  if (targets.length === 0) return null;

  return (
    <View style={[styles.applies, depth > 0 && { paddingLeft: 14 + depth * 18 + 16 }]}>
      <Text style={styles.appliesLabel}>On</Text>
      <View style={styles.appliesRow}>
        {targets.map((target) => {
          const source =
            target.kind === 'ask'
              ? state.asks.find((a) => a.id === target.id)?.tagIds
              : target.kind === 'trigger'
                ? state.triggers.find((t) => t.id === target.id)?.tagIds
                : target.id === 'evening'
                  ? state.reminders.eveningTagIds
                  : state.reminders.morningTagIds;
          const on = (source ?? []).includes(tag.id);
          return (
            <Pressable
              key={`${target.kind}:${target.id}`}
              onPress={() => actions.toggleTagOn({ kind: target.kind, id: target.id }, tag.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${tag.label} on ${target.label}`}
              style={({ pressed }) => [
                styles.target,
                on && { borderColor: tag.color },
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.targetText,
                  { color: on ? tag.color : color.inkSoft },
                  on && styles.targetOn,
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
  content: { padding: 16, gap: 14 },
  card: { padding: 14, gap: 10 },

  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  preview: { ...type.body, fontFamily: 'InterSemiBold', flex: 1 },

  input: {
    ...type.body,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },

  groupLabel: { ...type.small, fontSize: 11, color: color.inkFaint, marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swatch: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchLetter: { ...type.body, fontFamily: 'InterBold', fontSize: 17 },
  parent: {
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: color.line,
    paddingHorizontal: 12,
    paddingVertical: 7,
    maxWidth: '100%',
  },
  parentText: { ...type.small, fontSize: 12, fontFamily: 'InterSemiBold', color: color.inkSoft },
  hint: { ...type.small, fontSize: 11, color: color.inkFaint, marginBottom: 4 },
  under: { ...type.small, fontSize: 11, color: color.inkFaint },

  actions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  save: {
    flex: 1,
    backgroundColor: color.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveOff: { backgroundColor: color.inkFaint },
  saveText: { ...type.button, color: color.onAccent },
  ghost: {
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  ghostText: { ...type.button, color: color.ink },

  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { ...type.small, fontSize: 11 },
  empty: { padding: 16 },
  emptyText: { ...type.small, color: color.inkSoft },
  list: { overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  rowBlock: { paddingBottom: 2 },
  branch: { ...type.small, color: color.inkFaint, marginRight: -2 },
  rowChild: { fontFamily: 'InterMedium', fontSize: 14 },
  sample: {
    gap: 6,
    marginTop: 12,
    marginBottom: 12,
    paddingLeft: 2,
  },
  sampleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  sampleChild: { paddingLeft: 16 },
  sampleParent: { ...type.body, fontFamily: 'InterSemiBold', color: color.inkFaint },
  sampleText: { ...type.small, color: color.inkFaint },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  applies: { paddingHorizontal: 14, paddingBottom: 10, gap: 5 },
  appliesLabel: { ...type.eyebrow, fontSize: 10, color: color.inkFaint },
  appliesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  target: {
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  targetText: { ...type.small, fontSize: 11 },
  targetOn: { fontFamily: 'InterSemiBold' },
  pressed: { opacity: 0.7 },
  rowBody: { flex: 1 },
  rowLabel: { ...type.body, fontFamily: 'InterSemiBold' },
  remove: { ...type.small, fontSize: 11, color: color.danger },
});
