import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { hoursLabel, minutesOfDay } from '../lib/date';
import { type CheckPoint, type CheckPointStatus, type CheckQuestion } from '../lib/prompts';
import { color, radius, type } from '../theme';
import type { Night } from '../types';
import { Card } from './ui';

/**
 * The day's check-ins, drawn as one line.
 *
 * Two kinds of mark, because there are two kinds of thing on the line. The
 * app's own slots are **ticks**: fixed, unremarkable, part of the ruler. The
 * checkpoints the user set up are **circles**: theirs, named, and the reason
 * anyone looks at this. A day with no checkpoints of your own is a plain ruler,
 * which is the honest picture of it.
 *
 * Colour carries state and only state — see `TONE`.
 *
 * Tapping anywhere on it opens the check-in, which is where the questions live.
 */

/** The microphone on a question chip. Small enough to read as an option. */
function Mic({ color: tint }: { color: string }) {
  return (
    <Svg width={13} height={13} viewBox="0 0 24 24">
      <Path
        d="M12 3.5a2.6 2.6 0 0 1 2.6 2.6v5.4a2.6 2.6 0 0 1-5.2 0V6.1A2.6 2.6 0 0 1 12 3.5z"
        stroke={tint}
        strokeWidth={1.8}
        strokeLinejoin="round"
        fill="none"
      />
      <Path
        d="M5.8 11a6.2 6.2 0 0 0 12.4 0M12 17.2v3.3"
        stroke={tint}
        strokeWidth={1.8}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

/** Half a label's width, and the rail's inset — so the end labels stay inside. */
const LABEL_W = 46;
const PAD = LABEL_W / 2;

const TICK_W = 3;
const TICK_H = 16;
const DOT = 13;

/**
 * What each state looks like.
 *
 * `missed` and `overdue` are the two worth telling apart at a glance: amber for
 * an hour that went by, red once two further check-ins have opened since. One
 * colour for both would make "you have not got to it" as loud as "this is being
 * skipped", which is how a nudge becomes noise. `ahead` is the same grey as the
 * rail — a point you have not reached yet is not news.
 */
const TONE: Record<CheckPointStatus, string> = {
  done: color.secondary,
  now: color.primary,
  missed: color.late,
  overdue: color.overdue,
  ahead: color.line,
};

/** The wash inside a circle, so a checkpoint's state reads without squinting. */
const HALO: Partial<Record<CheckPointStatus, string>> = {
  done: color.secondaryFixed,
  now: color.primaryFixed,
  missed: color.lateFixed,
  overdue: color.overdueFixed,
};

/**
 * Where a minute of the day sits along the rail.
 *
 * The five slots are the anchors and they are spread evenly, rather than laid
 * out to true scale. Morning and midday are seven hours apart while afternoon,
 * evening and night are three — drawn to scale on a phone that bunches the last
 * three into a corner and overlaps their labels.
 *
 * Everything between the anchors is interpolated, so a checkpoint set for 12:30
 * still lands between the 11:00 and 16:00 ticks, and in the right order against
 * its neighbours. Only the spacing is regularised; the sequence is real.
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

/** Short forms shown inline; the rest are behind the full view. */
const MAX_SHORT = 3;

export function CheckInTimeline({
  points,
  nowAt,
  waiting,
  night,
  title = "Today's check-ins",
  onOpen,
  onSpeak,
}: {
  points: CheckPoint[];
  /** Minutes past midnight, for the rail's filled portion. */
  nowAt: number;
  /** How many questions are open right now. */
  waiting: number;
  /** The night this day slept, if one was recorded — washed onto the rail. */
  night?: Night;
  /** Named, because the same rail draws days that are not today. */
  title?: string;
  /** The point tapped, so the host can raise that check-in rather than now's. */
  onOpen: (point: CheckPoint) => void;
  /**
   * One question, answered out loud instead of typed.
   *
   * The rail already shows what is being asked; without this, reading it and
   * answering it were two different places, and the second one was a keyboard.
   */
  onSpeak?: (question: CheckQuestion, time: string) => void;
}) {
  const slots = points.filter((p) => p.kind === 'slot');
  // Both of the user's kinds draw as circles; only the bubble tells them apart.
  const marks = points.filter((p) => p.kind !== 'slot');
  const done = points.filter((p) => p.status === 'done').length;
  const behind = points.filter((p) => p.status === 'overdue').length;
  const positionOf = React.useMemo(() => positioner(slots), [slots]);

  /**
   * Whether this slot's check-in is still standing open.
   *
   * `checkPoints` marks an answered slot `done` even when the clock is inside
   * it, so a `now` point existing at all means the current one has not been
   * through yet. A plain count of questions would never fall silent: the two
   * always-asked questions are exempt from "already answered".
   */
  const openNow = slots.some((p) => p.status === 'now');

  const summary =
    behind > 0
      ? `${behind} well past due`
      : openNow
        ? `${waiting} waiting`
        : `${done} of ${slots.length} done`;

  /** Which point's bubble is open, by key. Null is the plain line. */
  const [openKey, setOpenKey] = React.useState<string | null>(null);
  const opened = points.find((p) => p.key === openKey) ?? null;
  /** The point whose full record is being read, over the rail. */
  const [fullKey, setFullKey] = React.useState<string | null>(null);
  const full = points.find((p) => p.key === fullKey) ?? null;
  const setFull = (point: CheckPoint) => setFullKey(point.key);

  const toggle = (point: CheckPoint) =>
    setOpenKey((current) => (current === point.key ? null : point.key));

  const sleep = React.useMemo(() => sleepBands(night, positionOf), [night, positionOf]);
  /** The stretches the rail is drawn across — the day, minus the sleep. */
  const awake = React.useMemo(() => wakingRuns(sleep), [sleep]);

  return (
    <View>
      <Card style={styles.card}>
        <View style={styles.head}>
          <Text style={type.eyebrow}>{title}</Text>
          <Text
            style={[styles.count, openNow && styles.countOpen, behind > 0 && styles.countBehind]}
          >
            {summary}
          </Text>
        </View>

        <View style={styles.rail}>
          {/* Sleep, washed under the line rather than marked on it. The hours
              you were asleep are the reason a whole end of the rail is empty,
              and without them a night of nine hours reads the same as a
              morning of ignoring the app. Drawn first so every mark sits on
              top of it. */}
          {sleep.map((band, i) => (
            <View
              key={i}
              style={[styles.sleepBand, { left: `${band.from}%`, width: `${band.to - band.from}%` }]}
            />
          ))}

          {/* Drawn in the gaps between the sleep bands rather than straight
              across, so the rail stops where the day did. A continuous line
              under the hours you were asleep says those hours were part of the
              day you could have answered anything in, and they were not. */}
          {awake.map((run) => (
            <View
              key={`line:${run.from}`}
              style={[styles.line, { left: `${run.from}%`, right: `${100 - run.to}%` }]}
            />
          ))}
          {/* How far the day has got. Only ever grows to the right, and stops
              at the same places for the same reason. */}
          {awake.map((run) => {
            const to = Math.min(run.to, positionOf(nowAt));
            if (to <= run.from) return null;
            return (
              <View
                key={`elapsed:${run.from}`}
                style={[styles.lineElapsed, { left: `${run.from}%`, width: `${to - run.from}%` }]}
              />
            );
          })}

          {/* The app's own slots: ticks on the ruler, drawn first so a
              checkpoint sharing a minute sits on top of one. */}
          {slots.map((point) => (
            <Pressable
              key={point.key}
              onPress={() => toggle(point)}
              // The tick is 3px wide; the target around it is not.
              hitSlop={{ top: 10, bottom: 10, left: 14, right: 14 }}
              accessibilityRole="button"
              accessibilityState={{ expanded: point.key === openKey }}
              accessibilityLabel={`${point.time}, ${point.label}. ${point.questions.length} questions.`}
              style={[styles.tickHit, { left: `${positionOf(point.at)}%` }]}
            >
              <View
                style={[
                  styles.tick,
                  { backgroundColor: TONE[point.status] },
                  point.key === openKey && styles.tickOpen,
                ]}
              />
            </Pressable>
          ))}

          {/* The user's own checkpoints: circles, and the only marks that stand
              for something someone chose to be asked. */}
          {marks.map((point) => (
            <Pressable
              key={point.key}
              onPress={() => toggle(point)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityState={{ expanded: point.key === openKey }}
              accessibilityLabel={`${point.time}. ${point.label}`}
              style={[styles.dotHit, { left: `${positionOf(point.at)}%` }]}
            >
              <View
                style={[
                  styles.dot,
                  {
                    borderColor: TONE[point.status],
                    backgroundColor: HALO[point.status] ?? color.card,
                  },
                  point.key === openKey && styles.dotOpen,
                ]}
              />
            </Pressable>
          ))}
        </View>

        {/* Clock times, not slot names: the label says when you would be putting
            the day's entries in, which is the thing being planned around. The
            names live on in the check-in's own greeting. */}
        <View style={styles.labels}>
          {slots.map((point) => (
            <Text
              key={point.key}
              numberOfLines={1}
              style={[
                styles.label,
                { left: `${positionOf(point.at)}%` },
                point.status === 'done' && styles.labelDone,
                point.status === 'now' && styles.labelNow,
                point.status === 'missed' && styles.labelLate,
                point.status === 'overdue' && styles.labelOverdue,
              ]}
            >
              {point.time}
            </Text>
          ))}
        </View>

        {/* What the wash on the rail is, in words — a tint alone would be
            decoration, and the times are the point of recording it. */}
        {night && (
          <View style={styles.sleepNote}>
            <View style={styles.sleepSwatch} />
            <Text style={styles.sleepText}>
              Asleep {night.bed} → {night.wake} · {hoursLabel(night.total)}
            </Text>
          </View>
        )}

        {/* The bubble. Inline under the line rather than floating over it: a
            popover would have to be positioned against a mark that moves with
            the day, and this has to hold a list of questions rather than a
            word. Tapping the same point again closes it. */}
        {opened && (
          <View style={[styles.bubble, { borderColor: TONE[opened.status] }]}>
            <View style={styles.bubbleHead}>
              <Text style={styles.bubbleTime}>{opened.time}</Text>
              <Text style={styles.bubbleLabel} numberOfLines={1}>
                {opened.kind === 'slot'
                  ? opened.label
                  : opened.kind === 'trigger'
                    ? opened.label
                    : 'Your question'}
              </Text>
              <Text style={[styles.bubbleState, { color: TONE[opened.status] }]}>
                {STATE_WORD[opened.status]}
              </Text>
            </View>

            {/* What is already down, before what is still being asked: the
                point of opening an answered check-in is to see the answers,
                and a list of questions above them reads as though nothing had
                been recorded. Short forms only — one line each, and the full
                text is a tap away. */}
            {opened.entries.length > 0 && (
              <Pressable
                onPress={() => setFull(opened)}
                accessibilityRole="button"
                accessibilityLabel={`See all ${opened.entries.length} entries for ${opened.label}`}
                style={({ pressed }) => [styles.filed, pressed && styles.pressed]}
              >
                {opened.entries.slice(0, MAX_SHORT).map((entry) => (
                  <View key={entry.id} style={styles.filedRow}>
                    <Text style={styles.filedTime}>{entry.time}</Text>
                    <Text style={styles.filedText} numberOfLines={1}>
                      {entry.title}
                    </Text>
                  </View>
                ))}
                <Text style={styles.filedMore}>
                  {opened.entries.length > MAX_SHORT
                    ? `+${opened.entries.length - MAX_SHORT} more · tap to read`
                    : 'Tap to read'}
                </Text>
              </Pressable>
            )}

            {opened.questions.length === 0 ? (
              <Text style={styles.bubbleEmpty}>
                {opened.entries.length > 0
                  ? 'All answered here.'
                  : 'Nothing left to ask here today.'}
              </Text>
            ) : (
              /* One bubble per question, wrapping. A stacked list of sentences
                 read as prose about the point; as bubbles they read as the
                 things they are — separate asks, countable at a glance, and
                 each one its own way in to answering. */
              <View style={styles.questions}>
                {opened.questions.map((question) => (
                  <View
                    key={question.text}
                    style={[
                      styles.questionBubble,
                      {
                        borderColor: TONE[opened.status],
                        backgroundColor: HALO[opened.status] ?? color.card,
                      },
                    ]}
                  >
                    <Pressable
                      onPress={() => onOpen(opened)}
                      accessibilityRole="button"
                      accessibilityLabel={`Answer: ${question.text}`}
                      style={({ pressed }) => [styles.questionHit, pressed && styles.pressed]}
                    >
                      <Text style={styles.questionText}>{question.text}</Text>
                    </Pressable>

                    {/* Two targets, one chip.
                        The words open the check-in, which is where an answer
                        gets typed, corrected and filed with everything else it
                        needs. The microphone is the short way: it answers this
                        one question out loud and files it as this one kind, so
                        the thing you just read is the thing you just did.
                        Divided by a hairline rather than spaced apart, because
                        they are two doors into the same question. */}
                    {onSpeak && (
                      <Pressable
                        // The point's own clock time travels with it: an
                        // answer to the Afternoon check-in belongs to the
                        // afternoon, whatever hour it is given at.
                        onPress={() => onSpeak(question, opened.time)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={`Answer out loud: ${question.text}`}
                        style={({ pressed }) => [
                          styles.questionMic,
                          { borderLeftColor: TONE[opened.status] },
                          pressed && styles.pressed,
                        ]}
                      >
                        <Mic color={TONE[opened.status]} />
                      </Pressable>
                    )}
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </Card>

      {/* The full record, over the rail rather than inside it: the bubble is
          sized to sit under a line of marks, and an entry's own words are as
          long as they were written. Questions first, then what was filed. */}
      <Modal
        transparent
        visible={full !== null}
        animationType="fade"
        onRequestClose={() => setFullKey(null)}
        statusBarTranslucent
      >
        <Pressable style={styles.scrim} onPress={() => setFullKey(null)}>
          {full && (
            <Pressable style={styles.sheet} onPress={() => {}}>
              <View style={styles.sheetHead}>
                <Text style={styles.bubbleTime}>{full.time}</Text>
                <Text style={styles.bubbleLabel} numberOfLines={1}>
                  {full.label}
                </Text>
                <Text style={[styles.bubbleState, { color: TONE[full.status] }]}>
                  {STATE_WORD[full.status]}
                </Text>
              </View>

              <ScrollView style={styles.sheetBody} contentContainerStyle={styles.sheetInner}>
                {full.entries.map((entry) => (
                  <View key={entry.id} style={styles.record}>
                    <Text style={styles.recordTime}>{entry.time}</Text>
                    <Text style={styles.recordTitle}>{entry.title}</Text>
                    {entry.detail ? <Text style={styles.recordDetail}>{entry.detail}</Text> : null}
                  </View>
                ))}

                {full.questions.length > 0 && (
                  <>
                    <Text style={styles.sheetEyebrow}>Still asking</Text>
                    {full.questions.map((question) => (
                      <Text key={question.text} style={styles.recordAsk}>
                        {question.text}
                      </Text>
                    ))}
                  </>
                )}
              </ScrollView>

              <Pressable
                style={styles.sheetAction}
                accessibilityRole="button"
                onPress={() => {
                  setFullKey(null);
                  onOpen(full);
                }}
              >
                <Text style={styles.sheetActionText}>
                  {full.questions.length > 0 ? 'Answer these' : 'Open check-in'}
                </Text>
              </Pressable>
            </Pressable>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}

/**
 * The day's sleep as stretches of the rail, in percentages.
 *
 * Two of them on an ordinary night — the small hours before waking and the
 * late hours after going to bed — and one when the bedtime itself fell after
 * midnight, which is a single unbroken stretch inside this day rather than
 * two ends of it.
 *
 * The rail only spans the slots, roughly 04:00 to 22:30, so a bedtime past the
 * last slot lands exactly on the end and would draw nothing at all. Each band
 * keeps a sliver of width so a recorded night is always visible; the rail
 * already regularises spacing, and a band that vanishes would be reporting no
 * sleep rather than sleep late.
 */
function sleepBands(night: Night | undefined, positionOf: (at: number) => number) {
  if (!night) return [];
  const wake = positionOf(minutesOfDay(night.wake));
  const bed = positionOf(minutesOfDay(night.bed));
  const MIN = 3;

  if (minutesOfDay(night.bed) < minutesOfDay(night.wake)) {
    return [{ from: bed, to: Math.max(wake, bed + MIN) }];
  }
  return [
    { from: 0, to: Math.max(wake, MIN) },
    { from: Math.min(bed, 100 - MIN), to: 100 },
  ];
}

/**
 * The gaps between the sleep bands, as a list of runs to draw.
 *
 * The complement of the bands rather than the bands themselves. Returns the
 * whole rail when nothing was recorded, so a day with no night on it looks
 * exactly as it did before any of this existed.
 */
function wakingRuns(bands: { from: number; to: number }[]): { from: number; to: number }[] {
  if (bands.length === 0) return [{ from: 0, to: 100 }];

  const sorted = [...bands].sort((a, b) => a.from - b.from);
  const runs: { from: number; to: number }[] = [];
  let at = 0;
  for (const band of sorted) {
    if (band.from > at) runs.push({ from: at, to: band.from });
    at = Math.max(at, band.to);
  }
  if (at < 100) runs.push({ from: at, to: 100 });
  // A run narrower than a hairline is a rounding artefact, not a stretch of
  // the day worth drawing a line for.
  return runs.filter((run) => run.to - run.from > 0.5);
}

/** One word for the state, so the bubble says what the colour means. */
const STATE_WORD: Record<CheckPointStatus, string> = {
  done: 'Done',
  now: 'Open now',
  missed: 'Missed',
  overdue: 'Well past due',
  ahead: 'Later today',
};

const styles = StyleSheet.create({
  card: { padding: 16, paddingBottom: 12, gap: 10 },
  pressed: { opacity: 0.7 },

  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { ...type.small, fontSize: 12 },
  countOpen: { color: color.primary, fontFamily: 'InterSemiBold' },
  countBehind: { color: color.overdue, fontFamily: 'InterSemiBold' },

  // The rail is inset by half a label so the first and last times stay on the
  // card. Every position below is a percentage of what is left.
  rail: { height: DOT + 8, marginHorizontal: PAD, justifyContent: 'center' },
  line: {
    position: 'absolute',
    height: 2,
    borderRadius: radius.full,
    backgroundColor: color.line,
  },
  // The day so far. Deliberately an ink tone rather than a state colour: this
  // says how far the clock has got, and a coloured bar would read as a verdict
  // on everything behind it.
  lineElapsed: {
    position: 'absolute',
    left: 0,
    height: 2,
    borderRadius: radius.full,
    backgroundColor: color.inkFaint,
  },

  // The hit target is positioned; the mark inside it is just drawn.
  tickHit: { position: 'absolute', marginLeft: -TICK_W / 2, padding: 2 },
  tick: { width: TICK_W, height: TICK_H, borderRadius: TICK_W / 2 },
  tickOpen: { height: TICK_H + 6, width: TICK_W + 1 },
  dotHit: { position: 'absolute', marginLeft: -DOT / 2 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 2.5 },
  dotOpen: { borderWidth: 3.5 },

  sleepBand: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: radius.sm,
    backgroundColor: color.sleep,
    opacity: 0.18,
  },
  sleepNote: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -2 },
  sleepSwatch: { width: 10, height: 10, borderRadius: 3, backgroundColor: color.sleep, opacity: 0.5 },
  sleepText: { ...type.small, fontSize: 11, color: color.inkSoft },

  bubble: {
    marginTop: 4,
    padding: 12,
    gap: 6,
    borderRadius: radius.lg,
    borderWidth: 1,
    backgroundColor: color.surface,
  },
  bubbleHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bubbleTime: { ...type.body, fontFamily: 'InterBold', fontSize: 16 },
  bubbleLabel: { ...type.small, fontSize: 12, flex: 1 },
  bubbleState: { ...type.small, fontSize: 11, fontFamily: 'InterSemiBold' },
  bubbleEmpty: { ...type.small, color: color.inkFaint },

  // ── what is already down ──────────────────────────────────────────────
  filed: {
    borderRadius: radius.sm,
    backgroundColor: color.surface,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 10,
    gap: 4,
  },
  filedRow: { flexDirection: 'row', gap: 8, alignItems: 'baseline' },
  filedTime: { ...type.small, fontSize: 11, color: color.inkFaint, width: 38 },
  filedText: { ...type.small, color: color.ink, flex: 1 },
  filedMore: { ...type.small, fontSize: 11, color: color.inkFaint, marginTop: 2 },

  // ── the full record ───────────────────────────────────────────────────
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: 16,
    paddingBottom: 24,
    paddingHorizontal: 18,
    maxHeight: '80%',
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  sheetBody: { flexGrow: 0 },
  sheetInner: { gap: 12, paddingBottom: 8 },
  sheetEyebrow: { ...type.eyebrow, color: color.inkFaint, marginTop: 4 },
  record: { gap: 2 },
  recordTime: { ...type.small, fontSize: 11, color: color.inkFaint },
  recordTitle: { ...type.body, color: color.ink },
  recordDetail: { ...type.small, color: color.inkSoft },
  recordAsk: { ...type.small, color: color.inkSoft },
  sheetAction: {
    marginTop: 16,
    borderRadius: radius.sm,
    backgroundColor: color.primary,
    paddingVertical: 12,
    alignItems: 'center',
  },
  sheetActionText: { ...type.label, color: color.card },

  questions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 2 },
  questionBubble: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: radius.full,
    borderWidth: 1,
    // Room for the longest question the app asks without it becoming a
    // paragraph with rounded ends.
    maxWidth: '100%',
    // The padding moved onto the two halves: the chip is now a container for
    // them, and padding here would put a dead strip outside both targets.
    overflow: 'hidden',
  },
  questionHit: { flexShrink: 1, paddingVertical: 7, paddingLeft: 12, paddingRight: 10 },
  questionText: { ...type.body, fontSize: 13, lineHeight: 17 },
  questionMic: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 9,
    borderLeftWidth: 1,
    // Inherited from the chip's own state colour at the call site, so the
    // divider never disagrees with the border it meets.
    opacity: 0.9,
  },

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
  labelLate: { color: color.late, fontFamily: 'InterSemiBold' },
  labelOverdue: { color: color.overdue, fontFamily: 'InterSemiBold' },
});
