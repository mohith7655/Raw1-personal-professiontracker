/**
 * Personal Tracker — static host + AI proxy.
 *
 * Zero dependencies (Node 18+). Serves ./public and exposes two narrow AI
 * endpoints. The OpenAI key is read from .env and never leaves this process.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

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

// --- openai ------------------------------------------------------------
async function askJSON(system, user, maxTokens = 220) {
  if (!KEY) throw new Error('OPENAI_API_KEY missing');
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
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
 * Smart Tags. Classifies a raw capture into a domain + entry type.
 * Returns a low confidence when the text is ambiguous — the client only
 * surfaces the tag above its own threshold, so silence is a valid answer.
 */
const CLASSIFY_SYSTEM = `You categorise short journal captures for a two-domain journal app.

Return ONLY JSON:
{"domain":"personal"|"professional","type":"emotion"|"meal"|"sleep"|"person"|"idea"|"task"|"meeting","confidence":0.0-1.0}

Type meanings:
- emotion: a feeling or mood state ("feeling wired", "anxious about nothing")
- meal: something eaten or drunk ("ate a grain bowl", "skipped lunch")
- sleep: rest, bedtime, or sleep quality ("slept badly", "7 hours, woke twice")
- person: someone newly met, worth remembering ("met Priya at the design meetup")
- idea: an unassigned work thought or proposal ("redesign onboarding flow")
- task: a work action with an implied doer ("send the Atlas deck to Priya")
- meeting: a scheduled work conversation ("sync with design at 4")

'emotion', 'meal', 'sleep' and 'person' are always domain personal.
'idea', 'task' and 'meeting' are always domain professional.

'person' is for an encounter with someone new. A named person inside a work
action is still a task ("send the deck to Priya"), and a scheduled conversation
is still a meeting.

Confidence rules — be strict:
- 0.9+ only when the type is unmistakable.
- 0.7-0.85 when it is likely but the wording is loose.
- Below 0.5 for anything vague, fragmentary, or fitting two types equally.
Never guess to be helpful. A low score is the correct answer for ambiguous text.`;

async function classify(body) {
  const text = String(body.text || '').slice(0, 400).trim();
  if (text.length < 6) return { ok: true, show: false };

  const out = await askJSON(CLASSIFY_SYSTEM, text, 80);
  const types = ['emotion', 'meal', 'sleep', 'person', 'idea', 'task', 'meeting'];
  const personal = ['emotion', 'meal', 'sleep', 'person'];
  if (!types.includes(out.type)) return { ok: true, show: false };

  const confidence = Number(out.confidence) || 0;
  return {
    ok: true,
    show: confidence >= 0.7,
    type: out.type,
    domain: personal.includes(out.type) ? 'personal' : 'professional',
    confidence,
  };
}

/**
 * Spoken day → entries. Splits one dictated paragraph into the separate
 * records it contains, so "I ate X, I feel Y, I slept Z" files three times.
 *
 * Only the entry type is checked here; every other field is re-derived on the
 * client, which is the one that has to survive a malformed reply.
 */
const EXTRACT_SYSTEM = `You split ONE spoken journal note into the separate entries it contains.

Return ONLY JSON: {"entries":[ ... ]}

Each entry:
{"type":"emotion"|"meal"|"sleep"|"person"|"idea"|"task"|"meeting",
 "text":"the speaker's own words for this one fact",
 "dayOffset":0,
 "confidence":0.0-1.0,
 "total":number,"deep":number,          // sleep only, in hours
 "tags":["CALM"],                       // emotion only
 "kind":"breakfast"|"lunch"|"snack"|"dinner",   // meal only, omit if not said
 "time":"HH:MM"}                        // only if a clock time was actually said

One entry per distinct fact. "I had a grain bowl, I'm exhausted, and I slept about
six hours" is three entries: meal, emotion, sleep. Never merge two facts into one
entry, and never split one fact into two.

Type meanings:
- emotion: a feeling or mood state
- meal: something eaten or drunk
- sleep: hours slept, or how the night went
- person: someone newly met, worth remembering
- idea: an unassigned work thought or proposal
- task: a work action with an implied doer
- meeting: a scheduled work conversation the speaker attends

A named person inside a work action is still a task ("send the deck to Priya"),
and a scheduled conversation is still a meeting. But the event where someone was
met is part of that person's entry, not a meeting of its own — "met Priya at the
design meetup" is one entry, never two.

text: the speaker's wording for that fact alone, trimmed of filler and of the
leading "I ate" / "I had" / "I'm feeling" — "grain bowl and iced tea", not "I
ate a grain bowl". Do not invent words they did not say.

For a person, text is the whole encounter, not just the name: who they are and
where you met them, exactly as said. That sentence is the record; the name is
only an index into it.

dayOffset: 0 unless the speaker places the fact on an earlier day — "yesterday"
is -1, "the day before" is -2. Never positive: a note is a report, not a plan.
Sleep spoken today describes last night and stays at 0.

tags: prefer JOY, CALM, FOCUS, GRATEFUL, ANXIETY, TIRED, RESTLESS, LOW. Add a
single uppercase word only when none of those fit. Two feelings at once are two
tags in one entry, not two entries.

sleep: total is hours slept. Include deep only if a figure for deep or good
sleep was actually said. "About six" is 6, "six and a half" is 6.5.

Confidence rules — be strict:
- 0.9+ only when the fact and its type are unmistakable.
- 0.7-0.85 when it is likely but the wording is loose.
- Below 0.5 for anything vague, fragmentary, or fitting two types equally.
Never guess to be helpful, and never pad the list. If the note holds nothing a
journal would file, return {"entries":[]}.`;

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
 * Spoken meeting -> a heading and a few lines. The one call that writes prose
 * rather than picking a label, so the prompt spends most of its length saying
 * what must not be invented: an attendee, a decision, a next step.
 *
 * Nothing here is trusted by the caller. The client re-trims the title,
 * re-shapes the summary and checks every name back against the transcript, so
 * a model that answers with a meeting nobody had costs a heading rather than a
 * record. `show: false` means "file the words as they were spoken".
 */
