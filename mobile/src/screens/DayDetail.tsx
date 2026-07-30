import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chronogram } from '../components/Chronogram';
import { Card, EmptyState, Rule, SectionLabel } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { clockNow, hoursLabel, shortDate } from '../lib/date';
import { dayHeading } from '../lib/group';
import { deepRatio } from '../lib/sleep';
import {
  emotionsFor,
  ideasFor,
  mealsFor,
  meetingsFor,
  nightFor,
  peopleFor,
  tasksFor,
  useStore,
} from '../store';
import { color, hairline, type } from '../theme';
import { MEAL_LABEL, type Domain } from '../types';

type Props = {
  domain: Domain;
  date: string;
  onBack: () => void;
};

/** Everything recorded on one day, for one horizon. */
export function DayDetail({ domain, date, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const heading = dayHeading(date);
  const title = heading === shortDate(date) ? heading : `${heading} · ${shortDate(date)}`;

  return (
    <View style={styles.root}>
      <ScreenHeader title={title} onBack={onBack} compact />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        showsVerticalScrollIndicator={false}
      >
        {domain === 'personal' ? (
          <PersonalDay state={state} date={date} />
        ) : (
          <ProfessionalDay state={state} date={date} />
        )}
      </ScrollView>
    </View>
  );
}

function PersonalDay({ state, date }: { state: ReturnType<typeof useStore>; date: string }) {
  const night = nightFor(state, date);
  const emotions = emotionsFor(state, date);
  const meals = mealsFor(state, date);
  const people = peopleFor(state, date);

  return (
    <>
      <SectionLabel>Sleep</SectionLabel>
      {night ? (
        <Card style={styles.card}>
          <View style={styles.headRow}>
            <View>
              <Text style={type.data}>{night.total.toFixed(1)}h</Text>
              <Text style={styles.caption}>
                {night.bed} → {night.wake}
              </Text>
            </View>
            <View style={styles.alignEnd}>
              <Text style={styles.statValue}>{hoursLabel(night.deep)}</Text>
              <Text style={styles.caption}>{Math.round(deepRatio(night) * 100)}% deep</Text>
            </View>
          </View>
          <View style={styles.chartWrap}>
            <Chronogram night={night} height={200} />
          </View>
        </Card>
      ) : (
        <Card style={styles.pad}>
          <EmptyState>No sleep logged.</EmptyState>
        </Card>
      )}

      <SectionLabel style={styles.gap}>Emotion</SectionLabel>
      {emotions.length === 0 ? (
        <Card style={styles.pad}>
          <EmptyState>No mood recorded.</EmptyState>
        </Card>
      ) : (
        <View style={styles.tagRow}>
          {emotions.map((tag) => (
            <View key={tag} style={styles.tag}>
              <Text style={styles.tagText}>{tag}</Text>
            </View>
          ))}
        </View>
      )}

      <SectionLabel style={styles.gap}>Meals</SectionLabel>
      <Card>
        {meals.length === 0 ? (
          <View style={styles.pad}>
            <EmptyState>No meals logged.</EmptyState>
          </View>
        ) : (
          meals.map((meal, i) => (
            <View key={meal.id} style={[styles.row, i > 0 && styles.divider]}>
              <Text style={styles.rowTime}>{meal.time}</Text>
              <Text style={styles.rowBody}>
                {meal.kind ? `${MEAL_LABEL[meal.kind]} · ${meal.text}` : meal.text}
              </Text>
            </View>
          ))
        )}
      </Card>

      <SectionLabel style={styles.gap}>People</SectionLabel>
      <Card>
        {people.length === 0 ? (
          <View style={styles.pad}>
            <EmptyState>No one new.</EmptyState>
          </View>
        ) : (
          people.map((person, i) => (
            <View key={person.id} style={[styles.row, i > 0 && styles.divider]}>
              <Text style={styles.rowTime}>{person.time}</Text>
              <View style={styles.rowStack}>
                <Text style={styles.rowBody}>{person.name}</Text>
                <Text style={styles.caption} numberOfLines={2}>
                  {person.note}
                </Text>
              </View>
              {person.followedUp && <Text style={styles.check}>✓</Text>}
            </View>
          ))
        )}
      </Card>
    </>
  );
}

function ProfessionalDay({ state, date }: { state: ReturnType<typeof useStore>; date: string }) {
  const meetings = meetingsFor(state, date);
  const tasks = tasksFor(state, date);
  const ideas = ideasFor(state, date);

  return (
    <>
      <SectionLabel>Meetings</SectionLabel>
      <Card>
        {meetings.length === 0 ? (
          <View style={styles.pad}>
            <EmptyState>No meetings.</EmptyState>
          </View>
        ) : (
          meetings.map((meeting, i) => (
            <View key={meeting.id} style={[styles.row, i > 0 && styles.divider]}>
              <Text style={styles.rowTime}>{meeting.time}</Text>
              <Text style={[styles.rowBody, meeting.attended && styles.faded]}>{meeting.title}</Text>
              {meeting.attended && <Text style={styles.check}>✓</Text>}
            </View>
          ))
        )}
      </Card>

      <SectionLabel style={styles.gap}>Tasks</SectionLabel>
      <Card>
        {tasks.length === 0 ? (
          <View style={styles.pad}>
            <EmptyState>No tasks.</EmptyState>
          </View>
        ) : (
          tasks.map((task, i) => (
            <View key={task.id} style={[styles.row, i > 0 && styles.divider]}>
              <Text style={styles.rowTime}>{clockNow(new Date(task.ts))}</Text>
              <Text style={[styles.rowBody, task.done && styles.struck]}>{task.text}</Text>
            </View>
          ))
        )}
      </Card>

      <SectionLabel style={styles.gap}>Ideas</SectionLabel>
      <Card>
        {ideas.length === 0 ? (
          <View style={styles.pad}>
            <EmptyState>No ideas captured.</EmptyState>
          </View>
        ) : (
          ideas.map((idea, i) => (
            <View key={idea.id} style={[styles.row, i > 0 && styles.divider]}>
              <Text style={styles.rowTime}>{clockNow(new Date(idea.ts))}</Text>
              <Text style={[styles.rowBody, styles.mono]}>{idea.text}</Text>
            </View>
          ))
        )}
      </Card>

      <Rule style={styles.footRule} />
      <Text style={styles.total}>
        {meetings.length + tasks.length + ideas.length} entries on this day
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 24 },
  card: { padding: 16 },
  pad: { padding: 16 },
  gap: { marginTop: 36 },
  divider: { borderTopWidth: hairline.borderWidth, borderTopColor: color.muted },

  headRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  alignEnd: { alignItems: 'flex-end' },
  chartWrap: { marginTop: 20 },
  caption: { ...type.dataXs, color: 'rgba(26,29,32,0.45)', marginTop: 4 },
  statValue: { ...type.dataSm },

  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: color.personal,
    borderWidth: hairline.borderWidth,
    borderColor: color.personal,
  },
  tagText: { ...type.label, color: color.textLight },

  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, padding: 16 },
  rowStack: { flex: 1 },
  rowTime: { ...type.dataXs, fontSize: 11, color: 'rgba(26,29,32,0.4)', marginTop: 3 },
  rowBody: { ...type.body, flex: 1 },
  mono: { ...type.dataSm, lineHeight: 22 },
  faded: { color: 'rgba(26,29,32,0.4)' },
  struck: { color: 'rgba(26,29,32,0.4)', textDecorationLine: 'line-through' },
  check: { ...type.dataXs, color: 'rgba(26,29,32,0.35)', marginTop: 3 },

  footRule: { marginTop: 36 },
  total: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.35)', marginTop: 14 },
});
