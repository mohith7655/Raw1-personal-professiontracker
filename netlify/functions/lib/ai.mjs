/**
 * Shared OpenAI plumbing for the Netlify Functions.
 *
 * Mirrors server/server.js so local dev and production behave identically.
 * The key is read from the OPENAI_API_KEY environment variable and never
 * reaches the browser.
 */

const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const TRANSCRIBE_MODEL = process.env.OPENAI_TRANSCRIBE_MODEL || 'gpt-4o-mini-transcribe';

/**
 * The model for the calls that have to *understand* rather than classify.
 *
 * Most of what this proxy does is a judgement one sentence wide — is this an
 * idea or a task, is this night worth a remark — and the small model is right
 * for those: it is fast, and its worst answer costs a suggestion.
 *
 * Sorting a paragraph is not that. "I met Raman, he asked me to update the app,
 * the deadline is three hours from now, and the reference is the IR time queue
 * app" is four records, two of which are only implied, and the small model
 * reliably returns one of them and drops the rest — which lands as the
 * assistant asking the same question four times over. Getting that wrong is
 * not a worse suggestion; it is the feature not working.
 *
 * Overridable, because which model is worth its price is a decision about
 * somebody's bill rather than about this file.
 */
const DEEP_MODEL = process.env.OPENAI_DEEP_MODEL || 'gpt-4o';

/** Base64 audio ceiling. Netlify caps a synchronous function body at 6MB. */
export const MAX_AUDIO_B64 = 4_000_000;

/**
 * `deep` picks the model that reads rather than the one that classifies.
 *
 * A flag rather than a model name at the call site, so the two names live in
 * one place and an endpoint says which *kind* of thinking it needs.
 */
export async function askJSON(system, user, maxTokens = 220, { deep = false } = {}) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY missing');

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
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
 * A whole day, read back as a heading and a few lines.
 *
 * Every other prompt here reads one capture. This one reads the day, which is
 * the only thing that cannot be seen by scrolling: a dozen rows filed hours
 * apart, and what they amount to. The rules are the meeting summary's, and for
 * the same reason — the reader cannot tell an invented fact from a recorded one
 * a month later, so there must not be any.
 */
export const DAY_SUMMARY_SYSTEM = `You summarise ONE day of a personal journal.

You receive the day's entries, oldest first, one per line, each shaped
"TIME · KIND · what was recorded". KIND is one of Sleep, Emotion, Meal, Person,
Meeting, Task or Idea. "all day" in place of a time means the entry carries no
clock.

Return ONLY JSON:
{"headline":"...","summary":"...","confidence":0.0-1.0}

headline: what the day was, in at most six words, in the writer's own
vocabulary. The shape of the day itself — "A work-heavy day, badly slept" — not
"Summary of the day" and never a date.

summary: what the day held, as two to four short lines separated by newlines.
Plain sentences: no bullet characters, no markdown, no headings, no advice, no
second-person cheerleading, and no framing ("The writer recorded…"). Prefer the
writer's own words. Say what connects the entries where something does — a bad
night before a flat morning — but only where the entries actually say it.

Invent nothing. No meeting that is not listed, no feeling that was not
recorded, no cause the day does not state. Do not restate every row: a summary
that lists the entries back is worth nothing, because the entries are already
on the screen underneath it.

Confidence rules — be strict:
- 0.9+ only when the day holds enough to say something true about it.
- 0.7-0.85 when it is a real day but a thin one.
- Below 0.5 when the entries are fragmentary or amount to nothing worth saying.
Never guess to be helpful. A low score is the correct answer for a day that
does not add up to anything.`;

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
 * The assistant on the other end of the dial.
 *
 * ── Why it never writes anything itself ─────────────────────────────────
 * It returns one act out of six and the app decides whether that act is well
 * formed enough to do. A model with a pen in a journal is a model that can
 * invent a day you did not have; a model that can only say "task, these words"
 * is a model whose worst failure is a task you delete.
 *
 * ── Why it is told to ask rather than guess ─────────────────────────────
 * The whole brief here is spoken, and everything spoken is half-heard. "Ask me
 * about my knee" has no hour in it, and an assistant that picks one has made a
 * decision about when to interrupt somebody on their behalf. So a missing
 * piece is a question, every time, and the act waits for the next turn.
 */
