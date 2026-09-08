import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { color, font, radius, type } from '../theme';
import { hashed, type Tag } from '../types';
import { FilterRail } from './FilterRail';
import { ThreeDotsMenu } from './ThreeDotsMenu';

/**
 * Where a question is filed: one category, then as many tags as you like.
 *
 * Two lines, one under the other — the headings, then their labels — each
 * sliding sideways on its own, with the way to make one pinned beside it.
 * Nothing is folded away and nothing has to be revealed first: both lists are
 * the control, so filing is a scroll and a tap rather than a button that opens
 * a drawer that holds the buttons.
 *
 * They shared a row once, half each. That made the list of headings a
 * half-width scroller at the moment it was the question being asked, and put
 * the way to make a new one somewhere off the end of it.
 *
 * The words are words. They were pills with borders and fills, which made a
 * row of them read as a keypad — a dozen identical keys competing for the eye,
 * where all that is being said is "these are your headings, one of them is
 * ticked". Only the answer is drawn: the chosen heading is a filled capsule
 * and everything else on both lanes is quiet grey text.
 *
 * The two lines are weighted differently on purpose. A heading is picked once
 * and everything under it is read against it, so it is the solid thing here —
 * a filled capsule on the top line once it is settled; the labels below it can
 * be taken many at a time, so they stay text and say what is on in colour.
 *
 * The order is the meaning. A tag only means anything inside its own category
 * — two people can both have "Sleep", one under Health and one under Work — so
 * choosing the heading first narrows the labels beside it to the ones that
 * belong to it. With no category chosen every tag is offered, because a
 * question filed nowhere can still wear a label; except on the composer, which
 * asks for the heading first. There the labels are not drawn at all until
 * there is a heading to draw them from: the headings are the question being
 * asked, so they hold the line alone while they are it, and the labels get a
 * line of their own once they are answerable.
 *
 * On a question already saved both lines are shown but inert until Edit is
 * pressed. Filing is read far more often than it is changed, and a row of live
 * words under a thumb that is scrolling past is a row that gets changed by
 * accident — the damage silent, because the word that moved is the one the
 * finger was covering.
 */
