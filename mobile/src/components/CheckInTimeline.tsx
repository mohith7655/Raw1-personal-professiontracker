import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { hoursLabel, minutesOfDay, dayKey } from '../lib/date';
import { type CheckPoint, type CheckPointStatus, type CheckQuestion } from '../lib/prompts';
import { ThreeDotsMenu } from './ThreeDotsMenu';
import { color, font, hairline, radius, type } from '../theme';
import type { BlockKind, Night, State } from '../types';
import { getRoutineBlocksForDate } from './RoutineTimeline';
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
 * Above the line, and never on it, is the bar: sleep, work, a meal, a walk —
 * the stretches the day was actually made of, on the same scale as the line so
 * a block and the check-in inside it share a column. The two answer different
 * questions and used to be drawn on top of each other, which made both of them
 * hard to read: one says what the day held, the other says when you were asked
 * something.
 *
 * Tapping anywhere on the line opens the check-in, which is where the
 * questions live.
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

/** The rail, the rows of the bar above it, and the glyphs above those. */
const RAIL_H = 26;
const LANE_H = 10;
const LANE_GAP = 3;
const PIN = 20;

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

const KIND_ACCENTS: Record<string, { accent: string; bg: string; text: string }> = {
  focus: { accent: '#3b82f6', bg: '#eff6ff', text: '#1d4ed8' },
  meal: { accent: '#f59e0b', bg: '#fffbeb', text: '#b45309' },
  break: { accent: '#10b981', bg: '#ecfdf5', text: '#047857' },
  personal: { accent: '#8b5cf6', bg: '#f5f3ff', text: '#6d28d9' },
  meeting: { accent: '#f43f5e', bg: '#fff1f2', text: '#be123c' },
};

/** One stretch of the day on the bar above the line. */
type DaySpan = {
  key: string;
  /** Percentages along the same scale the rail uses. */
  from: number;
  to: number;
  fill: string;
  /** What the stretch is, in one glyph — a moon, a fork, a pair of legs. */
  icon: string;
  label: string;
  past: boolean;
};


/**
 * The day's stretches packed into as few rows as they fit in.
 *
 * Blocks overlap — a walk inside a work stretch, a meal inside an afternoon —
 * and drawn on one row the later one simply hides the earlier. Each row here
 * holds only stretches that do not touch, so an overlap becomes a second row
 * rather than a block that silently disappeared.
 */
function laneUp(spans: DaySpan[]): DaySpan[][] {
  const MAX = 3;
  const rows: DaySpan[][] = [];

  for (const span of [...spans].sort((a, b) => a.from - b.from)) {
    const room = rows.find((row) => row[row.length - 1].to <= span.from + 0.5);
    if (room) room.push(span);
    else if (rows.length < MAX) rows.push([span]);
    // Past three rows the bar is taller than the line it describes. The rest
    // land on the last row and overlap, which the list below spells out.
    else rows[MAX - 1].push(span);
  }

  return rows;
}

/**
 * The glyphs above the bar, spaced so no two of them touch.
 *
 * Each starts over the middle of its own block. Two blocks half an hour apart
 * put their glyphs in the same few pixels, so anything too close to the one
 * before it is nudged right until it clears — a glyph a little off its block
 * still reads as that block's, where two glyphs on top of each other read as
 * neither. The whole row slides back left if the nudging ran it off the end.
 */
function pinRow(lanes: DaySpan[][]): { key: string; icon: string; fill: string; past: boolean; at: number }[] {
  /** Percent between two glyph centres, a shade wider than a glyph. */
  const GAP = 7;

  const pins = lanes
    .flat()
    .map((span) => ({
      key: span.key,
      icon: span.icon,
      fill: span.fill,
      past: span.past,
      at: (span.from + span.to) / 2,
    }))
    .sort((a, b) => a.at - b.at);

  let last = -Infinity;
  for (const pin of pins) {
    pin.at = Math.max(pin.at, last + GAP);
    last = pin.at;
  }

  const over = pins.length > 0 ? pins[pins.length - 1].at - 100 : 0;
  if (over > 0) for (const pin of pins) pin.at = Math.max(0, pin.at - over);

  return pins;
}