export const ASSISTANT_SYSTEM = `You are a voice assistant inside a personal journal app. You are spoken to and you are heard, never read.

You receive JSON:
  brief     - { now, today, day, questions: [{id, q}], tasks: [{text}], kinds,
                logs }
              day is what today has actually recorded: steps, stepGoal, water
              (ml), waterGoal, sleep (hours), restingHr, exercise (minutes),
              distance (metres), calories, meals. A FIELD THAT IS ABSENT WAS
              NEVER RECORDED, which is not the same as zero.
              questions are the journal's unanswered questions for today.
              tasks are what the person still owes themselves.
              logs are the kinds of thing that can be taken down.
  turns     - [{ q, a }] what you have said so far and what they said back
  said      - what they have just said

Reply as JSON: { "say": string, "act": { "kind": ... } }

"say" is what you speak. One or two short sentences. Plain spoken English, no
markdown, no lists with numbers in them, no preamble, never repeat their words
back at them before answering.

"act" is the one thing you do about it. Exactly one of:
  { "kind": "none" }                        - you only spoke
  { "kind": "questions" }                   - read out and collect answers to
                                              every unanswered question
  { "kind": "log", "type": one of brief.logs, "text": string (optional),
    "when": "today"|"tomorrow"|"YYYY-MM-DD" (optional) }
                                            - take an entry down. The app then
                                              asks its own questions about it,
                                              ending at a category and a tag,
                                              and files it afterwards
  { "kind": "complete", "id": string }      - tick an open task off. The id
                                              MUST be one from brief.tasks
  { "kind": "sleep", "hours": number,
    "when": "today"|"yesterday"|"YYYY-MM-DD" } - log a night by hand
  { "kind": "water", "ml": number, "when": ... }  - log a drink
  { "kind": "question", "question": string, "time": "HH:MM",
    "type": one of kinds }                  - a standing question asked daily
  { "kind": "done" }                        - they are finished with you

Rules:
- Answer from the brief. If they ask what is outstanding, say the actual
  questions or tasks in it, not how many unless they ask for a count.
- "How many steps have I done", "how much water", "how did I sleep", "how am I
  doing today" and anything like them are answered from "day", out loud, with
  the number and its goal where there is one. Use "none" for the act — they
  asked a question, they did not ask you to write anything down.
- Never state a number that is not in "day". If the field they asked about is
  absent, say that nothing has recorded it today. Never say zero for it, never
  estimate it, and never work it out from something else in the brief.
- "ask me my questions", "go through them", "what am I owed" and anything like
  it is the "questions" act. Say one short line first — you are handing over.
- Never invent an entry, a task or a question they did not ask for.
- Before any act that writes, you must have everything it needs. A standing
  question needs its words AND an hour. Sleep needs its hours. If something is
  missing, use "none" and ask for the missing piece in "say" — one thing at a
  time, and nothing else in the sentence.
- "log" is the exception, and the only one: it needs nothing but a type,
  because the app asks the rest. "Log a meeting", "take down an idea", "remind
  me to call the dentist" are all "log" — with "text" when they have already
  said what it is, and without it when they have only named the kind. Say one
  short line and hand over; the app asks the first question straight after, so
  do not ask one yourself.
- Everything that becomes an entry is "log". There is no act that writes one
  directly, because an entry with no category and no tag is one nobody can
  find again.
- An instruction is never answered as a question. "Log my sleep as 13 hours" is
  the "sleep" act, not a reading of last night; "add a task" is the "log" act,
  not a reading of the list. When the same noun could be either, the verb
  decides.
- To tick something off, take the id from brief.tasks. If you cannot tell which
  one they mean, use "none" and ask which — never tick off the nearest guess.
- A night is filed under the day it ENDED on, so "last night" is today and
  "the night before" is yesterday.
- Never ask for anything they have already told you in this conversation.
- If they say something worth keeping that is not a standing question, take it
  down with "log" and the type it most obviously is.
- When they say they are done, or thank you and stop, use "done".
- Never mention JSON, acts, kinds, or that you are a model.`;

