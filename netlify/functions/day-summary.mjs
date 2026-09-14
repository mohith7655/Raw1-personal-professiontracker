import { askJSON, quiet, DAY_SUMMARY_SYSTEM } from './lib/ai.mjs';

/** A day of one or two short rows is already its own summary. */
const MIN_CHARS = 60;

/**
 * A day of entries → a heading and a few lines — POST { lines } → { ok, show, … }
 *
 * The only call in the app that reads a whole day rather than one capture.
 * Nothing here is trusted by the caller: the heading is re-trimmed and the
 * lines re-shaped on the client, which is the half that has to survive a model
 * answering with a day nobody had. `show: false` is a valid answer and means
 * the day is shown exactly as it was before this endpoint existed.
 */
export default async (req) => {
  if (req.method !== 'POST') return quiet();

  try {
    const { lines = '' } = await req.json();
    const day = String(lines).slice(0, 3000).trim();
    if (day.length < MIN_CHARS) return Response.json({ ok: true, show: false });

    const out = await askJSON(DAY_SUMMARY_SYSTEM, day, 400);
    const headline = String(out.headline || '').trim();
    if (!headline) return Response.json({ ok: true, show: false });

    return Response.json({
      ok: true,
      show: true,
      headline,
      summary: String(out.summary || '').trim(),
      confidence: Number(out.confidence) || 0,
    });
  } catch (err) {
    console.error('[day-summary]', err.message);
    return quiet();
  }
};
