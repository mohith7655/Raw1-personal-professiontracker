import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type CheckPoint } from '../lib/prompts';
import { color, hairline, radius, type } from '../theme';
import { Card } from './ui';

/**
 * The day's check-ins, drawn as one line.
 *
 * What the dashboard opens with. It replaced a card that asked the next
 * question outright — useful, but it made the first thing on the page a demand,
 * and it never showed the day it belonged to. This shows the shape instead:
 * five points for the app's own slots, one more for each question the user set
 * a time for, and a filled rail up to wherever the clock has reached.
 *
 * Tapping anywhere on it opens the check-in, which is where the questions went.
 */

/** Half a label's width, and the rail's inset — so the end labels stay inside. */
const LABEL_W = 54;
const PAD = LABEL_W / 2;

const SLOT_DOT = 12;
const ASK_DOT = 7;

/**
 * Where a minute of the day sits along the rail.
 *
 * The five slots are the anchors and they are spread evenly, rather than laid
 * out to true scale. Morning and midday are seven hours apart while afternoon,
 * evening and night are three — drawn to scale on a phone that bunches the last
 * three into a corner and overlaps their labels, which costs more than the
 * proportion is worth on a line this short.
 *
 * Everything between the anchors is interpolated, so a question set for 12:30
 * still lands between Midday and Afternoon, and in the right order against its
 * neighbours. Only the spacing is regularised; the sequence is real.
 */
function positioner(anchors: CheckPoint[]): (at: number) => number {
  if (anchors.length < 2) return () => 50;
  const points = anchors.map((slot, i) => ({
    at: slot.at,
    pct: (i / (anchors.length - 1)) * 100,
  }));
  const first = points[0];
  const last = points[points.length - 1];

  return (at: number) => {
    if (at <= first.at) return first.pct;
    if (at >= last.at) return last.pct;
    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1];
      const to = points[i];
      if (at <= to.at) {
        return from.pct + ((at - from.at) / (to.at - from.at)) * (to.pct - from.pct);
      }
    }
    return last.pct;
  };
}

export function CheckInTimeline({
  points,
  nowAt,
  waiting,
  onOpen,
}: {
  points: CheckPoint[];
  /** Minutes past midnight, for the rail's filled portion. */
  nowAt: number;
  /** How many questions are open right now. */
  waiting: number;
  onOpen: () => void;
}) {
  const slots = points.filter((p) => p.kind === 'slot');
  const asks = points.filter((p) => p.kind === 'ask');
  const done = points.filter((p) => p.status === 'done').length;
  const positionOf = React.useMemo(() => positioner(slots), [slots]);

  /**
   * Whether this slot's check-in is still standing open.
   *
   * `checkPoints` marks an answered slot `done` even when the clock is inside
   * it, so a `now` point existing at all means the current one has not been
   * through yet. This is what decides between the two things the corner can
   * say — and why it can stop reading as a demand once you have checked in.
   * A plain count of questions would never fall silent: the two always-asked
   * questions are exempt from "already answered", so the queue is never empty.
   */
  const openNow = slots.some((p) => p.status === 'now');

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={
        openNow
          ? `Check in. ${waiting} ${waiting === 1 ? 'question' : 'questions'} waiting.`
          : `Check in. ${done} of ${slots.length} done today.`
      }
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Card style={styles.card}>
        <View style={styles.head}>
          <Text style={type.eyebrow}>Today's check-ins</Text>
          <Text style={[styles.count, openNow && styles.countOpen]}>
            {openNow ? `${waiting} waiting` : `${done} of ${slots.length} done`}
          </Text>
        </View>

        <View style={styles.rail}>
          <View style={styles.line} />
          {/* How far the day has got. Only ever grows to the right. */}
          <View style={[styles.lineElapsed, { width: `${positionOf(nowAt)}%` }]} />

          {/* The user's own questions ride under the slots: smaller, unlabelled,
              and drawn first so a slot sitting on the same minute wins the top. */}
          {asks.map((point) => (
            <View
              key={point.key}
              style={[
                styles.ask,
                { left: `${positionOf(point.at)}%` },
                point.status === 'done' && styles.askDone,
                point.status === 'missed' && styles.askMissed,
              ]}
            />
          ))}

          {slots.map((point) => (
            <View
              key={point.key}
              style={[
                styles.dot,
                { left: `${positionOf(point.at)}%` },
                point.status === 'done' && styles.dotDone,
                point.status === 'now' && styles.dotNow,
                point.status === 'missed' && styles.dotMissed,
              ]}
            />
          ))}
        </View>

        <View style={styles.labels}>
          {slots.map((point) => (
            <Text
              key={point.key}
              numberOfLines={1}
              style={[
                styles.label,
                { left: `${positionOf(point.at)}%` },
                point.status === 'now' && styles.labelNow,
                point.status === 'done' && styles.labelDone,
              ]}
            >
              {point.label}
            </Text>
          ))}
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, paddingBottom: 12, gap: 10 },
  pressed: { opacity: 0.7 },

  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { ...type.small, fontSize: 12 },
  countOpen: { color: color.primary, fontFamily: 'InterSemiBold' },

  // The rail is inset by half a label so the first and last names stay on the
  // card. Every position below is a percentage of what is left.
  rail: { height: SLOT_DOT + 6, marginHorizontal: PAD, justifyContent: 'center' },
  line: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    borderRadius: radius.full,
    backgroundColor: color.line,
  },
  // The day so far. Deliberately an ink tone rather than the accent: this says
  // how far the clock has got, and a blue bar next to blue "done" dots would
  // read as everything behind it being answered.
  lineElapsed: {
    position: 'absolute',
    left: 0,
    height: 2,
    borderRadius: radius.full,
    backgroundColor: color.inkFaint,
  },

  dot: {
    position: 'absolute',
    width: SLOT_DOT,
    height: SLOT_DOT,
    marginLeft: -SLOT_DOT / 2,
    borderRadius: SLOT_DOT / 2,
    backgroundColor: color.card,
    borderWidth: 2,
    borderColor: color.line,
  },
  dotDone: { backgroundColor: color.primary, borderColor: color.primary },
  dotMissed: { borderColor: color.inkFaint },
  // The one the clock is in: a filled centre inside a wider ring.
  dotNow: {
    backgroundColor: color.primary,
    borderColor: color.primaryFixed,
    borderWidth: 4,
    width: SLOT_DOT + 6,
    height: SLOT_DOT + 6,
    marginLeft: -(SLOT_DOT + 6) / 2,
    borderRadius: (SLOT_DOT + 6) / 2,
  },

  ask: {
    position: 'absolute',
    width: ASK_DOT,
    height: ASK_DOT,
    marginLeft: -ASK_DOT / 2,
    marginTop: SLOT_DOT + 2,
    borderRadius: ASK_DOT / 2,
    backgroundColor: color.card,
    ...hairline,
    borderColor: color.inkFaint,
  },
  askDone: { backgroundColor: color.secondary, borderColor: color.secondary },
  askMissed: { backgroundColor: color.line },

  labels: { height: 16, marginHorizontal: PAD },
  label: {
    position: 'absolute',
    width: LABEL_W,
    marginLeft: -LABEL_W / 2,
    textAlign: 'center',
    fontFamily: 'Inter',
    fontSize: 10,
    lineHeight: 14,
    color: color.inkFaint,
  },
  labelDone: { color: color.inkSoft },
  labelNow: { color: color.primary, fontFamily: 'InterSemiBold' },
});
