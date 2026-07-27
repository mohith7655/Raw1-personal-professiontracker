/**
 * Shared OpenAI plumbing for the Netlify Functions.
 *
 * Mirrors server/server.js so local dev and production behave identically.
 * The key is read from the OPENAI_API_KEY environment variable and never
 * reaches the browser.
 */

const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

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

/** Every failure degrades to "nothing to suggest" so the UI stays quiet. */
export function quiet(extra = {}) {
  return Response.json({ ok: false, show: false, ...extra });
}

export const CLASSIFY_SYSTEM = `You categorise short journal captures for a two-domain journal app.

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

export const SLEEP_SYSTEM = `You read a sleep log and decide whether ONE short observation is worth showing.

Return ONLY JSON: {"show":true|false,"text":"..."}

Show a note only when the data contains something a person would not see at a glance:
a clear multi-night trend, deep sleep drifting away from its own baseline, or unusual variance in total hours.
Do NOT show a note for ordinary, stable, or healthy-looking data. Restating the numbers is not an insight.

When show is true: one sentence, under 110 characters, plain and factual, no advice, no exclamation marks,
no second-person cheerleading. When show is false, text must be an empty string.`;
