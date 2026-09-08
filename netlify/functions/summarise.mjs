import { askJSON, quiet, SUMMARISE_SYSTEM } from './lib/ai.mjs';

/** A note shorter than this is already its own summary — see `worthSummarising`. */
const MIN_CHARS = 180;
/** The most people one spoken note can name before the heading stops being one. */
const MAX_PEOPLE = 6;

/**
 * Spoken meeting → a heading and a few lines — POST { text } → { ok, show, … }
 *
 * Nothing here is trusted by the caller: the title is re-trimmed, the summary
 * re-shaped, and every name checked back against the transcript on the client,
 * which is the one that has to survive a model that answers with a meeting
 * nobody had. `show: false` is a valid answer and means "file the words as they
 * were spoken", which is exactly what the app did before this endpoint existed.
 */
export default async (req) => {
  if (req.method !== 'POST') return quiet();

  try {
    const { text = '' } = await req.json();
    const trimmed = String(text).slice(0, 4000).trim();
    if (trimmed.length < MIN_CHARS) return Response.json({ ok: true, show: false });

    const out = await askJSON(SUMMARISE_SYSTEM, trimmed, 400);
    const title = String(out.title || '').trim();
    if (!title) return Response.json({ ok: true, show: false });

    return Response.json({
      ok: true,
      show: true,
      title,
      people: (Array.isArray(out.people) ? out.people : [])
        .map((name) => String(name || '').trim())
        .filter(Boolean)
        .slice(0, MAX_PEOPLE),
      summary: String(out.summary || '').trim(),
      confidence: Number(out.confidence) || 0,
    });
  } catch (err) {
    console.error('[summarise]', err.message);
    return quiet();
  }
};
