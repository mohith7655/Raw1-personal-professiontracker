import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { DestinationRows, type Destination } from '../components/Destinations';
import { Triggers } from '../components/Triggers';
import { Card } from '../components/ui';
import { useFloatingChromeScroll } from '../components/FloatingChrome';
import { agoLabel, hoursLabel } from '../lib/date';
import { emotionLabel } from '../lib/emotion';
import { mentioned } from '../lib/mentions';
import { pendingPrompts } from '../lib/prompts';
import { armFollowUp, cancelFollowUp } from '../notify';
import { toast } from '../components/Toast';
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
import { color, font, radius, type } from '../theme';
import { MEAL_LABEL, type Night } from '../types';

type Props = {
  onCheckIn: () => void;
  onOpenAccount: () => void;
  /** The screens the tab bar has no room for, listed at the foot of the page. */
  onOpen: (destination: Destination) => void;
};

/**
 * Personal Horizon — the day's wellbeing, and the one question still open.
 *
 * The four metric cards are always present, so the shape of the screen is the
 * same at 6am as at midnight and a measure is never missed for having been
 * absent. An unrecorded quantity reads 0; a rate that cannot truthfully be
 * zero reads as a dash instead.
 *
 * The sync mark carries the difference between the two kinds of zero. A card
 * showing 0 with the mark is the watch reporting nothing happened; the same 0
 * without it is nobody having looked.
 */
