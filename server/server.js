/**
 * Personal Tracker — static host + AI proxy.
 *
 * Zero dependencies (Node 18+). Serves ./public and exposes two narrow AI
 * endpoints. The OpenAI key is read from .env and never leaves this process.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

// --- env ---------------------------------------------------------------
function loadEnv() {
  const file = path.join(__dirname, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/i);
    if (!m) continue;
    if (process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
}
loadEnv();

const PORT = Number(process.env.PORT) || 5173;
const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
/**
 * The model for the calls that have to understand rather than classify.
 *
 * Most of what this proxy does is a judgement one sentence wide, and the small
 * model is right for those. Sorting a paragraph into the four records it holds
 * is not one of those — see `netlify/functions/lib/ai.mjs`, which this file
 * mirrors so local dev and production behave identically.
 */
const DEEP_MODEL = process.env.OPENAI_DEEP_MODEL || 'gpt-4o';
const TRANSCRIBE_MODEL = process.env.OPENAI_TRANSCRIBE_MODEL || 'gpt-4o-mini-transcribe';
const KEY = process.env.OPENAI_API_KEY || '';
const PUBLIC = path.join(__dirname, 'public');

/** Text bodies are tiny; a base64 voice clip is not. */
const MAX_BODY = 1e5;
const MAX_AUDIO_BODY = 5e6;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

// --- prompts -----------------------------------------------------------

/**
 * The eight system prompts, read from production's own module rather than
 * copied here.
 *
 * They were copied, and the assistant's drifted: local dev offered a `note`
 * act production had dropped and had never heard of `log`, so anyone testing
 * against this server was testing a different assistant from the one that
 * ships. One copy now — `netlify/functions/lib/ai.mjs` — and this reads it
 * before it listens. `mobile/src/__tests__/proxyPrompts.test.ts` fails if a
 * copy comes back.
 */
let EXTRACT_SYSTEM;
let SEGMENT_SYSTEM;
let SUMMARISE_SYSTEM;
let DAY_SUMMARY_SYSTEM;
let INTERVIEW_SYSTEM;
let ASSISTANT_SYSTEM;
let COMPOSE_SYSTEM;
let SLEEP_SYSTEM;

async function loadPrompts() {
  const ai = await import(
    pathToFileURL(path.join(__dirname, '..', 'netlify', 'functions', 'lib', 'ai.mjs')).href
  );
  ({
    EXTRACT_SYSTEM,
    SEGMENT_SYSTEM,
    SUMMARISE_SYSTEM,
    DAY_SUMMARY_SYSTEM,
    INTERVIEW_SYSTEM,
    ASSISTANT_SYSTEM,
    COMPOSE_SYSTEM,
    SLEEP_SYSTEM,
  } = ai);
}