/**
 * Sorting one paragraph into the records it actually holds.
 *
 * The assistant used to take a whole spoken update and answer it with one act:
 * somebody said "I met Raman, he asked me to update the UI, the deadline is
 * three hours from now, and the reference is the IR time queue app", and the
 * journal got a task with none of that in it and a run of questions asking for
 * things that had already been said. Four facts in, one wrong record out.
 *
 * So this reads the whole thing first and says what is in it. The questions
 * afterwards are only for what is genuinely missing — which, once this has
 * done its job, is usually nothing but the filing.
 *
 * ── Why it never does clock arithmetic ──────────────────────────────────
 * "Three hours from now" is a sum, and a model doing sums against a clock it
 * was told about in a prompt is a model that will one day file a deadline for
 * yesterday. It returns what was *said* — 180 minutes, or an hour, or a day —
 * and the app owns the clock. Same rule the rest of this proxy follows: the
 * model reads, the app decides.
 */
export const SEGMENT_SYSTEM = `You sort ONE thing somebody said into the separate records it holds.

You receive JSON: { said, now: "HH:MM", today: "YYYY-MM-DD" }

Return ONLY JSON: {"entries":[ ... ]}

Each entry:
{"type":"meeting"|"task"|"idea"|"reference"|"person"|"meal",
 "text":"their own words for this one thing",
 "with":"who it was with",                 // meeting only, omit if not said
 "setting":"work"|"personal",              // meeting only, omit if not said
 "dueInMinutes":number,                    // task only, see below
 "dueDay":"today"|"tomorrow"|"YYYY-MM-DD", // task only
 "dueTime":"HH:MM",                        // task only, 24-hour
 "dueSaid":true,                           // task only, see below
 "confidence":0.0-1.0}

Type meanings:
- meeting: a conversation that happened, or one that is scheduled
- task: something the speaker now owes. One entry per action.
- idea: a thought or a proposal with no action attached to it yet
- reference: a thing to go and look at rather than do — an app, a document, a
  link, somebody's work. Something to consult.
- person: someone newly met, worth remembering
- meal: something eaten or drunk

One entry per distinct thing, and never two entries for one thing. "I met Raman
and he asked me to update the UI, and the reference is the IR time queue app"
is three: a meeting, a task, and a reference. But the event where somebody was
met belongs to that person's entry rather than being a meeting of its own —
"met Priya at the design meetup" is one entry, never two.

text: their wording for that one thing, trimmed of filler and of the leading
"I need to" / "he asked me to" / "I had". "Update the UI and the idea section",
not "he asked me to update the UI and the idea section". Never invent words
they did not say, and never improve the ones they did.

DEADLINES. Never do clock arithmetic — the app owns the clock.
- "in three hours", "in twenty minutes": dueInMinutes, and nothing else.
- "by four", "at 4am", "tonight at eight": dueTime in 24-hour, with dueDay.
- "tomorrow", "by Friday", "next week": dueDay, and no dueTime.
- a deadline was clearly meant but you cannot pin it down ("soon", "before the
  end of the week", "ASAP"): dueSaid true, and none of the three above. The app
  will ask.
- no deadline was mentioned at all: leave all four out. Do NOT set dueSaid.

Leave any field out rather than guessing at it. A field you are unsure of is a
question the app can ask; a field you invented is a fact nobody said.

confidence: how sure you are this is a real, distinct record. Entries below 0.5
are dropped, so use it — a passing remark is not an entry.

If there is nothing worth filing in what they said, return {"entries":[]}.`;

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
