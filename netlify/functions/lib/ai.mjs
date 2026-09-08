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

export const SUMMARISE_SYSTEM = `You summarise ONE spoken meeting note for a work journal.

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

/**
 * The model that reads a question aloud, and the voices it can read it in.
 *
 * The list is checked rather than passed through: `voice` arrives from the
 * client, and an unknown one is a 400 from OpenAI in the middle of an
 * interview — a template saved with a voice that has since been retired should
 * fall back to a working one rather than go silent.
 */
const SPEECH_MODEL = process.env.OPENAI_SPEECH_MODEL || 'gpt-4o-mini-tts';
export const VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer'];
const FALLBACK_VOICE = 'alloy';

/** The longest thing worth reading out. A question, not an essay. */
export const MAX_SPEECH_CHARS = 400;

/**
 * One question, spoken — returns base64 mp3.
 *
 * mp3 rather than the smaller formats because it is the one every Android
 * build plays without a codec question, and a question that arrives as silence
 * is worse than one that arrives a little larger.
 */
export async function speak(text, voice) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY missing');

  const said = String(text || '').trim().slice(0, MAX_SPEECH_CHARS);
  if (!said) return '';

  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: SPEECH_MODEL,
      voice: VOICES.includes(voice) ? voice : FALLBACK_VOICE,
      input: said,
      response_format: 'mp3',
    }),
  });

  if (!res.ok) {
    throw new Error(`openai ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  return Buffer.from(await res.arrayBuffer()).toString('base64');
}

/**
 * Deciding the next thing to ask.
 *
 * The template's own questions are the spine and are never skipped or
 * reordered — somebody wrote them in that order on purpose, and a template
 * that asks something else is not the template they saved. What the model adds
 * is the thing a written list cannot do: one more question when an answer was
 * thin, or opened something worth staying on for a moment.
 *
 * One at a time, because this is read aloud. Two questions in one breath is a
 * question nobody answers twice.
 */
export const INTERVIEW_SYSTEM = `You are running a short spoken interview that will become ONE journal entry.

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

/**
 * Turning what was said into what gets filed.
 *
 * Their words, not the model's. An interview is worth having because the
 * person said something they would not have typed; a summary that improves on
 * it files a record of the model's opinion of their idea.
 */
export const COMPOSE_SYSTEM = `You turn a short interview into ONE journal entry.

You receive JSON: { subject, turns: [{ q, a }] }

Reply as JSON: { "title": string, "text": string }

- title: a few words naming the thing. If the person named it themselves, use
  their name for it exactly as they said it. Never invent a clever name.
- text: what they actually said, in their own words, joined into a short
  paragraph or a few short lines. Keep their phrasing. Drop the questions.
- Add nothing. No advice, no next steps, no conclusions they did not reach.
- If they said almost nothing, return the little they said rather than padding.`;
