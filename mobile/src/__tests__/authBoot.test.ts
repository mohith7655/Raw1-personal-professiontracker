import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';
import { initAuth, resetPassword, signOut, updatePassword, useAuth, useLocally } from '../auth';

type Session = { user: { id: string; email: string; is_anonymous: boolean } } | null;
let mockSession: Session = null;
let mockAuthChanged: (event: string, session: Session) => void = () => {};
let mockSubscriptions = 0;
const mockGetSession = jest.fn(async () => {
  mockAuthChanged('INITIAL_SESSION', mockSession);
  return { data: { session: mockSession } };
});
const mockResetPasswordForEmail = jest.fn(async (_email: string, _opts?: unknown) => ({ error: null as { message: string } | null }));
const mockUpdateUser = jest.fn(async (_attrs: { password: string }) => ({ error: null as { message: string } | null }));

jest.mock('../supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      onAuthStateChange: (listener: typeof mockAuthChanged) => {
        mockAuthChanged = listener;
        mockSubscriptions += 1;
      },
      getSession: () => mockGetSession(),
      signOut: async () => { mockAuthChanged('SIGNED_OUT', null); },
      resetPasswordForEmail: (email: string, opts?: unknown) => mockResetPasswordForEmail(email, opts),
      updateUser: (attrs: { password: string }) => mockUpdateUser(attrs),
    },
  },
}));

beforeEach(async () => {
  mockSession = null;
  mockGetSession.mockReset();
  mockGetSession.mockImplementation(async () => {
    mockAuthChanged('INITIAL_SESSION', mockSession);
    return { data: { session: mockSession } };
  });
  mockResetPasswordForEmail.mockReset();
  mockResetPasswordForEmail.mockResolvedValue({ error: null });
  mockUpdateUser.mockReset();
  mockUpdateUser.mockResolvedValue({ error: null });
  await AsyncStorage.clear();
});

afterEach(() => { jest.restoreAllMocks(); });

it('restores local mode even when Supabase initially reports no cloud session', async () => {
  await AsyncStorage.setItem('dual-horizon:local-mode', '1');
  const { result } = await renderHook(() => useAuth());
  await act(async () => { await initAuth(); });
  expect(result.current).toMatchObject({ status: 'ready', account: { id: 'local', isLocal: true } });
  expect(await AsyncStorage.getItem('dual-horizon:local-mode')).toBe('1');
});

it('still returns to sign-in when the user explicitly signs out of local mode', async () => {
  const { result } = await renderHook(() => useAuth());
  await act(async () => { await initAuth(); await useLocally(); });
  await act(async () => { await signOut(); });
  expect(result.current).toEqual({ status: 'signedOut', account: null });
  expect(await AsyncStorage.getItem('dual-horizon:local-mode')).toBeNull();
});

it('restores the cloud account when a saved session exists', async () => {
  mockSession = { user: { id: 'remote-account', email: 'qa@example.com', is_anonymous: false } };
  await AsyncStorage.setItem('dual-horizon:local-mode', '1');
  const { result } = await renderHook(() => useAuth());
  await act(async () => { await initAuth(); });
  expect(result.current).toMatchObject({ status: 'ready', account: { id: 'remote-account', isLocal: false } });
});

it('restores the returned cloud session before an initial auth event arrives', async () => {
  const session = { user: { id: 'returned-account', email: 'qa@example.com', is_anonymous: false } };
  mockGetSession.mockResolvedValueOnce({ data: { session } });
  const { result } = await renderHook(() => useAuth());
  await act(async () => { await initAuth(); });
  expect(result.current).toMatchObject({ status: 'ready', account: { id: 'returned-account' } });
});

it('keeps a newer sign-in when an earlier local-mode read finishes', async () => {
  let finishRead!: (value: string | null) => void;
  let readStarted!: () => void;
  const reading = new Promise<void>((resolve) => { readStarted = resolve; });
  jest.spyOn(AsyncStorage, 'getItem').mockImplementationOnce(() => {
    readStarted();
    return new Promise((resolve) => { finishRead = resolve; });
  });
  const { result } = await renderHook(() => useAuth());
  await act(async () => {
    const restoring = initAuth();
    await reading;
    mockAuthChanged('SIGNED_IN', {
      user: { id: 'new-account', email: 'qa@example.com', is_anonymous: false },
    });
    finishRead('1');
    await restoring;
  });
  expect(result.current).toMatchObject({ status: 'ready', account: { id: 'new-account', isLocal: false } });
});

it('keeps a newer sign-out when an earlier session read finishes', async () => {
  let finishSession!: (value: { data: { session: Session } }) => void;
  mockGetSession.mockImplementationOnce(() => new Promise((resolve) => { finishSession = resolve; }));
  const { result } = await renderHook(() => useAuth());
  await act(async () => {
    const restoring = initAuth();
    mockAuthChanged('SIGNED_OUT', null);
    finishSession({ data: { session: { user: { id: 'stale-account', email: 'qa@example.com', is_anonymous: false } } } });
    await restoring;
  });
  expect(result.current).toEqual({ status: 'signedOut', account: null });
});

it('returns to the gate when cloud and local storage restoration both fail', async () => {
  mockGetSession.mockRejectedValueOnce(new Error('Session storage unavailable'));
  jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('Storage unavailable'));
  const { result } = await renderHook(() => useAuth());
  await act(async () => { await initAuth(); });
  expect(result.current).toEqual({ status: 'signedOut', account: null });
});

it('restores the saved local choice when the cloud session read fails', async () => {
  await AsyncStorage.setItem('dual-horizon:local-mode', '1');
  mockGetSession.mockRejectedValueOnce(new Error('Session restore failed'));
  const { result } = await renderHook(() => useAuth());
  await act(async () => { await initAuth(); });
  expect(result.current).toMatchObject({ status: 'ready', account: { id: 'local', isLocal: true } });
});

it('emails a reset link to the trimmed address', async () => {
  const message = await resetPassword('  person@example.com  ');
  expect(message).toBeNull();
  expect(mockResetPasswordForEmail).toHaveBeenCalledWith('person@example.com', expect.any(Object));
});

it('reports the reason a reset link could not be sent', async () => {
  mockResetPasswordForEmail.mockResolvedValueOnce({ error: { message: 'For security purposes, wait a minute' } });
  expect(await resetPassword('person@example.com')).toBe('For security purposes, wait a minute');
});

it('sets a new password through Supabase, and reports when it cannot', async () => {
  expect(await updatePassword('a-brand-new-password')).toBeNull();
  expect(mockUpdateUser).toHaveBeenCalledWith({ password: 'a-brand-new-password' });
  mockUpdateUser.mockResolvedValueOnce({ error: { message: 'New password should be different' } });
  expect(await updatePassword('a-brand-new-password')).toBe('New password should be different');
});

it('shares concurrent boot work and keeps one auth subscription across repeated boots', async () => {
  await act(async () => {
    const first = initAuth();
    expect(initAuth()).toBe(first);
    await first;
    await initAuth();
  });
  expect(mockSubscriptions).toBe(1);
  expect(mockGetSession).toHaveBeenCalledTimes(2);
});