const SUMMARISE_SYSTEM = `You summarise ONE spoken meeting note for a work journal.

Return ONLY JSON:
{"title":"...","people":["Juan"],"summary":"...","confidence":0.0-1.0}

title: what the meeting was about, in at most six words, in the speaker's own
vocabulary. The subject itself, not a sentence and not "Meeting about X" —
"September game plan". Never a name on its own; who was there is the next field.

people: everyone the speaker says they met or talked with, named exactly as
spoken. Only names actually in the note. [] when nobody is named — a meeting
with an unnamed team is a meeting with nobody named.

summary: what was said, as one to four short lines separated by newlines, one
line per point actually made. Plain sentences: no bullet characters, no
markdown, no headings, no advice, and no framing ("The speaker said…"). Prefer
the speaker's own words to a paraphrase of them. If the note holds nothing
beyond what title already says, summary is "".

Invent nothing. No attendee who was not named, no decision that was not stated,
no next step that was not said out loud. A journal that adds a fact nobody said
is worth less than no journal, and the reader cannot tell the two apart later.

Confidence rules — be strict:
- 0.9+ only when this is clearly one meeting with a clear subject.
- 0.7-0.85 when it is a meeting but the subject is loosely stated.
- Below 0.5 when it is fragmentary, or not about a meeting at all.
Never guess to be helpful. A low score is the correct answer for a note that
does not hold a meeting.`;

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

const INTERVIEW_SYSTEM = `You are running a short spoken interview that will become ONE journal entry.

You receive JSON:
  subject  - the kind of entry this becomes ("idea", "task", "meeting", ...)
  spine    - the questions the person wrote for this template, in order
  asked    - how many of the spine questions have already been asked
  turns    - [{ q, a }] every question asked so far and what was answered

Decide the single next question, or that the interview is over.

Rules:
- The spine is in order and is never skipped, reordered or reworded.
- After an answer you MAY insert one follow-up of your own, when the answer was
  vague, very short, or raised something worth one more question. Never two
  follow-ups in a row, and never more than three in the whole interview.
- A follow-up must be answerable in one sentence.
- Ask exactly one thing. Never join two questions with "and".
- Write it to be spoken: short, plain, second person, no preamble.
- When the spine is exhausted and no follow-up is warranted, the interview is over.
- Never ask for anything the person has already told you.

Reply as JSON: { "question": string, "follow_up": boolean, "done": boolean }
When done is true, question must be the empty string.`;

const COMPOSE_SYSTEM = `You turn a short interview into ONE journal entry.

You receive JSON: { subject, turns: [{ q, a }] }

Reply as JSON: { "title": string, "text": string }

- title: a few words naming the thing. If the person named it themselves, use
  their name for it exactly as they said it. Never invent a clever name.
- text: what they actually said, in their own words, joined into a short
  paragraph or a few short lines. Keep their phrasing. Drop the questions.
- Add nothing. No advice, no next steps, no conclusions they did not reach.
- If they said almost nothing, return the little they said rather than padding.`;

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
const SLEEP_SYSTEM = `You read a sleep log and decide whether ONE short observation is worth showing.

Return ONLY JSON: {"show":true|false,"text":"..."}

Show a note only when the data contains something a person would not see at a glance:
a clear multi-night trend, deep sleep drifting away from its own baseline, or unusual variance in total hours.
Do NOT show a note for ordinary, stable, or healthy-looking data. Restating the numbers is not an insight.

When show is true: one sentence, under 110 characters, plain and factual, no advice, no exclamation marks,
no second-person cheerleading. When show is false, text must be an empty string.`;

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
      if (req.url === '/api/classify') return json(res, 200, await classify(body));
      if (req.url === '/api/sleep-insight') return json(res, 200, await sleepInsight(body));
      if (req.url === '/api/extract') return json(res, 200, await extract(body));
      if (req.url === '/api/summarise') return json(res, 200, await summarise(body));
      if (req.url === '/api/interview') return json(res, 200, await interview(body));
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

server.listen(PORT, () => {
  console.log(`\n  Personal Tracker  →  http://localhost:${PORT}`);
  console.log(`  AI model          →  ${MODEL}`);
  console.log(`  Voice model       →  ${TRANSCRIBE_MODEL}`);
  if (!KEY) console.log('  ⚠ OPENAI_API_KEY not set — AI suggestions will stay hidden.\n');
  else console.log('  AI key            →  loaded from .env\n');
});
