import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Account, signOut } from '../auth';
import { Card, Rule, SectionLabel } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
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
