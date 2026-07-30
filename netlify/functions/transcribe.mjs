import { MAX_AUDIO_B64, quiet, transcribe } from './lib/ai.mjs';

/**
 * Voice capture — POST { audio: base64, mime } → { ok, text }
 *
 * Unlike the other two endpoints this one is not optional-by-design: the user
 * pressed a microphone and is owed either words or a plain failure. It still
 * never throws at the client — the sheet keeps whatever was typed.
 */
export default async (req) => {
  if (req.method !== 'POST') return quiet();

  try {
    const { audio = '', mime = 'audio/m4a' } = await req.json();
    const base64 = String(audio);
    if (!base64) return Response.json({ ok: true, text: '' });
    if (base64.length > MAX_AUDIO_B64) {
      return Response.json({ ok: false, error: 'recording too long' }, { status: 413 });
    }

    const text = await transcribe(base64, String(mime));
    return Response.json({ ok: true, text });
  } catch (err) {
    console.error('[transcribe]', err.message);
    return Response.json({ ok: false, text: '' });
  }
};