// --- openai ------------------------------------------------------------
async function askJSON(system, user, maxTokens = 220, { deep = false } = {}) {
  if (!KEY) throw new Error('OPENAI_API_KEY missing');
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${KEY}`,
    },
    body: JSON.stringify({
      model: deep ? DEEP_MODEL : MODEL,
      temperature: 0,
      max_tokens: maxTokens,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`openai ${res.status}: ${detail.slice(0, 300)}`);
  }
  const data = await res.json();
  return JSON.parse(data.choices[0].message.content);
}

// --- endpoints ---------------------------------------------------------

/**
 * Spoken day → entries. Splits one dictated paragraph into the separate
 * records it contains, so "I ate X, I feel Y, I slept Z" files three times.
 *
 * Only the entry type is checked here; every other field is re-derived on the
 * client, which is the one that has to survive a malformed reply.
 */
async function extract(body) {
  const text = String(body.text || '').slice(0, 1500).trim();
  if (text.length < 4) return { ok: true, entries: [] };

  const out = await askJSON(EXTRACT_SYSTEM, text, 700);
  const types = ['emotion', 'meal', 'sleep', 'person', 'idea', 'task', 'meeting'];
  const entries = Array.isArray(out.entries) ? out.entries : [];

  return {
    ok: true,
    entries: entries.filter((e) => e && types.includes(e.type)).slice(0, 8),
  };
}

/**
 * Sorting one spoken update into the records it holds.
 *
 * The deep model, deliberately — everything it misses becomes the assistant
 * asking for something the person already said out loud, which is the exact
 * failure this endpoint exists to end.
 *
 * Passed through as the model gave it. Turning "in three hours" into an actual
 * moment is the app's job and only the app's: it is the side holding the clock.
 */
async function segment(body) {
  const said = String(body.said || '').slice(0, 1200).trim();
  if (said.length < 4) return { ok: true, entries: [] };

  const out = await askJSON(
    SEGMENT_SYSTEM,
    JSON.stringify({
      said,
      now: String(body.now || '').slice(0, 5),
      today: String(body.today || '').slice(0, 10),
    }),
    700,
    { deep: true },
  );

  const entries = Array.isArray(out.entries) ? out.entries.slice(0, 10) : [];
  return { ok: true, entries };
}

/**
 * Spoken meeting -> a heading and a few lines. The one call that writes prose
 * rather than picking a label, so the prompt spends most of its length saying
 * what must not be invented: an attendee, a decision, a next step.
 *
 * Nothing here is trusted by the caller. The client re-trims the title,
 * re-shapes the summary and checks every name back against the transcript, so
 * a model that answers with a meeting nobody had costs a heading rather than a
 * record. `show: false` means "file the words as they were spoken".
 */
/** A note shorter than this is already its own summary. */
const MIN_SUMMARY_CHARS = 180;

async function summarise(body) {
  const text = String(body.text || '').slice(0, 4000).trim();
  if (text.length < MIN_SUMMARY_CHARS) return { ok: true, show: false };

  const out = await askJSON(SUMMARISE_SYSTEM, text, 400);
  const title = String(out.title || '').trim();
  if (!title) return { ok: true, show: false };

  return {
    ok: true,
    show: true,
    title,
    people: (Array.isArray(out.people) ? out.people : [])
      .map((name) => String(name || '').trim())
      .filter(Boolean)
      .slice(0, 6),
    summary: String(out.summary || '').trim(),
    confidence: Number(out.confidence) || 0,
  };
}

/**
 * A day of entries -> a heading and a few lines.
 *
 * Mirrors netlify/functions/day-summary.mjs, prompt included, so a day reads
 * the same against the local proxy as against the deployed one. The only call
 * in the app that looks at a whole day rather than at one capture.
 */
/** A day of one or two short rows is already its own summary. */
const MIN_DAY_CHARS = 60;

async function daySummary(body) {
  const lines = String(body.lines || '').slice(0, 3000).trim();
  if (lines.length < MIN_DAY_CHARS) return { ok: true, show: false };

  const out = await askJSON(DAY_SUMMARY_SYSTEM, lines, 400);
  const headline = String(out.headline || '').trim();
  if (!headline) return { ok: true, show: false };

  return {
    ok: true,
    show: true,
    headline,
    summary: String(out.summary || '').trim(),
    confidence: Number(out.confidence) || 0,
  };
}

/**
 * The interview, and the voice that reads it out.
 *
 * Mirrors netlify/functions/interview.mjs and speak.mjs, prompts included, so
 * a template behaves the same against the local proxy as against the deployed
 * one. The prompts are the long half and they live there; this file keeps its
 * own copies for the same reason every other endpoint here does — the two
 * servers have no shared module between them.
 */
const SPEECH_MODEL = process.env.OPENAI_SPEECH_MODEL || 'gpt-4o-mini-tts';
const VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer'];
const MAX_SPEECH_CHARS = 400;
const MAX_QUESTION = 200;
const MAX_ANSWER = 600;
const MAX_TURNS = 24;
const MAX_SPINE = 12;

const trimTurns = (turns) =>
  (Array.isArray(turns) ? turns : [])
    .slice(-MAX_TURNS)
    .map((turn) => ({
      q: String((turn && turn.q) || '').slice(0, MAX_QUESTION),
      a: String((turn && turn.a) || '').slice(0, MAX_ANSWER),
    }))
    .filter((turn) => turn.q || turn.a);

async function interview(body) {
  const subject = String(body.subject || 'idea').slice(0, 40);
  const turns = trimTurns(body.turns);

  if (body.mode === 'compose') {
    if (turns.length === 0) return { ok: false };
    const out = await askJSON(COMPOSE_SYSTEM, JSON.stringify({ subject, turns }), 500);
    const text = String(out.text || '').trim();
    if (!text) return { ok: false };
    return { ok: true, title: String(out.title || '').trim().slice(0, 120), text };
  }

  const spine = (Array.isArray(body.spine) ? body.spine : [])
    .slice(0, MAX_SPINE)
    .map((q) => String(q || '').slice(0, MAX_QUESTION).trim())
    .filter(Boolean);
  const asked = Math.max(0, Math.min(Number(body.asked) || 0, spine.length));

  const out = await askJSON(INTERVIEW_SYSTEM, JSON.stringify({ subject, spine, asked, turns }), 200);
  const question = String(out.question || '').trim().slice(0, MAX_QUESTION);
  const done = out.done === true || !question;

  return { ok: true, done, question: done ? '' : question, followUp: out.follow_up === true };
}

/**
 * One turn of talking to the journal.
 *
 * Stateless like the interview above it: the whole conversation comes back on
 * every request, so a turn survives the app being backgrounded and this
 * process being restarted under it.
 *
 * The act is passed through exactly as the model gave it. Checking that an act
 * has what it needs is the app's job — it is the side holding the journal, and
 * a second opinion here would be one that can drift from the one that matters.
 */
async function assistant(body) {
  const said = String(body.said || '').slice(0, 600).trim();
  const turns = trimTurns(body.turns);
  const brief = body.brief && typeof body.brief === 'object' ? body.brief : {};
  const trimmed = {
    now: String(brief.now || '').slice(0, 5),
    today: String(brief.today || '').slice(0, 10),
    // The day's numbers, kept as numbers and dropped when they are not. A
    // field that is absent was never recorded, and has to stay absent: zero is
    // an answer about somebody's morning and this does not have one.
    day: Object.fromEntries(
      Object.entries(brief.day && typeof brief.day === 'object' ? brief.day : {}).filter(
        ([, value]) => typeof value === 'number' && Number.isFinite(value),
      ),
    ),
    // Capped because it is read out loud: a model handed forty tasks reads
    // forty tasks. The app caps it too, and both ends do it because neither
    // can assume the other's version.
    questions: (Array.isArray(brief.questions) ? brief.questions : [])
      .slice(0, 8)
      .map((item) => ({
        id: String((item && item.id) || '').slice(0, 60),
        q: String((item && item.q) || '').slice(0, MAX_QUESTION),
      }))
      .filter((item) => item.q),
    tasks: (Array.isArray(brief.tasks) ? brief.tasks : [])
      .slice(0, 8)
      // The id travels with the words: it is what a "complete" act names, and
      // an id the model never saw is one it would have to invent.
      .map((item) => ({
        id: String((item && item.id) || '').slice(0, 60),
        text: String((item && item.text) || '').slice(0, MAX_QUESTION),
      }))
      .filter((item) => item.text),
    kinds: (Array.isArray(brief.kinds) ? brief.kinds : []).slice(0, 12),
    // The kinds that can be taken down, which is not the same list — a workout
    // is on this one and on no other. See `lib/intake`, and production's
    // `trimBrief`, which this matches.
    logs: (Array.isArray(brief.logs) ? brief.logs : []).slice(0, 12).map((k) => String(k).slice(0, 20)),
  };

  const out = await askJSON(ASSISTANT_SYSTEM, JSON.stringify({ said, turns, brief: trimmed }), 300);
  const say = String(out.say || '').trim();
  if (!say) return { ok: false };
  return { ok: true, say, act: out.act || { kind: 'none' } };
}

/** One question, read aloud. Base64 mp3, or `ok: false` and it stays text. */
async function speak(body) {
  if (!KEY) throw new Error('OPENAI_API_KEY missing');
  const said = String(body.text || '').slice(0, MAX_SPEECH_CHARS).trim();
  if (!said) return { ok: false };

  const voice = VOICES.includes(String(body.voice)) ? String(body.voice) : 'alloy';
  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ model: SPEECH_MODEL, voice, input: said, response_format: 'mp3' }),
  });
  if (!res.ok) {
    throw new Error(`openai ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const audio = Buffer.from(await res.arrayBuffer()).toString('base64');
  return { ok: true, audio, mime: 'audio/mpeg' };
}

