import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Account, isSupabaseConfigured, signOut } from '../auth';
import { pushState, useSyncStatus } from '../cloud';
import { Card, Rule, SectionLabel } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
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
import { clockNow, dayKey, minutesOfDay, shortDate } from '../lib/date';
import { silencingIds } from '../lib/prompts';
import { syncSleep } from '../sleepSync';
import { disableAll, ensurePermission, REMINDERS_SUPPORTED, resyncAll } from '../notify';
import { actions, getState, openFollowUps, useStore } from '../store';
import { color, hairline, radius, type } from '../theme';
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

        <SectionLabel style={styles.gap}>Check-in</SectionLabel>
        <CheckInCard />

        <SectionLabel style={styles.gap}>Sleep</SectionLabel>
        <SleepSyncCard />

        <SectionLabel style={styles.gap}>Reminders</SectionLabel>
        <RemindersCard />

        <SectionLabel style={styles.gap}>Storage</SectionLabel>
        <SyncCard isLocal={account.isLocal} />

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

        <Pressable onPress={() => signOut()} style={styles.signOut}>
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </ScrollView>
    </View>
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
function SyncCard({ isLocal }: { isLocal: boolean }) {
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
        onPress={() => void pushState(getState())}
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
      actions.setSleepSync({ enabled: true });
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
    actions.setSleepSync({ enabled: false });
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
          trackColor={{ true: color.personal, false: color.muted }}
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

/**
 * The switch behind the check-in's "Stop asking me these" button.
 *
 * Off is a real off — the app never raises the questions itself again — so this
 * is the one place that undoes it, and turning it back on also clears today's
 * dismissal. Without that, a switch flipped to on would sit there doing nothing
 * visible until tomorrow, which reads as a switch that does not work.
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
          <Text style={styles.note}>
            Four questions at most, once per part of the day, and never again the same day once
            you dismiss one. Off, the check-in only opens when you tap it on the dashboard.
          </Text>
        </View>
        <Switch
          value={autoCheckIn}
          onValueChange={toggle}
          trackColor={{ true: color.personal, false: color.muted }}
          thumbColor={color.surface}
        />
      </View>
    </Card>
  );
}

/**
 * Reminder controls.
 *
 * Two daily nudges and a follow-up delay — the whole schedule, in one card.
 * The times step through a short list of civilised hours rather than opening a
 * picker: a journal reminder does not need 08:37.
 */
const FOLLOW_UP_DAYS = [2, 3, 5, 7, 14];

function RemindersCard() {
  const state = useStore();
  const { reminders } = state;
  const open = openFollowUps(state).length;
  // Which reminder's time is being chosen, or null when the sheet is closed.
  const [picking, setPicking] = React.useState<'morning' | 'evening' | null>(null);

  if (!REMINDERS_SUPPORTED) {
    return (
      <Card style={styles.card}>
        <Text style={styles.note}>
          Scheduled reminders need the iOS or Android app. On the web the check-in still appears
          when you open the journal.
        </Text>
      </Card>
    );
  }

  const toggle = async (next: boolean) => {
    if (!next) {
      actions.setReminders({ enabled: false });
      await disableAll();
      return;
    }
    if (!(await ensurePermission())) {
      toast('Notifications are turned off for this app');
      return;
    }
    actions.setReminders({ enabled: true });
    await resyncAll(getState());
  };

  /** Steps to the next value in a list, wrapping. */
  const step = async <T,>(list: T[], current: T, apply: (value: T) => void) => {
    const at = list.indexOf(current);
    apply(list[(at + 1) % list.length]);
    if (reminders.enabled) await resyncAll(getState());
  };

  return (
    <Card style={styles.card}>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text style={type.body}>Daily check-in</Text>
          <Text style={styles.note}>
            One in the morning, one at night. They only ask what today is missing.
          </Text>
        </View>
        <Switch
          value={reminders.enabled}
          onValueChange={(next) => void toggle(next)}
          trackColor={{ true: color.personal, false: color.muted }}
          thumbColor={color.surface}
        />
      </View>

      {reminders.enabled && (
        <>
          <Rule style={styles.rule} />
          <ReminderRow
            name={reminders.morningLabel}
            time={reminders.morning}
            onRename={(morningLabel) => actions.setReminders({ morningLabel })}
            onEditTime={() => setPicking('morning')}
          />
          <ReminderRow
            name={reminders.eveningLabel}
            time={reminders.evening}
            onRename={(eveningLabel) => actions.setReminders({ eveningLabel })}
            onEditTime={() => setPicking('evening')}
          />
          <TimeRow
            label="Follow up after"
            value={`${reminders.followUpDays} days`}
            onPress={() =>
              void step(FOLLOW_UP_DAYS, reminders.followUpDays, (followUpDays) =>
                actions.setReminders({ followUpDays }),
              )
            }
          />
          <Text style={styles.footNote}>
            {open === 0
              ? 'No follow-ups pending.'
              : `${open} follow-up${open === 1 ? '' : 's'} scheduled.`}
          </Text>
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
            // The notification is already scheduled at the old time; without
            // this the new one does not take effect until something else
            // happens to resync.
            if (reminders.enabled) void resyncAll(getState());
          }}
        />
      )}
    </Card>
  );
}

/**
 * One reminder: what it is called, and when it fires.
 *
 * The name is edited in place rather than behind a dialog. It is one short
 * field, and a sheet for it would be three taps to change a word.
 */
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

  // A rename from elsewhere (a pull, another device) should still show.
  React.useEffect(() => setDraft(name), [name]);

  const commit = () => {
    const next = draft.trim().slice(0, MAX_REMINDER_LABEL);
    // An empty name would leave a notification with nothing to say.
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
  root: { flex: 1, backgroundColor: color.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 24 },
  card: { padding: 16 },
  gap: { marginTop: 40 },
  rule: { marginVertical: 14 },
  metaLabel: { ...type.label, color: color.textMuted, marginBottom: 6 },
  mono: { ...type.dataXs, color: color.textMuted },
  note: { ...type.body, color: color.textMuted },
  /** A backup that failed silently is a backup you find out about too late. */
  errorNote: { color: color.danger },
  warnCard: { marginTop: 16, borderLeftWidth: 2, borderLeftColor: color.professional },

  switchRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  switchText: { flex: 1 },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  timeLabel: { ...type.body },
  timeValue: { ...type.dataSm, color: color.primary },
  /**
   * The rename field carries no border or background: it reads as the label it
   * replaced until you tap it, so the row still looks like a setting rather
   * than a form. `padding: 0` keeps its baseline on the time beside it, which
   * Android's default input padding would otherwise push out of line.
   */
  renameInput: { ...type.body, flex: 1, color: color.ink, padding: 0, marginRight: 12 },
  footNote: { ...type.dataXs, color: color.textMuted, marginTop: 14 },

  signOut: {
    marginTop: 40,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
  },
  signOutText: { ...type.button, color: color.textDark },
});
