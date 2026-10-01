import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { connectSleepSync, SLEEP_SYNC_SUPPORTED, sleepSyncStatus } from '../health';
import { syncSleep } from '../sleepSync';
import { actions, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import { Card } from './primitives';
import { toast } from './Toast';

/**
 * The offer to read the watch, made where the watch's data would have been.
 *
 * Connecting used to live in one place: a switch on the Account screen, under
 * a heading nobody opens unless something is already wrong. So the Health tab
 * sat empty and told you to go and find it, and the check-in went on asking
 * how you slept beside a phone that already knew. A connection the app needs
 * in order to work at all is not a setting; it is a question, and it belongs
 * where the answer would show.
 *
 * Asked with a sentence first rather than by throwing the system dialog at a
 * cold start. Health Connect's own sheet lists twelve record types and says
 * nothing about why any of them is wanted, and a refusal is expensive —
 * Android caps how often an app may ask again — so the cheap explanation goes
 * first and the expensive dialog only follows a tap.
 *
 * Shown at most once per surface and never again after "Not now"; the Account
 * switch is still there for anyone who changes their mind.
 */
export function ConnectHealth({
  /** What this surface is missing, in the reader's terms. */
  missing = 'These fill in from your watch.',
  compact,
}: {
  missing?: string;
  /** Inside a question, where the card is a note rather than the page. */
  compact?: boolean;
}) {
  const { sleepSync } = useStore();
  const [status, setStatus] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!SLEEP_SYNC_SUPPORTED) return;
    let live = true;
    void sleepSyncStatus().then((next) => {
      if (live) setStatus(next);
    });
    return () => {
      live = false;
    };
  }, []);

  /**
   * Nothing to offer, in any of four ways.
   *
   * Not Android; already reading; already granted, in which case the next
   * `syncSleep` switches the reading on by itself and an offer would be asking
   * for something already given; or waved away.
   */
  if (!SLEEP_SYNC_SUPPORTED) return null;
  if (sleepSync.enabled || sleepSync.declined || sleepSync.off) return null;
  if (status === null || status === 'ready') return null;

  const connect = async () => {
    setBusy(true);
    try {
      const next = await connectSleepSync();
      setStatus(next);
      if (next !== 'ready') {
        toast(
          next === 'no-provider'
            ? 'Health Connect is not set up on this phone'
            : 'Health Connect did not grant access',
        );
        return;
      }
      // `off: false` as well, so a sync switched off long ago and connected
      // again from here is genuinely back on rather than silently re-refused
      // by the launch read — see `syncSleep`.
      actions.setSleepSync({ enabled: true, off: false, declined: false });
      const read = await syncSleep();
      toast(read === 0 ? 'Connected. Nothing to read yet.' : `Connected. ${read} nights read.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={[styles.card, compact && styles.cardCompact]}>
      <Text style={styles.head}>Read your watch?</Text>
      <Text style={styles.note}>
        {missing} Your watch already writes sleep and heart data to Health Connect — the journal
        can read it from there, and stop asking what it can measure.
      </Text>

      <View style={styles.row}>
        <Pressable
          onPress={() => void connect()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Connect Health Connect"
          style={({ pressed }) => [styles.connect, busy && styles.off, pressed && styles.pressed]}
        >
          <Text style={styles.connectText}>{busy ? 'Connecting…' : 'Connect'}</Text>
        </Pressable>

        <Pressable
          onPress={() => actions.setSleepSync({ declined: true })}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Do not connect the watch"
          style={({ pressed }) => [styles.later, pressed && styles.pressed]}
        >
          <Text style={styles.laterText}>Not now</Text>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, gap: 8 },
  cardCompact: { padding: 12, gap: 6 },
  head: { ...type.body, fontFamily: font.semibold },
  note: { ...type.small, color: color.inkSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  connect: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: color.primary,
  },
  connectText: { ...type.small, fontFamily: font.semibold, color: color.surface },
  later: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  laterText: { ...type.small, color: color.inkSoft },
  off: { opacity: 0.6 },
  pressed: { opacity: 0.6 },
});