/**
 * Sleep Insights note. Deliberately allowed to return nothing — the screen
 * stays clean unless the recent pattern is genuinely worth a sentence.
 */
async function sleepInsight(body) {
  const nights = Array.isArray(body.nights) ? body.nights.slice(-14) : [];
  if (nights.length < 5) return { ok: true, show: false, text: '' };

  const table = nights
    .map((n) => `${n.date}: total ${Number(n.total).toFixed(1)}h, deep ${Number(n.deep).toFixed(1)}h`)
    .join('\n');

  const out = await askJSON(SLEEP_SYSTEM, table, 120);
  const text = String(out.text || '').trim();
  return { ok: true, show: out.show === true && text.length > 0, text };
}

/**
 * Voice capture. Audio arrives base64-encoded in JSON so this stays a
 * zero-dependency server — parsing multipart by hand buys nothing here.
 */
async function transcribe(body) {
  if (!KEY) throw new Error('OPENAI_API_KEY missing');

  const bytes = Buffer.from(String(body.audio || ''), 'base64');
  if (!bytes.length) return { ok: true, text: '' };

  const mime = String(body.mime || 'audio/m4a');
  const ext = mime.includes('webm')
    ? 'webm'
    : mime.includes('ogg')
      ? 'ogg'
      : mime.includes('wav')
        ? 'wav'
        : mime.includes('mpeg') || mime.includes('mp3')
          ? 'mp3'
          : 'm4a';

  const form = new FormData();
  form.append('file', new Blob([bytes], { type: mime }), `capture.${ext}`);
  form.append('model', TRANSCRIBE_MODEL);
  form.append('response_format', 'json');
  /**
   * No `prompt`, deliberately, and no content hint ever again.
   *
   * There used to be one: "Short personal journal note. May mention sleep
   * hours, meals, moods, people met, work tasks, ideas or meetings." It was
   * meant to keep proper nouns from coming back as near-homophones. What it
   * actually did was give the model something to say when it could not hear
   * anything — a quiet clip, a short one, a noisy room — and it said the
   * prompt back as prose: "Slept poorly last night, only 4 hours. Had a quick
   * breakfast before an early meeting... Met with Sarah for lunch. Feeling a
   * bit drained." Every clause of that is an item from the list above,
   * expanded. The journal then filed it: a person nobody met, a meeting that
   * never happened, a night's sleep invented by an API.
   *
   * A transcription prompt is a continuation, not an instruction — whatever it
   * describes is exactly what gets hallucinated into silence. A wrong proper
   * noun is a word the reader can fix; a fabricated day is a journal that
   * cannot be trusted, which is the whole of what this app is for.
   */
  form.append('temperature', '0');

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}` },
    body: form,
  });
  if (!res.ok) {
    throw new Error(`openai ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const data = await res.json();
  return { ok: true, text: String(data.text || '').trim() };
}

