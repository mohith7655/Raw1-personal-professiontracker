/**
 * Pulling a name out of a capture.
 *
 * "met Priya from design at the meetup" is the shape people actually write —
 * and the shape voice capture produces, since spoken notes lead with the verb.
 * So the verb phrase is stripped first and the leading run of capitalised words
 * taken as the name. The note itself is always kept whole; the name is only an
 * index into it, and getting it slightly wrong costs a label, not a record.
 */

const MET_PHRASE =
  /(?:^|\b)(?:met(?:\s+with)?|meeting|introduced\s+to|spoke\s+(?:to|with)|talked\s+(?:to|with)|caught\s+up\s+with|chat(?:ted)?\s+with|sat\s+(?:next\s+to|with))\s+/i;

/**
 * Words that are never the person, capitalised or not.
 *
 * The verbs matter as much as the articles. A note is sentence-cased, so its
 * first word is capitalised whatever it is — "Had a quick chat with Sarah"
 * filed a person called **Had**, and "Slept seven hours" would have filed one
 * called **Slept**. Position cannot tell these apart from a note that opens
 * with the name itself ("Priya from design"), so the words themselves must.
 */
const NOT_A_NAME = new Set([
  'i', 'a', 'an', 'the', 'my', 'his', 'her', 'their', 'this', 'that', 'new', 'some', 'someone',
  'somebody', 'people', 'everyone', 'from', 'at', 'in', 'on', 'about', 'today', 'yesterday',
  'tonight', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  // How a spoken note usually opens.
  'had', 'have', 'has', 'got', 'went', 'did', 'was', 'were', 'am', 'is', 'are', 'been',
  'slept', 'woke', 'ate', 'drank', 'worked', 'working', 'finished', 'started', 'spent',
  'feeling', 'felt', 'thinking', 'thought', 'need', 'needed', 'want', 'wanted', 'should',
  'quick', 'good', 'bad', 'great', 'long', 'short', 'early', 'late', 'just', 'really',
  'hoping', 'managed', 'planning', 'plan', 'discussed', 'discussing',
  // Counts and vagueness — "met a few people" names nobody.
  'few', 'couple', 'lot', 'bunch', 'one', 'two', 'three', 'four', 'five', 'six', 'seven',
  'eight', 'nine', 'ten', 'several', 'many', 'lots',
  // Not the nil words — "Nobody" has to survive as a name, because that is
  // what the timeline checks to leave a nil answer off the day.
]);

const isName = (word: string) => word.length > 1 && !NOT_A_NAME.has(word.toLowerCase());

