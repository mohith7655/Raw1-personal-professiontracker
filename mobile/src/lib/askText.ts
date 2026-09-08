import type { Ask, State } from '../types';

/**
 * The difference between what a question is called and what it asks.
 *
 * For a simple question there is none: one sentence, and it is both the row in
 * the list and the words the reader is shown. A detailed question is not one
 * sentence — it is a first question and the follow-ups its answer calls for —
 * and the single box it was written in had to serve as the name of the whole
 * thing and the opening line of it at the same time. Whichever the writer
 * chose, the other reading was wrong: a list full of "How was your work
 * today?" says nothing about which of them is which, and being asked "Work
 * reflection" at six in the evening is being handed a filing label instead of
 * a question.
 *
 * Two fields, then, and one rule for reading them — kept here rather than
 * repeated at each of the half-dozen places that show a question, because the
 * rule failing in one of them is exactly how a reader ends up being asked the
 * name.
 */

/** The name — what the journal lists it under, and what a toast calls it. */
export function askTitle(ask: Pick<Ask, 'question'>): string {
  return ask.question;
}

/**
 * The words the reader is actually shown when the question comes round.
 *
 * The starting question where a detailed one has been given a starting
 * question, and the name everywhere else. The fallback is not a courtesy: it
 * is what every question written before `startQuestion` existed relies on, and
 * a detailed question saved without one still has to ask something rather than
 * arrive blank.
 *
 * Guarded on `flowMode` so a starting question left behind by a detour through
 * Detailed cannot speak for a question that is Simple now. The stored text is
 * kept rather than cleared on the way past — switching back and forth while
 * writing should not cost you the sentence you already typed.
 */
export function askText(ask: Pick<Ask, 'question' | 'startQuestion' | 'flowMode'>): string {
  const start = ask.startQuestion?.trim();
  return ask.flowMode === 'flow' && start ? start : ask.question;
}

/**
 * The place that raises a question, named.
 *
 * Read off the fence rather than off `ask.placeId`: that field files a
 * question against a place, and filing is not asking. What raises a question
 * at a place is a trigger — see `fenceOf` — so the trigger is what is asked.
 *
 * The first, where there is more than one. A question hung on two fences is
 * raised at whichever the reader crossed, and by the time these words are
 * being written that is not knowable from the question alone; the caller who
 * does know says so by passing the name itself to `askAt`.
 */
export function placeAsking(state: State, askId: string): string | undefined {
  const fence = state.triggers.find(
    (trigger) => trigger.when.kind === 'place' && trigger.askIds.includes(askId),
  );
  const when = fence?.when;
  // Pulled out of the trigger before it is narrowed: a property read inside the
  // callback below is checked again from scratch, and `when` is not.
  if (when?.kind !== 'place') return undefined;
  return state.places.find((place) => place.id === when.placeId)?.name;
}

/**
 * The words, with the place they are asked at named in them.
 *
 * A question raised at a place is written once and can be hung on several:
 * "How was the gym workout?" is the same sentence at the apartment gym and at
 * the club, and answered a week later neither the prompt nor the record it
 * became said which. The place is the missing half of the question, so it is
 * put into the question.
 *
 * Before the punctuation the writer ended on, rather than after it — a place
 * appended past the question mark reads as a caption on the question instead
 * of part of it, and it is part of it.
 *
 * Nothing is added when the question already says the name. Somebody who
 * wrote "How was the Apartment gym workout?" has answered this themselves,
 * and the alternative is asking them about the apartment gym at the apartment
 * gym.
 */
export function askAt(text: string, place?: string): string {
  const named = place?.trim();
  if (!named) return text;
  if (text.toLowerCase().includes(named.toLowerCase())) return text;
  const ended = /[?!.…]+\s*$/.exec(text);
  const body = (ended ? text.slice(0, ended.index) : text).trimEnd();
  return `${body} at ${named}${ended ? ended[0].trimEnd() : ''}`;
}

/**
 * What the reader is shown when the question comes round, place and all.
 *
 * The pairing of the two rules above, which every caller that has the journal
 * to hand should use in place of `askText` — a question is asked somewhere,
 * and the half-dozen screens that raise one should not each have to remember
 * to say where.
 */
export function askTextAt(state: State, ask: Pick<Ask, 'id' | 'question' | 'startQuestion' | 'flowMode'>): string {
  return askAt(askText(ask), placeAsking(state, ask.id));
}
