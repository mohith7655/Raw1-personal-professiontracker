import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { isSupabaseConfigured, supabase } from './supabase';

/** Kept at the pre-rename key: changing it signs every local-mode user out. */
const LOCAL_FLAG = 'dual-horizon:local-mode';

export type Account = {
  /** Namespaces this account's journal in local storage. */
  id: string;
  email: string | null;
  /** True for anonymous Supabase sessions and for local-only use. */
  isGuest: boolean;
  /** True when there is no Supabase session at all. */
  isLocal: boolean;
};

export type AuthState =
  | { status: 'loading'; account: null }
  | { status: 'signedOut'; account: null }
  | { status: 'ready'; account: Account };

let state: AuthState = { status: 'loading', account: null };
let revision = 0;
let subscribed = false;
let initializing: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: AuthState) {
  revision += 1;
  state = next;
  for (const l of listeners) l();
}

const LOCAL_ACCOUNT: Account = { id: 'local', email: null, isGuest: true, isLocal: true };

function sessionState(session: Session): AuthState {
  return {
    status: 'ready',
    account: {
      id: session.user.id,
      email: session.user.email ?? null,
      isGuest: session.user.is_anonymous === true,
      isLocal: false,
    },
  };
}

/** Boot: restore a Supabase session, or fall back to whatever local choice was made. */
export function initAuth(): Promise<void> {
  if (!initializing) {
    initializing = restoreAuth().finally(() => { initializing = null; });
  }
  return initializing;
}

async function restoreAuth() {
  const startedAt = revision;
  if (supabase) {
    if (!subscribed) {
      supabase.auth.onAuthStateChange((event, session) => {
        if (session?.user) {
          set(sessionState(session));
        } else if (event !== 'INITIAL_SESSION') {
          // An empty initial cloud session says nothing about a saved local choice.
          AsyncStorage.removeItem(LOCAL_FLAG).catch(() => {});
          set({ status: 'signedOut', account: null });
        }
      });
      subscribed = true;
    }

    try {
      const { data } = await supabase.auth.getSession();
      if (revision !== startedAt) return;
      // INITIAL_SESSION is delivered separately, so use the returned session too.
      if (data.session?.user) {
        set(sessionState(data.session));
        return;
      }
    } catch {
      // A failed restore must still leave a usable sign-in/local-mode gate.
    }
  }

  const local = await AsyncStorage.getItem(LOCAL_FLAG).catch(() => null);
  // A sign-in, sign-out or local choice made during boot owns the newer state.
  if (revision === startedAt) {
    set(local === '1' ? { status: 'ready', account: LOCAL_ACCOUNT } : { status: 'signedOut', account: null });
  }
}

// ── actions ─────────────────────────────────────────────────────────────

/** Every action resolves to an error string, or null on success. */
type Result = Promise<string | null>;

export async function signIn(email: string, password: string): Result {
  if (!supabase) return 'Supabase is not configured.';
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  return error ? error.message : null;
}

export async function signUp(email: string, password: string): Result {
  if (!supabase) return 'Supabase is not configured.';
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
  if (error) return error.message;
  // With email confirmation on, sign-up returns a user but no session.
  if (!data.session) return 'Check your inbox to confirm the address, then sign in.';
  return null;
}

export async function continueAsGuest(): Result {
  if (!supabase) {
    await useLocally();
    return null;
  }
  const { error } = await supabase.auth.signInAnonymously();
  if (!error) return null;
  // Anonymous sign-ins are off by default in the Supabase dashboard.
  return `${error.message} (enable Authentication → Providers → Anonymous sign-ins)`;
}

/** Opt out of accounts entirely and keep the journal on this device. */
export async function useLocally(): Promise<void> {
  await AsyncStorage.setItem(LOCAL_FLAG, '1').catch(() => {});
  set({ status: 'ready', account: LOCAL_ACCOUNT });
}

export async function signOut(): Promise<void> {
  await AsyncStorage.removeItem(LOCAL_FLAG).catch(() => {});
  if (supabase) {
    await supabase.auth.signOut();
    return;
  }
  set({ status: 'signedOut', account: null });
}

// ── subscription ────────────────────────────────────────────────────────

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const snapshot = () => state;

export function useAuth(): AuthState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export { isSupabaseConfigured };
