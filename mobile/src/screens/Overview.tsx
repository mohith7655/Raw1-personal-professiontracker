import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Account } from '../auth';
import { MealClock, SleepChart } from '../components/charts';
import { fromMinutes, hoursLabel, todayLabel } from '../lib/date';
import { pendingPrompts } from '../lib/prompts';
import { mealStats, RANGE_LABEL, rangeDays, sleepStats, type Range } from '../lib/range';
import {
  dueFollowUps,
  openFollowUps,
  todayEmotions,
  todayMeals,
  todayMeetings,
  todayNight,
  todayPeople,
  useStore,
} from '../store';
import { color, hairline, type } from '../theme';
import type { Domain } from '../types';

type Props = {
  account: Account;
  onOpen: (domain: Domain) => void;
  onCapture: () => void;
  onOpenAccount: () => void;
  onOpenTimeline: () => void;
  onOpenCalendar: (domain: Domain) => void;
  onOpenQuestions: () => void;
  onCheckIn: () => void;
  loading: boolean;
};

/**
 * Everything, on one page.
 *
 * This is the app's front door, and it is deliberately a page of information
 * rather than a set of tiles to tap: today's record read top to bottom, then
 * the same record widened to a week or a month, where the only two things worth
 * drawing — when you slept and when you ate — are drawn.
 *
 * Nothing here is a card, a gradient, or a control that hides what it does.
 * Rows are label-and-value, sections are separated by a rule, and the ways
 * further in are a plain list at the bottom, which is where they belong once
 * the information they used to introduce is already on the page.
 */
