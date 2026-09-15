import { ASSISTANT_SYSTEM, askJSON, quiet } from './lib/ai.mjs';

/** How much of the conversation comes back with each turn. */
const MAX_TURNS = 16;
const MAX_SAID = 600;
const MAX_LISTED = 8;
const MAX_LINE = 200;

const line = (value, max = MAX_LINE) => String(value ?? '').slice(0, max).trim();

const trimTurns = (turns) =>
  (Array.isArray(turns) ? turns : [])
    .slice(-MAX_TURNS)
    .map((turn) => ({ q: line(turn?.q, MAX_LINE), a: line(turn?.a, MAX_SAID) }))
    .filter((turn) => turn.q || turn.a);

/** The day's numbers, kept as numbers and dropped when they are not. */
const trimDay = (day) => {
  if (!day || typeof day !== 'object') return {};
  const out = {};
  for (const [key, value] of Object.entries(day)) {
    // A field that is absent was never recorded, and has to stay absent: zero
    // is an answer about somebody's morning and this does not have one.
    if (typeof value === 'number' && Number.isFinite(value)) out[line(key, 20)] = value;
  }
  return out;
};

/**
 * The brief, trimmed to what is worth saying out loud.
 *
 * Capped rather than passed through: this is a list somebody is going to
 * *hear*, and a model handed forty tasks will read forty tasks. The app caps
 * it too — see `MAX_SPOKEN` — and both ends do it because neither can assume
 * the other's version.
 */
const trimBrief = (brief) => ({
  now: line(brief?.now, 5),
  today: line(brief?.today, 10),
  day: trimDay(brief?.day),
  questions: (Array.isArray(brief?.questions) ? brief.questions : [])
    .slice(0, MAX_LISTED)
    .map((item) => ({ id: line(item?.id, 60), q: line(item?.q) }))
    .filter((item) => item.q),
  tasks: (Array.isArray(brief?.tasks) ? brief.tasks : [])
    .slice(0, MAX_LISTED)
    // The id travels with the words: it is what a "complete" act names, and
    // an id the model never saw is one it would have to invent.
    .map((item) => ({ id: line(item?.id, 60), text: line(item?.text) }))
    .filter((item) => item.text),
  kinds: (Array.isArray(brief?.kinds) ? brief.kinds : []).slice(0, 12).map((k) => line(k, 20)),
  // The kinds that can be taken down, which is not the same list — a workout
  // is on this one and on no other. See `lib/intake`.
  logs: (Array.isArray(brief?.logs) ? brief.logs : []).slice(0, 12).map((k) => line(k, 20)),
});

/**
 * One turn of talking to the journal.
 *
 * Stateless, like the interview beside it: every request carries the whole
 * conversation, so a turn survives the app being backgrounded, the network
 * dropping mid-sentence, and this function being cold.
 *
 * The act is passed through as the model gave it. Checking that an act has
 * what it needs is the app's job and only the app's — it is the side holding
 * the journal, and a server that vetted acts would be a second opinion that
 * can drift from the one that matters.
 *
 * POST { said, turns, brief } → { ok, say, act }
 */
export default async (req) => {
  if (req.method !== 'POST') return quiet();

  try {
    const body = await req.json();
    const said = line(body.said, MAX_SAID);
    const turns = trimTurns(body.turns);
    const brief = trimBrief(body.brief);

    const out = await askJSON(
      ASSISTANT_SYSTEM,
      JSON.stringify({ said, turns, brief }),
      300,
    );

    const say = String(out.say || '').trim();
    // Nothing said is nothing to speak, and the app has its own words for a
    // turn it could not get an answer to.
    if (!say) return Response.json({ ok: false });

    return Response.json({ ok: true, say, act: out.act ?? { kind: 'none' } });
  } catch (err) {
    console.error('[assistant]', err.message);
    return quiet();
  }
};
