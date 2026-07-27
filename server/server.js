/**
 * Dual Horizon — static host + AI proxy.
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
const KEY = process.env.OPENAI_API_KEY || '';
const PUBLIC = path.join(__dirname, 'public');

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
{"domain":"personal"|"professional","type":"emotion"|"meal"|"sleep"|"idea"|"task"|"meeting","confidence":0.0-1.0}

Type meanings:
- emotion: a feeling or mood state ("feeling wired", "anxious about nothing")
- meal: something eaten or drunk ("ate a grain bowl", "skipped lunch")
- sleep: rest, bedtime, or sleep quality ("slept badly", "7 hours, woke twice")
- idea: an unassigned work thought or proposal ("redesign onboarding flow")
- task: a work action with an implied doer ("send the Atlas deck to Priya")
- meeting: a scheduled work conversation ("sync with design at 4")

'emotion', 'meal' and 'sleep' are always domain personal.
'idea', 'task' and 'meeting' are always domain professional.

Confidence rules — be strict:
- 0.9+ only when the type is unmistakable.
- 0.7-0.85 when it is likely but the wording is loose.
- Below 0.5 for anything vague, fragmentary, or fitting two types equally.
Never guess to be helpful. A low score is the correct answer for ambiguous text.`;

async function classify(body) {
  const text = String(body.text || '').slice(0, 400).trim();
  if (text.length < 6) return { ok: true, show: false };

  const out = await askJSON(CLASSIFY_SYSTEM, text, 80);
  const types = ['emotion', 'meal', 'sleep', 'idea', 'task', 'meeting'];
  const personal = ['emotion', 'meal', 'sleep'];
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

// --- http --------------------------------------------------------------
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 1e5) reject(new Error('body too large'));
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
    try {
      const body = await readBody(req);
      if (req.url === '/api/classify') return json(res, 200, await classify(body));
      if (req.url === '/api/sleep-insight') return json(res, 200, await sleepInsight(body));
      return json(res, 404, { ok: false });
    } catch (err) {
      console.error('[ai]', err.message);
      // The UI treats any failure as "nothing to suggest" and stays quiet.
      return json(res, 200, { ok: false, show: false });
    }
  }
  serveStatic(req, res);
});

server.listen(PORT, () => {
  console.log(`\n  Dual Horizon  →  http://localhost:${PORT}`);
  console.log(`  AI model      →  ${MODEL}`);
  if (!KEY) console.log('  ⚠ OPENAI_API_KEY not set — AI suggestions will stay hidden.\n');
  else console.log('  AI key        →  loaded from .env\n');
});
