import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Account, isSupabaseConfigured, signOut, updatePassword } from '../auth';
import { pushState, useSyncStatus } from '../cloud';
import { Card, Rule, SectionLabel } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { AfterFiling } from '../components/AfterFiling';
import { EntryFiling } from '../components/EntryFiling';
import { TimePicker } from '../components/TimePicker';
import { toast } from '../components/Toast';
import {
  connectSleepSync,
  healthGrants,
  openHealthSettings,
  SLEEP_SYNC_SUPPORTED,
  sleepSyncStatus,
  type SleepSyncStatus,
} from '../health';
import { clockNow, dayKey, shortDate } from '../lib/date';
import { isFiled } from '../lib/filing';
import { DISCOVER_SUPPORTED, watchForNewPlaces } from '../places/discover';
import { syncGeofences } from '../places';
import { silencingIds } from '../lib/prompts';
import { ensurePermission, REMINDERS_SUPPORTED, resyncAll } from '../notify';
import { syncSleep } from '../sleepSync';
import { actions, getState, useStore } from '../store';
import { color, hairline, layout, radius, type } from '../theme';
import { MAX_REMINDER_LABEL } from '../types';

type Props = { account: Account; onBack: () => void };

export function AccountScreen({ account, onBack }: Props) {
  const insets = useSafeAreaInsets();

  const identity = account.isLocal
    ? 'This device'
    : account.isGuest
      ? 'Guest account'
      : (account.email ?? 'Signed in');

  return (
    <View style={styles.root}>
      <ScreenHeader title="Account" onBack={onBack} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        showsVerticalScrollIndicator={false}
      >
        <SectionLabel>Signed in as</SectionLabel>
        <Card style={styles.card}>
          <Text style={type.body}>{identity}</Text>
          {!account.isLocal && (
            <>
              <Rule style={styles.rule} />
              <Text style={styles.metaLabel}>User ID</Text>
              <Text style={styles.mono} numberOfLines={1}>
                {account.id}
              </Text>
            </>
          )}
        </Card>

        {/* Only a real email account has a password to change — a guest session
            and local mode have none. */}
        {!account.isLocal && !account.isGuest && <PasswordCard />}

        <SectionLabel style={styles.gap}>Reminders & Notifications</SectionLabel>
        <CheckInCard />
        <RemindersCard />

        <SectionLabel style={styles.gap}>Sleep</SectionLabel>
        <SleepSyncCard />
        <DiscoverPlacesCard />

        <SectionLabel style={styles.gap}>Storage</SectionLabel>
        <SyncCard isLocal={account.isLocal} userId={account.id} />

        {(account.isGuest || account.isLocal) && (
          <Card style={[styles.card, styles.warnCard]}>
            <Text style={styles.metaLabel}>Heads up</Text>
            <Text style={styles.note}>
              {account.isLocal
                ? 'Without an account, clearing app data erases this journal permanently.'
                : 'Guest sessions are tied to this install. Add an email to keep access to this journal.'}
            </Text>
          </Card>
        )}

        <SectionLabel style={styles.gap}>Testing</SectionLabel>
        <TestDataCard />

        <Pressable onPress={() => signOut()} style={styles.signOut}>
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

/**
 * Sets a new password for a signed-in email account.
 *
 * Folded away behind one row until it is wanted, because a password field left
 * standing open on a settings page reads as something that needs doing. It is
 * also the far end of "Forgot password?" on the sign-in gate: the reset link
 * signs the browser in, and this is where the new password is actually set.
 */
function PasswordCard() {
  const [open, setOpen] = React.useState(false);
  const [password, setPassword] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const valid = password.length >= 6 && password === confirm;

  const reset = () => {
    setPassword('');
    setConfirm('');
    setOpen(false);
  };

  const save = async () => {
    setBusy(true);
    try {
      const message = await updatePassword(password);
      if (message) {
        toast(message);
        return;
      }
      reset();
      toast('Password updated');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.card, styles.changeRow, pressed && styles.pressed]}
      >
        <Text style={type.body}>Change password</Text>
      </Pressable>
    );
  }

  return (
    <Card style={styles.card}>
      <Text style={styles.metaLabel}>New password</Text>
      <TextInput
        value={password}
        onChangeText={setPassword}
        placeholder="At least 6 characters"
        placeholderTextColor={color.inkFaint}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        style={styles.pwInput}
        accessibilityLabel="New password"
      />
      <TextInput
        value={confirm}
        onChangeText={setConfirm}
        placeholder="Repeat it"
        placeholderTextColor={color.inkFaint}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        style={[styles.pwInput, { marginTop: 8 }]}
        accessibilityLabel="Repeat the new password"
      />
      <Pressable
        onPress={() => void save()}
        disabled={!valid || busy}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.seedBtn,
          { marginTop: 12 },
          (!valid || busy) && styles.pressed,
          pressed && styles.pressed,
        ]}
      >
        <Text style={styles.seedBtnText}>{busy ? 'Saving…' : 'Save password'}</Text>
      </Pressable>
      <Pressable onPress={reset} accessibilityRole="button">
        <Text style={styles.seedCancel}>Cancel</Text>
      </Pressable>
    </Card>
  );
}