// --- http --------------------------------------------------------------
function readBody(req, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > limit) reject(new Error('body too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('bad json'));
      }
    });
    req.on('error', reject);
  });
}

function json(res, code, payload) {
  const buf = Buffer.from(JSON.stringify(payload));
  res.writeHead(code, { 'Content-Type': MIME['.json'], 'Content-Length': buf.length });
  res.end(buf);
}

function serveStatic(req, res) {
  const clean = decodeURIComponent(req.url.split('?')[0]);
  const rel = clean === '/' ? 'index.html' : clean.replace(/^\/+/, '');
  const file = path.join(PUBLIC, rel);

  // keep requests inside ./public
  if (!file.startsWith(PUBLIC)) return json(res, 403, { error: 'forbidden' });

  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': MIME['.html'] });
      return res.end('<h1>404</h1>');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) {
    if (req.method !== 'POST') return json(res, 405, { ok: false });
    const audio = req.url === '/api/transcribe';
    try {
      const body = await readBody(req, audio ? MAX_AUDIO_BODY : MAX_BODY);
      if (req.url === '/api/sleep-insight') return json(res, 200, await sleepInsight(body));
      if (req.url === '/api/extract') return json(res, 200, await extract(body));
      if (req.url === '/api/segment') return json(res, 200, await segment(body));
      if (req.url === '/api/summarise') return json(res, 200, await summarise(body));
      if (req.url === '/api/day-summary') return json(res, 200, await daySummary(body));
      if (req.url === '/api/interview') return json(res, 200, await interview(body));
      if (req.url === '/api/assistant') return json(res, 200, await assistant(body));
      if (req.url === '/api/speak') return json(res, 200, await speak(body));
      if (audio) return json(res, 200, await transcribe(body));
      return json(res, 404, { ok: false });
    } catch (err) {
      console.error('[ai]', err.message);
      // The UI treats any failure as "nothing to suggest" and stays quiet.
      return json(res, 200, { ok: false, show: false, text: '', entries: [] });
    }
  }
  serveStatic(req, res);
});

loadPrompts().then(() => server.listen(PORT, () => {
  console.log(`\n  Personal Tracker  →  http://localhost:${PORT}`);
  console.log(`  AI model          →  ${MODEL}`);
  console.log(`  Voice model       →  ${TRANSCRIBE_MODEL}`);
  if (!KEY) console.log('  ⚠ OPENAI_API_KEY not set — AI suggestions will stay hidden.\n');
  else console.log('  AI key            →  loaded from .env\n');
}));
