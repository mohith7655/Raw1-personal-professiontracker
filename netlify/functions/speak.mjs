import { MAX_SPEECH_CHARS, quiet, speak, VOICES } from './lib/ai.mjs';

/**
 * One question, read aloud — POST { text, voice } → { ok, audio, mime }
 *
 * `audio` is base64 mp3 and `ok: false` means the app should show the question
 * as text instead. Silence is a valid answer here: a voice that fails must not
 * stop an interview, it must only stop it being spoken.
 */
export default async (req) => {
  if (req.method !== 'POST') return quiet();

  try {
    const { text = '', voice = '' } = await req.json();
    const said = String(text).slice(0, MAX_SPEECH_CHARS).trim();
    if (!said) return Response.json({ ok: false });

    const audio = await speak(said, String(voice));
    if (!audio) return Response.json({ ok: false });

    return Response.json({ ok: true, audio, mime: 'audio/mpeg' });
  } catch (err) {
    console.error('[speak]', err.message);
    return quiet();
  }
};

/** The voices a template may be given, so the picker cannot offer a dead one. */
export const voices = VOICES;