/**
 * Fills the journal with ninety days of test data.
 *
 * Here rather than in a script against the database, because the database
 * cannot hold it. The cloud is a strict mirror of this phone — `pushState`
 * upserts what the device has and then deletes every row the device did not
 * send — so anything written straight into Supabase survives only until the
 * next sync, minutes later. And four of the things most worth testing against
 * — categories, tags, routines and triggers — have no table in the schema at
 * all. The journal has to be built here and mirrored up, which is the
 * direction the sync was designed to run in.
 *
 * It replaces rather than adds, and says so twice, because a test journal
 * mixed into a real one cannot be separated again.
 */
function TestDataCard() {
  const [armed, setArmed] = React.useState(false);

  return (
    <Card style={styles.card}>
      <Text style={styles.metaLabel}>Sample journal</Text>
      <Text style={styles.note}>
        Ninety days of sleep, meals, moods, steps, ideas, tasks, meetings and people, plus five
        categories with labels under them, three routines and their blocks, four triggers, three
        places and fifteen questions. Replaces everything currently in this journal.
      </Text>
      {/* Named separately because these are the part somebody is looking for.
          The ninety days are texture; each of these is a thing the app can do
          that stays invisible until a record uses it — so a journal without
          them reads as an app without them. */}
      <Text style={styles.note}>
        Today also carries the hand-written part: deadlines with early alerts and repeats (one
        every weekday, one every two weeks), an overdue task, an idea owed by a date, people kept
        as labels, a meeting recorded as a run of questions with the names lit inside it, and two
        template flows for the assistant.
      </Text>
      <Pressable
        onPress={() => {
          if (!armed) {
            setArmed(true);
            return;
          }
          actions.loadTestJournal();
          void resyncAll(getState());
          setArmed(false);
          toast('Test journal loaded');
        }}
        accessibilityRole="button"
        accessibilityLabel={armed ? 'Confirm replacing this journal' : 'Load the sample journal'}
        style={({ pressed }) => [
          styles.seedBtn,
          armed && styles.seedBtnArmed,
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.seedBtnText, armed && styles.seedBtnTextArmed]}>
          {armed ? 'Replace this journal for good?' : 'Load sample journal'}
        </Text>
      </Pressable>
      {armed && (
        <Pressable onPress={() => setArmed(false)} accessibilityRole="button">
          <Text style={styles.seedCancel}>Cancel</Text>
        </Pressable>
      )}
    </Card>
  );
}

/**
 * Where the journal lives, and whether the copy in the cloud is current.
 *
 * The backup runs on its own a couple of seconds after every change, so this
 * card is mostly there to be read rather than used. It still carries a button:
 * a backup you cannot see the state of is one you have to take on faith, and
 * "Back up now" is the difference between believing it works and checking.
 */
