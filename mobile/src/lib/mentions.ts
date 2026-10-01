import type { State } from '../types';
import { namesIn } from './people';
import { isNilAnswer } from './timeline';

/**
 * Who the journal has been writing about, whether or not anybody logged them.
 *
 * The People section only ever held what the check-in was told when it asked
 * "who did you meet" — one question, once a day, which almost nobody answers.
 * A month of it read as a column of rows called "Nobody", each offering to
 * remind you to follow Nobody up. Meanwhile every meeting, task and idea in
 * the same month was full of names.
 *
 * So the names are read back out of the records people actually write. Nothing
 * is created by doing it — see `Mention` — because a name is a guess and a
 * record is a commitment, and this is the wrong side of the app to be minting
 * records on a guess.
 */

/**
 * Somebody the journal has named, and where.
 *
 * Derived on every read rather than stored. A name pulled out of a sentence is
 * a guess about that sentence: rewriting the sentence should change it, and
 * deleting the sentence should take it away — both of which happen for free
 * when nothing was written down. The moment somebody says "yes, that is a
 * person" it stops being a guess, and *that* is when a record gets written.
 */
export type Mention = {
  /** As it was written — "Dr Aziz" is a name and "dr aziz" is not. */
  name: string;
  /** The line it was found in, so a row can say why it is offering this. */
  from: string;
  /** Which list that line lives in. */
  kind: 'Meeting' | 'Task' | 'Idea';
  /** The day of the most recent line naming them. */
  date: string;
  /** How many lines name them at all. One mention is a passing remark. */
  times: number;
};

/** Past this the section is a contact list rather than a prompt. */
export const MAX_MENTIONS = 8;

/**
 * Everyone named across the journal's words, most recently mentioned first.
 *
 * People already on file are left out, because the point of this list is the
 * names that are *not* anywhere yet — somebody already recorded has a row of
 * their own above, and offering to add them again is the app failing to
 * recognise its own records.
 */
export function mentioned(state: State, limit = MAX_MENTIONS): Mention[] {
  const found = new Map<string, Mention>();

  /** Already on file, by name — these have a row of their own. */
  const known = new Set(
    state.people
      .filter((person) => !isNilAnswer(person.name))
      .map((person) => person.name.toLowerCase()),
  );

  const note = (text: string, kind: Mention['kind'], date: string) => {
    if (isNilAnswer(text)) return;
    for (const name of namesIn(text)) {
      const key = name.toLowerCase();
      if (known.has(key)) continue;
      const had = found.get(key);
      if (!had) {
        found.set(key, { name, from: text, kind, date, times: 1 });
        continue;
      }
      // The most recent line wins the quotation, because that is the one worth
      // reading — but the count is of every line, since somebody named three
      // times across a fortnight is more of a person than somebody named once.
      found.set(key, {
        ...had,
        times: had.times + 1,
        ...(date >= had.date ? { from: text, kind, date } : {}),
      });
    }
  };

  for (const meeting of state.meetings) {
    note(meeting.title, 'Meeting', meeting.date);
    if (meeting.note) note(meeting.note, 'Meeting', meeting.date);
  }
  for (const task of state.tasks) note(task.text, 'Task', dayOf(task.ts));
  for (const idea of state.ideas) note(idea.text, 'Idea', dayOf(idea.ts));

  return [...found.values()]
    .sort((a, b) => b.date.localeCompare(a.date) || b.times - a.times)
    .slice(0, limit);
}

/** The day an epoch falls on, as a key. */
function dayOf(ts: number): string {
  const at = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}


// ── names, lit up inside the words they were written in ───────────────

/**
 * One stretch of an entry: plain words, or somebody's name.
 *
 * A record of a meeting is mostly prose about people, and the people in it
 * were invisible — "the meeting was with the social media team, which included
 * Juan, Nikhil, Priyanshu and Harsh" is four people written down and nothing on
 * the page saying so. The row grew chips for them; this is the other half,
 * which is the names lighting up where they were actually said.
 */
export type Run = { text: string; name?: string };

/** Longer names first, so "Mohith Kumar" wins over the "Mohith" inside it. */
const byLength = (a: string, b: string) => b.length - a.length;

const escaped = (word: string) => word.replace(/[^A-Za-z0-9 ]/g, (mark) => '\\' + mark);

/**
 * Below this a name is too short to match safely.
 *
 * A two-letter tag — "AI", "PR" — turns up inside ordinary words and as an
 * abbreviation far more often than it turns up as somebody's name, and a page
 * where half the prose is lit is a page where none of it reads.
 */
const MIN_NAME = 3;

/**
 * An entry split into what to draw plain and what to draw as a name.
 *
 * Matched against a list the caller supplies rather than guessed at here: the
 * names a row already knows about, and the labels of the tags it wears. That
 * is the whole rule, and it is deliberately not clever — a capitalised word is
 * not a name, and a page that decided otherwise would light up every product
 * and weekday in the journal. See `namesIn`, which is where the guessing that
 * *is* done lives, and which requires a cue word in front of every name.
 *
 * Case-insensitive to match, case-preserving to draw: the journal says
 * "priyanshu is gonna look into AI tools" and the name on the page is the one
 * the tag was made with.
 */
export function runsOf(text: string, names: string[]): Run[] {
  const usable = [...new Set(names.filter((name) => name.trim().length >= MIN_NAME))].sort(
    byLength,
  );
  if (usable.length === 0) return [{ text }];

  // Bounded on both sides so "Juan" does not light inside "Juanita", and
  // captured so the split keeps what it split on.
  //
  // A hash written in front — "met #juan", tagged from inside the words, see
  // `hashtags` — belongs to the name's run rather than the words before it:
  // a name is drawn with a hash of its own, and it would otherwise read twice.
  const pattern = new RegExp(`#?\\b(${usable.map(escaped).join('|')})\\b`, 'gi');

  const out: Run[] = [];
  let last = 0;
  for (const hit of text.matchAll(pattern)) {
    const at = hit.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at) });
    // The name as the tag spells it, not as the sentence happened to.
    const named = usable.find((name) => name.toLowerCase() === hit[1].toLowerCase()) ?? hit[1];
    out.push({ text: named, name: named });
    last = at + hit[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}
