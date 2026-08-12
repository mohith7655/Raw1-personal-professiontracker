/**
 * RFC 4122 version 4 identifiers.
 *
 * The journal used to mint ids as `Math.random().toString(36).slice(2, 10)`,
 * which is fine for a React key and useless as a primary key: every id column
 * in Postgres is `uuid`, so a row carrying `k3f9ax2p` cannot be written at all.
 *
 * `Math.random` is the source rather than a CSPRNG, and that is a deliberate
 * limit. These identify a meal or a task inside one person's journal — they are
 * never secrets, never guessed at by an attacker, and never the thing standing
 * between someone and another user's rows; RLS is. What they do have to be is
 * unique, and 122 random bits stays collision-free far past the few thousand
 * records a journal will ever hold.
 */
export function uuid(): string {
  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      out += '-';
    } else if (i === 14) {
      out += '4'; // version
    } else {
      const n = (Math.random() * 16) | 0;
      // The variant nibble is 8, 9, a or b; every other position is free.
      out += (i === 19 ? (n & 0x3) | 0x8 : n).toString(16);
    }
  }
  return out;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether an id can be written to Postgres as-is. */
export const isUuid = (value: string): boolean => UUID_RE.test(value);
