import { hashed, type Tag } from '../types';
import { bareLabel } from './filing';

/**
 * Tagging from inside the words: `#` typed in a field offers the journal's
 * labels, and picking one writes `#word` there and files the record under it.
 *
 * The owner's call (1 Oct): a person, or anything else, is tagged in the
 * sentence it comes up in — "a meeting with #priya" — as well as on the
 * filing row above. A person is a label here like any other (see the seed's
 * `VOCABULARY`), so tagging one is filing the record under their name, and
 * the timeline lights it up wherever it is written — see `runsOf`.
 */

/** A `#word` still being typed: where its hash is, and what follows it. */
export type OpenHash = { at: number; query: string };

/**
 * The hash word ending at the caret. A hash counts at the start of the words
 * or after a space, so "C#" and a URL's anchor are not tags being typed, and
 * it closes at the first space: labels with a space in them are found by
 * their first word.
 */
const OPEN = /(?:^|\s)#([^\s#]{0,40})$/;

/** The `#word` being typed just before the caret, or null when there is none. */
export function openHash(text: string, caret: number = text.length): OpenHash | null {
  const before = text.slice(0, Math.max(0, Math.min(caret, text.length)));
  const hit = before.match(OPEN);
  if (!hit) return null;
  return { at: before.length - hit[1].length - 1, query: hit[1] };
}

/**
 * The words with `#word` written over the open `#query`, and where the caret
 * goes: after the space that follows it, so the next word is typed rather
 * than glued on.
 *
 * Written as `hashed` writes every label — lower case, one hash — so the
 * words say it the way the filing row does.
 */
export function putHash(text: string, open: OpenHash, word: string): { text: string; caret: number } {
  const after = text.slice(open.at + 1 + open.query.length);
  const written = hashed(word);
  const gap = /^\s/.test(after) ? '' : ' ';
  return {
    text: text.slice(0, open.at) + written + gap + after,
    caret: open.at + written.length + 1,
  };
}

/**
 * The words with a `#` put in at the caret, and where the caret goes: just
 * after it, so the labels open at once — the `#` button's press, for a
 * keyboard that keeps its `#` a page away from the letters.
 *
 * A space goes in first where the caret is up against a word, because a hash
 * only opens at the start or after a space (`OPEN`). A `#` already waiting at
 * the caret is left as it is rather than doubled.
 */
export function startHash(text: string, caret: number = text.length): { text: string; caret: number } {
  const at = Math.max(0, Math.min(caret, text.length));
  if (openHash(text, at)?.query === '') return { text, caret: at };
  const before = text.slice(0, at);
  const put = before === '' || /\s$/.test(before) ? '#' : ' #';
  return { text: before + put + text.slice(at), caret: at + put.length };
}

/** A label that is already in the journal, or a word to make one of. */
export type HashOffer = { tag: Tag } | { make: string };

/** Past this the row is a list to read rather than a choice to make. */
const MAX_OFFERS = 8;

/**
 * What `#query` offers, in order: the labels that match, then the people the
 * journal has named who are not labels yet, then what was typed, as a new
 * label — the last only when nothing before it is already that word.
 *
 * The start of a word before its middle, so `#pr` puts Priya ahead of
 * Approvals; and among equals, the lit heading's own labels first, since
 * those are the ones this record is most likely about. People come from the
 * caller rather than from here — see `HashRail`.
 */
export function hashOffers(
  labels: Tag[],
  names: string[],
  query: string,
  under?: string,
): HashOffer[] {
  const q = query.toLowerCase();
  /** 0 a word starts with it, 1 it is inside one, -1 it is not there at all. */
  const rank = (word: string) => {
    const w = bareLabel(word).toLowerCase();
    if (!q || w.split(/\s+/).some((part) => part.startsWith(q))) return 0;
    return w.includes(q) ? 1 : -1;
  };
  const mine = (tag: Tag) => under !== undefined && tag.parentId === under;

  const tags = labels
    .map((tag) => ({ tag, score: rank(tag.label) }))
    .filter((row) => row.score >= 0)
    .sort((a, b) => a.score - b.score || Number(mine(b.tag)) - Number(mine(a.tag)))
    .map(({ tag }): HashOffer => ({ tag }));

  const taken = new Set(labels.map((tag) => bareLabel(tag.label).toLowerCase()));
  const people: { name: string; score: number }[] = [];
  for (const name of names.map((n) => n.trim())) {
    const key = name.toLowerCase();
    const score = rank(name);
    if (!name || taken.has(key) || score < 0) continue;
    taken.add(key);
    people.push({ name, score });
  }
  people.sort((a, b) => a.score - b.score);

  const offers = [...tags, ...people.map(({ name }): HashOffer => ({ make: name }))].slice(0, MAX_OFFERS);
  // What was typed, less the punctuation a sentence put after it.
  const word = query.replace(/[.,;:!?)]+$/, '');
  if (word && !taken.has(word.toLowerCase())) offers.push({ make: word });
  return offers;
}