function SyncCard({ isLocal, userId }: { isLocal: boolean; userId: string }) {
  const sync = useSyncStatus();

  if (isLocal || !isSupabaseConfigured) {
    return (
      <Card style={styles.card}>
        <Text style={styles.note}>
          {isSupabaseConfigured
            ? 'This journal is on this device only. Clearing app data erases it — sign in to keep a copy in the cloud.'
            : 'No cloud project is configured, so entries are kept on this device only.'}
        </Text>
      </Card>
    );
  }

  const line =
    sync.state === 'syncing'
      ? 'Backing up…'
      : sync.state === 'error'
        ? (sync.error ?? 'Last backup failed')
        : sync.lastAt
          ? `Last backed up ${agoLabel(sync.lastAt)}`
          : 'Not backed up yet';

  return (
    <Card style={styles.card}>
      <Text style={type.body}>Cloud backup</Text>
      <Text style={[styles.note, sync.state === 'error' && styles.errorNote]}>{line}</Text>
      <Text style={styles.note}>
        Entries are saved on this device first and copied up a moment later, so the app keeps
        working with no signal. A new phone signing in downloads the journal; a phone that already
        has one keeps what it has.
      </Text>

      <Rule style={styles.rule} />
      <Pressable
        onPress={() => void pushState(getState(), userId)}
        disabled={sync.state === 'syncing'}
        accessibilityRole="button"
        style={({ pressed }) => [styles.timeRow, pressed && { opacity: 0.6 }]}
      >
        <Text style={styles.timeLabel}>Back up now</Text>
      </Pressable>
    </Card>
  );
}

