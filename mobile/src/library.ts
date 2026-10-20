import {
  readFiling,
  readShared,
  type LibraryKind,
  type Outgoing,
  type Shared,
  type SharedFiling,
} from './lib/library';
import { supabase } from './supabase';
import { cloudTable } from './lib/cloudTables';
import { sampleLibrary } from './lib/sampleLibrary';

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
  /** Null for the administrator-maintained starter catalogue. */
  authorId: string | null;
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
  author_id: string | null;
  created_at: string;
  /** The embedded profile. One object through the foreign key, but typed loosely. */
  author: { display_name?: string } | { display_name?: string }[] | null;
};

/** Why the shelf could not be read or written, in the reader's terms. */
export type LibraryError = { error: string };

const OFFLINE = 'The library needs the cloud, which this build is not connected to.';

/** A stalled mobile connection must not hold bundled starters behind a spinner. */
async function readShelf<T>(request: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('The library request timed out.'));
      controller.abort();
    }, 8000);
  });
  try {
    // The deadline also releases the UI if a native transport ignores abort.
    return await Promise.race([request(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Everything on the shelf, newest first.
 *
 * A row whose payload does not check out is left off rather than shown broken
 * — somebody else wrote it, and `readShared` is the only thing standing
 * between their JSON and your journal.
 */
const COLUMNS = 'id, kind, source_id, title, summary, payload, filing, author_id, created_at, author:tracker_profiles(display_name)';

function itemOf(row: Row): LibraryItem | null {
  const shared = readShared(row.kind, row.payload);
  if (!shared) return null;
  const author = Array.isArray(row.author) ? row.author[0] : row.author;
  const sample = row.author_id === null && sampleLibrary().find((item) => item.id === row.source_id);
  return { ...shared, id: sample ? row.source_id : row.id, sourceId: row.source_id, title: row.title,
    summary: row.summary, authorId: row.author_id,
    authorName: row.author_id === null ? 'RA1 samples' : author?.display_name?.trim() || 'Someone',
    filing: readFiling(row.filing), createdAt: row.created_at };
}

export async function loadLibraryItem(id: string): Promise<LibraryItem | LibraryError> {
  const sample = sampleLibrary().find((item) => item.id === id);
  if (!supabase) return sample ?? { error: OFFLINE };
  try {
    const query = supabase.from(cloudTable('library_items')).select(COLUMNS);
    const { data, error } = await readShelf((signal) => (sample
      ? query.eq('source_id', id).is('author_id', null)
      : query.eq('id', id)).abortSignal(signal).maybeSingle());
    if (error) return sample ?? { error: error.message };
    return (data && itemOf(data as Row)) || sample || { error: 'This item is no longer available.' };
  } catch {
    return sample ?? { error: 'The library could not be reached. Try again.' };
  }
}

export async function loadLibrary(): Promise<LibraryItem[] | LibraryError> {
  if (!supabase) return sampleLibrary();
  try {
    const db = supabase;
    const { data, error } = await readShelf((signal) => db
      .from(cloudTable('library_items'))
      .select(COLUMNS)
      .order('created_at', { ascending: false })
      .limit(200).abortSignal(signal));
    if (error) return { error: error.message };

    const cloud = ((data ?? []) as Row[]).flatMap((row) => {
      const item = itemOf(row);
      return item ? [item] : [];
    });
    const published = new Set(cloud.map((item) => item.id));
    return [...sampleLibrary().filter((item) => !published.has(item.id)), ...cloud];
  } catch {
    return { error: 'The library could not be reached. Try again.' };
  }
}

/** The name you are shown by, or null before you have shared anything. */
export async function loadPublicName(userId: string): Promise<string | null> {
  if (!supabase) return null;
  try {
    const db = supabase;
    const { data } = await readShelf((signal) => db
      .from(cloudTable('profiles'))
      .select('display_name')
      .eq('user_id', userId)
      .abortSignal(signal).maybeSingle());
    return (data as { display_name?: string } | null)?.display_name ?? null;
  } catch {
    return null;
  }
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
    .from(cloudTable('profiles'))
    .upsert({ user_id: userId, display_name: name }, { onConflict: 'user_id' });
  if (profile.error) return { error: profile.error.message };

  const { error } = await supabase.from(cloudTable('library_items')).upsert(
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
  const { error } = await supabase.from(cloudTable('library_items')).delete().eq('id', itemId);
  return error ? { error: error.message } : null;
}

/** Which of your things are on the shelf, by kind and source id. */
export function sharedKey(kind: LibraryKind, sourceId: string): string {
  return `${kind}:${sourceId}`;
}
