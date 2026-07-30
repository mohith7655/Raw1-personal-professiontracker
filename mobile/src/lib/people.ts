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
  /(?:^|\b)(?:met(?:\s+with)?|meeting|introduced\s+to|spoke\s+(?:to|with)|talked\s+(?:to|with)|caught\s+up\s+with|chatted\s+with|sat\s+(?:next\s+to|with))\s+/i;

/** Words that are never the person, capitalised or not. */
const NOT_A_NAME = new Set([
  'i', 'a', 'an', 'the', 'my', 'his', 'her', 'their', 'this', 'that', 'new', 'some', 'someone',
  'somebody', 'people', 'everyone', 'from', 'at', 'in', 'on', 'about', 'today', 'yesterday',
  'tonight', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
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

  // Nothing capitalised: a name still follows the verb directly, so only the
  // next word or two can be one. Anything further in is a description, and
  // "Someone" is a better label than a preposition.
  const spoken = words.slice(0, 2).find(isName);
  return spoken ? spoken.slice(0, 24) : 'Someone';
}
