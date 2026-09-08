import { categoriesOf, tagsIn, type State, type Tag } from '../types';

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