export function PersonalDashboard({ onCheckIn, onOpenAccount, onOpen }: Props) {
  const { onScroll } = useFloatingChromeScroll();
  const state = useStore();

  const night = todayNight(state);
  const body = todayMetrics(state);
  const emotions = todayEmotions(state);
  const meals = todayMeals(state);
  const people = todayPeople(state);
  const due = dueFollowUps(state);
  /**
   * Who the journal has been writing about but never logged — see `mentioned`.
   *
   * The section was one question's answers and nothing else, and that question
   * is asked once a day and almost never answered. The names were all in the
   * meetings and the tasks the whole time.
   */
  const names = React.useMemo(() => mentioned(state), [state]);
  const sync = state.sleepSync;

  // The check-in engine decides what is worth asking; the dashboard reports how
  // many are open rather than putting one of them on the page.
  const asking = pendingPrompts(state);

  const lastMeal = meals[meals.length - 1];
  const metrics: {
    key: string;
    label: string;
    value: string;
    icon: React.ReactNode;
    synced?: boolean;
    done?: boolean;
    quiet?: boolean;
  }[] = [
    {
      key: 'mood',
      // A mood has no zero, so an unset one is a dash rather than a number.
      label: 'Mood',
      value: emotions.length ? emotions.map(emotionLabel).join(', ') : '—',
      icon: <FaceIcon />,
      quiet: emotions.length === 0,
    },
    {
      key: 'steps',
      label: 'Steps',
      value: (body?.steps ?? 0).toLocaleString(),
      icon: <WalkIcon />,
      synced: body?.steps !== undefined,
      quiet: body?.steps === undefined,
    },
    {
      key: 'meals',
      label: 'Meals',
      value: lastMeal
        ? lastMeal.kind
          ? `${MEAL_LABEL[lastMeal.kind]} logged`
          : lastMeal.text
        : 'None yet',
      icon: <MealIcon />,
      done: !!lastMeal,
      quiet: !lastMeal,
    },
  ];

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
    >
      {/* Only once the watch has actually handed something over. */}
      {sync.enabled && sync.lastAt !== null && (
        <Pressable onPress={onOpenAccount} style={styles.syncBar} accessibilityRole="button">
          <Svg width={12} height={12} viewBox="0 0 24 24">
            <Path
              d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4"
              stroke={color.inkSoft}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
          <Text style={styles.syncText}>Samsung Health · last synced {relative(sync.lastAt)}</Text>
        </Pressable>
      )}

      {/* The rail and the week moved to the Timeline tab, where the day being
          shown can actually be changed. What is left here is this day's
          wellbeing, with one line saying what the check-in still wants. */}
      {asking.length > 0 && (
        <Pressable onPress={onCheckIn} style={styles.asking} accessibilityRole="button">
          <Text style={styles.askingText}>
            {asking.length} {asking.length === 1 ? 'question' : 'questions'} waiting
          </Text>
          <Text style={styles.askingGo}>Check in</Text>
        </Pressable>
      )}

      <SleepCard night={night} />

      <View style={styles.grid}>
        {metrics.map((m) => (
          <Card key={m.key} style={styles.metric}>
            <View style={styles.metricHead}>
              <View style={styles.metricLabel}>
                {m.icon}
                <Text style={type.eyebrow}>{m.label}</Text>
              </View>
              {m.synced && <SyncMark />}
              {m.done && <CheckMark />}
            </View>
            <Text
              style={[
                m.key === 'meals' && !m.quiet ? styles.metricText : type.metricSm,
                // Nothing recorded yet: the figure is a placeholder holding the
                // card's shape, and should not read as loudly as a real one.
                m.quiet && styles.metricQuiet,
              ]}
              numberOfLines={2}
            >
              {m.value}
            </Text>
          </Card>
        ))}
      </View>

      {(due.length > 0 || people.length > 0 || names.length > 0) && (
        <>
          <Text style={styles.sectionLabel}>People met</Text>

          {/* Due follow-ups lead: they are the only rows with a deadline. */}
          {due.map((person) => (
            <Card key={person.id} style={styles.person}>
              <Avatar name={person.name} tone="due" />
              <View style={styles.personText}>
                <Text style={styles.personName}>{person.name}</Text>
                <Text style={type.small} numberOfLines={1}>
                  Met {agoLabel(person.date)}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  void cancelFollowUp(person.reminderId);
                  actions.closeFollowUp(person.id, true);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Mark ${person.name} as followed up`}
              >
                <Text style={styles.action}>Follow up</Text>
              </Pressable>
            </Card>
          ))}

          {people.map((person) => (
            <Card key={person.id} style={styles.person}>
              <Avatar name={person.name} />
              <View style={styles.personText}>
                <Text style={styles.personName}>{person.name}</Text>
                <Text style={type.small} numberOfLines={1}>
                  {person.note || person.time}
                </Text>
              </View>
              <Pressable
                onPress={onCheckIn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Add a note about ${person.name}`}
              >
                <Text style={styles.action}>Add note</Text>
              </Pressable>
            </Card>
          ))}

          {/* Names the journal has been writing about and never logged.
              Offered rather than filed: a name pulled out of a sentence is a
              guess about that sentence, and this is the wrong side of the app
              to be minting records on a guess. See `mentioned`. */}
          {names.length > 0 && (
            <>
              <Text style={styles.mentionHead}>Named in your entries</Text>
              {names.map((mention) => (
                <Card key={mention.name.toLowerCase()} style={styles.person}>
                  <Avatar name={mention.name} />
                  <View style={styles.personText}>
                    <Text style={styles.personName}>{mention.name}</Text>
                    <Text style={type.small} numberOfLines={1}>
                      {mention.kind} · {mention.from}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      const person = actions.addPerson(`Met ${mention.name}`);
                      void armFollowUp(person);
                      toast(`${mention.name} added to your people.`);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Keep ${mention.name} as someone you know`}
                  >
                    <Text style={styles.action}>Keep</Text>
                  </Pressable>
                </Card>
              ))}
            </>
          )}
        </>
      )}

      {/* What raises questions, and when. Above "everything else" because it
          is the day's own machinery rather than another screen to visit.

          It leads to Questions rather than to Triggers: a trigger is
          made and attached where the question is written, and this list would
          otherwise offer "Set one up" and open a screen that cannot. */}
      <Triggers onManage={() => onOpen('questions')} />

      {/* The rest of the app, in the open. These used to live behind the
          hamburger only, which meant the month grid and the sleep charts were
          a sheet away from the page they belong to. */}
      <Text style={styles.sectionLabel}>Everything else</Text>
      <Card style={styles.destinations}>
        <DestinationRows onSelect={onOpen} />
      </Card>
    </ScrollView>
  );
}

/**
 * Last night, in full: when you went down, when you got up, and how long it
 * came to.
 *
 * It was one tile in the 2x2 grid showing hours alone, which is the least
 * useful third of what the app already knows about a night — the two clock
 * times are what you actually compare between days, and they were only visible
 * by opening Sleep insights. A bed rather than a moon, because the card is
 * about the night's shape, not the time of day.
 */
function SleepCard({ night }: { night: Night | undefined }) {
  return (
    <Card style={styles.sleepCard}>
      <View style={styles.sleepHead}>
        <View style={styles.metricLabel}>
          <BedIcon />
          <Text style={type.eyebrow}>Sleep</Text>
        </View>
        {night?.source === 'health' && <SyncMark />}
      </View>

      <View style={styles.sleepBody}>
        <Text style={[styles.sleepHours, !night && styles.metricQuiet]}>
          {hoursLabel(night?.total ?? 0)}
        </Text>
        {night ? (
          <View style={styles.sleepClock}>
            <SleepStat label="Bed" value={night.bed} />
            <View style={styles.sleepDivider} />
            <SleepStat label="Woke" value={night.wake} />
          </View>
        ) : (
          <Text style={styles.sleepBlank}>No night recorded yet</Text>
        )}
      </View>
    </Card>
  );
}

function SleepStat({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Text style={styles.sleepStatLabel}>{label}</Text>
      <Text style={styles.sleepStatValue}>{value}</Text>
    </View>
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

/** Marks a figure the watch supplied rather than a person. */
const SyncMark = () => (
  <Svg width={12} height={12} viewBox="0 0 24 24">
    <Path
      d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4"
      stroke={color.inkFaint}
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </Svg>
);

const CheckMark = () => (
  <Svg width={13} height={13} viewBox="0 0 24 24">
    <Circle cx={12} cy={12} r={9.5} stroke={color.secondary} strokeWidth={1.8} fill="none" />
    <Path
      d="M8 12.4l2.8 2.8L16 9.6"
      stroke={color.secondary}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </Svg>
);

const BedIcon = () => (
  <Svg width={14} height={14} viewBox="0 0 24 24">
    <Path
      d="M3 18v-7m0 4h18v3m0-3a3 3 0 0 0-3-3h-7v3"
      stroke={color.sleep}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
    <Circle cx={7} cy={12.5} r={1.8} stroke={color.sleep} strokeWidth={1.9} fill="none" />
  </Svg>
);

const MoonIcon = () => (
  <Svg width={13} height={13} viewBox="0 0 24 24">
    <Path
      d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.4 8.4 0 1 0 20 14.2z"
      stroke={color.sleep}
      strokeWidth={1.9}
      strokeLinejoin="round"
      fill="none"
    />
  </Svg>
);

const FaceIcon = () => (
  <Svg width={13} height={13} viewBox="0 0 24 24">
    <Circle cx={12} cy={12} r={9} stroke={color.primary} strokeWidth={1.9} fill="none" />
    <Circle cx={9.2} cy={10} r={1} fill={color.primary} />
    <Circle cx={14.8} cy={10} r={1} fill={color.primary} />
    <Path
      d="M8.6 14.6a4.4 4.4 0 0 0 6.8 0"
      stroke={color.primary}
      strokeWidth={1.9}
      strokeLinecap="round"
      fill="none"
    />
  </Svg>
);

const WalkIcon = () => (
  <Svg width={13} height={13} viewBox="0 0 24 24">
    <Circle cx={13} cy={4.4} r={1.9} fill={color.primary} />
    <Path
      d="M9 21l2.4-5.6 1-4.4 3.6 2 1.6 3.4M9.4 11.2l3-2.4 2.6 1 2.4 1.4"
      stroke={color.primary}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </Svg>
);

const MealIcon = () => (
  <Svg width={13} height={13} viewBox="0 0 24 24">
    <Path
      d="M6 3v8a2.5 2.5 0 0 0 5 0V3M8.5 11v10M17 3c-1.7 1.2-2.5 3-2.5 5.5S15.3 12 17 12.5V21"
      stroke={color.warn}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </Svg>
);

function relative(at: number): string {
  const mins = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: color.surface },
  content: { padding: 16, gap: 12, paddingBottom: 120 },

  syncBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: color.sunken,
    borderRadius: radius.md,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  asking: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: color.primaryFixed,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  askingText: { ...type.body, fontFamily: font.medium, fontSize: 14 },
  askingGo: { ...type.small, fontFamily: font.semibold, fontSize: 12, color: color.primary },

  syncText: { ...type.small, fontSize: 12.5 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metric: { width: '48%', flexGrow: 1, padding: 14, gap: 8, minHeight: 92 },
  metricHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  metricLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metricText: { ...type.body, fontFamily: font.semibold, color: color.warn },
  metricQuiet: { color: color.inkFaint },

  sleepCard: { padding: 14, gap: 10 },
  sleepHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sleepBody: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  sleepHours: { fontFamily: font.bold, fontSize: 30, lineHeight: 34, color: color.ink },
  sleepClock: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  sleepDivider: { width: 1, height: 24, backgroundColor: color.line },
  sleepStatLabel: { ...type.small, fontSize: 10.5, color: color.inkFaint },
  sleepStatValue: { ...type.body, fontFamily: font.semibold, fontSize: 15 },
  sleepBlank: { ...type.small, color: color.inkFaint, paddingBottom: 4 },

  /** The derived half of the section, kept apart from the recorded half. */
  mentionHead: { ...type.eyebrow, fontSize: 10, color: color.inkFaint, marginTop: 10 },
  sectionLabel: { ...type.eyebrow, marginTop: 8 },
  destinations: { paddingHorizontal: 16, paddingVertical: 2 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  personText: { flex: 1 },
  personName: { ...type.body, fontFamily: font.semibold },
  action: { ...type.body, fontSize: 14, fontFamily: font.semibold, color: color.primary },

  avatar: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: color.sunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarDue: { backgroundColor: color.overdueFixed },
  avatarText: { fontFamily: font.semibold, fontSize: 14, color: color.inkSoft },
  avatarTextDue: { color: color.dangerInk },
});
