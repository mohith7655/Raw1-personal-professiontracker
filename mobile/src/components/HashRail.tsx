import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { chosenCategory, makeLabel, offeredTags } from '../lib/filing';
import { hashOffers } from '../lib/hashtags';
import { mentioned } from '../lib/mentions';
import { isNilAnswer } from '../lib/timeline';
import { useStore } from '../store';
import { color, font, space, type } from '../theme';
import { hashed, tagsIn, type TagScope } from '../types';
import { FilterRail } from './FilterRail';
import { PlusGlyph } from './PlusGlyph';
import { TagWord } from './TagWord';

/**
 * What `#` offers, on one row under the field it was typed in — see
 * `hashOffers` for what and in which order.
 *
 * A row of chips rather than `SlashMenu`'s list: a command needs its sentence
 * to be chosen, a label is its word, and with the keyboard up there is room
 * for one row and not for a list. Under the field rather than over it, so
 * the word being typed stays in sight while it narrows the row.
 *
 * A label already in the journal is drawn as it is everywhere — `TagWord`, in
 * its own colour. A person the journal has named, and the word typed itself,
 * are not labels yet: they carry a ＋, and picking one makes the label the
 * way the filing picker's own ＋ does (`makeLabel`), under the heading the
 * record is filed against.
 */
export function HashRail({
  query,
  tagIds,
  scope = 'question',
  onPick,
}: {
  query: string;
  /** Where the record files, for the heading a new label is made under. */
  tagIds: string[];
  scope?: TagScope;
  /** The word to write, and the label to put on — none where no label could be made. */
  onPick: (word: string, tagId?: string) => void;
}) {
  const state = useStore();
  const under = chosenCategory(state, tagIds, scope);
  const offers = React.useMemo(() => {
    // The people the journal knows: the ones on file, then the ones its
    // records name — see `mentioned`.
    const names = [
      ...state.people.map((person) => person.name).filter((name) => !isNilAnswer(name)),
      ...mentioned(state, 20).map((m) => m.name),
    ];
    return hashOffers(offeredTags(tagsIn(state.tags, scope)), names, query, under);
  }, [state, scope, query, under]);

  if (offers.length === 0) return null;

  return (
    <FilterRail bare>
      {offers.map((offer) =>
        'tag' in offer ? (
          <Pressable
            key={offer.tag.id}
            onPress={() => onPick(offer.tag.label, offer.tag.id)}
            accessibilityRole="button"
            accessibilityLabel={`Tag it with ${offer.tag.label}`}
            style={({ pressed }) => [styles.offer, pressed && styles.pressed]}
          >
            <TagWord tag={offer.tag} size={12} />
          </Pressable>
        ) : (
          <Pressable
            key={`make:${offer.make}`}
            onPress={() => {
              // Null where the word is a heading's: the word is still written,
              // and the heading is chosen on the filing row, not here.
              const made = makeLabel(offer.make, under, state, scope);
              onPick(made?.label ?? offer.make, made?.id);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Make a tag of ${offer.make}, and tag it`}
            style={({ pressed }) => [styles.offer, pressed && styles.pressed]}
          >
            <PlusGlyph size={12} tint={color.primaryInk} />
            <Text style={styles.make} numberOfLines={1}>
              {hashed(offer.make)}
            </Text>
          </Pressable>
        ),
      )}
    </FilterRail>
  );
}

const styles = StyleSheet.create({
  offer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1),
    paddingVertical: space(1.5),
    paddingHorizontal: space(1),
  },
  make: { ...type.small, fontFamily: font.semibold, color: color.primaryInk, maxWidth: 180 },
  pressed: { opacity: 0.75 },
});
