import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Account } from '../auth';
import { MealClock, SleepChart } from '../components/charts';
import { DayTable } from '../components/DayTable';
import { agoLabel, fromMinutes, hoursLabel, todayLabel } from '../lib/date';
import { emotionLabel } from '../lib/emotion';
import { pendingPrompts } from '../lib/prompts';
import { mealStats, RANGE_LABEL, rangeDays, sleepStats, type Range } from '../lib/range';
import { cancelFollowUp } from '../notify';
import {
  actions,
  dueFollowUps,
  openFollowUps,
  todayEmotions,
  todayMeals,
  todayMeetings,
  todayMetrics,
  todayNight,
  todayPeople,
  useStore,
} from '../store';
import { color, hairline, radius, type } from '../theme';
import type { Domain } from '../types';

type Props = {
  account: Account;
  onOpen: (domain: Domain) => void;
  onCapture: () => void;
  onOpenAccount: () => void;
  onOpenTimeline: () => void;
  onOpenCalendar: (domain: Domain) => void;
  onOpenQuestions: () => void;
  onOpenDay: (date: string) => void;
  onCheckIn: () => void;
  loading: boolean;
};

/**
 * Everything, on one page.
 *
 * The rule this page is built on: if something can be read here it is read
 * here, and if something takes one tap that tap is here. Meals, meetings,
 * tasks and follow-ups are listed in full rather than counted, and the three
 * things you actually do with them — tick a task, mark a meeting attended,
 * close a follow-up — happen in the row itself. Nothing on this page exists to
 * introduce a screen that would only say the same thing again.
 *
 * Plain type, black on white, one grey. No cards, no gradients, no icon
 * standing in for a word.
 */