/** "just now" / "14 minutes ago" / a date once it stops being about today. */
function agoLabel(at: number): string {
  const mins = Math.floor((Date.now() - at) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return `on ${shortDate(dayKey(new Date(at)))}`;
}

/**
 * Sleep sync: the watch's nights, read from Health Connect.
 *
 * Connecting is two grants and neither is ours to give — Health Connect must
 * let this app read sleep, and Samsung Health must be writing it there in the
 * first place. So the card states the chain plainly and hands off to Health
 * Connect rather than pretending a single button settles it.
 */
/**
 * Whether the phone watches for places you have not saved.
 *
 * Off unless it is turned on here, and the card says why rather than leaving
 * it to be discovered: it is the only thing in the app that costs battery
 * while nothing is running, and Android shows a standing "using location"
 * notice the whole time it does. A switch that hid either of those would be
 * one people flip once and resent.
 */
function DiscoverPlacesCard() {
  const { discoverPlaces } = useStore();

  if (!DISCOVER_SUPPORTED) return null;

  return (
    <Card style={styles.card}>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text style={type.body}>Offer to record new places</Text>
          <Text style={styles.note}>
            When you stop somewhere the journal does not know for ten minutes or so, a
            notification asks whether to keep it — Yes saves it, No means it will not ask
            about that spot again for a fortnight.
          </Text>
          <Text style={styles.note}>
            This watches your location in the background. It costs noticeably more battery than
            the saved-place fences do, and Android shows a standing notice while it runs.
          </Text>
        </View>
        <Switch
          value={!!discoverPlaces}
          onValueChange={(next) => {
            actions.setDiscoverPlaces(next);
            // Straight away rather than at the next fence rewrite: a switch
            // whose effect waits for something else to happen is a switch that
            // reads as broken.
            void watchForNewPlaces(next);
            void syncGeofences(getState());
            toast(
              next
                ? 'Watching for new places. Turn it off here if the battery suffers.'
                : 'No longer watching for new places.',
            );
          }}
          trackColor={{ true: color.primary, false: color.line }}
          thumbColor={color.surface}
        />
      </View>
    </Card>
  );
}

function SleepSyncCard() {
  const { sleepSync, nights } = useStore();
  const [status, setStatus] = React.useState<SleepSyncStatus | null>(null);
  const [busy, setBusy] = React.useState(false);
  // Which records Health Connect will actually hand over.
  const [grants, setGrants] = React.useState<{ granted: string[]; missing: string[] } | null>(null);

  const refreshGrants = React.useCallback(() => {
    if (!SLEEP_SYNC_SUPPORTED) return;
    void healthGrants().then(setGrants);
  }, []);

  React.useEffect(() => {
    if (!SLEEP_SYNC_SUPPORTED) return;
    void sleepSyncStatus().then(setStatus);
    refreshGrants();
  }, [refreshGrants]);

  if (!SLEEP_SYNC_SUPPORTED) {
    return (
      <Card style={styles.card}>
        <Text style={styles.note}>
          Reading sleep from Samsung Health needs the Android app — Health Connect is an Android
          service, and a browser has no way to reach it. Nights typed in by hand work everywhere.
        </Text>
      </Card>
    );
  }

  const imported = nights.filter((n) => n.source === 'health').length;

  const connect = async () => {
    setBusy(true);
    try {
      const next = await connectSleepSync();
      setStatus(next);
      refreshGrants();
      if (next !== 'ready') {
        toast(
          next === 'no-provider'
            ? 'Health Connect is not set up on this phone'
            : 'Health Connect did not grant sleep access',
        );
        return;
      }
      actions.setSleepSync({ enabled: true, off: false });
      const read = await syncSleep();
      toast(read === 0 ? 'Connected. No nights to import yet.' : `Connected. ${read} nights read.`);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = () => {
    // App-side only, deliberately: Health Connect does not apply a revoked
    // permission until the process restarts, so revoking from here would look
    // like it had failed. This stops the reading, which is what was asked.
    // `off` as well as `enabled`: the launch sync takes a granted permission
    // as consent, and without this it would switch the reading straight back
    // on at the next open.
    actions.setSleepSync({ enabled: false, off: true });
    toast('Sleep sync off. Revoke access in Health Connect to go further.');
  };

  return (
    <Card style={styles.card}>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text style={type.body}>Sync from Health Connect</Text>
          <Text style={styles.note}>
            Your watch syncs to Samsung Health, which writes into Health Connect. The app reads
            last night from there when you open it, and stops asking how you slept.
          </Text>
        </View>
        <Switch
          value={sleepSync.enabled}
          onValueChange={(next) => (next ? void connect() : disconnect())}
          disabled={busy}
          trackColor={{ true: color.primary, false: color.line }}
          thumbColor={color.surface}
        />
      </View>

      {sleepSync.enabled && (
        <>
          <Rule style={styles.rule} />
          <Text style={styles.footNote}>
            {imported === 0
              ? 'Nothing imported yet. Sleep appears the morning after the watch records it.'
              : `${imported} night${imported === 1 ? '' : 's'} imported${
                  sleepSync.lastAt ? ` · last checked ${agoClock(sleepSync.lastAt)}` : ''
                }.`}
          </Text>
        </>
      )}

      {status === 'no-provider' && (
        <>
          <Rule style={styles.rule} />
          <Text style={styles.note}>
            Health Connect is missing or out of date. It is built into Android 14 and up, and on
            the Play Store below that.
          </Text>
        </>
      )}

      {/* A permission never asked for and one long since granted look the same
          from the dashboard — both are an empty chart. Naming what is missing
          is the difference between "the watch has nothing" and "this app was
          never allowed to look". */}
      {grants && grants.missing.length > 0 && (
        <>
          <Rule style={styles.rule} />
          <Text style={styles.metaLabel}>
            Reading {grants.granted.length} of {grants.granted.length + grants.missing.length}
          </Text>
          <Text style={styles.note}>
            Not granted: {grants.missing.map(readableType).join(', ')}.
          </Text>
          {/* Reachable while sync is already on, which is exactly the state
              this strands people in: sleep was granted, so the switch is on and
              there is nothing left to press, while everything else stays
              empty. */}
          <Pressable
            onPress={() => void connect()}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.timeRow, pressed && { opacity: 0.6 }]}
          >
            <Text style={styles.timeLabel}>{busy ? 'Asking…' : 'Grant the rest'}</Text>
            <Text style={styles.timeValue}>Ask</Text>
          </Pressable>
        </>
      )}

      {status !== null && status !== 'no-provider' && (
        <Pressable onPress={openHealthSettings} style={styles.timeRow} accessibilityRole="button">
          <Text style={styles.timeLabel}>Health Connect settings</Text>
          <Text style={styles.timeValue}>Open</Text>
        </Pressable>
      )}
    </Card>
  );
}

/**
 * The switch behind the check-in's "Stop asking me these" button.
 */
function CheckInCard() {
  const { autoCheckIn } = useStore();

  const toggle = (next: boolean) => {
    actions.setAutoCheckIn(next);
    if (next) actions.clearAnswered(...silencingIds());
  };

  return (
    <Card style={styles.card}>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text style={type.body}>Ask when I open the app</Text>
        </View>
        <Switch
          value={autoCheckIn}
          onValueChange={toggle}
          trackColor={{ true: color.primary, false: color.line }}
          thumbColor={color.surface}
        />
      </View>
    </Card>
  );
}

const FOLLOW_UP_DAYS = [2, 3, 5, 7, 14];

function RemindersCard() {
  const state = useStore();
  const { reminders } = state;
  const [picking, setPicking] = React.useState<'morning' | 'evening' | null>(null);

  if (!REMINDERS_SUPPORTED) return null;

  const toggle = async (next: boolean) => {
    if (!next) {
      actions.setReminders({ enabled: false });
      await resyncAll(getState());
      return;
    }
    if (!(await ensurePermission())) {
      toast('Notifications are turned off for this app');
      return;
    }
    actions.setNotificationsEnabled(true);
    actions.setReminders({ enabled: true });
    await resyncAll(getState());
  };

  const step = async <T,>(list: T[], current: T, apply: (value: T) => void) => {
    const at = list.indexOf(current);
    apply(list[(at + 1) % list.length]);
    if (reminders.enabled) await resyncAll(getState());
  };

  return (
    <Card style={[styles.card, { marginTop: 12 }]}>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text style={type.body}>Daily check-in</Text>
        </View>
        <Switch
          value={reminders.enabled}
          onValueChange={(next) => void toggle(next)}
          trackColor={{ true: color.primary, false: color.line }}
          thumbColor={color.surface}
        />
      </View>

      {reminders.enabled && (
        <>
          <Rule style={styles.rule} />
          {/* Each reminder's filing above its name, and the name and hour
              faded until it is filed — see `AfterFiling`. */}
          <EntryFiling tagIds={reminders.morningTagIds ?? []}
            onChange={(morningTagIds) => actions.setReminders({ morningTagIds })} />
          <AfterFiling filed={isFiled(state, reminders.morningTagIds ?? [])}>
            <ReminderRow
              name={reminders.morningLabel}
              time={reminders.morning}
              onRename={(morningLabel) => actions.setReminders({ morningLabel })}
              onEditTime={() => setPicking('morning')}
            />
          </AfterFiling>

          <EntryFiling tagIds={reminders.eveningTagIds ?? []}
            onChange={(eveningTagIds) => actions.setReminders({ eveningTagIds })} />
          <AfterFiling filed={isFiled(state, reminders.eveningTagIds ?? [])}>
            <ReminderRow
              name={reminders.eveningLabel}
              time={reminders.evening}
              onRename={(eveningLabel) => actions.setReminders({ eveningLabel })}
              onEditTime={() => setPicking('evening')}
            />
          </AfterFiling>

          <TimeRow
            label="Follow up after"
            value={`${reminders.followUpDays} days`}
            onPress={() =>
              void step(FOLLOW_UP_DAYS, reminders.followUpDays, (followUpDays) =>
                actions.setReminders({ followUpDays }),
              )
            }
          />
        </>
      )}

      {picking && (
        <TimePicker
          title={picking === 'morning' ? reminders.morningLabel : reminders.eveningLabel}
          value={picking === 'morning' ? reminders.morning : reminders.evening}
          onCancel={() => setPicking(null)}
          onConfirm={(time) => {
            actions.setReminders(picking === 'morning' ? { morning: time } : { evening: time });
            setPicking(null);
            if (reminders.enabled) void resyncAll(getState());
          }}
        />
      )}
    </Card>
  );
}

function ReminderRow({
  name,
  time,
  onRename,
  onEditTime,
}: {
  name: string;
  time: string;
  onRename: (name: string) => void;
  onEditTime: () => void;
}) {
  const [draft, setDraft] = React.useState(name);

  React.useEffect(() => setDraft(name), [name]);

  const commit = () => {
    const next = draft.trim().slice(0, MAX_REMINDER_LABEL);
    if (!next) {
      setDraft(name);
      return;
    }
    if (next !== name) onRename(next);
  };

  return (
    <View style={styles.timeRow}>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        onBlur={commit}
        onSubmitEditing={commit}
        returnKeyType="done"
        maxLength={MAX_REMINDER_LABEL}
        placeholder="Name this reminder"
        placeholderTextColor={color.inkFaint}
        style={styles.renameInput}
        accessibilityLabel={`Name of the ${name} reminder`}
      />
      <Pressable onPress={onEditTime} accessibilityRole="button" accessibilityLabel={`Change ${name} time`}>
        <Text style={styles.timeValue}>{time}</Text>
      </Pressable>
    </View>
  );
}

/** Health Connect's record names, in the words the app uses for them. */
const TYPE_WORDS: Record<string, string> = {
  SleepSession: 'sleep',
  Steps: 'steps',
  Distance: 'distance',
  FloorsClimbed: 'floors',
  TotalCaloriesBurned: 'calories',
  ActiveCaloriesBurned: 'active calories',
  ExerciseSession: 'exercise',
  HeartRate: 'heart rate',
  RestingHeartRate: 'resting heart rate',
  HeartRateVariabilityRmssd: 'HRV',
  OxygenSaturation: 'blood oxygen',
  Hydration: 'water',
};

const readableType = (t: string) => TYPE_WORDS[t] ?? t;

/** "14:20" for today, otherwise the day — a last-checked stamp, not a duration. */
function agoClock(at: number): string {
  const when = new Date(at);
  return dayKey(when) === dayKey() ? clockNow(when) : shortDate(dayKey(when));
}

function TimeRow({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.timeRow} accessibilityRole="button">
      <Text style={styles.timeLabel}>{label}</Text>
      <Text style={styles.timeValue}>{value}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  scroll: { flex: 1 },
  content: { paddingHorizontal: layout.pageGutter, paddingTop: layout.pageTop },
  card: { padding: 16 },
  changeRow: { marginTop: 12 },
  pwInput: {
    ...type.body,
    color: color.ink,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  gap: { marginTop: 40 },
  rule: { marginVertical: 14 },
  metaLabel: { ...type.eyebrow, color: color.inkSoft, marginBottom: 6 },
  mono: { ...type.small, color: color.inkSoft },
  note: { ...type.body, color: color.inkSoft },
  /** A backup that failed silently is a backup you find out about too late. */
  errorNote: { color: color.danger },
  warnCard: { marginTop: 16, borderLeftWidth: 2, borderLeftColor: color.secondary },

  switchRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  switchText: { flex: 1 },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  timeLabel: { ...type.body },
  timeValue: { ...type.body, color: color.primary },
  /**
   * The rename field carries no border or background: it reads as the label it
   * replaced until you tap it, so the row still looks like a setting rather
   * than a form. `padding: 0` keeps its baseline on the time beside it, which
   * Android's default input padding would otherwise push out of line.
   */
  renameInput: { ...type.body, flex: 1, color: color.ink, padding: 0, marginRight: 12 },
  footNote: { ...type.small, color: color.inkSoft, marginTop: 14 },

  seedBtn: {
    alignItems: 'center',
    paddingVertical: 13,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
    marginTop: 4,
  },
  /** Asked once already: the second press is the one that replaces. */
  seedBtnArmed: { borderColor: color.danger, backgroundColor: color.dangerSoft },
  seedBtnText: { ...type.button, fontSize: 14, color: color.primaryInk },
  seedBtnTextArmed: { color: color.dangerInk },
  seedCancel: {
    ...type.small,
    fontSize: 12,
    color: color.inkSoft,
    textAlign: 'center',
    paddingVertical: 8,
  },
  pressed: { opacity: 0.7 },

  signOut: {
    marginTop: 40,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
  },
  signOutText: { ...type.button, color: color.ink },
});