export function FilingPicker({
  categories,
  tags,
  categoryId,
  tagIds,
  onCategory,
  onToggleTag,
  onEdit,
  locked = true,
  editing: heldEditing,
  requireCategoryForTags = false,
}: {
  categories: Tag[];
  tags: Tag[];
  categoryId: string | undefined;
  tagIds: string[];
  onCategory: (categoryId: string | undefined) => void;
  onToggleTag: (tagId: string) => void;
  onEdit?: () => void;
  locked?: boolean;
  /**
   * Whether the controls are live, where something outside decides.
   *
   * Left out, this owns the answer and grows its own lock, which is right
   * wherever it is the only thing on the card. Given, it defers — because a
   * row that already has one Edit was drawing a second identical menu
   * directly under it, and the two did not even agree: pressing the row's
   * Edit opened everything except the filing, which kept its own lock shut
   * and gave no hint that the menu beneath was the one that opened it.
   */
  editing?: boolean;
  requireCategoryForTags?: boolean;
}) {
  const [ownEditing, setOwnEditing] = React.useState(!locked);
  const editing = heldEditing ?? ownEditing;
  /** Whether the lock is this component's to draw — see `editing` above. */
  const ownsLock = locked && heldEditing === undefined;

  const chosenCategory = categories.find((c) => c.id === categoryId);

  const offeredTags = React.useMemo(() => {
    if (!chosenCategory) return tags;
    return tags.filter((tag) => tag.parentId === chosenCategory.id || tagIds.includes(tag.id));
  }, [tags, chosenCategory, tagIds]);

  /**
   * The labels that are on, in the order the rail below draws them.
   *
   * Off `tags` rather than `offeredTags`, so a label chosen under a heading
   * that has since been narrowed away is still shown as chosen — it is on the
   * question either way, and the one thing worse than a label you cannot see
   * is a label you cannot see that is still filing your answer.
   */
  const chosenTags = React.useMemo(
    () => tags.filter((tag) => tagIds.includes(tag.id)),
    [tags, tagIds],
  );

  /**
   * What the rail still has to offer.
   *
   * The chosen ones are lifted out of it and drawn beside the heading instead,
   * so the list you are picking from only ever holds things you have not
   * picked. Answered inside it, a chosen label was a word tinted a little
   * differently somewhere in a horizontal scroller — you had to find it to know
   * what the night was filed under, and scroll to find it once there were more
   * than four.
   */
  const unchosen = React.useMemo(
    () => offeredTags.filter((tag) => !tagIds.includes(tag.id)),
    [offeredTags, tagIds],
  );

  /**
   * Letting the heading go, and the labels with it.
   *
   * A label outliving its heading is an orphan — it was only ever offered
   * because of the heading it sits under — so the ✕ takes the pair.
   */
  const clearCategory = () => {
    onCategory(undefined);
    tagIds.forEach((tid) => onToggleTag(tid));
  };

  /**
   * Whether the way to make a label is offered at the end of them.
   *
   * Only where labels are the thing being chosen: under a heading, or on a
   * form that does not need one first. Beside "pick a category" it would be a
   * second thing to do in a row that is asking you to do something else.
   */
  const canAddTags = !!onEdit && editing && (!!chosenCategory || !requireCategoryForTags);


  /**
   * One question at a time: the heading, and only then the labels.
   *
   * Where a heading is required, the labels cannot be chosen until there is
   * one — a tag means something different under each category — so the lane
   * that would hold them held a placeholder instead. Half the row spent
   * saying "not yet", beside the list that was the actual question, and the
   * categories squeezed into the other half to make space for it.
   *
   * So it is not drawn at all until it has something to say. The headings get
   * the whole row while they are the question, which is the moment they need
   * it most, and the labels arrive when they become answerable.
   */
  const awaitingCategory = requireCategoryForTags && !chosenCategory;

  /** Nothing to offer in the right lane, named there rather than left blank. */
  const tagsNote =
    offeredTags.length === 0
      ? chosenCategory
        ? `No tags under ${chosenCategory.label} yet`
        : 'No tags yet'
      : undefined;

  /**
   * Whether the list to pick from has to go on a line of its own.
   *
   * The heading, the labels already on, and the list still to choose from all
   * shared one row. Two chips is all it takes to leave the list a few points
   * wide at the right-hand edge — a horizontal scroller showing one clipped
   * letter, which is a control you can see and cannot use. So once anything is
   * chosen, the list drops below the answers rather than fighting them for the
   * same row.
   */
  const railBelow = editing && chosenTags.length > 0;

  /**
   * The labels still to choose from.
   *
   * Held as a value because it is drawn in one of two places — beside the
   * heading, or on its own line under the answers — and two copies of a list
   * this long is two lists to keep the same.
   */
  const offeredRail = (
    <FilterRail>
      {tagsNote ? (
        <Text style={styles.note} numberOfLines={1}>
          {tagsNote}
        </Text>
      ) : (
        <>
          {chosenTags.length === 0 && (
            <Text style={styles.chosenTagsEmpty} numberOfLines={1}>
              pick a tag below
            </Text>
          )}
          {unchosen.map((tag) => (
            <Pressable
              key={tag.id}
              onPress={() => onToggleTag(tag.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: false }}
              accessibilityLabel={`Tag ${tag.label}`}
              style={({ pressed }) => [styles.word, pressed && styles.pressed]}
            >
              <Text style={styles.wordText} numberOfLines={1}>
                {hashed(tag.label)}
              </Text>
            </Pressable>
          ))}
        </>
      )}
    </FilterRail>
  );

  return (
    <View style={styles.root}>
      {/* The heading, then its labels — one under the other rather than side by
          side. They were two lanes sharing a row, half each, which made the
          list of headings a half-width scroller while it was the question
          being asked, and put the way to make one somewhere off the end of it.
          A heading is answered first and everything under it is read against
          it, so it gets its own line and the labels get theirs. */}
      <View testID="filing-lane" style={styles.lane}>
        {/* Each line says what it is, beside its own words rather than in a
            heading over both. One title above them had to name two things at
            once — "category & tags" — and then neither line was labelled.

            Only while it is still a question, though. Once a heading is
            chosen, the filled pill is unmistakably a heading and the word
            beside it is the same fact said twice — so the answer takes the
            room the question needed. */}
        {!chosenCategory && (
          <Text style={styles.laneLabel} numberOfLines={1}>
            Categories
          </Text>
        )}
        {chosenCategory ? (
          <>
            <View
              accessibilityRole="radio"
              accessibilityState={{ checked: true, disabled: !editing }}
              accessibilityLabel={`Category ${chosenCategory.label}`}
              style={[styles.chosen, !editing && styles.disabledOpacity]}
            >
              <Text style={styles.chosenText} numberOfLines={1}>
                {chosenCategory.label}
              </Text>
              {/* The way back to the list, and the only thing on the pill that
                  does anything: the heading is settled, so the one edit left is
                  unsettling it. */}
              {editing && (
                <Pressable
                  onPress={clearCategory}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`Clear the category ${chosenCategory.label}`}
                  style={({ pressed }) => [pressed && styles.pressed]}
                >
                  <Text style={styles.chosenClear}>✕</Text>
                </Pressable>
              )}
            </View>

            {/* Only while it is still a question — the same rule the heading
                beside it follows. Once a label has been chosen it is drawn
                right there as a chip, and a word reading TAGS in front of two
                tags is the row captioning itself. */}
            {chosenTags.length === 0 && (
              <Text style={styles.tagsInlineLabel} numberOfLines={1}>
                TAGS
              </Text>
            )}

            {/* The labels that are on, out of the list they were chosen from.
                Beside the heading, where the answer to this row belongs — the
                same place the read-only version puts them, so choosing one
                does not move it. Pressing one takes it off, which is the only
                edit left once it is chosen. */}
            {editing && chosenTags.length > 0 && (
              <View style={styles.chosenTags}>
                {chosenTags.map((tag) => (
                  <Pressable
                    key={tag.id}
                    onPress={() => onToggleTag(tag.id)}
                    hitSlop={6}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: true }}
                    accessibilityLabel={`Tag ${tag.label}`}
                    style={({ pressed }) => [
                      styles.chosenTagChip,
                      { backgroundColor: tag.color ? `${tag.color}18` : color.sunken },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[styles.chosenTagText, { color: tag.color || color.primaryInk }]}
                    >
                      {hashed(tag.label)}
                    </Text>
                    <Text style={styles.chosenTagClear}>✕</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {editing ? (
              /* Beside the heading while the row has room for it — see
                 `railBelow`, which moves it under the answers once they have
                 taken the line. */
              railBelow ? null : (
                <View style={styles.rail}>{offeredRail}</View>
              )
            ) : (
              /* Read-only view beside category pill */
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chosenTags}
                style={styles.rail}
              >
                {chosenTags.length === 0 ? (
                  <Text style={styles.chosenTagsEmpty} numberOfLines={1}>
                    no tags
                  </Text>
                ) : (
                  chosenTags.map((tag) => (
                    <View
                      key={tag.id}
                      accessibilityLabel={`Filed under ${tag.label}`}
                      style={[
                        styles.chosenTagChip,
                        { backgroundColor: tag.color ? `${tag.color}18` : color.sunken },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[styles.chosenTagText, { color: tag.color || color.primaryInk }]}
                      >
                        {hashed(tag.label)}
                      </Text>
                    </View>
                  ))
                )}
              </ScrollView>
            )}
          </>
        ) : !editing ? (
          /* Nothing was picked, and this is a read. The rail below would be a
             row of headings with none of them on — the question asked, of
             somebody who is not being asked anything. */
          <Text style={styles.note} numberOfLines={1}>
            Not filed under a category
          </Text>
        ) : (
          <View style={styles.rail}>
            <FilterRail>
              {categories.length === 0 ? (
                <Text style={styles.note} numberOfLines={1}>
                  No categories yet
                </Text>
              ) : (
                categories.map((cat) => {
                  const active = cat.id === categoryId;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => editing && onCategory(cat.id)}
                      disabled={!editing}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active, disabled: !editing }}
                      accessibilityLabel={`Category ${cat.label}`}
                      style={({ pressed }) => [
                        styles.word,
                        active && styles.categoryOn,
                        !editing && styles.disabledOpacity,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[styles.wordText, active && styles.categoryTextOn]}
                        numberOfLines={1}
                      >
                        {cat.label}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </FilterRail>
          </View>
        )}

        {/* Beside the row, not on the end of it. Pinned here it stays put
            while the headings scroll past, so the way to make one is in the
            same place whether there are two of them or twenty. */}
        {!!onEdit && editing && (
          <Pressable
            onPress={onEdit}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={chosenCategory ? 'Manage tags' : 'Manage categories'}
            style={({ pressed }) => [styles.laneMenu, pressed && styles.pressed]}
          >
            <Text style={styles.laneMore}>⋮</Text>
          </Pressable>
        )}

        {/* The lock, on the top line: it governs both of them. Only where it
            is this component's to hold — see `editing`. */}
        {ownsLock && (
          <View style={styles.rowMenu}>
            <ThreeDotsMenu
              size="sm"
              label={editing ? 'Done editing category and tags' : 'Edit category and tags'}
              items={[
                {
                  key: 'edit',
                  label: editing ? 'Done' : 'Edit',
                  emoji: editing ? '✓' : '✎',
                  onPress: () => setOwnEditing((was) => !was),
                },
              ]}
            />
          </View>
        )}
      </View>

      {/* The list to pick from, on the line under the ones already picked.
          Indented to the width of the heading pill it belongs to, so it reads
          as the rest of that row rather than as a second question. */}
      {railBelow && <View style={styles.railBelow}>{offeredRail}</View>}

      {/* Second lane for tags is only drawn when NO category is currently selected */}
      {!chosenCategory && !awaitingCategory && editing && (
        <View style={styles.lane}>
          <Text style={styles.laneLabel} numberOfLines={1}>
            Tags
          </Text>
          <View style={styles.rail}>
            <FilterRail>
              {tagsNote ? (
                <Text style={styles.note} numberOfLines={1}>
                  {tagsNote}
                </Text>
              ) : (
                offeredTags.map((tag) => {
                  const active = tagIds.includes(tag.id);
                  return (
                    <Pressable
                      key={tag.id}
                      onPress={() => editing && onToggleTag(tag.id)}
                      disabled={!editing}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: active, disabled: !editing }}
                      accessibilityLabel={`Tag ${tag.label}`}
                      style={({ pressed }) => [
                        styles.word,
                        !editing && styles.disabledOpacity,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.wordText,
                          active && {
                            color: tag.color || color.primaryInk,
                            fontFamily: font.semibold,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {hashed(tag.label)}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </FilterRail>
          </View>

          {/* The labels' own, in the same place on its line as the headings'
              is on theirs — and the same glyph, for the same reason. */}
          {canAddTags && (
            <Pressable
              onPress={onEdit}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Manage tags"
              style={({ pressed }) => [styles.laneMenu, pressed && styles.pressed]}
            >
              <Text style={styles.laneMore}>⋮</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  /**
   * One row, two lanes.
   *
   * No margin of its own: every caller already sits it inside a padded
   * section, so this was a fifth layer of space around a row of words.
   */
  root: {
    // A column of two lines now — the heading, then its labels — rather than
    // two lanes splitting one. A heading is answered before the labels mean
    // anything, so it is not competing with them for width.
    gap: 8,
  },
  /**
   * One line: a rail of words, and the things pinned beside it.
   *
   * Centred rather than stretched, because the menu beside the rail is a
   * single glyph and would otherwise be dragged to the height of a scroller.
   */
  lane: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  /**
   * The scrolling part of a line, and the only part that may grow.
   *
   * `minWidth: 0` is what lets it be narrower than the words inside it —
   * without it a long list sets the line's width and pushes the menu beside it
   * off the end.
   */
  rail: { flex: 1, minWidth: 0 },
  /**
   * The same list, on a line of its own.
   *
   * Not `rail`: this one is not competing with anything for width, so it takes
   * the row rather than flexing into what is left of one. The small top gap is
   * what keeps it reading as the continuation of the line above rather than as
   * a new row of its own.
   */
  railBelow: { marginTop: 6 },
  /**
   * The name of a line, in the same column on both.
   *
   * A fixed width rather than its own: "Categories" and "Tags" are different
   * lengths, and left to size themselves the two rails would start at
   * different places and stop reading as a pair.
   */
  laneLabel: {
    ...type.eyebrow,
    fontSize: 10,
    color: color.inkFaint,
    // Wide enough for "Categories" on one line: at this size and tracking it
    // needs about eighty, and short of that it broke after the ninth letter.
    width: 84,
    flexShrink: 0,
  },
  tagsInlineLabel: {
    ...type.eyebrow,
    fontSize: 10,
    color: color.inkFaint,
    marginLeft: 6,
    marginRight: 2,
    flexShrink: 0,
  },
  /** The way to make one, beside the line rather than at the end of its words. */
  laneMenu: { flexShrink: 0, paddingHorizontal: 4, paddingVertical: 4 },
  /** Pinned to the end of the row, without competing for its width. */
  rowMenu: { flexShrink: 0, alignSelf: 'center' },
  /**
   * A word, not a key.
   *
   * The padding is the tap target and nothing else — no border, no fill, no
   * radius. What is chosen is said in colour and weight, which is the only
   * difference between these words that carries any meaning.
   */
  word: {
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  /**
   * The heading that is chosen, filled.
   *
   * One thing on the row is solid and it is the answer. A heading is picked
   * once and everything under it is read against it, so it is worth more than
   * a change of ink — the labels beside it stay text, and the difference in
   * weight between the two lanes is the difference between the one thing
   * chosen and the many that can be.
   *
   * Ink rather than the heading's own colour: the colour is how a heading is
   * told apart from the other headings, and painting the whole capsule in it
   * makes the row's loudest element a different loud in every journal.
   */
  categoryOn: {
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: color.ink,
  },
  categoryTextOn: { color: color.onAccent, fontFamily: font.semibold },
  /**
   * The heading once it is settled: the same filled capsule, out of the rail.
   *
   * Sized to its own word up to a ceiling, so it takes what it needs and the
   * labels take the rest. Past the ceiling the heading is crowding out the
   * labels it belongs to, and truncating is the right answer.
   */
  chosen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: color.ink,
    flexShrink: 1,
    maxWidth: 168,
  },
  chosenText: {
    ...type.small,
    fontSize: 12,
    fontFamily: font.semibold,
    color: color.onAccent,
    flexShrink: 1,
  },
  chosenClear: { fontSize: 11, fontFamily: font.bold, color: color.onAccent },
  /**
   * The labels that are on, beside the heading they are under.
   *
   * The same size and weight the rail below gives a label that is chosen, so
   * the two read as one fact said in the place it is needed rather than as two
   * different things. Each keeps its own colour, which is the only way a
   * label is told from its neighbours anywhere else in the app.
   *
   * A gap rather than padding on each word: nothing here is a tap target —
   * the row below is the control, and a word that looks pressable and is not
   * is worse than one that plainly is not.
   */
  chosenTags: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  chosenTagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: color.sunken,
  },
  chosenTagText: {
    ...type.small,
    fontSize: 12,
    fontFamily: font.semibold,
  },
  chosenTagClear: {
    fontSize: 10,
    fontFamily: font.bold,
    color: color.inkSoft,
  },
  /**
   * The same line, before there is a label to put on it.
   *
   * Quiet and lower case, so it reads as an absence being described rather
   * than as a label somebody chose — the words sit where real labels will, and
   * anything louder would look like one of them.
   */
  chosenTagsEmpty: { ...type.small, fontSize: 12, color: color.inkFaint },
  /**
   * The way out to where these are managed.
   *
   * Upright and quiet: it is the same glyph the rest of the app uses for "more
   * of this lives elsewhere", and it should not compete with the words it sits
   * beside — the row is the control, this is only the door.
   */
  laneMore: { ...type.body, fontSize: 16, fontFamily: font.semibold, color: color.inkSoft },
  wordText: {
    ...type.small,
    fontSize: 12,
    fontFamily: font.medium,
    color: color.inkSoft,
  },
  note: {
    ...type.small,
    fontSize: 11,
    color: color.inkFaint,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  disabledOpacity: { opacity: 0.8 },
  pressed: { opacity: 0.75 },
});
