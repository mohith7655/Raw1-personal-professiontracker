import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Account, signOut } from '../auth';
import { Card, Rule, SectionLabel } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { toast } from '../components/Toast';
import { minutesOfDay } from '../lib/date';
import { silencingIds } from '../lib/prompts';
import { disableAll, ensurePermission, REMINDERS_SUPPORTED, resyncAll } from '../notify';
import { actions, getState, openFollowUps, useStore } from '../store';
import { color, hairline, radius, type } from '../theme';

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

        <SectionLabel style={styles.gap}>Reminders</SectionLabel>
        <RemindersCard />

        <SectionLabel style={styles.gap}>Storage</SectionLabel>
        <Card style={styles.card}>
          <Text style={styles.note}>
            Entries are kept on this device, filed under this account. Signing in elsewhere starts a
            separate journal until sync is switched on.
          </Text>
        </Card>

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
const MORNING_TIMES = ['06:30', '07:00', '07:30', '08:00', '08:30', '09:00', '10:00'];
const EVENING_TIMES = ['18:00', '19:00', '20:00', '21:00', '21:30', '22:00', '23:00'];
const FOLLOW_UP_DAYS = [2, 3, 5, 7, 14];

function RemindersCard() {
  const state = useStore();
  const { reminders } = state;
  const open = openFollowUps(state).length;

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
          <TimeRow
            label="Morning"
            value={reminders.morning}
            onPress={() =>
              void step(MORNING_TIMES, nearest(MORNING_TIMES, reminders.morning), (morning) =>
                actions.setReminders({ morning }),
              )
            }
          />
          <TimeRow
            label="Night"
            value={reminders.evening}
            onPress={() =>
              void step(EVENING_TIMES, nearest(EVENING_TIMES, reminders.evening), (evening) =>
                actions.setReminders({ evening }),
              )
            }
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
    </Card>
  );
}

/** Snaps a stored time onto the option list so stepping starts somewhere real. */
function nearest(list: string[], value: string): string {
  const target = minutesOfDay(value);
  return list.reduce((best, option) =>
    Math.abs(minutesOfDay(option) - target) < Math.abs(minutesOfDay(best) - target) ? option : best,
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
  metaLabel: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.4)', marginBottom: 6 },
  mono: { ...type.dataXs, color: 'rgba(26,29,32,0.7)' },
  note: { ...type.body, fontSize: 14, lineHeight: 21, color: 'rgba(26,29,32,0.7)' },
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
  timeLabel: { ...type.body, fontSize: 14 },
  timeValue: { ...type.dataSm, color: color.primary },
  footNote: { ...type.dataXs, fontSize: 11, color: 'rgba(26,29,32,0.4)', marginTop: 14 },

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
