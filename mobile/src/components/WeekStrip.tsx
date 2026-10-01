import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { CHECK_IN_STATUS_ICON } from '../lib/checkInStatus';
import { shortDate } from '../lib/date';
import type { DayCheckIns } from '../lib/prompts';
import { color, font, hairline, radius, type } from '../theme';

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
  actions,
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
  /**
   * The host page's own controls, at the end of the week's line — on the
   * Timeline, the calendar, the way back to today and the page's ⋮.
   *
   * They had a row of their own above this one, under a "Timeline" title the
   * lit tab below already says. That was a whole band of the screen spent on
   * three small buttons, and the week's line had room for them.
   */
  actions?: React.ReactNode;
}) {
  const total = days.reduce((sum, d) => sum + d.done, 0);
  // "Last seven days" is only true of the window ending today; any other week
  // says which one it is.
  const title = days[days.length - 1]?.isToday
    ? 'Last 7 days'
    : `${shortDate(days[0].date)} – ${shortDate(days[days.length - 1].date)}`;

  return (
    <View style={styles.section}>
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

        {/* Plain words, not an eyebrow. This line is a place in time you can
            step through with the chevrons either side of it, and setting it in
            the small capitals every *section* on the page wears made it read
            as a heading over the week rather than as the week's own label. */}
        <Text style={styles.title} numberOfLines={1}>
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

        {/* The week's one number, in the green the days' own bars use for an
            answered check-in — so the count and the marks under it are
            plainly the same fact. A dot rather than a word for "these are
            check-ins": the words follow it. */}
        <View style={styles.total}>
          <View style={styles.totalDot} />
          <Text style={styles.totalText} numberOfLines={1}>
            {total} {total === 1 ? 'check-in' : 'check-ins'}
          </Text>
        </View>

        {actions && <View style={styles.actions}>{actions}</View>}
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
                  <Text style={styles.countIcon}>{CHECK_IN_STATUS_ICON.answered}</Text>
                  <Text style={answered > 0 ? styles.countDone : styles.countNone}>{answered}</Text>
                  <Text style={styles.countNone}>·</Text>
                  <Text style={styles.countIcon}>{CHECK_IN_STATUS_ICON.unanswered}</Text>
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
    </View>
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
  /**
   * The week, between two lines.
   *
   * It was a sunken box for a while, which said where the section began and
   * ended by painting the whole of it — a lot of ink for a boundary. Two
   * hairlines say the same thing and leave the seven days standing on the
   * page, which is where a week belongs: it is the thing you scroll past on
   * the way down, not an object on the page.
   */
  section: {
    paddingVertical: 10,
    gap: 8,
    borderTopWidth: hairline.borderWidth,
    borderBottomWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { ...type.small, fontSize: 12.5, fontFamily: font.semibold, color: color.ink, flexShrink: 1 },
  total: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginLeft: 'auto',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: color.secondaryFixed,
  },
  totalDot: { width: 6, height: 6, borderRadius: radius.full, backgroundColor: color.secondary },
  totalText: { ...type.small, fontSize: 11.5, fontFamily: font.semibold, color: color.secondaryInk },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 6 },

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
  countIcon: { fontSize: 7, lineHeight: 10 },
  countOwed: { color: color.primaryInk, fontFamily: font.semibold },
  countTodayOwed: { color: color.warn, fontFamily: font.semibold },
  countPastOwed: { color: color.danger, fontFamily: font.semibold },
  countDone: { color: color.good, fontFamily: font.semibold },
  countNone: { color: color.inkFaint },
  initialToday: { color: color.primary, fontFamily: font.semibold },
});
