import { actions, getState } from '../store';
import { TAG_COLORS, categoriesOf, tagsIn, type EntryType, type State, type Tag, type TagScope } from '../types';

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

/**
 * A label without the emoji somebody once typed into it, for a filter chip
 * that draws the label's own glyph beside it — two icons on one chip is one
 * too many.
 */
export function bareLabel(label: string): string {
  if (!label) return '';
  return label
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1F1E6}-\u{1F1FF}\u{2B50}\u{2B55}\u{2934}\u{2935}\u{25AA}-\u{25FE}]/gu, '')
    .trim();
}

/** Every tag that is not itself a heading. */
export function offeredTags(tags: Tag[]): Tag[] {
  const categories = categoriesOf(tags);
  return tags.filter((tag) => !categories.some((c) => c.id === tag.id));
}

/** Which of a list's tags is the heading, if any. */
export function chosenCategory(state: State, tagIds: string[], scope: TagScope = 'question'): string | undefined {
  const categories = categoriesOf(tagsIn(state.tags, scope));
  return tagIds.find((id) => categories.some((c) => c.id === id));
}

/**
 * The labels a heading offers: its own, or every label while it has none.
 *
 * Nothing before a heading is chosen — the labels only show once there is a
 * heading to read them against. A heading with nothing under it borrows the
 * whole list rather than ending the row: "no tags under Idea yet" is a
 * sentence with no next step in it.
 */
export function labelsUnder(tags: Tag[], categoryId: string | undefined): Tag[] {
  if (!categoryId) return [];
  const own = tags.filter((tag) => tag.parentId === categoryId);
  return own.length > 0 ? own : tags;
}

/**
 * Whether filing is finished, so the rest of the form can come up to full.
 *
 * A heading, and a label beside it — unless the journal has no label to give,
 * in which case the heading alone is all the filing there can be, and a form
 * held back for a choice that does not exist would never come up at all.
 * `tagIds` may hold the heading itself, as a flat list does; it is not
 * counted as a label.
 */
export function filingDone(categoryId: string | undefined, tagIds: string[], tags: Tag[]): boolean {
  if (!categoryId) return false;
  if (tagIds.some((id) => id !== categoryId)) return true;
  return labelsUnder(tags, categoryId).length === 0;
}

/** `filingDone` for a record filed as one flat list of ids — see `EntryFiling`. */
export function isFiled(state: State, tagIds: string[], scope: TagScope = 'question'): boolean {
  const vocabulary = tagsIn(state.tags, scope);
  return filingDone(chosenCategory(state, tagIds, scope), tagIds, offeredTags(vocabulary));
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
  scope: TagScope = 'question',
): string[] {
  const categories = categoriesOf(tagsIn(state.tags, scope));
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
  scope: TagScope = 'question',
): Tag | null {
  const name = label.trim();
  if (!name) return null;

  const vocabulary = tagsIn(state.tags, scope);
  const parent = categoriesOf(vocabulary).find((c) => c.id === categoryId);
  const made = actions.addTag(name, 'tag', parent?.color ?? TAG_COLORS[0], parent?.id, 'tag', scope);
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

/**
 * The words that say which of the journal's lists a filing belongs to.
 *
 * Checked as whole words in a label, so "Meetings" and "#meal" count and
 * "Mealtime planning" does too, while "Planning" says nothing.
 */
const KIND_WORDS: [EntryType, RegExp][] = [
  ['meal', /\b(meals?|food|eat(ing)?|ate|breakfast|lunch|dinner|snacks?|nutrition|diet)\b/i],
  ['meeting', /\b(meetings?|calls?|syncs?|standups?|1:1s?|one-on-ones?)\b/i],
  ['task', /\b(tasks?|to-?dos?|chores?|errands?)\b/i],
  ['person', /\b(people|person|friends?|family|contacts?|networking|relationships?)\b/i],
];

/**
 * Which list a run of a template files into, read off where it files.
 *
 * A template used to carry a "record type" of its own — five chips, Idea to
 * Person — beside its category and tags, which was the second set of
 * categories RULES §10 forbids, and it was asked in a language that rarely
 * agreed with the first. The owner's call: the filing already says it. So the
 * kind is read from the filing's own words — a tag first, being the finer of
 * the two, then the heading — and anything that names none of the lists is an
 * idea, which is where a thing somebody said lands when it is nothing more
 * particular. "Work · #meetings" is a meeting; "Health · #food" a meal;
 * "Work · #planning" an idea.
 *
 * Whatever opened the run can still say otherwise — a Meal seat on the dial
 * files a meal whatever the template it asks is filed under — and the run's
 * own "file this as a task" still turns it into a task.
 */
export function kindOfFiling(tags: Tag[], tagIds: string[] | undefined): EntryType {
  const chosen = (tagIds ?? [])
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => !!tag);
  const heads = new Set(categoriesOf(tags).map((tag) => tag.id));
  // Labels before headings: "Health" says little, "#food" says a meal.
  const ordered = [...chosen.filter((t) => !heads.has(t.id)), ...chosen.filter((t) => heads.has(t.id))];
  for (const tag of ordered) {
    const hit = KIND_WORDS.find(([, words]) => words.test(tag.label));
    if (hit) return hit[0];
  }
  return 'idea';
}