export function Overview({
  account,
  onOpen,
  onCapture,
  onOpenAccount,
  onOpenTimeline,
  onOpenCalendar,
  onOpenQuestions,
  onOpenDay,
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
  const body = todayMetrics(state);
  const emotions = todayEmotions(state);
  const todaysMeals = todayMeals(state);
  const meetings = todayMeetings(state);
  const people = todayPeople(state);
  const due = dueFollowUps(state);
  const open = openFollowUps(state);
  // Open work first — a task already ticked has nothing left to ask of you.
  const tasks = React.useMemo(
    () => [...state.tasks].sort((a, b) => Number(a.done) - Number(b.done)),
    [state.tasks],
  );
  const asking = pendingPrompts(state).length;

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 40 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.head}>
          <Text style={styles.stamp}>{todayLabel()}</Text>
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
              <Action label={asking > 0 ? `Check in (${asking})` : 'Check in'} onPress={onCheckIn} />
            </View>

            <Section title="Today" />

            <Block label="Sleep">
              {night ? (
                <>
                  <Text style={styles.value}>{hoursLabel(night.total)}</Text>
                  <Text style={styles.sub}>
                    {hoursLabel(night.deep)} deep · asleep {night.bed}, up {night.wake}
                  </Text>
                </>
              ) : (
                <Text style={styles.none}>Not recorded</Text>
              )}
            </Block>

            {/* What the watch measured, as opposed to what you told the app.
                Absent entirely until Health Connect has been connected, so an
                unconnected phone shows no row of dashes pretending to be data. */}
            {body && (
              <Block label="Body">
                <View style={styles.statRow}>
                  {body.steps !== undefined && <Stat label="Steps" value={body.steps.toLocaleString()} />}
                  {body.distance !== undefined && (
                    <Stat label="Distance" value={`${(body.distance / 1000).toFixed(1)} km`} />
                  )}
                  {body.activeCalories !== undefined && (
                    <Stat label="Active" value={`${body.activeCalories} kcal`} />
                  )}
                  {body.restingHr !== undefined && <Stat label="Resting HR" value={`${body.restingHr}`} />}
                  {body.hrv !== undefined && <Stat label="HRV" value={`${body.hrv} ms`} />}
                  {body.exerciseMinutes !== undefined && (
                    <Stat label="Exercise" value={`${body.exerciseMinutes} min`} />
                  )}
                </View>
                {body.breaks && body.breaks.length > 0 && (
                  <Text style={styles.sub}>
                    {body.breaks.length} break{body.breaks.length === 1 ? '' : 's'} ·{' '}
                    {body.breaks.map((b) => `${b.start}–${b.end}`).join(', ')}
                  </Text>
                )}
              </Block>
            )}

            <Block label="Mood">
              {emotions.length ? (
                <Text style={styles.value}>{emotions.map(emotionLabel).join(', ')}</Text>
              ) : (
                <Text style={styles.none}>Not recorded</Text>
              )}
            </Block>

            <Block label="Meals" count={todaysMeals.length}>
              {todaysMeals.length === 0 ? (
                <Text style={styles.none}>None logged</Text>
              ) : (
                todaysMeals.map((meal) => (
                  <View key={meal.id} style={styles.line}>
                    <Text style={styles.time}>{meal.time}</Text>
                    <Text style={styles.lineText}>{meal.text}</Text>
                  </View>
                ))
              )}
            </Block>

            {/* Tap to tick. The full log is still on the Professional screen,
                but a task you can see is a task you should be able to close. */}
            <Block
              label="Tasks"
              count={tasks.length ? `${tasks.filter((t) => t.done).length}/${tasks.length}` : 0}
            >
              {tasks.length === 0 ? (
                <Text style={styles.none}>Nothing queued</Text>
              ) : (
                tasks.map((task) => (
                  <Pressable
                    key={task.id}
                    onPress={() => actions.toggleTask(task.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: task.done }}
                    style={styles.line}
                  >
                    <Text style={styles.tick}>{task.done ? '✓' : '○'}</Text>
                    <Text style={[styles.lineText, task.done && styles.lineDone]}>{task.text}</Text>
                  </Pressable>
                ))
              )}
            </Block>

            <Block label="Meetings" count={meetings.length}>
              {meetings.length === 0 ? (
                <Text style={styles.none}>Nothing scheduled</Text>
              ) : (
                meetings.map((meeting) => (
                  <Pressable
                    key={meeting.id}
                    onPress={() => {
                      if (!meeting.attended) actions.markAttended(meeting.id);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={
                      meeting.attended
                        ? `${meeting.title}, attended`
                        : `Mark ${meeting.title} attended`
                    }
                    style={styles.line}
                  >
                    <Text style={styles.time}>{meeting.time}</Text>
                    <Text style={[styles.lineText, meeting.attended && styles.lineDone]}>
                      {meeting.title}
                    </Text>
                    {!meeting.attended && <Text style={styles.hint}>Tap when done</Text>}
                  </Pressable>
                ))
              )}
            </Block>

            <Block label="People" count={people.length + due.length}>
              {people.length === 0 && due.length === 0 && open.length === 0 ? (
                <Text style={styles.none}>Nobody new</Text>
              ) : (
                <>
                  {people.map((person) => (
                    <View key={person.id} style={styles.line}>
                      <Text style={styles.time}>{person.time}</Text>
                      <Text style={styles.lineText} numberOfLines={2}>
                        {person.name} — {person.note}
                      </Text>
                    </View>
                  ))}
                  {due.map((person) => (
                    <Pressable
                      key={person.id}
                      onPress={() => {
                        void cancelFollowUp(person.reminderId);
                        actions.closeFollowUp(person.id, true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Mark ${person.name} as followed up`}
                      style={styles.line}
                    >
                      <Text style={styles.tick}>○</Text>
                      <Text style={styles.lineText}>
                        Follow up with {person.name} — met {agoLabel(person.date)}
                      </Text>
                      <Text style={styles.hint}>Tap when done</Text>
                    </Pressable>
                  ))}
                  {open.length > 0 && (
                    <Text style={styles.sub}>
                      {open.length} more follow-up{open.length === 1 ? '' : 's'} scheduled
                    </Text>
                  )}
                </>
              )}
            </Block>

            <Section title="By date" />
            <DayTable onOpenDay={onOpenDay} />

            <View style={styles.rangeRow}>
              <Text style={styles.sectionText}>Over time</Text>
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
                  {sleep.meanTotal.toFixed(1)}h a night on average, {sleep.meanDeep.toFixed(1)}h of
                  it deep. {sleep.nights} of {days.length} nights recorded.
                </Text>
                {sleep.meanBed !== null && sleep.meanWake !== null && (
                  <Text style={styles.chartNote}>
                    Usually asleep {fromMinutes(sleep.meanBed)}, up {fromMinutes(sleep.meanWake)}.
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
                  {meals.perDay.toFixed(1)} meals a day — {meals.count} across{' '}
                  {meals.daysWithMeals} of {days.length} days.
                </Text>
                {meals.meanFirst !== null && meals.latest !== null && (
                  <Text style={styles.chartNote}>
                    First meal usually {fromMinutes(meals.meanFirst)}, latest{' '}
                    {fromMinutes(meals.latest)}.
                  </Text>
                )}
                <MealClock points={meals.points} days={days} />
              </>
            )}

            <Section title="More" />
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

function Section({ title }: { title: string }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionText}>{title}</Text>
    </View>
  );
}

/**
 * A named block of today's record: the name on its own line, the entries at
 * full width under it. The label used to sit in a narrow left column, which
 * left the data half a screen wide and wrapped every meal onto three lines.
 */
function Block({
  label,
  count,
  children,
}: {
  label: string;
  count?: number | string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.block}>
      <View style={styles.blockHead}>
        <Text style={styles.blockLabel}>{label}</Text>
        {!!count && <Text style={styles.blockCount}>{count}</Text>}
      </View>
      {children}
    </View>
  );
}

/** One measured number and what it is. Wraps into a grid as they accumulate. */
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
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
  stamp: { ...type.label, color: color.textMuted },
  headLink: { ...type.dataXs, color: color.textMuted },

  actions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  action: {
    flex: 1,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
  },
  actionLead: { backgroundColor: color.primary, borderColor: color.primary },
  actionText: { ...type.button, color: color.textDark },
  actionTextLead: { color: color.textLight },

  section: {
    marginTop: 32,
    paddingBottom: 8,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  sectionText: { ...type.h3, flex: 1 },

  // The range control sits on the section's own line, so switching week to
  // month never scrolls the charts out from under the finger doing it.
  rangeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 32,
    paddingBottom: 8,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  toggle: { flexDirection: 'row' },
  toggleBtn: {
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginLeft: -1,
  },
  toggleBtnOn: { backgroundColor: color.primary, borderColor: color.primary },
  toggleText: { ...type.label, color: color.textMuted },
  toggleTextOn: { color: color.textLight },

  block: {
    paddingVertical: 14,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  blockHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  blockLabel: { ...type.label },
  blockCount: { ...type.label },

  statRow: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, marginTop: 10 },
  stat: { width: '33.33%' },
  statValue: { ...type.body, fontWeight: '600' },
  statLabel: { ...type.dataXs, marginTop: 2 },

  value: { ...type.body, marginTop: 6 },
  sub: { ...type.dataXs, marginTop: 6 },
  none: { ...type.body, color: color.textMuted, marginTop: 6 },

  // One entry: a time or a tick, then the text. The padding and the line
  // height add up to a real tap target without a box drawn round it.
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 8 },
  time: { ...type.dataXs, width: 46, paddingTop: 2 },
  tick: { ...type.body, color: color.textMuted, width: 46 },
  lineText: { ...type.body, flex: 1 },
  lineDone: { color: color.textMuted, textDecorationLine: 'line-through' },
  hint: { ...type.dataXs, paddingTop: 2 },

  chartTitle: { ...type.h3, marginTop: 24 },
  chartGap: { marginTop: 36 },
  chartLead: { ...type.body, marginTop: 8 },
  chartNote: { ...type.body, color: color.textMuted, marginTop: 4, marginBottom: 14 },
  empty: { ...type.body, color: color.textMuted, marginTop: 12 },

  link: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  linkText: { ...type.body },
  linkArrow: { ...type.body, color: color.textMuted },
});
