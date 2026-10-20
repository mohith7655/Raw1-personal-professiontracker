import { isUuid } from './uuid';

const isPublicItemId = (value: string) => isUuid(value) || /^sample-(question|template|routine)-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

/** Names give bundled samples stable links across fresh imports and devices. */
export const sampleItemId = (kind: string, title: string) =>
  `sample-${kind}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;

export type LibraryRoute = { itemId?: string };

/** A public URL carries a published id, never a journal or its private source id. */
export function libraryRoute(url: string | null): LibraryRoute | null {
  if (!url) return null;
  try {
    const path = new URL(url, 'https://library.invalid').pathname;
    if (/^\/library\/?$/.test(path)) return {};
    const match = /^\/library\/([^/]+)\/?$/.exec(path);
    return match && isPublicItemId(match[1]) ? { itemId: match[1] } : null;
  } catch {
    return null;
  }
}

export function libraryUrl(origin: string, itemId?: string): string {
  const base = new URL(origin);
  if (!['https:', 'http:'].includes(base.protocol)) throw new Error('A website URL is needed.');
  if (itemId && !isPublicItemId(itemId)) throw new Error('Invalid public item link.');
  return `${base.origin}/library${itemId ? `/${itemId}` : ''}`;
}
