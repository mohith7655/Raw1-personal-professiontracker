import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { shortDate } from '../lib/date';
import type { DayCheckIns } from '../lib/prompts';
import { color, font, hairline, radius, type } from '../theme';
import { Card } from './ui';

/**
 * Seven days of check-ins, oldest first.
 *
 * The rail above it answers "where am I in today". This answers "have I been
 * keeping this up", which is the question a journal is actually for and the one
 * a single day cannot show. Each day is a column of five segments — one per
 * slot — filled from the bottom, so a run of good days reads as a rising block
 * and a gap reads as a gap.
 *
 * Deliberately not a score. There is no streak, no percentage and no
 * congratulation: five filled segments is a fact about the day, and dressing it
 * up as an achievement is what turns a journal into something you perform.
 *
 * Given `onSelect` it also becomes the week's day picker. It was already the
 * only place showing seven days at once, and a second row of date chips beside
 * it would have been the same week drawn twice — one row you read and one row
 * you tap. The column you are looking at is the column you are reading about.
 */
export function WeekStrip({
  days,
  selected,
  onSelect,
  onStep,
  canGoForward = true,
}: {
  /**
   * Each day's counts, optionally carrying that day's score and its questions.
   *
   * `answered` and `unanswered` are per day rather than for the week, because
   * the question they answer is per day: a week with eleven outstanding is not
   * the same shape as one day with eleven, and the strip is the only thing on
   * the page that can tell you which.
   *
   * `unanswered` is what that day asked and never got — not every question the
   * app holds. The caller decides; see `unansweredOn`. A count of everything
   * askable would be the same figure under all seven columns, which is a fact
   * about the app rather than about the week.
   */
  days: (DayCheckIns & {
    score?: number | null;
    unanswered?: number;
    answered?: number;
  })[];
  /** The day the rest of the screen is showing, outlined here. */
  selected?: string;
  /** Omitted where the strip is only a summary — then nothing is tappable. */
  onSelect?: (date: string) => void;
  /**
   * Moves the whole window a week. Given this, the header becomes the week's
   * own control: stepping a day at a time to reach last Tuesday is eight
   * gestures, and the strip is the one thing on the page that already knows
   * what a week is.
   */
  onStep?: (weeks: number) => void;
  /** False on the current week, where there is no next one to show. */
  canGoForward?: boolean;
}) {
  const total = days.reduce((sum, d) => sum + d.done, 0);
  // "Last seven days" is only true of the window ending today; any other week
  // says which one it is.
  const title = days[days.length - 1]?.isToday
    ? 'Last seven days'
    : `${shortDate(days[0].date)} – ${shortDate(days[days.length - 1].date)}`;

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        {onStep && (
          <Pressable
            onPress={() => onStep(-1)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Previous week"
          >
            <Chevron direction="left" />
          </Pressable>
        )}

        <Text style={[type.eyebrow, styles.title]} numberOfLines={1}>
          {title}
        </Text>

        {onStep && (
          <Pressable
            onPress={() => canGoForward && onStep(1)}
            disabled={!canGoForward}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Next week"
          >
            <Chevron direction="right" faded={!canGoForward} />
          </Pressable>
        )}

        <Text style={styles.total}>
          {total} {total === 1 ? 'check-in' : 'check-ins'}
        </Text>
      </View>

      <View style={styles.row}>
        {days.map((day) => {
          const on = day.date === selected;
          const answered = day.answered ?? 0;
          const owed = day.unanswered ?? 0;
          return (
            <Pressable
              key={day.date}
              onPress={onSelect ? () => onSelect(day.date) : undefined}
              disabled={!onSelect}
              accessibilityRole={onSelect ? 'button' : undefined}
              accessibilityState={onSelect ? { selected: on } : undefined}
              accessibilityLabel={`${shortDate(day.date)}. ${
                day.score === null || day.score === undefined
                  ? 'no score'
                  : `scored ${day.score} out of 100`
              }. ${day.done} of ${day.total} check-ins.${
                day.unanswered === undefined ? '' : ` ${answered} answered, ${owed} unanswered.`
              }`}
              style={({ pressed }) => [
                styles.day,
                on && styles.dayOn,
                pressed && onSelect && styles.pressed,
              ]}
            >
              {/* The day's figure over its own column. The bars say how much
                  was recorded; the number says how the day went, and the two
                  are not the same question. A dash where nothing was tagged,
                  so an unscored day reads as unanswered rather than as zero. */}
              <Text style={[styles.score, day.isToday && styles.scoreToday]}>
                {day.score ?? '–'}
              </Text>
              <View style={styles.stack}>
                {/* Top segment first: the column fills upward. */}
                {Array.from({ length: day.total }, (_, i) => day.total - 1 - i).map((level) => {
                  const isAnswered = level < day.done;
                  const isOwed = level >= day.done && level < day.done + owed;
                  return (
                    <View
                      key={level}
                      style={[
                        styles.segment,
                        isAnswered && styles.segmentAnswered,
                        isOwed && (day.isToday ? styles.segmentTodayDue : styles.segmentPastDue),
                      ]}
                    />
                  );
                })}
              </View>
              <Text style={[styles.initial, day.isToday && styles.initialToday]}>
                {day.initial}
              </Text>

              {/* The day's questions, in the smallest thing that can carry two
                  numbers. This began as a card of its own above the strip —
                  two figures at 26pt with a rule between them, taking a third
                  of the screen to say what the column they belong to had room
                  for. Answered on the left, left unanswered on the right; a
                  dot between them rather than a word, because at this size a
                  word is what stops it fitting under a column.

                  Drawn only where one of them is not zero. A day that asked
                  nothing and answered nothing has nothing to report, and
                  "0·0" under all seven columns is a row of figures that only
                  ever says the same thing. */}
              {day.unanswered !== undefined && (answered > 0 || owed > 0) && (
                <Text style={styles.counts}>
                  <Text style={answered > 0 ? styles.countDone : styles.countNone}>{answered}</Text>
                  <Text style={styles.countNone}>·</Text>
                  <Text
                    style={
                      owed > 0
                        ? day.isToday
                          ? styles.countTodayOwed
                          : styles.countPastOwed
                        : styles.countNone
                    }
                  >
                    {owed}
                  </Text>
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

function Chevron({ direction, faded }: { direction: 'left' | 'right'; faded?: boolean }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24">
      <Path
        d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}
        stroke={faded ? color.line : color.inkSoft}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, paddingBottom: 12, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { flexShrink: 1 },
  total: { ...type.small, fontSize: 12, marginLeft: 'auto' },

  row: { flexDirection: 'row', justifyContent: 'space-between' },
  day: {
    alignItems: 'center',
    gap: 6,
    flex: 1,
    paddingVertical: 6,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: 'transparent',
  },
  // The day being read, not the day it is: today keeps its accent inside the
  // column, so the two can be the same column or different ones without
  // either becoming ambiguous.
  dayOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  pressed: { opacity: 0.6 },
  stack: { gap: 2, alignItems: 'center' },
  segment: {
    width: 14,
    height: 7,
    borderRadius: 2,
    backgroundColor: color.line,
  },
  segmentAnswered: { backgroundColor: color.good },
  segmentTodayDue: { backgroundColor: color.warn },
  segmentPastDue: { backgroundColor: color.danger },
  score: {
    ...type.small,
    fontSize: 10,
    fontFamily: font.semibold,
    color: color.inkFaint,
    marginBottom: 3,
  },
  scoreToday: { color: color.primaryInk },
  initial: { ...type.small, fontSize: 10.5, color: color.inkFaint },
  counts: { ...type.small, fontSize: 9, letterSpacing: 0.2 },
  countOwed: { color: color.primaryInk, fontFamily: font.semibold },
  countTodayOwed: { color: color.warn, fontFamily: font.semibold },
  countPastOwed: { color: color.danger, fontFamily: font.semibold },
  countDone: { color: color.good, fontFamily: font.semibold },
  countNone: { color: color.inkFaint },
  initialToday: { color: color.primary, fontFamily: font.semibold },
});
