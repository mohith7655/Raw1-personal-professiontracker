import type { LibraryItem } from '../library';
import { LIBRARY_KINDS, readShared, shareable } from './library';
import { sampleItemId } from './libraryLink';
import { sampleDefinitions } from './sampleDefinitions';

let catalogue: LibraryItem[] | undefined;

/** The imported sample's definitions are public starters, never its invented journal. */
export function sampleLibrary(): LibraryItem[] {
  if (catalogue) return catalogue;
  const source = sampleDefinitions();
  const ids = {
    question: source.asks.map((q) => q.id),
    template: source.templates.map((t) => t.id),
    routine: source.routines.map((r) => r.id),
  };
  catalogue = LIBRARY_KINDS.flatMap((kind) => ids[kind].flatMap((sourceId): LibraryItem[] => {
    const out = shareable(source, kind, sourceId);
    if (!out || (out.kind === 'routine' && !out.payload.blocks.length && !out.payload.questions.length)) return [];
    const shared = readShared(out.kind, out.payload);
    if (!shared) return [];
    const id = sampleItemId(kind, out.title);
    return [{ ...out, ...shared, id, sourceId: id, authorId: 'ra1-samples', authorName: 'RA1 samples', createdAt: '2026-10-19T00:00:00.000Z' }];
  }));
  return catalogue;
}
