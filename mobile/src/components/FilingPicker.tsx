import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { labelsUnder } from '../lib/filing';
import { color, font, hairline, radius, type } from '../theme';
import { hashed, type Tag } from '../types';
import { FilterRail } from './FilterRail';
import { PlusGlyph } from './PlusGlyph';
import { HeaderBelow } from './ScreenHeader';
import { TagGlyph } from './TagGlyph';
import { TagWord } from './TagWord';
import { ThreeDotsMenu } from './ThreeDotsMenu';
import { VoiceField } from './VoiceField';

/**
 * One filing control everywhere, on one row: the category, then its tags
 * beside it.
 *
 * The tags wait for the category. Until one is picked the row offers only
 * categories; once it is, the category shrinks to its solid pill at the start
 * of the row and the tags under it take the rest of the same line. It was two
 * rows — Categories, and Tags under them — with every tag in the journal on
 * offer before anything said which heading they were being read against, so
 * the second row was a list of words from every part of a life at once.
 *
 * Hosts draw this above everything else on the form and fade the rest behind
 * `AfterFiling` until `filingDone` says it is filed.
 */
export function FilingPicker({
  categories,
  tags,
  categoryId,
  tagIds,
  onCategory,
  onToggleTag,
  onCreateTag,
  locked = true,
  editing: heldEditing,
  tagsBelow = false,
}: {
  categories: Tag[];
  tags: Tag[];
  categoryId: string | undefined;
  tagIds: string[];
  onCategory: (categoryId: string | undefined) => void;
  onToggleTag: (tagId: string) => void;
  onCreateTag?: (label: string) => Tag | null;
  locked?: boolean;
  editing?: boolean;
  /**
   * The chosen category's tags on a line of their own under it, wrapping,
   * rather than beside it in a rail that scrolls.
   *
   * For a picker sharing a line with something else — the interview's title,
   * through `ScreenHeader`'s `beside` — where the room beside the category is
   * a third of a phone and the tags ran off its edge, most of them never
   * seen. The owner's call, 30 Sep: the category stays on the title's line,
   * the tags go on the line below.
   */
  tagsBelow?: boolean;
}) {
  const [ownEditing, setOwnEditing] = React.useState(!locked);
  const editing = heldEditing ?? ownEditing;
  const ownsLock = locked && heldEditing === undefined;

  const chosenCategory = categories.find((c) => c.id === categoryId);

  const offeredTags = React.useMemo(() => {
    const under = labelsUnder(tags, chosenCategory?.id);
    // Anything already on the entry stays offered even when the heading it
    // belongs to has since been narrowed away — it is filing the answer
    // either way, and a label you cannot see is worse than one you can.
    return tags.filter((tag) => under.includes(tag) || tagIds.includes(tag.id));
  }, [tags, chosenCategory, tagIds]);

  const chosenTags = React.useMemo(
    () => tags.filter((tag) => tagIds.includes(tag.id)),
    [tags, tagIds],
  );

  const unchosen = React.useMemo(
    () => offeredTags.filter((tag) => !tagIds.includes(tag.id)),
    [offeredTags, tagIds],
  );

  const clearCategory = () => {
    onCategory(undefined);
    chosenTags.forEach((tag) => onToggleTag(tag.id));
  };

  const tagsNote = offeredTags.length === 0 ? 'No tags yet' : undefined;

  const [adding, setAdding] = React.useState(false);

  const [naming, setNaming] = React.useState(false);
  const [draft, setDraft] = React.useState('');

  const takeTag = (tagId: string) => {
    onToggleTag(tagId);
    setAdding(false);
    setNaming(false);
    setDraft('');
  };

  const create = () => {
    const word = draft.trim();
    if (!word || !onCreateTag) return;
    const made = onCreateTag(word);
    if (!made) return;
    if (!tagIds.includes(made.id)) onToggleTag(made.id);
    setDraft('');
    setNaming(false);
    setAdding(false);
  };

  React.useEffect(() => {
    if (chosenTags.length === 0 && adding) setAdding(false);
  }, [adding, chosenTags.length]);

  const railOpen = chosenTags.length === 0 || adding || naming;

  const canMore = unchosen.length > 0 || !!onCreateTag;

  /** A tag already on the entry, drawn as the answer it is — one tap takes it off. */
  const chosenChip = (tag: Tag) =>
    editing ? (
      <Pressable key={tag.id} onPress={() => onToggleTag(tag.id)}
        accessibilityRole="checkbox" accessibilityState={{ checked: true }}
        accessibilityLabel={`Tag ${tag.label}`} style={styles.word}>
        <TagWord tag={tag} size={12} />
        <Text style={styles.note}>✕</Text>
      </Pressable>
    ) : <TagWord key={tag.id} tag={tag} size={12} accessibilityLabel={`Filed under ${tag.label}`} />;

  /** What a chosen category offers: its tags on the entry, then the rest or the ＋. */
  const tagChoices = (
    <>
      {chosenTags.map(chosenChip)}
      {railOpen ? (
        <>
          {chosenTags.length > 0 && (
            <Pressable onPress={() => { setAdding(false); setNaming(false); }}
              accessibilityRole="button" accessibilityLabel="Done adding tags" hitSlop={8} style={styles.more}>
              <Text style={styles.note}>✕</Text>
            </Pressable>
          )}
          {unchosen.map((tag) => (
            <Pressable key={tag.id} onPress={() => takeTag(tag.id)} accessibilityRole="checkbox"
              accessibilityState={{ checked: false }} accessibilityLabel={`Tag ${tag.label}`} style={styles.word}>
              <TagGlyph name={tag.icon} color={color.inkFaint} size={12} />
              <Text style={styles.wordText}>{hashed(tag.label)}</Text>
            </Pressable>
          ))}
          {tagsNote && <Text style={styles.note}>{tagsNote}</Text>}
          {onCreateTag && (
            <Pressable onPress={() => setNaming(!naming)} accessibilityRole="button"
              accessibilityLabel="Make a new tag" style={styles.word}>
              <Text style={styles.moreText}>{naming ? '− new' : '＋ new'}</Text>
            </Pressable>
          )}
        </>
      ) : canMore ? (
        /* The ＋ alone. It said "Add another" (or "Make one") beside
           it until the owner's call: the glyph is the invitation, and
           what it does is on its label. With nothing left to pick and
           no way to make one it is not drawn at all — a dead ＋ with no
           words beside it would be a control that explains nothing. */
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: false }}
          accessibilityLabel={unchosen.length === 0 ? 'Make a new tag' : 'Add another tag'}
          hitSlop={8} style={styles.more}
          onPress={() => { setAdding(true); if (unchosen.length === 0) setNaming(true); }}>
          <PlusGlyph size={14} tint={color.primaryInk} />
        </Pressable>
      ) : null}
    </>
  );

  /**
   * What goes under the category's row: the tags when `tagsBelow` asks for
   * them there, and the field a new tag is named in.
   */
  const underLane =
    (tagsBelow && chosenCategory && editing) || (editing && naming && onCreateTag) ? (
      <>
        {tagsBelow && chosenCategory && editing && (
          <View style={styles.tags} testID="filing-tags-below">{tagChoices}</View>
        )}
        {editing && naming && onCreateTag && (
          <View style={styles.naming}>
            <VoiceField value={draft} onChangeText={setDraft} placeholder="New tag"
              accessibilityLabel="Name of the new tag" style={styles.input} onSubmitEditing={create} />
            <Pressable onPress={create} disabled={!draft.trim()} accessibilityRole="button"
              accessibilityLabel="Make it and put it on" style={styles.more}>
              <Text style={styles.moreText}>Add</Text>
            </Pressable>
          </View>
        )}
      </>
    ) : null;

  /**
   * The header's own line, when this sits beside a title and was asked to put
   * its tags below — the width of the header rather than of the third of it
   * beside the title. See `HeaderBelow`. Handed over on every render so the
   * line is never a render behind the picker, and taken back on the way out.
   */
  const headerLine = React.useContext(HeaderBelow);
  const onHeaderLine = tagsBelow ? headerLine : null;
  React.useLayoutEffect(() => {
    onHeaderLine?.(underLane);
  });
  React.useLayoutEffect(() => () => onHeaderLine?.(null), [onHeaderLine]);

  return (
    <View style={styles.root}>
      <View testID="filing-lane" style={styles.lane}>
        {chosenCategory ? (
          <View accessibilityRole="radio" accessibilityLabel={`Category ${chosenCategory.label}`}
            accessibilityState={{ checked: true, disabled: !editing }}>
            <TagWord tag={chosenCategory} heading size={12}>
              {editing && (
                <Pressable onPress={clearCategory} hitSlop={10} accessibilityRole="button"
                  accessibilityLabel={`Clear the category ${chosenCategory.label}`}>
                  <Text style={styles.clearCategory}>✕</Text>
                </Pressable>
              )}
            </TagWord>
          </View>
        ) : editing ? (
          <Text style={styles.label}>Categories</Text>
        ) : null}

        <View style={styles.rest}>
          {!chosenCategory ? (
            editing ? (
              <FilterRail bare>
                {categories.map((category) => (
                  <Pressable key={category.id} onPress={() => onCategory(category.id)}
                    accessibilityRole="radio" accessibilityState={{ checked: false }}
                    accessibilityLabel={`Category ${category.label}`} style={styles.word}>
                    <TagGlyph name={category.icon} color={color.inkFaint} size={13} />
                    <Text style={styles.wordText}>{category.label}</Text>
                  </Pressable>
                ))}
                {categories.length === 0 && <Text style={styles.note}>No categories yet</Text>}
                {/* Tags filed before any category was — older entries. Still
                    filing the entry, so still drawn where they can come off. */}
                {chosenTags.map(chosenChip)}
              </FilterRail>
            ) : (
              <View style={styles.tags}>
                <Text style={styles.note}>Not filed under a category</Text>
                {chosenTags.map(chosenChip)}
              </View>
            )
          ) : !editing ? (
            <View style={styles.tags}>
              {chosenTags.map(chosenChip)}
              {chosenTags.length === 0 && <Text style={styles.note}>no tags</Text>}
            </View>
          ) : tagsBelow ? null : (
            <FilterRail bare>{tagChoices}</FilterRail>
          )}
        </View>

        {ownsLock && (
          <ThreeDotsMenu size="sm"
            label={editing ? 'Done editing category and tags' : 'Edit category and tags'}
            items={[{ key: 'edit', label: editing ? 'Done' : 'Edit', onPress: () => setOwnEditing(!editing) }]} />
        )}
      </View>
      {/* On the header's line where there is one — see `tagsBelow`. */}
      {!onHeaderLine && underLane}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8, paddingVertical: 6 },
  lane: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { ...type.eyebrow, fontSize: 9, color: color.inkFaint },
  /** Everything after the category pill: the offer, or the tags beside it. */
  rest: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  word: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 5, paddingHorizontal: 2 },
  wordText: { ...type.small, fontSize: 12, color: color.inkSoft },
  note: { ...type.small, fontSize: 11, color: color.inkFaint },
  clearCategory: { ...type.small, color: color.onAccent },
  more: { padding: 6, borderRadius: radius.full, borderWidth: hairline.borderWidth, borderColor: color.line },
  moreText: { ...type.small, color: color.primaryInk, fontFamily: font.semibold },
  naming: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { ...type.body, flex: 1, minWidth: 0, color: color.ink, padding: 8, borderWidth: hairline.borderWidth, borderColor: color.line, borderRadius: radius.sm },
});
