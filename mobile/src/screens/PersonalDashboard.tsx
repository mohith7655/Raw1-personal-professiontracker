import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { Destination } from '../components/Destinations';
import { HealthStatus } from '../components/HealthStatus';
import { Card } from '../components/primitives';
import { useFloatingChromeScroll } from '../components/FloatingChrome';
import { agoLabel } from '../lib/date';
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
  todayPeople,
  useStore,
} from '../store';
import { color, font, layout, radius, type } from '../theme';
import { MEAL_LABEL } from '../types';

type Props = {
  onCheckIn: () => void;
  onOpenAccount: () => void;
  /** The screens the tab bar has no room for, listed at the foot of the page. */
  onOpen: (destination: Destination) => void;
};

/**
 * Personal — the whole of a day, in the order you come to it.
 *
 * What you answered first: the question still open, how the day felt, what you
 * ate, who you met. Then `HealthStatus`, which is what the watch made of the
 * same day, and which used to be a tab of its own.
 *
 * The split was never real. "Personal" and "Health" sat side by side in the
 * tab bar as though they were two parts of a life, and the app paid for it
 * twice: steps and sleep were drawn on both pages in different shapes, and the
 * mood you typed could not be read next to the pulse that was taken an hour
 * later without crossing the app. One page, and each of those things is drawn
 * once — by whichever half measured it.
 */
export function PersonalDashboard({ onCheckIn, onOpenAccount, onOpen }: Props) {
  const { onScroll, headerInset } = useFloatingChromeScroll();
  const state = useStore();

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

  // The check-in engine decides what is worth asking; the dashboard reports how
  // many are open rather than putting one of them on the page.
  const asking = pendingPrompts(state);

  const lastMeal = meals[meals.length - 1];
  const metrics: {
    key: string;
    label: string;
    value: string;
    icon: React.ReactNode;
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
      /* The header floats over this page, so the first card starts below it
         and then scrolls up underneath — see `FloatingChrome`. */
      contentContainerStyle={[styles.content, { paddingTop: headerInset + layout.pageTop }]}
      showsVerticalScrollIndicator={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
    >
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

      <View style={styles.grid}>
        {metrics.map((m) => (
          <Card key={m.key} style={styles.metric}>
            <View style={styles.metricHead}>
              <View style={styles.metricLabel}>
                {m.icon}
                <Text style={type.eyebrow}>{m.label}</Text>
              </View>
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

      {/* What the watch measured, under what you recorded yourself.

          Health was a fourth tab, and the two halves were one day all along:
          the mood you typed and the pulse the watch took are the same Tuesday,
          and comparing them meant crossing the app. Below the day's own
          answers rather than above them, because this half arrives on its own
          and the half you wrote is the half you came to see. */}
      <HealthStatus onOpenAccount={onOpenAccount} />

      {/* The page ends with the day.

          Two things used to follow it, and neither was about today. A list of
          every trigger — six rows of "Every day at 09:00" that change about
          once a month — and a list of the four screens the tabs do not reach,
          which made a page about a Tuesday finish as a table of contents for
          the app. Both are still one press away in the hamburger: the
          destinations as `DestinationRows` in `MoreMenu`, the triggers on
          `TriggersScreen` behind its row. */}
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

/** Marks a figure the watch supplied rather than a person. */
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

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: color.surface },
  // Top padding is set where the page is rendered: it has to carry the header
  // as well as this margin, and only the shell knows how tall the header is.
  content: { paddingHorizontal: layout.pageGutter, gap: layout.sectionGap, paddingBottom: 120 },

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


  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metric: { width: '48%', flexGrow: 1, padding: 14, gap: 8, minHeight: 92 },
  metricHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  metricLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metricText: { ...type.body, fontFamily: font.semibold, color: color.warn },
  metricQuiet: { color: color.inkFaint },


  /** The derived half of the section, kept apart from the recorded half. */
  mentionHead: { ...type.eyebrow, fontSize: 10, color: color.inkFaint, marginTop: 10 },
  sectionLabel: { ...type.eyebrow, marginTop: 8 },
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
