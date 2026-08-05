import AsyncStorage from '@react-native-async-storage/async-storage';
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
const listeners = new Set<() => void>();

function set(next: AuthState) {
  state = next;
  for (const l of listeners) l();
}

const LOCAL_ACCOUNT: Account = { id: 'local', email: null, isGuest: true, isLocal: true };

/** Boot: restore a Supabase session, or fall back to whatever local choice was made. */
export async function initAuth() {
  if (!supabase) {
    // Nothing to sign into. Still show the gate once, so the missing
    // configuration is visible rather than silently skipped.
    const chosen = await AsyncStorage.getItem(LOCAL_FLAG);
    set(
      chosen === '1'
        ? { status: 'ready', account: LOCAL_ACCOUNT }
        : { status: 'signedOut', account: null },
    );
    return;
  }

  supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      set({
        status: 'ready',
        account: {
          id: session.user.id,
          email: session.user.email ?? null,
          isGuest: session.user.is_anonymous === true,
          isLocal: false,
        },
      });
    } else {
      // Signing out drops the local-mode flag too, so the auth screen returns.
      AsyncStorage.removeItem(LOCAL_FLAG).catch(() => {});
      set({ status: 'signedOut', account: null });
    }
  });

  const { data } = await supabase.auth.getSession();
  if (data.session?.user) return; // onAuthStateChange already delivered it

  const local = await AsyncStorage.getItem(LOCAL_FLAG);
  set(local === '1' ? { status: 'ready', account: LOCAL_ACCOUNT } : { status: 'signedOut', account: null });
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
