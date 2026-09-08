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
