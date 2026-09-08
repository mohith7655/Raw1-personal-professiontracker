import { askJSON, COMPOSE_SYSTEM, INTERVIEW_SYSTEM, quiet } from './lib/ai.mjs';

/** The most of an interview worth sending back for the next question. */
const MAX_TURNS = 24;
const MAX_ANSWER = 600;
const MAX_SPINE = 12;

/** What a question may be, once the model has had its say. */
const MAX_QUESTION = 200;

const trimTurns = (turns) =>
  (Array.isArray(turns) ? turns : [])
    .slice(-MAX_TURNS)
    .map((turn) => ({
      q: String(turn?.q || '').slice(0, MAX_QUESTION),
      a: String(turn?.a || '').slice(0, MAX_ANSWER),
    }))
    .filter((turn) => turn.q || turn.a);

/**
 * The next question, or the entry the interview became.
 *
 * Two modes on one route because they are two halves of one conversation and
 * share every input: `next` asks what to say now, `compose` asks what the
 * whole thing was about. Splitting them across two functions would mean two
 * copies of the same trimming and the same shape.
 *
 * POST { mode: 'next', subject, spine, asked, turns } → { ok, question, done }
 * POST { mode: 'compose', subject, turns }            → { ok, title, text }
 */
export default async (req) => {
  if (req.method !== 'POST') return quiet();

  try {
    const body = await req.json();
    const subject = String(body.subject || 'idea').slice(0, 40);
    const turns = trimTurns(body.turns);

    if (body.mode === 'compose') {
      if (turns.length === 0) return Response.json({ ok: false });
      const out = await askJSON(COMPOSE_SYSTEM, JSON.stringify({ subject, turns }), 500);
      const text = String(out.text || '').trim();
      // No text is no entry. The app keeps the raw answers either way, so a
      // model that returns nothing costs the tidying, not the interview.
      if (!text) return Response.json({ ok: false });
      return Response.json({
        ok: true,
        title: String(out.title || '').trim().slice(0, 120),
        text,
      });
    }

    const spine = (Array.isArray(body.spine) ? body.spine : [])
      .slice(0, MAX_SPINE)
      .map((q) => String(q || '').slice(0, MAX_QUESTION).trim())
      .filter(Boolean);

    const asked = Math.max(0, Math.min(Number(body.asked) || 0, spine.length));

    const out = await askJSON(
      INTERVIEW_SYSTEM,
      JSON.stringify({ subject, spine, asked, turns }),
      200,
    );

    const question = String(out.question || '').trim().slice(0, MAX_QUESTION);
    const done = out.done === true || !question;

    return Response.json({
      ok: true,
      done,
      question: done ? '' : question,
      followUp: out.follow_up === true,
    });
  } catch (err) {
    console.error('[interview]', err.message);
    return quiet();
  }
};