export function Overview({
  account,
  onOpen,
  onCapture,
  onOpenAccount,
  onOpenTimeline,
  onOpenCalendar,
  onOpenQuestions,
  onCheckIn,
  loading,
}: Props) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const [range, setRange] = React.useState<Range>('week');

  const days = React.useMemo(() => rangeDays(range), [range]);
  const sleep = React.useMemo(() => sleepStats(state, days), [state, days]);
  const meals = React.useMemo(() => mealStats(state, days), [state, days]);

  const night = todayNight(state);
  const emotions = todayEmotions(state);
  const todaysMeals = todayMeals(state);
  const meetings = todayMeetings(state);
  const nextMeeting = meetings.find((m) => !m.attended);
  const people = todayPeople(state);
  const due = dueFollowUps(state).length;
  const open = openFollowUps(state).length;
  const doneTasks = state.tasks.filter((t) => t.done).length;
  const asking = pendingPrompts(state).length;

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 40 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.head}>
          <Text style={[type.label, styles.stamp]}>{todayLabel()}</Text>
          <Pressable onPress={onOpenAccount} hitSlop={10} accessibilityLabel="Account">
            <Text style={styles.headLink}>{account.email ?? 'Account'}</Text>
          </Pressable>
        </View>

        {loading ? (
          <Text style={styles.empty}>Opening the journal…</Text>
        ) : (
          <>
            <View style={styles.actions}>
              <Action label="Capture" onPress={onCapture} lead />
              <Action label={asking > 0 ? `Check in · ${asking}` : 'Check in'} onPress={onCheckIn} />
            </View>

            <Section title="Today" />
            <Row
              label="Sleep"
              value={
                night
                  ? `${hoursLabel(night.total)} · ${hoursLabel(night.deep)} deep · ${night.bed}–${night.wake}`
                  : 'Not recorded'
              }
            />
            <Row label="Mood" value={emotions.length ? emotions.join(', ') : 'Not recorded'} />
            <Row
              label="Meals"
              value={
                todaysMeals.length
                  ? todaysMeals.map((m) => `${m.time} ${m.text}`).join(' · ')
                  : 'None logged'
              }
            />
            <Row
              label="People"
              value={
                people.length === 0 && open === 0
                  ? 'Nobody new'
                  : [
                      people.length ? `${people.length} met today` : null,
                      due ? `${due} follow-up${due === 1 ? '' : 's'} due` : null,
                      open ? `${open} scheduled` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')
              }
            />
            <Row label="Tasks" value={`${doneTasks} of ${state.tasks.length} done`} />
            <Row
              label="Meetings"
              value={
                meetings.length === 0
                  ? 'Nothing scheduled'
                  : nextMeeting
                    ? `${meetings.length} · next ${nextMeeting.time} ${nextMeeting.title}`
                    : `${meetings.length} · all attended`
              }
            />

            <View style={styles.rangeRow}>
              <Section title="Over time" flush />
              <View style={styles.toggle}>
                {(['week', 'month'] as Range[]).map((option) => (
                  <Pressable
                    key={option}
                    onPress={() => setRange(option)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: range === option }}
                    style={[styles.toggleBtn, range === option && styles.toggleBtnOn]}
                  >
                    <Text style={[styles.toggleText, range === option && styles.toggleTextOn]}>
                      {RANGE_LABEL[option]}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <Text style={styles.chartTitle}>Sleep</Text>
            {sleep.nights === 0 ? (
              <Text style={styles.empty}>No nights recorded in this window.</Text>
            ) : (
              <>
                <Text style={styles.chartLead}>
                  {sleep.meanTotal.toFixed(1)}h mean · {sleep.meanDeep.toFixed(1)}h deep ·{' '}
                  {sleep.nights} of {days.length} nights
                </Text>
                {sleep.meanBed !== null && sleep.meanWake !== null && (
                  <Text style={styles.chartNote}>
                    Usually asleep {fromMinutes(sleep.meanBed)}, up {fromMinutes(sleep.meanWake)}
                  </Text>
                )}
                <SleepChart series={sleep.series} meanTotal={sleep.meanTotal} />
              </>
            )}

            <Text style={[styles.chartTitle, styles.chartGap]}>Eating</Text>
            {meals.count === 0 ? (
              <Text style={styles.empty}>No meals logged in this window.</Text>
            ) : (
              <>
                <Text style={styles.chartLead}>
                  {meals.perDay.toFixed(1)} a day · {meals.count} across {meals.daysWithMeals} of{' '}
                  {days.length} days
                </Text>
                {meals.meanFirst !== null && meals.latest !== null && (
                  <Text style={styles.chartNote}>
                    First meal usually {fromMinutes(meals.meanFirst)} · latest{' '}
                    {fromMinutes(meals.latest)}
                  </Text>
                )}
                <MealClock points={meals.points} days={days} />
              </>
            )}

            <Section title="Elsewhere" />
            <Link label="Personal" onPress={() => onOpen('personal')} />
            <Link label="Professional" onPress={() => onOpen('professional')} />
            <Link label="Month" onPress={() => onOpenCalendar('personal')} />
            <Link label="Timeline" onPress={onOpenTimeline} />
            <Link label="Questions & reminders" onPress={onOpenQuestions} />
            <Link label="Account" onPress={onOpenAccount} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Section({ title, flush }: { title: string; flush?: boolean }) {
  return (
    <Text style={[type.label, styles.section, flush && styles.sectionFlush]}>{title}</Text>
  );
}

/** Label left, value right, wrapping under itself when the value is long. */
function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.link}>
      <Text style={styles.linkText}>{label}</Text>
      <Text style={styles.linkArrow}>→</Text>
    </Pressable>
  );
}

function Action({ label, onPress, lead }: { label: string; onPress: () => void; lead?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.action, lead && styles.actionLead]}
    >
      <Text style={[styles.actionText, lead && styles.actionTextLead]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16 },

  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stamp: { fontSize: 10, color: 'rgba(26,29,32,0.45)' },
  headLink: { ...type.dataXs, fontSize: 11, color: 'rgba(26,29,32,0.45)' },

  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  action: {
    flex: 1,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    paddingVertical: 14,
    alignItems: 'center',
  },
  actionLead: { backgroundColor: color.primary, borderColor: color.primary },
  actionText: { ...type.button, color: color.textDark },
  actionTextLead: { color: color.textLight },

  section: {
    fontSize: 10,
    color: 'rgba(26,29,32,0.45)',
    marginTop: 40,
    paddingBottom: 10,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  sectionFlush: { marginTop: 0, flex: 1, borderBottomWidth: 0, paddingBottom: 0 },

  // The range control sits on the section's own line, so switching week to
  // month never scrolls the charts out from under the finger doing it.
  rangeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 40,
    paddingBottom: 10,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  toggle: { flexDirection: 'row' },
  toggleBtn: {
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    paddingVertical: 6,
    paddingHorizontal: 14,
    marginLeft: -1,
  },
  toggleBtnOn: { backgroundColor: color.primary, borderColor: color.primary },
  toggleText: { ...type.label, fontSize: 9, color: 'rgba(26,29,32,0.55)' },
  toggleTextOn: { color: color.textLight },

  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
    paddingVertical: 12,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: 'rgba(209,211,208,0.5)',
  },
  rowLabel: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.4)', width: 76, paddingTop: 3 },
  rowValue: { ...type.body, fontSize: 15, lineHeight: 22, flex: 1 },

  chartTitle: { ...type.h3, fontSize: 22, marginTop: 28 },
  chartGap: { marginTop: 40 },
  chartLead: { ...type.dataSm, fontSize: 13, marginTop: 8, marginBottom: 4 },
  chartNote: { ...type.body, fontSize: 13, color: 'rgba(26,29,32,0.55)', marginBottom: 14 },
  empty: { ...type.body, fontSize: 14, color: 'rgba(26,29,32,0.45)', marginTop: 12 },

  link: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: 'rgba(209,211,208,0.5)',
  },
  linkText: { ...type.body, fontSize: 15 },
  linkArrow: { ...type.body, fontSize: 15, color: 'rgba(26,29,32,0.4)' },
});
