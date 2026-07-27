import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { Domain, EntryType, Night } from './types';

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

function apiBase(): string {
  const explicit = process.env.EXPO_PUBLIC_API_URL;
  if (explicit) return explicit.replace(/\/+$/, '');

  // On the web build, /api/* is same-origin: Netlify rewrites it to the
  // functions. (Under `expo start --web` there is no function server — use
  // `netlify dev`, or point EXPO_PUBLIC_API_URL at the local Node proxy.)
  if (Platform.OS === 'web') return '';

  // In Expo Go / dev builds this is "192.168.x.x:8081" — reuse the LAN host the
  // bundler is already reachable on so a physical device hits the same machine.
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:${PORT}` : `http://localhost:${PORT}`;
}

async function post<T>(path: string, body: unknown): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${apiBase()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.ok ? (json as T) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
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
