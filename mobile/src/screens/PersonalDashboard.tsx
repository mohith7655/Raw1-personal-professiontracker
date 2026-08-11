import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { agoLabel, hoursLabel } from '../lib/date';
import { emotionLabel } from '../lib/emotion';
import { pendingPrompts, slotOf, slotSeenId } from '../lib/prompts';
import { Blank, Button, Card, Panel, Row, SectionTitle } from '../components/ui';
import { cancelFollowUp } from '../notify';
import {
  actions,
  dueFollowUps,
  todayEmotions,
  todayMeals,
  todayMetrics,
  todayNight,
  todayPeople,
  useStore,
} from '../store';
import { color, hairline, radius, type } from '../theme';
import { MEAL_LABEL } from '../types';

type Props = {
  onCheckIn: () => void;
  onOpenAccount: () => void;
};

/**
 * Personal Horizon — the day's wellbeing, and the one question still open.
 *
 * Every card here is drawn from a record that exists. Nothing is stubbed, no
 * figure is a placeholder, and a measure that was never taken is simply not on
 * the page: an empty grid says "nothing recorded today" once, rather than four
 * cards each holding a dash that has to be read to be dismissed.
 */
export function PersonalDashboard({ onCheckIn, onOpenAccount }: Props) {
  const state = useStore();

  const night = todayNight(state);
  const body = todayMetrics(state);
  const emotions = todayEmotions(state);
  const meals = todayMeals(state);
  const people = todayPeople(state);
  const due = dueFollowUps(state);
  const sync = state.sleepSync;

  // The check-in engine decides what is worth asking; the dashboard shows the
  // front of that queue rather than inventing a question of its own.
  const asking = pendingPrompts(state);
  const next = asking[0];

  const metrics = [
    night && { key: 'sleep', label: 'Sleep', value: hoursLabel(night.total), foot: `${hoursLabel(night.deep)} deep` },
    emotions.length > 0 && {
      key: 'mood',
      label: 'Mood',
      value: emotionLabel(emotions[0]),
      foot: emotions.length > 1 ? `+${emotions.length - 1} more` : undefined,
    },
    body?.steps !== undefined && {
      key: 'steps',
      label: 'Steps',
      value: body.steps.toLocaleString(),
      foot: body.distance !== undefined ? `${(body.distance / 1000).toFixed(1)} km` : undefined,
    },
    meals.length > 0 && {
      key: 'meals',
      label: 'Meals',
      value: String(meals.length),
      foot: meals[meals.length - 1].kind
        ? `${MEAL_LABEL[meals[meals.length - 1].kind!]} logged`
        : meals[meals.length - 1].text,
    },
  ].filter(Boolean) as { key: string; label: string; value: string; foot?: string }[];

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Only once the watch has actually handed something over. */}
      {sync.enabled && sync.lastAt !== null && (
        <Pressable onPress={onOpenAccount} style={styles.syncBar} accessibilityRole="button">
          <View style={styles.syncDot} />
          <Text style={styles.syncText}>
            Samsung Health · synced {relative(sync.lastAt)}
          </Text>
        </Pressable>
      )}

      <SectionTitle>Today</SectionTitle>

      {next && (
        <Card style={styles.checkIn}>
          <Text style={type.eyebrow}>Check-in</Text>
          <Text style={styles.question}>{next.question}</Text>
          {next.hint && <Text style={type.small}>{next.hint}</Text>}
          <Row>
            <Button label="Answer" onPress={onCheckIn} style={styles.grow} />
            <Button
              label="Skip"
              variant="outline"
              onPress={() => actions.markAnswered(next.id)}
              style={styles.grow}
            />
          </Row>
          {asking.length > 1 && (
            <Text style={type.small}>{asking.length - 1} more waiting</Text>
          )}
        </Card>
      )}

      {metrics.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Text style={type.bodyMuted}>Nothing recorded today.</Text>
          <Text style={type.small}>
            Speak or type an entry, and it will appear here.
          </Text>
        </Card>
      ) : (
        <View style={styles.grid}>
          {metrics.map((m) => (
            <Card key={m.key} style={styles.metric}>
              <Text style={type.eyebrow}>{m.label}</Text>
              <Text style={type.metric} numberOfLines={1} adjustsFontSizeToFit>
                {m.value}
              </Text>
              {m.foot ? <Text style={type.small} numberOfLines={1}>{m.foot}</Text> : null}
            </Card>
          ))}
        </View>
      )}

      {/* Follow-ups first: a name that has come due is the only thing on this
          screen with a deadline attached to it. */}
      {due.length > 0 && (
        <Panel title="Follow up">
          {due.map((person, i) => (
            <View key={person.id} style={[styles.person, i > 0 && styles.divided]}>
              <Avatar name={person.name} tone="due" />
              <View style={styles.personText}>
                <Text style={type.body}>{person.name}</Text>
                <Text style={type.small} numberOfLines={1}>
                  Met {agoLabel(person.date)}
                </Text>
              </View>
              <Button
                label="Done"
                variant="quiet"
                onPress={() => {
                  void cancelFollowUp(person.reminderId);
                  actions.closeFollowUp(person.id, true);
                }}
                style={styles.smallBtn}
              />
            </View>
          ))}
        </Panel>
      )}

      {people.length > 0 && (
        <Panel title="People met today">
          {people.map((person, i) => (
            <View key={person.id} style={[styles.person, i > 0 && styles.divided]}>
              <Avatar name={person.name} />
              <View style={styles.personText}>
                <Text style={type.body}>{person.name}</Text>
                <Text style={type.small} numberOfLines={1}>
                  {person.time} · {person.note}
                </Text>
              </View>
            </View>
          ))}
        </Panel>
      )}

      {!next && metrics.length === 0 && people.length === 0 && (
        <Blank>Your day starts empty. Nothing is filled in for you.</Blank>
      )}
    </ScrollView>
  );
}

/** Initials on a tinted disc — no photo exists, so none is implied. */
function Avatar({ name, tone }: { name: string; tone?: 'due' }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <View style={[styles.avatar, tone === 'due' && styles.avatarDue]}>
      <Text style={[styles.avatarText, tone === 'due' && styles.avatarTextDue]}>
        {initials || '?'}
      </Text>
    </View>
  );
}

/** "3 minutes ago", "2 hours ago" — the sync bar's only claim. */
function relative(at: number): string {
  const mins = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: color.surface },
  content: { padding: 16, gap: 16, paddingBottom: 96 },

  syncBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#eef0f2',
    borderRadius: radius.full,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignSelf: 'flex-start',
  },
  syncDot: { width: 7, height: 7, borderRadius: radius.full, backgroundColor: color.good },
  syncText: { ...type.small, color: color.inkSoft },

  checkIn: { padding: 16, gap: 12 },
  question: { ...type.h2, fontSize: 19, lineHeight: 25 },
  grow: { flex: 1 },

  emptyCard: { padding: 20, gap: 6 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  // Two up, with the gap taken out of the halves rather than the page margin.
  metric: { width: '48%', flexGrow: 1, padding: 16, gap: 6, minHeight: 104 },

  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  personText: { flex: 1 },
  smallBtn: { paddingVertical: 9, paddingHorizontal: 14 },

  avatar: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: color.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarDue: { backgroundColor: '#fee2e2' },
  avatarText: { fontFamily: 'InterSemiBold', fontSize: 13, color: color.primaryInk },
  avatarTextDue: { color: '#b91c1c' },
});