export function personName(raw: string): string {
  const at = raw.trim().search(MET_PHRASE);
  const after = (at === -1 ? raw.trim() : raw.trim().slice(at)).replace(MET_PHRASE, '');
  const words = after.split(/\s+/).map((w) => w.replace(/[^A-Za-z'’-]/g, ''));

  // A capitalised run, which is what a written name looks like.
  const name: string[] = [];
  for (const word of words.slice(0, 3)) {
    if (!word || !/^[A-Z]/.test(word) || !isName(word)) break;
    name.push(word);
    if (name.length === 2) break; // a first and last name is enough
  }
  if (name.length) return name.join(' ');

  /**
   * Nothing capitalised. A name still follows the verb directly, so the next
   * word or two can be one — but only where there was a verb.
   *
   * Without one there is nothing to follow, and every word in the sentence is
   * an equally poor guess: "Slept seven hours" has no more a person in it than
   * it has a meal, and reading one out of it filed somebody called **seven**.
   */
  if (at === -1) return 'Someone';
  const spoken = words.slice(0, 2).find(isName);
  return spoken ? spoken.slice(0, 24) : 'Someone';
}


// ── names said in passing ─────────────────────────────────────────────

/**
 * Who a meeting, an idea or a task mentions.
 *
 * The People section only ever held what the check-in was told when it asked
 * "who did you meet" — one question, once a day, which almost nobody answers.
 * Meanwhile the journal filled with "meeting with the web dev team", "working
 * with Nikhil on the media files", "send Priya the deck": the names were all
 * there, in the records people actually write, and the one list meant to be
 * about people knew none of them.
 *
 * ── Why a cue word is required ──────────────────────────────────────────
 * Because a capitalised word is not a name. A sentence is sentence-cased, so
 * its first word is capitalised whatever it is, and product names, weekdays and
 * app names are capitalised in the middle of one — "Google Poppins", "the IR
 * time queue app", "Monday". Reading every capital as a person fills the list
 * with software.
 *
 * So the name has to *follow* one of the few words that introduce a person:
 * with, to, from, call, ask, tell, met. That is how people write them down,
 * and it is a much stronger signal than capitalisation on its own. The cost is
 * missing a name that was written bare; the alternative cost is a contact list
 * full of nouns, and only one of those is worth paying.
 *
 * ── Why the name is a lookahead ─────────────────────────────────────────
 * So that matching it does not consume it. "A catch-up with Priya and a call
 * with Ravi" has a cue inside what the first match would otherwise swallow:
 * the run after "call" is "with Ravi", which is not a name, and eating it took
 * Ravi's own cue down with it. Zero-width, the scan resumes at "with Ravi" and
 * finds him.
 */
const CUE =
  /\b(?:with|to|from|for|met|meeting|call|called|calling|email|emailed|ask|asked|tell|told|thank|thanked|ping|see|saw|sent|send|give|gave|about)\s+(?=([A-Za-z'’-]{2,21}(?:\s+[A-Za-z'’-]{2,21})?))/gi;

/**
 * Words that follow a cue, are capitalised, and are still not a person.
 *
 * On top of `NOT_A_NAME`: these are the ones that only ever turn up in this
 * position. "Send it to Google" and "a meeting about Monday" both parse, and
 * neither is somebody to keep a note about.
 */
const NOT_A_PERSON = new Set([
  'google', 'apple', 'microsoft', 'slack', 'figma', 'github', 'jira', 'notion',
  'zoom', 'teams', 'meet', 'gmail', 'chrome', 'android', 'ios', 'poppins',
  'ui', 'ux', 'api', 'app', 'the', 'it', 'me', 'us', 'them', 'him', 'her',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december',
  'today', 'tomorrow', 'yesterday', 'work', 'home', 'office',
]);

/**
 * Whether one word, in the position after a cue, reads as part of a name.
 *
 * The capital is checked here rather than in the pattern, because the cue
 * itself has to match case-insensitively — "Call Dr Aziz" opens a sentence, so
 * the cue is capitalised too — and one flag cannot be on for half a regex.
 */
function isPersonWord(word: string): boolean {
  if (!/^[A-Z]/.test(word) || word.length < 2) return false;
  const lower = word.toLowerCase();
  return !NOT_A_NAME.has(lower) && !NOT_A_PERSON.has(lower);
}

/**
 * The longest run of those words that reads as a name, or null.
 *
 * Two, then one. "Email Priya the notes" catches a second word that is not
 * part of the name, and rejecting the whole run for it would lose a person who
 * is plainly there — so the pair is tried first and the first word alone is
 * the fallback. "Mohit Kumar" keeps both; "Priya the" keeps Priya.
 */
function longestName(words: string[]): string | null {
  for (const take of [2, 1]) {
    const run = words.slice(0, take);
    if (run.length === take && run.every(isPersonWord)) return run.join(' ');
  }
  return null;
}

/**
 * The people named in one line, in the order they appear.
 *
 * Deduplicated within the line — "call Priya, then email Priya" is one person
 * — and case-folded for that comparison only: what comes back is how it was
 * written, because "Dr Aziz" is a name and "dr aziz" is not.
 */
export function namesIn(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const hit of text.matchAll(CUE)) {
    const name = longestName(hit[1].trim().split(/\s+/));
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}
