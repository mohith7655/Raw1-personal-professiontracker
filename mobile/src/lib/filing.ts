import { actions, getState } from '../store';
import { TAG_COLORS, categoriesOf, tagsIn, type State, type Tag } from '../types';

/**
 * Where a record files, held as one flat list of tag ids.
 *
 * A category is a top-level tag — see `categoriesOf` — so the heading is not
 * stored apart from the labels, it is found among them. That is what keeps an
 * answer filed exactly the way the question that raised it is, with no second
 * field to disagree with the first.
 *
 * Kept here because three surfaces file this way and were each carrying their
 * own copy of the rule: the check-in, the questions screen, and the night on
 * the timeline card. Three copies of "which of these is the heading" is three
 * chances for a record to file one way and read back another.
 */

/** Every tag that is not itself a heading. */
export function offeredTags(tags: Tag[]): Tag[] {
  const categories = categoriesOf(tags);
  return tags.filter((tag) => !categories.some((c) => c.id === tag.id));
}

/** Which of a list's tags is the heading, if any. */
export function chosenCategory(state: State, tagIds: string[]): string | undefined {
  const categories = categoriesOf(tagsIn(state.tags, 'question'));
  return tagIds.find((id) => categories.some((c) => c.id === id));
}

/**
 * The same list with one heading on it, and any other heading taken off.
 *
 * One at a time, because a record filed under two headings is a record in two
 * places, and the list it came from offers them as a choice rather than as
 * checkboxes.
 */
export function withCategory(
  state: State,
  tagIds: string[],
  categoryId: string | undefined,
): string[] {
  const categories = categoriesOf(tagsIn(state.tags, 'question'));
  const withoutHeadings = tagIds.filter((id) => !categories.some((c) => c.id === id));
  return categoryId ? [categoryId, ...withoutHeadings] : withoutHeadings;
}

/**
 * A new label, made under the heading being filed against.
 *
 * Filing is choosing from what exists, right up until the word you want does
 * not exist — and then the only way through was to leave for the Tags screen,
 * make it, and come back to a half-written entry you had walked away from.
 * This is that trip, collapsed into one line, and it is the same trip the
 * assistant already offered when it heard a word that was not a tag yet.
 *
 * It inherits the heading: the heading's colour, and the heading as its
 * parent. That is not decoration — a label only means anything inside its own
 * category, so one made while filing under Work belongs under Work, and one
 * made loose is a word the next entry filed under Work will not be offered.
 *
 * ── A word that already exists is not a failure ─────────────────────────
 * The store refuses to mint a second tag with the same word, which is right:
 * two identical labels is a vocabulary nobody can file with. But what was
 * asked for was this entry filed under that word, and the word exists — so the
 * one that exists comes back and goes on. Refusing would be the app correcting
 * somebody who was not wrong.
 *
 * Null only when there is nothing to hand back at all: an empty name, or a
 * word that is taken by a *heading* rather than a label. A heading is not a
 * thing this puts on an entry — `withCategory` is — so the field stays open
 * and the name can be changed.
 */
export function makeLabel(
  label: string,
  categoryId: string | undefined,
  state: State = getState(),
): Tag | null {
  const name = label.trim();
  if (!name) return null;

  const vocabulary = tagsIn(state.tags, 'question');
  const parent = categoriesOf(vocabulary).find((c) => c.id === categoryId);
  const made = actions.addTag(name, 'tag', parent?.color ?? TAG_COLORS[0], parent?.id, 'tag');
  if (made) return made;

  // Refused, which in practice means the word is taken. Among the labels only:
  // a heading with that word is a different kind of answer.
  return labelNamed(name, offeredTags(vocabulary)) ?? null;
}

/**
 * The label that word already is, if it is one.
 *
 * Matched case-insensitively, the same way the store decides a name is taken —
 * so "Rota" typed at a journal that already has "rota" finds it rather than
 * being refused by a rule it cannot see.
 */
export function labelNamed(label: string, tags: Tag[]): Tag | undefined {
  const name = label.trim().toLowerCase();
  return tags.find((tag) => tag.label.toLowerCase() === name);
}
