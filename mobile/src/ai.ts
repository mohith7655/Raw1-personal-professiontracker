import Constants from 'expo-constants';
import { Platform } from 'react-native';
import {
  linesFor,
  normaliseDaySummary,
  signatureOf,
  type RawDaySummary,
} from './lib/daySummary';
import { normalisePlan, type Brief, type Exchange, type Plan } from './lib/assistant';
import { normaliseExtraction, type SpokenEntry } from './lib/extract';
import { clockFor, normaliseSegments, type Segment } from './lib/segment';
import type { Unheard } from './lib/heard';
import { normaliseSummary, worthSummarising, type MeetingSummary, type RawSummary } from './lib/summary';
import type { TimelineEvent } from './lib/timeline';
import type { DaySummary, Domain, EntryType, Night } from './types';

/**
 * Client for the local AI proxy. The OpenAI key lives in `server/.env` and is
 * never bundled into the app.
 *
 * Every call here is allowed to return null. The AI in this app is additive:
 * if it is slow, offline, unconfigured, or unsure, the UI simply shows nothing
 * rather than a spinner or a low-confidence guess.
 */

const PORT = 5173;
const TIMEOUT_MS = 3500;
/** Transcription uploads a file and is worth waiting for; suggestions are not. */
const VOICE_TIMEOUT_MS = 20000;
/** Splitting a spoken day is text-only, but the user is still watching it. */
const EXTRACT_TIMEOUT_MS = 15000;
/** Writing a heading and a few lines is the longest of the text calls. */
const SUMMARISE_TIMEOUT_MS = 20000;
/**
 * Deciding the next question, and reading one out.
 *
 * Both are the user sitting in silence waiting for the app to say something,
 * which is the one place in the app where a spinner is honest — so they get
 * room to answer rather than the 3.5s a background suggestion gets. Speech is
 * the longer of the two: it is a model call and an audio download.
 */
const INTERVIEW_TIMEOUT_MS = 15000;
const SPEAK_TIMEOUT_MS = 20000;

/**
 * Where the proxy lives, or null when nothing can serve it.
 *
 * Null is specifically the standalone-build case: an installed APK has no
 * Metro bundler, so there is no LAN host to borrow, and `localhost` would mean
 * the phone itself — where nothing is listening. That used to be the fallback,
 * and it made a release build fail in the most confusing way available: every
 * request died in the catch below and the capture sheet said "Nothing to
 * transcribe", which is what it also said when the microphone genuinely heard
 * silence. A build with no server should say so — and now every other way a
 * recording can come back wordless says which one it was too, see `Unheard`.
 */
export function apiBase(): string | null {
  const explicit = process.env.EXPO_PUBLIC_API_URL;
  if (explicit) return explicit.replace(/\/+$/, '');

  // On the web build, /api/* is same-origin: Netlify rewrites it to the
  // functions. (Under `expo start --web` there is no function server — use
  // `netlify dev`, or point EXPO_PUBLIC_API_URL at the local Node proxy.)
  if (Platform.OS === 'web') return '';

  // In Expo Go / dev builds this is "192.168.x.x:8081" — reuse the LAN host the
  // bundler is already reachable on so a physical device hits the same machine.
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host) return `http://${host}:${PORT}`;

  // Running from `expo run:android` on the emulator, localhost is still right.
  return __DEV__ ? `http://localhost:${PORT}` : null;
}

/**
 * Whether anything AI-backed can work at all.
 *
 * False in an installed build with no `EXPO_PUBLIC_API_URL`, which is a
 * configuration fact the app knows at startup — so the voice sheet can say
 * "voice needs a server" up front instead of recording a clip it has nowhere
 * to send.
 */
export const isApiConfigured = apiBase() !== null;

/**
 * A call, and why it failed when it did.
 *
 * Almost everything here treats every failure the same — the AI is additive,
 * so an unreachable proxy and a model with nothing to say both mean "show
 * nothing", and `post` below flattens them to null for those callers. Voice is
 * the exception: the user pressed a microphone and is owed a reason, and "no
 * signal" is a different instruction to them than "the server said no".
 */
type Reply<T> =
  | { ok: true; data: T }
  | { ok: false; why: 'no-server' | 'unreachable' | 'refused' };

