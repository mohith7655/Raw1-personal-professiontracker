import type { State } from '../types';

/**
 * How many questions each tag and category is on.
 *
 * Every question in the journal is one somebody wrote, and each carries its
 * own `categoryId` and `tagIds`, so there is one place to count from.
 *
 * Direct association only. A category is not credited with what its child tags
 * were used on — "Health, 4" has to mean four questions that say Health, or
 * the number stops being something you can go and look at.
 */
export function questionCounts(state: State): Map<string, number> {
  const counts = new Map<string, number>();
  const bump = (id: string | undefined) => {
    if (!id) return;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  };

  for (const ask of state.asks) {
    bump(ask.categoryId);
    // Deduplicated per question: a question wearing a tag twice is one
    // question, and the number is a count of questions.
    for (const tagId of new Set(ask.tagIds ?? [])) {
      if (tagId !== ask.categoryId) bump(tagId);
    }
  }

  return counts;
}

/** "4 questions", "1 question", "Not used yet" — the count as a phrase. */
export function usageLabel(count: number): string {
  if (count === 0) return 'Not used yet';
  return `${count} question${count === 1 ? '' : 's'}`;
}
