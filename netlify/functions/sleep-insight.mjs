import { askJSON, quiet, SLEEP_SYSTEM } from './lib/ai.mjs';

/** Sleep pattern note — POST { nights } → { show, text }. Often { show: false }. */
export default async (req) => {
  if (req.method !== 'POST') return quiet({ text: '' });

  try {
    const { nights } = await req.json();
    const recent = Array.isArray(nights) ? nights.slice(-14) : [];
    if (recent.length < 5) return Response.json({ ok: true, show: false, text: '' });

    const table = recent
      .map((n) => `${n.date}: total ${Number(n.total).toFixed(1)}h, deep ${Number(n.deep).toFixed(1)}h`)
      .join('\n');

    const out = await askJSON(SLEEP_SYSTEM, table, 120);
    const text = String(out.text || '').trim();
    return Response.json({ ok: true, show: out.show === true && text.length > 0, text });
  } catch (err) {
    console.error('[sleep-insight]', err.message);
    return quiet({ text: '' });
  }
};