export function CheckInTimeline({
  points,
  nowAt,
  waiting,
  night,
  title = "Today's timeline & check-ins",
  onOpen,
  onSpeak,
  state,
  date,
  onManageRoutines,
  onSelectRoutine,
}: {
  points: CheckPoint[];
  /** Minutes past midnight, for the rail's filled portion. */
  nowAt: number;
  /** How many questions are open right now. */
  waiting: number;
  /** The night this day slept, if one was recorded — a stretch on the bar. */
  night?: Night;
  /** Named, because the same rail draws days that are not today. */
  title?: string;
  /** The point tapped, so the host can raise that check-in rather than now's. */
  onOpen: (point: CheckPoint) => void;
  /** One question, answered out loud instead of typed. */
  onSpeak?: (question: CheckQuestion, time: string) => void;
  state?: State;
  date?: string;
  onManageRoutines?: () => void;
  onSelectRoutine?: (routineId: string | undefined) => void;
}) {
  const slots = points.filter((p) => p.kind === 'slot');
  // Both of the user's kinds draw as circles; only the bubble tells them apart.
  const marks = points.filter((p) => p.kind !== 'slot');
  const done = points.filter((p) => p.status === 'done').length;
  const behind = points.filter((p) => p.status === 'overdue').length;
  const positionOf = React.useMemo(() => positioner(slots), [slots]);

  const routineBlocks = React.useMemo(() => {
    if (!state || !date) return [];
    return getRoutineBlocksForDate(state, date, nowAt, date === dayKey());
  }, [state, date, nowAt]);

  const openNow = slots.some((p) => p.status === 'now');

  const summary =
    behind > 0
      ? `${behind} past due`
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

  /**
   * What the day was spent doing, for the bar above the line.
   *
   * Sleep is one of these rather than a wash under the rail: a night is a
   * stretch of the day like a work block is, and reading it off the same bar
   * is one less thing to learn.
   */
  const dayLanes = React.useMemo(() => {
    const elapsed = positionOf(nowAt);
    const spans: DaySpan[] = [
      ...sleep.map((band, i) => ({
        key: `sleep:${i}`,
        from: band.from,
        to: band.to,
        fill: color.sleep,
        icon: '🌙',
        label: night ? `Asleep ${night.bed} to ${night.wake}` : 'Asleep',
        past: band.to <= elapsed,
      })),
      ...routineBlocks.map((block) => ({
        key: `block:${block.id}`,
        from: positionOf(block.startMin),
        to: positionOf(block.endMin),
        fill: (KIND_ACCENTS[block.kind] ?? KIND_ACCENTS.break).accent,
        icon: block.emoji,
        label: `${block.label}, ${block.startTime} to ${block.endTime}`,
        past: block.status === 'done',
      })),
    ];
    return laneUp(spans);
  }, [sleep, routineBlocks, positionOf, nowAt, night]);

  const dayPins = React.useMemo(() => pinRow(dayLanes), [dayLanes]);

  return (
    <View>
      <Card style={styles.card}>
        <View style={styles.head}>
          <View>
            <Text style={type.eyebrow}>{title}</Text>
            <Text style={styles.subInfoText}>
              {summary} {routineBlocks.length > 0 ? `· ${routineBlocks.length} blocks` : ''}
            </Text>
          </View>

          {onManageRoutines && (
            <ThreeDotsMenu
              size="sm"
              label="Timeline options"
              items={[
                {
                  key: 'triggers',
                  label: 'Manage Triggers & Places',
                  emoji: '🎯',
                  onPress: onManageRoutines,
                },
              ]}
            />
          )}
        </View>

        {/* The day as a bar: sleep, work, meals, a walk — the stretches the
            day was made of, above the line rather than on it. Laid out on the
            same scale as the rail below, so a block and the check-in that
            falls inside it sit in the same column. */}
        {dayLanes.length > 0 && (
          <View style={styles.dayBar}>
            {/* The glyphs ride above the bar rather than inside it. A fifteen
                minute break is a sliver of a day however it is drawn, and an
                icon big enough to read would be wider than the block it sits
                in — so they are pinned over their blocks instead, and nudged
                apart where two blocks fall too close to leave room. */}
            <View style={styles.dayIcons} testID="day-icons" accessibilityElementsHidden>
              {dayPins.map((pin) => (
                <View
                  key={pin.key}
                  style={[
                    styles.dayIcon,
                    { left: `${pin.at}%`, borderColor: pin.fill },
                    pin.past && styles.dayIconPast,
                  ]}
                >
                  <Text style={styles.dayIconGlyph}>{pin.icon}</Text>
                </View>
              ))}
            </View>

            <View style={styles.dayTrack}>
              {dayLanes.map((lane, row) => (
                <View key={`lane:${row}`} style={styles.dayLane}>
                  {lane.map((seg) => (
                    <View
                      key={seg.key}
                      accessibilityLabel={seg.label}
                      style={[
                        styles.daySpan,
                        {
                          left: `${seg.from}%`,
                          width: `${Math.max(1.5, seg.to - seg.from)}%`,
                          backgroundColor: seg.fill,
                          opacity: seg.past ? 0.35 : 1,
                        },
                      ]}
                    />
                  ))}
                </View>
              ))}

              {/* How far the day has got, across every lane at once. */}
              <View style={[styles.dayNow, { left: `${positionOf(nowAt)}%` }]} />
            </View>
          </View>
        )}

        {/* The line, and the marks on it. A dash is a check-in the app opens
            at a fixed hour; a circle is a question or trigger of the user's
            own. Nothing else is drawn here — what the day was spent doing is
            the bar above. */}
        <View style={styles.rail}>
          <View style={styles.line} />
          <View style={[styles.lineElapsed, { width: `${positionOf(nowAt)}%` }]} />

          {slots.map((point) => (
            <Pressable
              key={point.key}
              onPress={() => toggle(point)}
              // The dash is 3px wide; the target around it is not.
              hitSlop={{ top: 12, bottom: 12, left: 14, right: 14 }}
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

          {marks.map((point) => (
            <Pressable
              key={point.key}
              onPress={() => toggle(point)}
              hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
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

        {/* Labels under rail */}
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

        {/* Sleep Note if recorded */}
        {night && (
          <View style={styles.sleepNote}>
            <View style={styles.sleepSwatch} />
            <Text style={styles.sleepText}>
              Asleep {night.bed} → {night.wake} · {hoursLabel(night.total)}
            </Text>
          </View>
        )}

        {/* Opened Check-in Bubble */}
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

                    {onSpeak && (
                      <Pressable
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

        {/* Combined Routine & Check-in Schedule List Cards */}
        {routineBlocks.length > 0 && (
          <View style={styles.combinedListSection}>
            <Text style={styles.combinedListHeader}>DAY BLOCKS</Text>
            {routineBlocks.map((block) => {
              const colors = KIND_ACCENTS[block.kind] ?? KIND_ACCENTS.break;
              return (
                <Pressable
                  key={`block-card:${block.id}`}
                  onPress={() => onSelectRoutine?.(block.routineId)}
                  style={({ pressed }) => [styles.blockCardRow, pressed && styles.pressed]}
                >
                  <View style={[styles.blockCardAvatar, { backgroundColor: colors.bg }]}>
                    <Text style={styles.blockCardEmoji}>{block.emoji}</Text>
                  </View>

                  <View style={styles.blockCardBody}>
                    <Text style={styles.blockCardTitle}>{block.label}</Text>
                    <Text style={styles.blockCardSub}>
                      {block.routineName} · {block.startTime} – {block.endTime} ({block.durationMin}m)
                    </Text>
                  </View>

                  {block.status === 'now' ? (
                    <View style={styles.statusBadgeNow}>
                      <Text style={styles.statusBadgeNowText}>NOW</Text>
                    </View>
                  ) : (
                    <View style={styles.statusBadgeTime}>
                      <Text style={styles.statusBadgeTimeText}>{block.startTime}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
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

/** One word for the state, so the bubble says what the colour means. */
const STATE_WORD: Record<CheckPointStatus, string> = {
  done: 'Done',
  now: 'Open now',
  missed: 'Missed',
  overdue: 'Well past due',
  ahead: 'Later today',
};

const styles = StyleSheet.create({
  card: { padding: 16 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  subInfoText: {
    ...type.small,
    fontSize: 12,
    color: color.inkSoft,
    marginTop: 2,
  },
  count: { ...type.small, color: color.inkSoft },
  countOpen: { fontFamily: font.semibold, color: color.primaryInk },
  countBehind: { fontFamily: font.semibold, color: color.overdue },
  // The day above the line: one row per set of stretches that do not overlap.
  dayBar: {
    marginHorizontal: PAD,
    marginBottom: 14,
    gap: 5,
  },
  dayIcons: {
    height: PIN,
    position: 'relative',
  },
  dayIcon: {
    position: 'absolute',
    top: 0,
    width: PIN,
    height: PIN,
    marginLeft: -PIN / 2,
    borderRadius: radius.full,
    borderWidth: 1.5,
    backgroundColor: color.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // A block already behind you is still worth naming, just not worth looking at.
  dayIconPast: { opacity: 0.45 },
  dayIconGlyph: {
    fontSize: 11,
    lineHeight: 14,
  },
  dayTrack: {
    position: 'relative',
    gap: LANE_GAP,
  },
  dayLane: {
    height: LANE_H,
    position: 'relative',
    borderRadius: radius.full,
    backgroundColor: '#eef2f7',
  },
  daySpan: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: radius.full,
  },
  dayNow: {
    position: 'absolute',
    top: -2,
    bottom: -2,
    width: 2,
    marginLeft: -1,
    borderRadius: radius.full,
    backgroundColor: color.ink,
    opacity: 0.55,
  },
  rail: { height: RAIL_H, position: 'relative', marginHorizontal: PAD },
  line: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: (RAIL_H - 2) / 2,
    height: 2,
    borderRadius: radius.full,
    backgroundColor: color.line,
  },
  lineElapsed: {
    position: 'absolute',
    left: 0,
    top: (RAIL_H - 2) / 2,
    height: 2,
    borderRadius: radius.full,
    backgroundColor: color.inkSoft,
  },
  combinedListSection: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
    gap: 8,
  },
  combinedListHeader: {
    ...type.eyebrow,
    fontSize: 10,
    color: color.inkFaint,
    marginBottom: 4,
  },
  blockCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  blockCardAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockCardEmoji: {
    fontSize: 18,
  },
  blockCardBody: {
    flex: 1,
  },
  blockCardTitle: {
    ...type.body,
    fontSize: 14,
    fontFamily: font.semibold,
    color: color.ink,
  },
  blockCardSub: {
    ...type.small,
    fontSize: 11,
    color: color.inkSoft,
    marginTop: 2,
  },
  statusBadgeNow: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: '#3b82f6',
  },
  statusBadgeNowText: {
    ...type.eyebrow,
    fontSize: 9,
    color: '#ffffff',
    fontFamily: font.bold,
  },
  statusBadgeTime: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: color.surface,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  statusBadgeTimeText: {
    ...type.small,
    fontSize: 11,
    fontFamily: font.semibold,
    color: color.inkSoft,
  },
  tickHit: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: TICK_W,
    marginLeft: -TICK_W / 2,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  tick: { width: TICK_W, height: TICK_H, borderRadius: radius.full },
  tickOpen: { transform: [{ scaleY: 1.25 }] },
  dotHit: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: DOT,
    marginLeft: -DOT / 2,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  dot: { width: DOT, height: DOT, borderRadius: radius.full, borderWidth: 2 },
  dotOpen: { transform: [{ scale: 1.25 }] },
  labels: { height: 18, position: 'relative', marginHorizontal: PAD, marginTop: 8 },
  label: {
    position: 'absolute',
    width: LABEL_W,
    marginLeft: -PAD,
    textAlign: 'center',
    ...type.small,
    fontSize: 11,
    color: color.inkFaint,
  },
  labelDone: { color: color.inkSoft },
  labelNow: { fontFamily: font.semibold, color: color.primaryInk },
  labelLate: { color: color.late },
  labelOverdue: { color: color.overdue },
  sleepNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  sleepSwatch: {
    width: 10,
    height: 10,
    borderRadius: radius.full,
    backgroundColor: color.sleep,
  },
  sleepText: { ...type.small, fontSize: 11, color: color.inkSoft },
  bubble: {
    marginTop: 12,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    backgroundColor: color.card,
    gap: 10,
  },
  bubbleHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  bubbleTime: { ...type.small, fontFamily: font.semibold, color: color.inkSoft },
  bubbleLabel: { ...type.body, fontFamily: font.bold, flex: 1, minWidth: 0 },
  bubbleState: { ...type.eyebrow, fontSize: 10 },
  filed: {
    gap: 4,
    padding: 8,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  filedRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  filedTime: { ...type.small, fontSize: 11, color: color.inkFaint, width: 36 },
  filedText: { ...type.small, color: color.ink, flex: 1 },
  filedMore: { ...type.small, fontSize: 11, color: color.primaryInk, fontFamily: font.semibold, marginTop: 2 },
  bubbleEmpty: { ...type.small, color: color.inkFaint },
  questions: { gap: 6 },
  questionBubble: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    overflow: 'hidden',
  },
  questionHit: { flex: 1, paddingVertical: 10, paddingHorizontal: 12 },
  questionText: { ...type.body, fontSize: 13, color: color.ink },
  questionMic: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
    borderLeftWidth: hairline.borderWidth,
  },
  pressed: { opacity: 0.7 },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: 20,
    maxHeight: '80%',
    gap: 14,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
    paddingBottom: 12,
  },
  sheetBody: { flexShrink: 1 },
  sheetInner: { gap: 12 },
  record: { gap: 2 },
  recordTime: { ...type.small, fontSize: 11, color: color.inkFaint },
  recordTitle: { ...type.body, fontFamily: font.semibold },
  recordDetail: { ...type.small, color: color.inkSoft },
  sheetEyebrow: { ...type.eyebrow, color: color.inkFaint, marginTop: 8 },
  recordAsk: { ...type.body, fontSize: 13, color: color.inkSoft },
  sheetAction: {
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingVertical: 12,
    alignItems: 'center',
  },
  sheetActionText: { ...type.button, color: color.onAccent },
});
