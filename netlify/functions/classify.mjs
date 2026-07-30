import { askJSON, CLASSIFY_SYSTEM, quiet } from './lib/ai.mjs';

const TYPES = ['emotion', 'meal', 'sleep', 'person', 'idea', 'task', 'meeting'];
const PERSONAL = ['emotion', 'meal', 'sleep', 'person'];

/** Smart Tags — POST { text } → { show, type, domain, confidence } */
export default async (req) => {
  if (req.method !== 'POST') return quiet();

  try {
    const { text = '' } = await req.json();
    const trimmed = String(text).slice(0, 400).trim();
    if (trimmed.length < 6) return Response.json({ ok: true, show: false });

    const out = await askJSON(CLASSIFY_SYSTEM, trimmed, 80);
    if (!TYPES.includes(out.type)) return Response.json({ ok: true, show: false });

    const confidence = Number(out.confidence) || 0;
    return Response.json({
      ok: true,
      show: confidence >= 0.7,
      type: out.type,
      domain: PERSONAL.includes(out.type) ? 'personal' : 'professional',
      confidence,
    });
  } catch (err) {
    console.error('[classify]', err.message);
    return quiet();
  }
};
