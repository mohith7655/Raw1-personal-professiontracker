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
