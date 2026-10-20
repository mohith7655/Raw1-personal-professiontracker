import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  continueAsGuest,
  isSupabaseConfigured,
  resetPassword,
  signIn,
  signUp,
  useLocally,
} from '../auth';
import { Rule } from '../components/primitives';
import { color, hairline, layout, radius, type } from '../theme';

type Mode = 'signIn' | 'signUp';

/**
 * Sign-in gate. Uses the same two-horizon language as the app: a sage rule for
 * the personal side, a slate one for the professional side.
 */
export function AuthScreen({ onBrowseLibrary }: { onBrowseLibrary?: () => void }) {
  const insets = useSafeAreaInsets();
  const [mode, setMode] = React.useState<Mode>('signIn');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // A quiet confirmation, kept apart from `error` so a success never reads red.
  const [notice, setNotice] = React.useState<string | null>(null);

  const valid = email.includes('@') && password.length >= 6;

  // The one action that needs only the email, so it has its own guard rather
  // than riding `valid`, which also waits on a password nobody can remember.
  const sendReset = async () => {
    if (!email.includes('@')) {
      setNotice(null);
      setError('Enter your email above, then tap this to get a reset link.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const message = await resetPassword(email);
      if (message) setError(message);
      else setNotice('Check your inbox for a link to set a new password.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not send a reset link.');
    } finally {
      setBusy(false);
    }
  };

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const message = await action();
      if (message) setError(message);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 72, paddingBottom: insets.bottom + 32 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Masthead */}
        <View style={styles.marks}>
          <View style={[styles.mark, { backgroundColor: color.primary }]} />
          <View style={[styles.mark, { backgroundColor: color.secondary }]} />
        </View>
        <Text style={[type.eyebrow, styles.kicker]}>Two horizons, one record</Text>
        <Text style={[type.h1, styles.title]}>Personal Tracker</Text>

        <Rule style={styles.rule} />

        {isSupabaseConfigured ? (
          <>
            <Field
              label="Email"
              value={email}
              onChange={setEmail}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoComplete="email"
            />
            <Field
              label="Password"
              value={password}
              onChange={setPassword}
              placeholder="At least 6 characters"
              secure
              autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
            />

            {error && <Text style={styles.error}>{error}</Text>}
            {notice && <Text style={styles.notice}>{notice}</Text>}

            <Pressable
              disabled={!valid || busy}
              onPress={() =>
                run(() => (mode === 'signIn' ? signIn(email, password) : signUp(email, password)))
              }
              style={[styles.primary, (!valid || busy) && styles.primaryOff]}
            >
              {busy ? (
                <ActivityIndicator color={color.onAccent} size="small" />
              ) : (
                <Text style={styles.primaryText}>
                  {mode === 'signIn' ? 'Sign in' : 'Create account'}
                </Text>
              )}
            </Pressable>

            {mode === 'signIn' && (
              <Pressable
                disabled={busy}
                onPress={() => void sendReset()}
                style={styles.forgotBtn}
                accessibilityRole="button"
                accessibilityLabel="Email me a link to reset my password"
              >
                <Text style={styles.forgotText}>Forgot password?</Text>
              </Pressable>
            )}

            <Pressable
              onPress={() => {
                setMode(mode === 'signIn' ? 'signUp' : 'signIn');
                setError(null);
                setNotice(null);
              }}
              style={styles.switchBtn}
            >
              <Text style={styles.switchText}>
                {mode === 'signIn' ? 'Create an account instead' : 'I already have an account'}
              </Text>
            </Pressable>

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerLabel}>or</Text>
              <View style={styles.dividerLine} />
            </View>

            <Pressable disabled={busy} onPress={() => run(continueAsGuest)} style={styles.secondary}>
              <Text style={styles.secondaryText}>Continue as guest</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.notice}>
              No Supabase project is configured, so accounts are unavailable. Your journal will be
              kept on this device.
            </Text>
            <Text style={styles.noticeHint}>
              Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to enable
              sign-in.
            </Text>
            <Pressable onPress={() => useLocally()} style={styles.primary}>
              <Text style={styles.primaryText}>Continue on this device</Text>
            </Pressable>
          </>
        )}
        {onBrowseLibrary && <Pressable onPress={onBrowseLibrary} style={styles.switchBtn}
          accessibilityRole="button" accessibilityLabel="Browse the public library">
          <Text style={styles.switchText}>Public library</Text>
        </Pressable>}
        {isSupabaseConfigured && <Pressable onPress={() => useLocally()} style={styles.switchBtn}
          accessibilityRole="button" accessibilityLabel="Continue on this device">
          <Text style={styles.switchText}>Continue on this device</Text>
        </Pressable>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  secure,
  keyboardType,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  secure?: boolean;
  keyboardType?: 'email-address';
  autoComplete?: 'email' | 'current-password' | 'new-password';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.inkSoft}
        secureTextEntry={secure}
        keyboardType={keyboardType}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { paddingHorizontal: layout.pageGutter },

  marks: { flexDirection: 'row', gap: 4, marginBottom: 28 },
  mark: { width: 28, height: 4 },
  kicker: { color: color.inkSoft },
  title: { marginTop: 10 },
  rule: { marginVertical: 36 },

  field: { marginBottom: 20 },
  fieldLabel: { ...type.eyebrow, color: color.inkSoft, marginBottom: 8 },
  input: {
    ...type.body,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },

  error: { ...type.small, color: color.danger, marginBottom: 16, lineHeight: 22 },

  primary: {
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryOff: { backgroundColor: color.inkFaint },
  primaryText: { ...type.button, color: color.onAccent },

  switchBtn: { paddingVertical: 16, alignItems: 'center' },
  switchText: { ...type.button, color: color.inkSoft },

  // Quieter than the mode switch: a way out of a bad day, not a second button.
  forgotBtn: { paddingTop: 16, paddingBottom: 4, alignItems: 'center' },
  forgotText: { ...type.small, color: color.inkSoft },

  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 8 },
  dividerLine: { flex: 1, height: hairline.borderWidth, backgroundColor: color.line },
  dividerLabel: { ...type.eyebrow, color: color.inkSoft },

  secondary: {
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  secondaryText: { ...type.button, color: color.ink },

  notice: { ...type.body, color: color.inkSoft, marginBottom: 12 },
  noticeHint: { ...type.small, color: color.inkSoft, lineHeight: 22, marginBottom: 28 },
});
