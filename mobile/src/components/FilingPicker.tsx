import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { color, font, hairline, radius, type } from '../theme';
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
 * Nothing is *unmade* here, and there is no way in to a screen that does.
 * Renaming a label and deleting one live on the Tags screen — the one place
 * where that is the thing you came to do. A ⋮ sat on both lines and opened a
 * manager over the answer being written, which put "rename this heading,
 * everywhere, for everything" one slip away from "file this under it", and no
 * way to tell afterwards which had happened.
 *
 * Making one is different, and it is offered — see `onCreateTag`. A label is
 * thought of at the moment the entry is written, and a picker that could only
 * offer what already existed ended in "No other tags here": a sentence with no
 * next step in it, on a control whose whole purpose is to be answered. The way
 * out was to abandon the entry, go to the Tags screen, make the word, and come
 * back to whatever survived. Unlike a rename, making one is additive — nothing
 * already filed changes meaning because a new word now exists — so the reason
 * the ⋮ was taken off does not apply to it.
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
  onCreateTag,
  locked = true,
  editing: heldEditing,
  requireCategoryForTags = false,
  alwaysOpen = false,
}: {
  categories: Tag[];
  tags: Tag[];
  categoryId: string | undefined;
  tagIds: string[];
  onCategory: (categoryId: string | undefined) => void;
  onToggleTag: (tagId: string) => void;
  /**
   * Makes a label and hands it back, so it can be put on straight away.
   *
   * Optional, and left out the ＋ is what it always was — the way back into
   * the list of what exists. Given, the ＋ also opens onto a field, and the
   * list stops being a dead end when there is nothing left in it.
   *
   * Null means the name could not be used at all, and the field stays open so
   * it can be changed. A word that already exists is not that: the label that
   * has it comes back and goes on, because what was asked for was this entry
   * filed under that word and the word exists. See `makeLabel`.
   */
  onCreateTag?: (label: string) => Tag | null;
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
  /** Keep the available-tag rail visible after a tag is chosen. */
  alwaysOpen?: boolean;
}) {
  const [ownEditing, setOwnEditing] = React.useState(!locked);
  const editing = heldEditing ?? ownEditing;
  /** Whether the lock is this component's to draw — see `editing` above. */
  const ownsLock = locked && heldEditing === undefined;

  const chosenCategory = categories.find((c) => c.id === categoryId);

  /**
   * The labels this heading offers.
   *
   * Narrowed to the heading's own, because a tag only means anything inside
   * its category — two people can both have "Sleep", one under Health and one
   * under Work, and offering the whole vocabulary at once makes the right word
   * and the wrong one look identical.
   *
   * Unless the heading has none of its own, in which case it offers all of
   * them. Narrowing a list of nothing does not protect anybody from picking
   * the wrong label; it just ends the row — "No tags under Idea yet" is a
   * sentence with no next step in it, on a card whose whole purpose is to be
   * answered, and the way out was to leave for the Tags screen, make a label
   * under that heading, and come back to an interview you had walked away
   * from. A borrowed label is a better answer than a dead end, and it is one
   * tap to take off again.
   */
  const offeredTags = React.useMemo(() => {
    if (!chosenCategory) return tags;
    const under = tags.filter((tag) => tag.parentId === chosenCategory.id);
    if (under.length === 0) return tags;
    // Anything already on the entry stays offered even when the heading it
    // belongs to has since been narrowed away — it is filing the answer
    // either way, and a label you cannot see is worse than one you can.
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
   *
   * The labels only, though, and never the heading itself. Most hosts keep the
   * heading *among* the labels in one flat list, because that is how every
   * record in the journal carries its filing — see `lib/filing`. On those,
   * `onCategory(undefined)` has already taken the heading out, and a toggle of
   * it here put it straight back: the ✕ cleared the labels and left the
   * heading exactly where it was. `chosenTags` is read off `tags`, which never
   * holds headings, so it is the right list to walk either way.
   */
  const clearCategory = () => {
    onCategory(undefined);
    chosenTags.forEach((tag) => onToggleTag(tag.id));
  };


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

  /**
   * Nothing to offer in the right lane, named there rather than left blank.
   *
   * One sentence now rather than two: a heading with nothing under it falls
   * back to every label there is — see `offeredTags` — so the only way this
   * lane comes up empty is a journal with no labels in it at all, which is a
   * fact about the journal rather than about the heading.
   */
  const tagsNote = offeredTags.length === 0 ? 'No tags yet' : undefined;

  /**
   * Whether the list of labels is open, once one has already been taken.
   *
   * The first tag is picked from an open list, because until then there is
   * nothing else on the line and the list *is* the question. After that the
   * list shuts and leaves a ＋ in its place: a filed answer is the common case
   * and a second label is the exception, and a row of live words sitting under
   * the thumb is a row that collects labels nobody chose — you scroll the card,
   * the finger lands on a word, and the entry is filed under something you
   * never saw.
   *
   * It shuts again after each pick rather than staying open, so taking three
   * labels is three deliberate presses of ＋. That is the point: the second
   * label is a decision, and the control asks for it once per label.
   */
  const [adding, setAdding] = React.useState(false);

  /**
   * The word being made, while one is.
   *
   * Its own state rather than a mode of `adding`, because the field opens
   * *inside* the open list and the list stays under it: somebody who typed two
   * letters and then spotted the word they meant should be able to tap it
   * without first putting the field away.
   */
  const [naming, setNaming] = React.useState(false);
  const [draft, setDraft] = React.useState('');

  /** One label taken, and the list closed behind it. */
  const takeTag = (tagId: string) => {
    onToggleTag(tagId);
    setAdding(false);
    setNaming(false);
    setDraft('');
  };

  /**
   * Makes the word that was typed, and puts it on.
   *
   * Nothing is written by this component: `onCreateTag` does the making and
   * hands back what it made, and all that happens here is the same
   * `onToggleTag` any other label goes on through — so a label made on the
   * spot and one picked off the list are filed by exactly the same path.
   */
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

  /** Shut whenever there is nothing chosen to shut it against. */
  React.useEffect(() => {
    if (chosenTags.length === 0 && adding) setAdding(false);
  }, [adding, chosenTags.length]);

  /** Open while nothing is filed, and only on request once something is. */
  const railOpen = alwaysOpen || chosenTags.length === 0 || adding || naming;

  /**
   * Whether what is offered has to go on a line of its own.
   *
   * The *list* does. The heading, the labels already on, and a horizontal
   * scroller of everything still to choose from cannot share one row: two
   * chips is all it takes to leave the list a few points wide at the
   * right-hand edge, which is a control you can see and cannot use.
   *
   * The shut form does not. Once something is chosen the list becomes a ＋ and
   * a short word — a control the width of two chips, which sits perfectly well
   * at the end of the row it belongs to. Sending that below cost a whole line
   * to say "Add another" and put the way to add a second label further from
   * the first than the first was from the heading.
   *
   * So it drops below only while the list is actually open.
   */
  const railBelow = editing && chosenTags.length > 0 && railOpen;

  /**
   * Whether the ＋ leads anywhere.
   *
   * It used to go dead once every label under the heading was on, which is the
   * moment somebody most wants a new one — "No other tags here" is a sentence
   * with no next step in it. With making offered there is always somewhere to
   * go, so it is only ever shut on a picker that cannot make one.
   */
  const canMore = unchosen.length > 0 || !!onCreateTag;

  /**
   * The way to a word that does not exist yet, at the end of the list.
   *
   * Last, and quieter than the labels themselves — the same shape the category
   * picker uses for the same job. It is not one of the things being chosen
   * between, it is the way to be offered one more, and a "＋ new" drawn like a
   * label is exactly the confusion the shut list was closed to prevent.
   */
  const newChip = onCreateTag ? (
    <Pressable
      key="new"
      onPress={() => setNaming((open) => !open)}
      accessibilityRole="button"
      accessibilityLabel="Make a new tag"
      accessibilityState={{ expanded: naming }}
      style={({ pressed }) => [styles.word, styles.newWord, pressed && styles.pressed]}
    >
      <Text style={styles.newWordText} numberOfLines={1}>
        {naming ? '− new' : '＋ new'}
      </Text>
    </Pressable>
  ) : null;

  /**
   * The field the new word is typed in, on a line of its own.
   *
   * Under the rail rather than inside it: the rail is a horizontal scroller
   * and a text field in one is a field you have to hold still to type into.
   * Drawn once here for whichever of the two lanes asked for it, because the
   * word it makes lands the same way either way.
   */
  const namingRow =
    onCreateTag && naming && editing ? (
      <View style={styles.namingRow}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={
            chosenCategory ? `A new tag under ${chosenCategory.label}` : 'A new tag'
          }
          placeholderTextColor={color.inkFaint}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={create}
          accessibilityLabel="Name of the new tag"
          style={styles.namingInput}
        />
        <Pressable
          onPress={create}
          disabled={!draft.trim()}
          accessibilityRole="button"
          accessibilityLabel="Make it and put it on"
          accessibilityState={{ disabled: !draft.trim() }}
          style={({ pressed }) => [
            styles.namingAdd,
            !draft.trim() && styles.namingAddOff,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.namingAddText}>Add</Text>
        </Pressable>
      </View>
    ) : null;

  /**
   * The labels still to choose from.
   *
   * Held as a value because it is drawn in one of two places — beside the
   * heading, or on its own line under the answers — and two copies of a list
   * this long is two lists to keep the same.
   */
  const offeredRail = !railOpen ? (
    // Shut, with the way back into it: one more label is a press of ＋, and
    // the row underneath goes quiet in the meantime.
    <View style={styles.moreRow}>
      <Pressable
        onPress={() => {
          setAdding(true);
          // Straight to the field where there is nothing to choose from.
          // Pressing ＋ and being shown an empty list is the dead end again,
          // one tap further in.
          if (unchosen.length === 0 && onCreateTag) setNaming(true);
        }}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={
          unchosen.length === 0 && onCreateTag ? 'Make a new tag' : 'Add another tag'
        }
        accessibilityState={{ expanded: false }}
        disabled={!canMore}
        style={({ pressed }) => [
          styles.more,
          !canMore && styles.disabledOpacity,
          pressed && styles.pressed,
        ]}
      >
        <Text style={styles.moreMark}>＋</Text>
      </Pressable>
      <Text style={styles.note} numberOfLines={1}>
        {unchosen.length > 0
          ? 'Add another'
          : onCreateTag
            ? 'Make one'
            : 'No other tags here'}
      </Text>
    </View>
  ) : (
    <FilterRail>
      {tagsNote && !onCreateTag ? (
        <Text style={styles.note} numberOfLines={1}>
          {tagsNote}
        </Text>
      ) : (
        <>
          {/* Nothing yet, and nothing said about it: the words to pick from
              are on this same line, so "pick a tag below" was an instruction
              pointing at itself — and it took the first inch of a row that is
              already a horizontal scroller. The line names itself with the
              word TAGS beside the heading; what goes here is the answer, and
              until there is one there is nothing to draw.

              A journal with no labels in it at all is the exception, because
              then the rest of the line is empty too and the row has to say
              why. */}
          {chosenTags.length === 0 ? (
            tagsNote ? (
              <Text style={styles.chosenTagsEmpty} numberOfLines={1}>
                no tags yet —
              </Text>
            ) : null
          ) : (
            // The way out of a list opened by mistake. Without it, ＋ is a
            // door that only opens: the row stays live until something is
            // picked, which is the state the ＋ existed to get out of.
            <Pressable
              onPress={() => setAdding(false)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Done adding tags"
              style={({ pressed }) => [styles.more, pressed && styles.pressed]}
            >
              <Text style={styles.moreMark}>✕</Text>
            </Pressable>
          )}
          {unchosen.map((tag) => (
            <Pressable
              key={tag.id}
              onPress={() => takeTag(tag.id)}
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
          {newChip}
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
                 `railBelow`, which moves the open list under the answers once
                 they have taken the line.

                 Two slots, because the two forms want opposite things. The
                 open list is a scroller and takes whatever width is left; the
                 shut ＋ is two chips wide and wants to sit snugly at the end of
                 the labels it adds to, not stretched across the rest of the
                 row. */
              railBelow ? null : (
                <View style={railOpen ? styles.rail : styles.moreSlot}>{offeredRail}</View>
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

      {/* And the field, under whichever of them opened it. */}
      {namingRow}

      {/* Second lane for tags is only drawn when NO category is currently selected */}
      {!chosenCategory && !awaitingCategory && editing && (
        <View style={styles.lane}>
          <Text style={styles.laneLabel} numberOfLines={1}>
            Tags
          </Text>
          <View style={styles.rail}>
            <FilterRail>
              {tagsNote && !onCreateTag ? (
                <Text style={styles.note} numberOfLines={1}>
                  {tagsNote}
                </Text>
              ) : (
                // Shut behind a ＋ once something is on, exactly as the lane
                // under a heading is — see `railOpen`. The words that are on
                // stay drawn, because they are the answer; the rest of the
                // list is what goes away.
                (railOpen ? offeredTags : chosenTags).map((tag) => {
                  const active = tagIds.includes(tag.id);
                  return (
                    <Pressable
                      key={tag.id}
                      onPress={() => editing && (active ? onToggleTag(tag.id) : takeTag(tag.id))}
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
              {railOpen && newChip}
            </FilterRail>
          </View>

          {/* The way back into the list on this lane. The lane under a heading
              carries its own ＋ inside the rail; here the rail is the whole
              line, so it is pinned beside it like the menu is. */}
          {!railOpen && (
            <Pressable
              onPress={() => {
                setAdding(true);
                if (unchosen.length === 0 && onCreateTag) setNaming(true);
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={
                unchosen.length === 0 && onCreateTag ? 'Make a new tag' : 'Add another tag'
              }
              accessibilityState={{ expanded: false }}
              disabled={!canMore}
              style={({ pressed }) => [
                styles.more,
                !canMore && styles.disabledOpacity,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.moreMark}>＋</Text>
            </Pressable>
          )}

        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  /**
   * The ＋ that stands in for the list once a label has been taken.
   *
   * A bordered circle rather than a word, because it is not one of the things
   * being chosen between — it is the way to be offered them again, and a
   * "＋ add" reading like a label is exactly the confusion the shut list was
   * closed to prevent.
   */
  more: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.sunken,
  },
  moreMark: { ...type.small, fontSize: 13, fontFamily: font.semibold, color: color.inkSoft },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  /**
   * The ＋ new chip at the end of the list.
   *
   * Outlined in the accent rather than filled: it is the way to one more
   * choice, not a choice — the same weight the category picker gives the same
   * job, so making a heading and making a label look like one act.
   */
  newWord: { borderWidth: hairline.borderWidth, borderColor: color.primary },
  newWordText: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.primaryInk },

  /** The field, on its own line under whichever lane opened it. */
  namingRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8, marginTop: 8 },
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
  namingAdd: {
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  namingAddOff: { backgroundColor: color.inkFaint },
  namingAddText: { ...type.button, fontSize: 13, color: color.onAccent },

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
  /**
   * The labels already on, in a row that gives way.
   *
   * `flexShrink` because the ＋ that adds the next one now sits at the end of
   * this row: without it a fourth chip pushes that control off the edge, and
   * the way to add a label is only reachable by taking one off. The chips
   * ellipsize instead, which is the smaller loss — they are still there and
   * still one tap from coming off.
   */
  chosenTags: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
    flexShrink: 1,
  },
  /** The shut ＋, at the end of the labels rather than stretched past them. */
  moreSlot: { flexShrink: 0 },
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