async function request<T>(path: string, body: unknown, timeoutMs: number): Promise<Reply<T>> {
  const base = apiBase();
  if (base === null) return { ok: false, why: 'no-server' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    // A reply of any kind means the request landed. Past here the fault is the
    // server's — a bad status, or its own `ok: false` — never the network's.
    if (!res.ok) return { ok: false, why: 'refused' };
    const json = await res.json();
    return json?.ok ? { ok: true, data: json as T } : { ok: false, why: 'refused' };
  } catch {
    // Thrown, so nothing was answered: no route, no signal, or the timeout
    // above aborted it mid-flight.
    return { ok: false, why: 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

async function post<T>(path: string, body: unknown, timeoutMs = TIMEOUT_MS): Promise<T | null> {
  const reply = await request<T>(path, body, timeoutMs);
  return reply.ok ? reply.data : null;
}

export type Suggestion = { type: EntryType; domain: Domain; confidence: number };

/**
 * Smart Tags. Resolves to null unless the model is confident enough that
 * surfacing a tag is an improvement over saying nothing.
 */
export async function classify(text: string): Promise<Suggestion | null> {
  if (text.trim().length < 8) return null;
  const out = await post<{ show: boolean } & Suggestion>('/api/classify', { text });
  return out?.show ? { type: out.type, domain: out.domain, confidence: out.confidence } : null;
}

/**
 * One-line sleep note. Returns null for ordinary data — the model is
 * instructed that "nothing worth saying" is a valid answer.
 */
export async function sleepInsight(nights: Night[]): Promise<string | null> {
  if (nights.length < 5) return null;
  const payload = nights.slice(-14).map((n) => ({ date: n.date, total: n.total, deep: n.deep }));
  const out = await post<{ show: boolean; text: string }>('/api/sleep-insight', { nights: payload });
  return out?.show ? out.text : null;
}

/**
 * Voice to text: the words, or why there were none.
 *
 * The one call here the user is actively waiting on, so it gets a long timeout
 * — but it still never throws, and the sheet keeps whatever was already typed.
 * Unlike the rest of this file it does not flatten its failures: see `Unheard`
 * for why a microphone owes an explanation where a suggestion does not.
 */
export async function transcribe(base64: string, mime: string): Promise<Heard> {
  const reply = await request<{ text: string }>(
    '/api/transcribe',
    { audio: base64, mime },
    VOICE_TIMEOUT_MS,
  );
  if (!reply.ok) return { why: reply.why };
  const text = reply.data.text?.trim();
  return text ? { text } : { why: 'silent' };
}

/** What a clip came back as: words, or the reason there were none. */
export type Heard = { text: string } | { why: Unheard };

/**
 * Splits one spoken paragraph into the entries it contains.
 *
 * Returns an empty list — never a throw — when the proxy is down or the model
 * found nothing filable. The caller treats that as "hand the words back to the
 * user", because a transcript the app cannot sort is still a transcript they
 * said out loud.
 */
export type GeoPlace = { address: string; latitude: number; longitude: number };

/**
 * A place, looked up through the server rather than the phone.
 *
 * Both directions: `{ query }` for what was typed, `{ lat, lng }` for what a
 * coordinate is called. Returns null — not an empty list — when the proxy is
 * unreachable or has no key, so the caller can tell "Google found nothing"
 * apart from "there was no Google to ask" and fall back accordingly.
 */
export async function geocode(
  input: { query: string } | { lat: number; lng: number },
): Promise<GeoPlace[] | null> {
  const out = await post<{ ok: boolean; places: GeoPlace[] }>('/api/geocode', input);
  if (!out || !out.ok) return null;
  return out.places ?? [];
}

/**
 * One spoken update, sorted into the records it holds.
 *
 * The deep call of the app — see the proxy's `DEEP_MODEL`. Everything else
 * here is a judgement one sentence wide, where a wrong answer costs a
 * suggestion; this one reads a paragraph and has to come back with all of what
 * is in it, because anything it misses becomes a question about something the
 * person already said.
 *
 * Empty for a note too short to hold two facts, and for every failure in
 * between — the caller then falls back to asking the kind's own questions,
 * which is what it did before this existed. Nothing is lost when it fails; the
 * conversation is just longer.
 */
export async function segmentSaid(text: string, now: Date = new Date()): Promise<Segment[]> {
  if (text.trim().length < 4) return [];
  const out = await post<{ entries: unknown }>(
    '/api/segment',
    { said: text, ...clockFor(now) },
    EXTRACT_TIMEOUT_MS,
  );
  return normaliseSegments(out?.entries, now);
}

export async function extractEntries(text: string): Promise<SpokenEntry[]> {
  if (text.trim().length < 4) return [];
  const out = await post<{ entries: unknown }>('/api/extract', { text }, EXTRACT_TIMEOUT_MS);
  return normaliseExtraction(out?.entries);
}

/**
 * A spoken meeting, as a heading and a few lines.
 *
 * Null for a note too short to be worth it, for a model that is unsure, and
 * for every failure in between — the caller then files the words as spoken,
 * which is what it did before this existed. Nothing about a meeting capture
 * depends on this call succeeding.
 */
export async function summariseMeeting(text: string): Promise<MeetingSummary | null> {
  if (!worthSummarising(text)) return null;
  const out = await post<RawSummary>('/api/summarise', { text }, SUMMARISE_TIMEOUT_MS);
  return normaliseSummary(out, text);
}

/**
 * A finished day, as a heading and a few lines.
 *
 * The only call here that reads the journal rather than one capture. Null for
 * a day too thin to be worth it, for a model that is unsure, and for every
 * failure in between — and null costs nothing, because a day with no summary
 * is a day that reads exactly as it did before this existed.
 *
 * The signature of the day travels onto the record, so a summary can later be
 * told apart from the day it was written about — see `isStale`.
 */
export async function summariseDay(
  date: string,
  events: TimelineEvent[],
): Promise<DaySummary | null> {
  const lines = linesFor(events);
  if (!lines) return null;
  const out = await post<RawDaySummary>('/api/day-summary', { lines }, SUMMARISE_TIMEOUT_MS);
  return normaliseDaySummary(out, date, signatureOf(events));
}

/**
 * One turn of an interview: what was asked, and what was said back.
 *
 * The transcript is the whole of the conversation's memory. Nothing is kept on
 * the server between calls — every request carries the turns so far — so an
 * interview survives the app being backgrounded, the network dropping in the
 * middle of it, and the proxy restarting under it.
 */
export type Turn = { q: string; a: string };

/**
 * The next thing to ask, or that there is nothing left.
 *
 * `null` is the failure case and is deliberately not the same as `done`: the
 * proxy being unreachable must not read as an interview that finished, or a
 * run would file half an idea and call it complete. The caller falls back to
 * the template's own next question, which is the one thing it can always ask
 * without help — see `InterviewScreen`.
 */
export async function nextQuestion(input: {
  subject: EntryType;
  spine: string[];
  asked: number;
  turns: Turn[];
}): Promise<{ question: string; done: boolean } | null> {
  const out = await post<{ question: string; done: boolean }>(
    '/api/interview',
    { mode: 'next', ...input },
    INTERVIEW_TIMEOUT_MS,
  );
  if (!out) return null;
  return { question: out.question ?? '', done: out.done === true || !out.question };
}

/**
 * What the interview was about, in the words it was said in.
 *
 * Null when there is nothing to tidy or nothing to tidy it with. The caller
 * keeps the raw answers either way: a failed compose costs the tidying, never
 * the conversation.
 */
export async function composeEntry(input: {
  subject: EntryType;
  turns: Turn[];
}): Promise<{ title: string; text: string } | null> {
  if (input.turns.length === 0) return null;
  const out = await post<{ title: string; text: string }>(
    '/api/interview',
    { mode: 'compose', ...input },
    SUMMARISE_TIMEOUT_MS,
  );
  return out?.text ? { title: out.title ?? '', text: out.text } : null;
}

/**
 * One turn of talking to the journal.
 *
 * Null for every failure, and the caller does not stop: the assistant falls
 * back to `localPlan`, which handles the handful of things people actually say
 * to it without a model. Every other AI call in this app is additive and a
 * failure costs a suggestion; this one *is* the feature, and a spoken
 * assistant that needs a signal is one nobody opens in a car.
 *
 * Stateless on the server — the whole conversation goes up each time — so a
 * turn survives the app being backgrounded and the proxy restarting under it.
 */
export async function assistantTurn(input: {
  said: string;
  turns: Exchange[];
  brief: Brief;
}): Promise<Plan | null> {
  const out = await post<{ say: string; act: unknown }>(
    '/api/assistant',
    input,
    INTERVIEW_TIMEOUT_MS,
  );
  return normalisePlan(out);
}

/**
 * A question, spoken — base64 mp3, or null.
 *
 * Null is silence and nothing more: a question that cannot be read aloud is
 * still on screen as text, and an interview that stops because the voice
 * failed would be the app losing your idea over a codec.
 */
export async function speakQuestion(
  text: string,
  voice: string,
): Promise<{ audio: string; mime: string } | null> {
  const said = text.trim();
  if (!said) return null;
  const out = await post<{ audio: string; mime: string }>(
    '/api/speak',
    { text: said, voice },
    SPEAK_TIMEOUT_MS,
  );
  return out?.audio ? { audio: out.audio, mime: out.mime || 'audio/mpeg' } : null;
}
