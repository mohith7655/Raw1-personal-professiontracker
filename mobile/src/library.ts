import {
  readFiling,
  readShared,
  type LibraryKind,
  type Outgoing,
  type Shared,
  type SharedFiling,
} from './lib/library';
import { supabase } from './supabase';

/**
 * The public shelf, over the network: reading it, putting one of your things
 * on it, and taking it off again. What may be shared, and how a shared thing
 * is checked and copied in, is `lib/library`; who may do what is the LIBRARY
 * section of `supabase/schema.sql`, enforced by the database whatever this
 * file sends.
 */

/** One thing on the shelf, as the Library screen shows it. */
export type LibraryItem = Shared & {
  id: string;
  sourceId: string;
  title: string;
  summary: string | null;
  authorId: string;
  /** The name its author chose to be shown by. */
  authorName: string;
  /** Where its author filed it, in words. */
  filing: SharedFiling;
  createdAt: string;
};

type Row = {
  id: string;
  kind: string;
  source_id: string;
  title: string;
  summary: string | null;
  payload: unknown;
  filing: unknown;
  author_id: string;
  created_at: string;
  /** The embedded profile. One object through the foreign key, but typed loosely. */
  author: { display_name?: string } | { display_name?: string }[] | null;
};

/** Why the shelf could not be read or written, in the reader's terms. */
export type LibraryError = { error: string };

const OFFLINE = 'The library needs the cloud, which this build is not connected to.';

/**
 * Everything on the shelf, newest first.
 *
 * A row whose payload does not check out is left off rather than shown broken
 * — somebody else wrote it, and `readShared` is the only thing standing
 * between their JSON and your journal.
 */
export async function loadLibrary(): Promise<LibraryItem[] | LibraryError> {
  if (!supabase) return { error: OFFLINE };
  const { data, error } = await supabase
    .from('library_items')
    .select('id, kind, source_id, title, summary, payload, filing, author_id, created_at, author:profiles(display_name)')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) return { error: error.message };

  return ((data ?? []) as Row[]).flatMap((row) => {
    const shared = readShared(row.kind, row.payload);
    if (!shared) return [];
    const author = Array.isArray(row.author) ? row.author[0] : row.author;
    return [
      {
        ...shared,
        id: row.id,
        sourceId: row.source_id,
        title: row.title,
        summary: row.summary,
        authorId: row.author_id,
        authorName: author?.display_name?.trim() || 'Someone',
        filing: readFiling(row.filing),
        createdAt: row.created_at,
      },
    ];
  });
}

/** The name you are shown by, or null before you have shared anything. */
export async function loadPublicName(userId: string): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase
    .from('profiles')
    .select('display_name')
    .eq('user_id', userId)
    .maybeSingle();
  return (data as { display_name?: string } | null)?.display_name ?? null;
}

/**
 * Puts one of your things on the shelf, under the name given.
 *
 * The name is written first because the shelf points at it: an item with no
 * author row behind it is refused by the database. Sharing the same thing
 * again updates its one copy — the pair of author and source id is unique.
 */
export async function publish(
  userId: string,
  outgoing: Outgoing,
  authorName: string,
): Promise<null | LibraryError> {
  if (!supabase) return { error: OFFLINE };
  const name = authorName.trim().slice(0, 40);
  if (!name) return { error: 'Say what name to show it under.' };

  const profile = await supabase
    .from('profiles')
    .upsert({ user_id: userId, display_name: name }, { onConflict: 'user_id' });
  if (profile.error) return { error: profile.error.message };

  const { error } = await supabase.from('library_items').upsert(
    {
      author_id: userId,
      kind: outgoing.kind,
      source_id: outgoing.sourceId,
      title: outgoing.title.trim().slice(0, 120),
      summary: outgoing.summary.trim().slice(0, 280) || null,
      payload: outgoing.payload,
      filing: outgoing.filing,
    },
    { onConflict: 'author_id,kind,source_id' },
  );
  return error ? { error: error.message } : null;
}

/** Takes one of your things off the shelf. Copies already made stay made. */
export async function withdraw(itemId: string): Promise<null | LibraryError> {
  if (!supabase) return { error: OFFLINE };
  const { error } = await supabase.from('library_items').delete().eq('id', itemId);
  return error ? { error: error.message } : null;
}

/** Which of your things are on the shelf, by kind and source id. */
export function sharedKey(kind: LibraryKind, sourceId: string): string {
  return `${kind}:${sourceId}`;
}
