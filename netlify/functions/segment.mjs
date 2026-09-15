import { SEGMENT_SYSTEM, askJSON, quiet } from './lib/ai.mjs';

/** One spoken update is a paragraph, not a diary. */
const MAX_SAID = 1200;
const MAX_ENTRIES = 10;

const line = (value, max = 200) => String(value ?? '').slice(0, max).trim();

/**
 * Sorting what somebody just said into the records it holds.
 *
 * Deliberately the deep model — see `DEEP_MODEL`. Everything else this proxy
 * does is a judgement one sentence wide, where the small model's worst answer
 * costs a suggestion. This one reads a paragraph and has to come back with all
 * of what is in it: miss the deadline in "he asked me to update the app by
 * four" and the app asks for a deadline that was already given, which is the
 * exact failure this endpoint exists to end.
 *
 * The reply is passed through as the model gave it, beyond a length cap.
 * Checking that an entry is well formed — and, above all, turning "in three
 * hours" into an actual moment — is the app's job and only the app's. It is
 * the side holding the clock.
 *
 * POST { said, now, today } → { ok, entries }
 */
export default async (req) => {
  if (req.method !== 'POST') return quiet();

  try {
    const body = await req.json();
    const said = line(body.said, MAX_SAID);
    // Too short to hold two facts, so there is nothing to sort.
    if (said.length < 4) return Response.json({ ok: true, entries: [] });

    const out = await askJSON(
      SEGMENT_SYSTEM,
      JSON.stringify({
        said,
        now: line(body.now, 5),
        today: line(body.today, 10),
      }),
      700,
      { deep: true },
    );

    const entries = Array.isArray(out.entries) ? out.entries.slice(0, MAX_ENTRIES) : [];
    return Response.json({ ok: true, entries });
  } catch (err) {
    console.error('[segment]', err.message);
    return quiet();
  }
};
