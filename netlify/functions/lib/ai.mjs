/**
 * Shared OpenAI plumbing for the Netlify Functions.
 *
 * Mirrors server/server.js so local dev and production behave identically.
 * The key is read from the OPENAI_API_KEY environment variable and never
 * reaches the browser.
 */

const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const TRANSCRIBE_MODEL = process.env.OPENAI_TRANSCRIBE_MODEL || 'gpt-4o-mini-transcribe';

/** Base64 audio ceiling. Netlify caps a synchronous function body at 6MB. */
export const MAX_AUDIO_B64 = 4_000_000;

export async function askJSON(system, user, maxTokens = 220) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY missing');

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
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
    throw new Error(`openai ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const data = await res.json();
  return JSON.parse(data.choices[0].message.content);
}

/**
 * Speech to text. The audio arrives base64-encoded in a JSON body rather than
 * as multipart, so the same payload shape works against the zero-dependency
 * Node proxy in server/.
 *
 * Returns the transcript, or '' when the recording held no speech.
 */
export async function transcribe(base64, mime = 'audio/m4a') {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY missing');

  const bytes = Buffer.from(base64, 'base64');
  if (!bytes.length) return '';

  const form = new FormData();
  form.append('file', new Blob([bytes], { type: mime }), `capture.${extensionFor(mime)}`);
  form.append('model', TRANSCRIBE_MODEL);
  form.append('response_format', 'json');
  // A journal is short phrases, not prose. Naming the domain keeps proper
  // nouns intact instead of coming back as near-homophones.
  form.append(
    'prompt',
    'Short personal journal note. May mention sleep hours, meals, moods, people met, work tasks, ideas or meetings.',
  );

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });

  if (!res.ok) {
    throw new Error(`openai ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const data = await res.json();
  return String(data.text || '').trim();
}

/** OpenAI rejects a file whose name carries no recognised extension. */
export function extensionFor(mime = '') {
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  return 'm4a';
}

/** Every failure degrades to "nothing to suggest" so the UI stays quiet. */
export function quiet(extra = {}) {
  return Response.json({ ok: false, show: false, ...extra });
}

export const CLASSIFY_SYSTEM = `You categorise short journal captures for a two-domain journal app.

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

export const EXTRACT_SYSTEM = `You split ONE spoken journal note into the separate entries it contains.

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

export const SLEEP_SYSTEM = `You read a sleep log and decide whether ONE short observation is worth showing.

Return ONLY JSON: {"show":true|false,"text":"..."}

Show a note only when the data contains something a person would not see at a glance:
a clear multi-night trend, deep sleep drifting away from its own baseline, or unusual variance in total hours.
Do NOT show a note for ordinary, stable, or healthy-looking data. Restating the numbers is not an insight.

When show is true: one sentence, under 110 characters, plain and factual, no advice, no exclamation marks,
no second-person cheerleading. When show is false, text must be an empty string.`;
