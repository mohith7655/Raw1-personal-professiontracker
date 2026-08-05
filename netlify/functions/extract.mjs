import { askJSON, EXTRACT_SYSTEM, quiet } from './lib/ai.mjs';

const TYPES = ['emotion', 'meal', 'sleep', 'person', 'idea', 'task', 'meeting'];

/** One paragraph is a day, not a diary. */
const MAX_ENTRIES = 8;

/**
 * Spoken day → entries — POST { text } → { ok, entries[] }
 *
 * Only the entry type is checked here; every other field is re-derived on the
 * client, which is the one that has to survive a malformed reply. An empty
 * list is a valid answer and the caller treats it as "hand the words back".
 */
export default async (req) => {
  if (req.method !== 'POST') return quiet({ entries: [] });

  try {
    const { text = '' } = await req.json();
    const trimmed = String(text).slice(0, 1500).trim();
    if (trimmed.length < 4) return Response.json({ ok: true, entries: [] });

    const out = await askJSON(EXTRACT_SYSTEM, trimmed, 700);
    const entries = Array.isArray(out.entries) ? out.entries : [];

    return Response.json({
      ok: true,
      entries: entries.filter((e) => e && TYPES.includes(e.type)).slice(0, MAX_ENTRIES),
    });
  } catch (err) {
    console.error('[extract]', err.message);
    return quiet({ entries: [] });
  }
};
