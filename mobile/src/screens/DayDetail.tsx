import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chronogram } from '../components/Chronogram';
import { Card, EmptyState, Rule, SectionLabel } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { emotionLabel } from '../lib/emotion';
import { withEnergyFaces } from '../lib/energy';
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
import { color, hairline, layout, type } from '../theme';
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
              <Text style={type.metric}>{night.total.toFixed(1)}h</Text>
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
              <Text style={styles.tagText}>{emotionLabel(tag)}</Text>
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
              {/* The entry, and under it whatever was added by hand after the
                  fact — the same shape a person's note already reads in, and
                  for the same reason: it is about the record rather than part
                  of it. See `Idea.aside`. */}
              <View style={styles.rowStack}>
                <Text style={styles.rowBody}>
                  {meal.kind ? `${MEAL_LABEL[meal.kind]} · ${meal.text}` : meal.text}
                </Text>
                {!!meal.aside && <Text style={styles.caption}>{meal.aside}</Text>}
              </View>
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
                {!!person.aside && <Text style={styles.caption}>{person.aside}</Text>}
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
              <View style={styles.rowStack}>
                <Text style={[styles.rowBody, meeting.attended && styles.faded]}>
                  {meeting.title}
                </Text>
                {!!meeting.aside && <Text style={styles.caption}>{meeting.aside}</Text>}
              </View>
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
              <View style={styles.rowStack}>
                <Text style={[styles.rowBody, task.done && styles.struck]}>{task.text}</Text>
                {!!task.aside && <Text style={styles.caption}>{task.aside}</Text>}
              </View>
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
              <View style={styles.rowStack}>
                {/* Read the same way the timeline reads it — an energy answer
                    is a face here too, or the same record says two things on
                    two pages. See `withEnergyFaces`. */}
                <Text style={[styles.rowBody, styles.mono]}>
                  {withEnergyFaces(state, idea.text)}
                </Text>
                {!!idea.aside && <Text style={styles.caption}>{idea.aside}</Text>}
              </View>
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
  root: { flex: 1, backgroundColor: color.surface },
  scroll: { flex: 1 },
  content: { paddingHorizontal: layout.pageGutter, paddingTop: layout.pageTop },
  card: { padding: 16 },
  pad: { padding: 16 },
  gap: { marginTop: 36 },
  divider: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },

  headRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  alignEnd: { alignItems: 'flex-end' },
  chartWrap: { marginTop: 20 },
  caption: { ...type.small, color: color.inkSoft, marginTop: 4 },
  statValue: { ...type.body },

  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: color.primary,
    borderWidth: hairline.borderWidth,
    borderColor: color.primary,
  },
  tagText: { ...type.eyebrow, color: color.onAccent },

  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, padding: 16 },
  rowStack: { flex: 1 },
  rowTime: { ...type.small, color: color.inkSoft, marginTop: 3 },
  rowBody: { ...type.body, flex: 1 },
  mono: { ...type.body, lineHeight: 22 },
  faded: { color: color.inkSoft },
  struck: { color: color.inkSoft, textDecorationLine: 'line-through' },
  check: { ...type.small, color: color.inkSoft, marginTop: 3 },

  footRule: { marginTop: 36 },
  total: { ...type.eyebrow, color: color.inkSoft, marginTop: 14 },
});
