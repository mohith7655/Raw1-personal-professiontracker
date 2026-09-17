import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { MicGlyph } from './MicGlyph';
import { inbox, INBOX_MAX, type InboxItem } from '../lib/inbox';
import { dayKey, rowDate } from '../lib/date';
import { settleTask } from '../notify';
import { actions, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';

/**
 * The two things you open this app to do, in one sheet.
 *
 * They used to be at opposite corners of the screen. What was waiting lived
 * behind a bell in the top right; the way to say something was a button
 * floating over the bottom right; and the bar along the bottom spent a whole
 * seat on a Health tab that was really a section of the Personal page. Three
 * controls, two of them reaching across the screen from each other, for one
 * question — what now?
 *
 * So one seat in the bar opens this, and this answers both halves: the ways in
 * at the top, because capturing is the commoner errand and the top is where a
 * thumb lands on a sheet that rises from the bottom, and everything still open
 * underneath it.
 *
 * The rest of this comment is the half about what is waiting, which has not
 * changed.
 *
 * The bell's list: what was asked, and never answered.
 *
 * The app's questions used to be visible for exactly as long as the check-in
 * was on screen. Miss one — phone in a pocket, notification swiped, a day
 * away — and the only trace was a coloured mark on the day rail, which is
 * today's rail and says nothing about Tuesday. So the questions were being
 * asked and quietly dropped, which is the fastest way for a journal to stop
 * being worth answering.
 *
 * Every row is a way back in rather than a report: a check-in reopens at the
 * hour it belongs to, so the answers land on the day they are about, and a
 * task can be closed where it stands.
 *
 * Every row can also be set aside. This used to refuse that on principle — a
 * bell you can silence by tapping it means nothing the second time — and the
 * principle survived right up until a week away from the phone put forty
 * unanswerable check-ins on the list. A backlog that can only shrink by being
 * worked through is one that grows until it is ignored, which silences the
 * bell just as thoroughly and without asking. Skipping is not answering, and
 * says so: the day rail still shows the hour as missed, the check-in can still
 * be reopened from the timeline, and Undo puts the whole lot back.
 */
export function ActionHub({
  onClose,
  onOpenCheckIn,
  onCapture,
  onEveryKind,
}: {
  onClose: () => void;
  /** A point on a day, or nothing at all for whatever is due now. */
  onOpenCheckIn: (target?: { at: number; date: string }) => void;
  /**
   * The ordinary way in: the composer, which has a microphone and a keyboard.
   *
   * Both halves in one control rather than a Speak and a Type, because the
   * sheet it opens already offers both and nobody decides which they are going
   * to use before they have decided what they are going to say.
   */
  onCapture: () => void;
  /** Every kind of entry, on an arc — see `CaptureDial`. */
  onEveryKind: () => void;
}) {
  const state = useStore();
  const insets = useSafeAreaInsets();

  const all = React.useMemo(() => inbox(state), [state]);
  const items = all.slice(0, INBOX_MAX);
  const hidden = all.length - items.length;

  /**
   * Guards the Clear: one tap arms it, the next does it.
   *
   * The same shape as every other irreversible-looking button in the app. It
   * is not actually irreversible — Undo is right there afterwards — but a
   * single tap that empties a list of forty is a tap nobody meant.
   */
  const [clearing, setClearing] = React.useState(false);

  const skipped = Object.keys(state.skipped ?? {}).length;

  const clearAll = () => {
    if (!clearing) {
      setClearing(true);
      return;
    }
    // Everything outstanding, not just the thirty on screen: the ones cut off
    // the end are what "clear" is mostly about.
    actions.skipInbox(...all.map((item) => item.id));
    setClearing(false);
  };

  const open = (item: InboxItem) => {
    if (item.kind === 'task') {
      // Closed where it stands. Opening a check-in to tick off a task written
      // three days ago would be asking the wrong question about the wrong day.
      if (item.taskId) void settleTask(item.taskId);
      return;
    }
    onClose();
    onOpenCheckIn(item.target);
  };

  return (
    <View style={styles.root}>
      <Pressable
        style={styles.scrim}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close notifications"
      />

      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.grip} />

        {/* The ways in, first and largest. Two, not five: a sheet of equal
            buttons is a menu to read, and the first one is what almost every
            capture wants. The second exists because a meal and a night are
            not ideas and the composer opens on one kind. */}
        <View style={styles.ways}>
          <Pressable
            onPress={() => {
              onClose();
              onCapture();
            }}
            accessibilityRole="button"
            accessibilityLabel="Capture something — speak it or type it"
            style={({ pressed }) => [styles.way, styles.wayPrimary, pressed && styles.pressed]}
          >
            <MicGlyph size={20} tint={color.onAccent} weight={2} />
            <Text style={styles.wayPrimaryText}>Capture</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              onClose();
              onEveryKind();
            }}
            accessibilityRole="button"
            accessibilityLabel="Every kind of entry"
            style={({ pressed }) => [styles.way, pressed && styles.pressed]}
          >
            <Svg width={19} height={19} viewBox="0 0 24 24">
              <Path
                d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z"
                stroke={color.ink}
                strokeWidth={1.8}
                strokeLinejoin="round"
                fill="none"
              />
            </Svg>
            <Text style={styles.wayText}>Every kind</Text>
          </Pressable>
        </View>

        <View style={styles.head}>
          <Text style={type.h3}>Not answered</Text>
          <View style={styles.headRight}>
            <Text style={styles.count}>
              {all.length === 0 ? 'All clear' : `${all.length} waiting`}
            </Text>

            {all.length > 0 ? (
              <Pressable
                onPress={clearAll}
                onBlur={() => setClearing(false)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={
                  clearing
                    ? `Confirm setting aside all ${all.length}`
                    : 'Set every outstanding item aside'
                }
                style={({ pressed }) => [
                  styles.clear,
                  clearing && styles.clearArmed,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.clearText, clearing && styles.clearTextArmed]}>
                  {clearing ? 'Sure?' : 'Clear'}
                </Text>
              </Pressable>
            ) : skipped > 0 ? (
              // Only where the list is empty, which is the one moment an undo
              // is about something you can see the result of.
              <Pressable
                onPress={() => actions.unskipInbox()}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Put back everything that was set aside"
                style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
              >
                <Text style={styles.clearText}>Undo</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {items.length === 0 ? (
          <Text style={styles.empty}>
            Nothing outstanding. Every check-in, question and follow-up up to now has an answer.
          </Text>
        ) : (
          <ScrollView style={styles.list} contentContainerStyle={styles.listBody}>
            {/* One day, always. The bell is what is open today — a carried-over
                task or a stale follow-up is listed here because it is still
                waiting now, and says its own age on its second line rather
                than under a heading for a day that has finished. */}
            <View style={styles.day}>
              <Text style={styles.dayLabel}>{dayLabel(items[0].date)}</Text>
              {items.map((item) => (
                <Row
                  key={item.id}
                  item={item}
                  onPress={() => open(item)}
                  onSkip={() => actions.skipInbox(item.id)}
                />
              ))}
            </View>

            {hidden > 0 ? (
              // Said outright rather than silently cut: the ones off the end
              // are still open, and a list that hid them would be lying about
              // how much of the day is still waiting.
              <Text style={styles.more}>{hidden} more, not listed</Text>
            ) : null}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

/**
 * One outstanding thing.
 *
 * The tone is the whole signal: amber for an hour that went by, red for two
 * check-ins behind. Carried by the time stamp and a bar down the left rather
 * than a fill, so a screenful of these reads as a list rather than as an
 * alarm — the same restraint the day rail uses for the same two states.
 */
function Row({
  item,
  onPress,
  onSkip,
}: {
  item: InboxItem;
  onPress: () => void;
  /** Takes it off the list without answering it. */
  onSkip: () => void;
}) {
  const tone = item.status === 'overdue' ? color.overdue : color.late;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}${item.time ? `, due ${item.time}` : ''}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={[styles.bar, { backgroundColor: tone }]} />

      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>
          {item.title}
        </Text>
        {item.detail ? (
          <Text style={styles.detail} numberOfLines={1}>
            {item.detail}
          </Text>
        ) : null}
        <Text style={[styles.when, { color: tone }]}>
          {item.time ? `${item.time} · ` : ''}
          {KIND_LABEL[item.kind]}
          {item.status === 'overdue' ? ' · overdue' : ''}
        </Text>
      </View>

      {/* Set aside, without answering. Its own target rather than a swipe:
          the sheet scrolls vertically and the rows are short, so a horizontal
          gesture here is one nobody would find and half of them would fire by
          accident. */}
      <Pressable
        onPress={onSkip}
        hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
        accessibilityRole="button"
        accessibilityLabel={`Skip ${item.title}`}
        style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
      >
        <Text style={styles.skipText}>Skip</Text>
      </Pressable>

      {item.kind === 'task' ? (
        // A task is the one row that finishes here rather than opening
        // something, so it wears the control that finishes it.
        <View style={styles.tick}>
          <Svg width={18} height={18} viewBox="0 0 24 24">
            <Path
              d="M5 12.5l4.5 4.5L19 7.5"
              stroke={color.good}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </View>
      ) : (
        <Svg width={16} height={16} viewBox="0 0 24 24" style={styles.chevron}>
          <Path
            d="M9 5l7 7-7 7"
            stroke={color.inkFaint}
            strokeWidth={1.8}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      )}
    </Pressable>
  );
}

/** What kind of thing went unanswered, in the fewest words that distinguish it. */
const KIND_LABEL: Record<InboxItem['kind'], string> = {
  'check-in': 'Check-in',
  question: 'Your question',
  trigger: 'Trigger',
  'follow-up': 'Follow-up',
  task: 'Task · tap to close',
};

function dayLabel(date: string): string {
  if (date === dayKey()) return 'Today';
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date === dayKey(yesterday)) return 'Yesterday';
  return rowDate(date);
}

const styles = StyleSheet.create({
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  clear: {
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  clearArmed: { borderColor: color.overdue, backgroundColor: color.overdueFixed },
  clearText: { ...type.eyebrow, fontSize: 11, color: color.inkSoft },
  clearTextArmed: { color: color.overdue },
  skip: { paddingHorizontal: 8, paddingVertical: 4 },
  skipText: { ...type.eyebrow, fontSize: 11, color: color.inkFaint },
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 80 },
  scrim: { flex: 1, backgroundColor: 'rgba(17,24,39,0.35)' },
  sheet: {
    // Capped rather than sized to its content: a week of missed check-ins is
    // taller than the screen, and a sheet that grows past the top edge takes
    // its own scroller off with it.
    maxHeight: '76%',
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  grip: {
    width: 38,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: color.line,
    alignSelf: 'center',
    marginBottom: 10,
  },

  /**
   * The two ways in, side by side above what is waiting.
   *
   * Unequal on purpose. Capture is the errand nine times out of ten, so it is
   * the filled one; "every kind" is the occasional one and is drawn as an
   * outline, which is the app's usual way of saying primary and secondary
   * without adding a third colour.
   */
  ways: { flexDirection: 'row', gap: 10, paddingBottom: 14 },
  way: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    paddingVertical: 15,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  wayPrimary: { backgroundColor: color.primary, borderColor: color.primary },
  wayText: { ...type.button, fontSize: 14, color: color.ink },
  wayPrimaryText: { ...type.button, fontSize: 14, color: color.onAccent },

  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  count: { ...type.small, fontFamily: font.semibold, color: color.inkFaint },

  empty: { ...type.bodyMuted, paddingVertical: 18 },

  list: { marginTop: 6 },
  listBody: { paddingBottom: 6 },
  day: { marginTop: 12 },
  dayLabel: { ...type.eyebrow, fontSize: 10, color: color.inkFaint, marginBottom: 4 },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  pressed: { opacity: 0.6 },
  bar: { width: 3, alignSelf: 'stretch', borderRadius: radius.full },
  body: { flex: 1, gap: 1 },
  title: { ...type.body, fontFamily: font.semibold, fontSize: 14 },
  detail: { ...type.small, fontSize: 12, color: color.inkSoft },
  when: { ...type.small, fontSize: 11, fontFamily: font.medium },
  chevron: { marginLeft: 2 },
  tick: {
    width: 30,
    height: 30,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },

  more: { ...type.small, fontSize: 11, color: color.inkFaint, paddingTop: 12 },
});
