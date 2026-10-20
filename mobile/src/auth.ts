import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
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

/**
 * Emails a link to set a new password.
 *
 * The link opens on the web build, where `detectSessionInUrl` turns the token
 * into a signed-in session; the new password is then set from the Account
 * screen (`updatePassword`). A native build has no URL to catch, so it sends
 * the link to the deployed site, which runs the same app in a browser.
 *
 * Delivery rides the project's email settings. If sign-up confirmation mail is
 * not arriving, nor will this — the fix is the same SMTP configuration.
 */
export async function resetPassword(email: string): Result {
  if (!supabase) return 'Supabase is not configured.';
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: resetRedirect(),
  });
  return error ? error.message : null;
}

/** Sets a new password for the signed-in account — a reset, or a plain change. */
export async function updatePassword(password: string): Result {
  if (!supabase) return 'Supabase is not configured.';
  const { error } = await supabase.auth.updateUser({ password });
  return error ? error.message : null;
}

/**
 * Where the reset link lands. On web that is this origin, so the token is
 * caught here; native has none and falls back to the deployed site. With
 * neither, Supabase uses the project's own Site URL.
 */
function resetRedirect(): string | undefined {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin;
  return process.env.EXPO_PUBLIC_SITE_URL ?? process.env.EXPO_PUBLIC_API_URL;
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
