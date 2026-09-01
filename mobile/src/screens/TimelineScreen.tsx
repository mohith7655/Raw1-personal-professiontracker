import React from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CategoryPicker } from '../components/CategoryPicker';
import { TagManager } from '../components/TagManager';
import { CheckInTimeline } from '../components/CheckInTimeline';
import { SpeedDialFAB } from '../components/SpeedDialFAB';
import { ThreeDotsMenu } from '../components/ThreeDotsMenu';
import { ResponsesSheet } from '../components/ResponsesSheet';
import { CalendarIcon, MonthPicker } from '../components/MonthPicker';
import { Card, EmptyState } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { TagGlyph } from '../components/TagGlyph';
import { TravelCard } from '../components/TravelCard';
import { WeekStrip } from '../components/WeekStrip';
import { dayKey, fromMinutes, hoursLabel, minutesOfDay, shortDate } from '../lib/date';
import { dayFeeling } from '../lib/feeling';
import { readiness } from '../lib/health';
import {
  checkPoints,
  isAnswerMark,
  pendingPrompts,
  slotSeenId,
  unansweredOn,
  weekCheckIns,
  type CheckQuestion,
  type Slot,
} from '../lib/prompts';
import { buildTimeline, KIND_DOMAIN, type TimelineEvent, type TimelineKind } from '../lib/timeline';
import { actions, answeredOn, hydrationFor, useStore } from '../store';
import { color, hairline, radius, type } from '../theme';
import { categoriesOf, GLASS_ML, TAG_COLORS, type Night, type Routine, type Tag } from '../types';

type QuickKind = 'sleep' | 'emotion' | 'meal' | 'task' | 'idea' | 'meeting';

/**
 * The chip's kind as the timeline names it, so picking a chip can show what
 * has been recorded under it. `meeting` is the one that differs by more than
 * capitals, which is why this is a map rather than a title-case call.
 */
const CHECK_IN_SLOTS: { key: Slot; label: string; at: number }[] = [
  { key: 'morning', label: 'Morning', at: 8 * 60 + 30 },
  { key: 'midday', label: 'Midday', at: 12 * 60 },
  { key: 'afternoon', label: 'Afternoon', at: 16 * 60 + 30 },
  { key: 'evening', label: 'Evening', at: 20 * 60 },
  { key: 'night', label: 'Night', at: 22 * 60 + 30 },
];

const QUICK_KIND: Record<QuickKind, TimelineKind> = {
  sleep: 'Sleep',
  emotion: 'Emotion',
  meal: 'Meal',
  task: 'Task',
  idea: 'Idea',
  meeting: 'Meeting',
};

/**
 * Nothing on this page is text to be selected, and a selection drag is the one
 * gesture that competes with swiping the day: the browser hands the responder
 * away mid-swipe and the day never changes. Typed loosely because `userSelect`
 * is a web style this React Native version does not declare.
 */
const NO_SELECT = { userSelect: 'none' } as unknown as ViewStyle;


/**
 * The tab's single-day view. A date is always selected, and every card reads it.
 *
 * The day rail, the week, the metrics and the manual entries all live here
 * because they are all answers to "what happened on this day" — split across
 * two tabs, picking a day on one of them left the other still showing today.
 */
export function TimelineScreen({
  onBack,
  onCheckIn,
  onSpeak,
  onManageRoutines,
}: {
  onBack?: () => void;
  /** Opens the check-in sheet. Absent where nothing can answer, e.g. a preview. */
  /** Raised with the point tapped, so a missed slot reopens as itself. */
  onCheckIn?: (target?: { at: number; date: string }) => void;
  /** Answers one question out loud, on the day and hour it was asked. */
  onSpeak?: (question: CheckQuestion, at: { date: string; time: string }) => void;
  /** Opens the Triggers and Places management screen. */
  onManageRoutines?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const [selectedDate, setSelectedDate] = React.useState(dayKey());
  const [zoomed, setZoomed] = React.useState(false);
  const [monthOpen, setMonthOpen] = React.useState(false);
  /** The kind the day's feed is narrowed to, or null for all of it. */
  const [feedFilter, setFeedFilter] = React.useState<QuickKind | null>(null);
  /**
   * A tag the two lists below are narrowed to, or null for all of them.
   *
   * Sits alongside the kind chip rather than replacing it: "meals" and "meals
   * tagged eating out" are different questions, and answering the second by
   * making you give up the first would be a worse filter than none.
   */
  const [tagFilter, setTagFilter] = React.useState<string | null>(null);
  /**
   * The category above that tag — the heading, not the finer label.
   *
   * Its own piece of state rather than something read off the tag, because a
   * category is worth choosing on its own: "anything about work" is a question
   * you have before you know which of work's tags you meant, and it is the
   * only one answerable on a day whose entries were filed under the heading
   * itself. Picking one also narrows the tag row beneath it to that category's
   * own, which is what makes a list of thirty labels usable.
   */
  const [categoryFilter, setCategoryFilter] = React.useState<string | null>(null);
  /**
   * A routine the lists below are narrowed to, or null for all of them.
   *
   * Its own filter rather than a tag, even though a routine's labels already
   * reach its answers: those say what an answer was about, and this says which
   * part of the day produced it. "Everything my morning routine got out of me"
   * is a question about the routine, and no combination of tags asks it — two
   * routines can carry the same labels, and an answer can wear a routine's tag
   * without having come from it.
   */
  const [routineFilter, setRoutineFilter] = React.useState<string | null>(null);
  const [tagManagerOpen, setTagManagerOpen] = React.useState(false);

  const today = dayKey();
  const timeline = React.useMemo(() => buildTimeline(state), [state]);
  const events = React.useMemo(() => timeline.filter((event) => event.date === selectedDate), [timeline, selectedDate]);
  const night = state.nights.find((item) => item.date === selectedDate);
  const metrics = state.metrics[selectedDate];
  const water = hydrationFor(state, selectedDate);
  const healthScore = readiness(state, selectedDate);
  const answered = state.answered[selectedDate] ?? [];
  const checkIns = CHECK_IN_SLOTS.filter((slot) => answered.includes(slotSeenId(slot.key))).length;
  const feeling = dayFeeling(state, selectedDate);
  // Resolved rather than stored: a tag renamed or deleted has to change here
  // too, and a filter pointing at a tag that is gone would filter to nothing
  // with no way to see why.
  const filterTag = state.tags.find((tag) => tag.id === tagFilter) ?? null;
  /**
   * The id actually filtered on — null once the tag behind it is gone.
   *
   * Deleting a tag while it is the active filter would otherwise leave both
   * lists matching an id nothing carries: empty, with nothing on screen naming
   * the reason. A filter whose subject no longer exists is not a filter.
   */
  const activeTag = filterTag?.id ?? null;
  /** The headings, which is every tag that sits under nothing. */
  const categories = React.useMemo(() => categoriesOf(state.tags), [state.tags]);
  // Resolved the same way as the tag, and for the same reason: a category
  // deleted while it was chosen must stop narrowing anything.
  const filterCategory = categories.find((tag) => tag.id === categoryFilter) ?? null;
  const activeCategory = filterCategory?.id ?? null;
  /**
   * What the tag row offers: the chosen category's own tags, or every tag that
   * is not itself a category when no heading is chosen.
   *
   * Categories are kept out of the row either way — they have their own control
   * directly above it now, and a label that appeared in both rows would be two
   * different-looking buttons doing the same thing.
   */
  const offered = React.useMemo(() => {
    const heads = new Set(categories.map((tag) => tag.id));
    const tags = state.tags.filter((tag) => !heads.has(tag.id));
    return activeCategory ? tags.filter((tag) => tag.parentId === activeCategory) : tags;
  }, [state.tags, categories, activeCategory]);
  /**
   * The ids an entry may carry to survive the filter, or null for no filter.
   *
   * A tag means that tag alone. A category on its own means the heading *and
   * everything under it*, because "Work" is not a label most entries wear —
   * the entries wear its children, and a heading that hid them would read as
   * an empty category rather than a narrowing.
   */
  const filterIds = React.useMemo(() => {
    if (activeTag) return [activeTag];
    if (!activeCategory) return null;
    return [
      activeCategory,
      ...state.tags.filter((tag) => tag.parentId === activeCategory).map((tag) => tag.id),
    ];
  }, [activeTag, activeCategory, state.tags]);
  /** Whether an entry is inside the current filter. */
  const inFilter = React.useCallback(
    (tagIds: string[] | undefined) =>
      !filterIds || (tagIds ?? []).some((id) => filterIds.includes(id)),
    [filterIds],
  );
  /** What is narrowing the lists, named — the finer label wins if both are set. */
  const filterLabel = filterTag?.label ?? filterCategory?.label ?? null;

  /**
   * The routines that have actually produced something, plus whichever one is
   * selected.
   *
   * A routine that has never raised an answer is a row of chips that filter to
   * nothing, and this strip is for reading a day back rather than for browsing
   * the settings. The selected one is kept regardless so the chip you tapped
   * does not vanish out from under the filter it is applying.
   */
  const filterRoutine = state.routines.find((r) => r.id === routineFilter) ?? null;
  const offeredRoutines = React.useMemo(() => {
    const produced = new Set(timeline.map((event) => event.routineId).filter(Boolean));
    return state.routines.filter((r) => produced.has(r.id) || r.id === routineFilter);
  }, [state.routines, timeline, routineFilter]);

  /** Whether an entry came out of the routine being filtered by. */
  const inRoutine = React.useCallback(
    (id: string | undefined) => !routineFilter || id === routineFilter,
    [routineFilter],
  );

  /**
   * Chooses a heading, and drops a tag that no longer lives under it.
   *
   * Leaving the tag would keep filtering by a label the row below no longer
   * shows: a list narrowed to nothing, by a control that has gone off screen.
   */
  const pickCategory = (next: string | undefined) => {
    setCategoryFilter(next ?? null);
    if (!next) return;
    setTagFilter((current) =>
      current && state.tags.find((tag) => tag.id === current)?.parentId === next ? current : null,
    );
  };

  /**
   * A heading written here rather than on the Tags screen.
   *
   * The same one-line trip the Questions screen offers, for the same reason:
   * the moment you notice a category is missing is the moment you are filing
   * something under it, and being sent to another tab loses the half-typed
   * entry on the way. Colour is taken in turn so a few made in a row stay
   * tellable apart; `null` back means the name is taken, and the field stays
   * open so it can be changed.
   */
  const createCategory = (label: string) =>
    actions.addTag(label, 'box', TAG_COLORS[categories.length % TAG_COLORS.length]);

  const headerMenuItems = React.useMemo(
    () => [
      {
        key: 'tags',
        label: 'Manage Tags & Categories',
        emoji: '🏷️',
        onPress: () => setTagManagerOpen(true),
      },
      {
        key: 'routines',
        label: 'Manage Triggers & Places',
        emoji: '🎯',
        onPress: () => onManageRoutines?.(),
      },
      {
        key: 'month',
        label: 'Open Calendar Month',
        emoji: '📅',
        onPress: () => setMonthOpen(true),
      },
    ],
    [onManageRoutines],
  );

  const speedDialActions = React.useMemo(
    () => [
      {
        key: 'entry',
        label: 'Add Manual Entry',
        emoji: '📝',
        onPress: () => setFeedFilter(null),
      },
      {
        key: 'tags',
        label: 'Manage Tags & Categories',
        emoji: '🏷️',
        onPress: () => setTagManagerOpen(true),
      },
      {
        key: 'routines',
        label: 'Manage Triggers & Places',
        emoji: '🎯',
        onPress: () => onManageRoutines?.(),
      },
      {
        key: 'calendar',
        label: 'Select Month',
        emoji: '📅',
        onPress: () => setMonthOpen(true),
      },
    ],
    [onManageRoutines],
  );

  // The rail and the day's score still read the whole day: a filter is a way
  // of looking at the entries, not a claim about what the day contained.
  const shown = React.useMemo(
    () =>
      events.filter(
        (event) =>
          (!feedFilter || event.kind === QUICK_KIND[feedFilter]) &&
          inFilter(event.tagIds) &&
          inRoutine(event.routineId),
      ),
    [events, feedFilter, inFilter, inRoutine],
  );

  const isToday = selectedDate === today;
  const now = new Date();
  const points = checkPoints(state, now, selectedDate, events);
  // Normally the seven days up to today; slid back only far enough to keep a
  // day reached by swiping inside the strip.
  const weekEnd = selectedDate >= shiftDate(today, -6) ? today : shiftDate(selectedDate, 3);
  /**
   * Each column carries its own day's score, so the week reads as seven days
   * rather than seven bars.
   *
   * Memoised because scoring a day reads a fortnight of health history behind
   * it, and this does it seven times. `now` is deliberately not a dependency:
   * it is a fresh Date every render, so listing it would rebuild this on every
   * keystroke in the entry box while changing nothing — the strip's window is
   * `weekEnd`, and that is in the list.
   */
  const week = React.useMemo(
    () =>
      weekCheckIns(state, now, weekEnd).map((day) => ({
        ...day,
        score: dayFeeling(state, day.date).score,
        // Per day, under the column it belongs to — see the note in WeekStrip.
        // A future day has nothing outstanding because it has not happened, and
        // showing it a 0 would read as a day already dealt with. What is
        // counted is what that day actually asked and never got — not every
        // question in the app, which was the same number under every column.
        unanswered: day.future ? 0 : unansweredOn(state, day.date, now),
        // Questions answered, not rows filed. These two numbers sit either
        // side of a dot and are read as a pair, so they have to be counting
        // the same thing. Rows are the wrong half of it twice over: a day
        // answered entirely "Nothing" files none and is not unanswered, and
        // `buildTimeline` now leaves those out on purpose — see `isNilAnswer`.
        answered: answeredOn(state, day.date).filter(isAnswerMark).length,
      })),
    [state, weekEnd], // eslint-disable-line react-hooks/exhaustive-deps
  );
  /**
   * What has been recorded under the selected chip, across the week on screen.
   *
   * The chips used to say only what the box below would file next. Picking one
   * is also a question — "how have I been sleeping?" — and the week already
   * being shown above is the honest window to answer it in: it moves with the
   * strip, so the list and the strip never describe different weeks.
   */
  const weekDates = React.useMemo(() => new Set(week.map((day) => day.date)), [week]);
  // A day that is over has no "waiting": nothing on it is still going to be
  // asked, whatever it left unanswered.
  /**
   * What is still outstanding on the day being looked at.
   *
   * `pendingPrompts` reads the clock, so it only means anything about today —
   * hence the second branch. A past day is not asking anything *now*, but it
   * still has questions that were never answered, and `promptsFor` is the same
   * rule with the clock taken out. The rail has always used the first number;
   * the bar above it needs the second, or every day but today would claim to
   * have nothing outstanding.
   */
  const waiting = isToday ? pendingPrompts(state).length : 0;
  const unanswered = React.useMemo(
    () => unansweredOn(state, selectedDate),
    [state, selectedDate],
  );

  /** The sheet listing what the day's questions were answered with. */
  const [responsesOpen, setResponsesOpen] = React.useState(false);

  /**
   * How far a swipe travels, decided by where it started.
   *
   * A day everywhere on the page, a week on the strip itself. Stepping one day
   * at a time to reach last Tuesday is eight gestures, and the strip is the
   * one element on the page that already stands for a week — dragging the
   * thing that shows seven days should move seven days.
   */
  const stripRef = React.useRef<View>(null);
  const onStrip = React.useRef(false);

  const step = React.useCallback((size: number, direction: -1 | 1) => {
    setSelectedDate((current) => {
      const next = shiftDate(current, size * direction);
      // Forward past today lands on today rather than doing nothing: a week
      // forward from four days ago is not a reason to stay put.
      return next > dayKey() ? dayKey() : next;
    });
  }, []);

  /**
   * Horizontal gestures change days, while vertical motion remains normal
   * scroll.
   *
   * Claimed on capture, not on bubble. The page is now mostly buttons — the
   * week's columns, the entry chips, the water tap — and a child that has
   * already taken the responder on touch-down never hands it back, so a swipe
   * that happens to start on one of them would do nothing at all. The
   * thresholds keep taps and vertical scrolling out of it: nothing is claimed
   * until the finger has travelled sideways and mostly sideways.
   */
  const swipe = React.useMemo(() => {
    const sideways = (gesture: { dx: number; dy: number }) =>
      Math.abs(gesture.dx) > 24 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.35;

    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, gesture) => sideways(gesture),
      onMoveShouldSetPanResponder: (_, gesture) => sideways(gesture),
      // Measured when the gesture starts rather than when it ends: the strip
      // moves under the finger as soon as the days change.
      onPanResponderGrant: (_, gesture) => {
        onStrip.current = false;
        stripRef.current?.measureInWindow((_x, y, _w, h) => {
          onStrip.current = gesture.y0 >= y && gesture.y0 <= y + h;
        });
      },
      // Once the swipe is claimed it is the gesture, until the finger lifts.
      // Without this the day only changed on part of the page: a drag begun
      // over a card full of text hands the responder away the moment the
      // browser decides it might be selecting the text.
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, gesture) => {
        if (Math.abs(gesture.dx) < 72) return;
        step(onStrip.current ? 7 : 1, gesture.dx > 0 ? -1 : 1);
      },
    });
  }, [step]);

  /**
   * Which day to file under, or nothing at all.
   *
   * Passing today's date explicitly is not the same as passing nothing: the
   * store treats a named day as a back-fill and stamps it midday, because
   * "some time that day" is the only honest answer for a day already gone.
   * An entry typed today happened at a minute the clock knows, and stamping
   * it noon would put breakfast and bedtime on the same mark.
   */
  const filedOn = isToday ? undefined : selectedDate;

  /**
   * The labels the box will write onto what it files: the chosen heading, and
   * the tag under it if one is chosen too.
   *
   * The same two chips both narrow the lists and file the next entry, which is
   * the point — the reason you are looking at work's meals is usually that the
   * next one is work's as well, and a second identical pair of rows for
   * "filing" would be the same choice asked twice. The line under the box says
   * which labels are about to be written, so it is never a silent one.
   *
   * A day's sleep and a day's mood are not entries and carry no labels; see
   * below.
   */
  return (
    <View style={styles.root}>
      {/* Only when this screen was pushed onto something. As a tab it is a
          band saying "Timeline" directly above the bar whose Timeline icon is
          already lit, and directly above a card that now carries the name
          itself — three statements of the same word before any content. The
          chevron is the part worth keeping, and it only exists here. */}
      {onBack ? <ScreenHeader title="Timeline" onBack={onBack} /> : null}
      <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 160 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View {...swipe.panHandlers} style={NO_SELECT}>
          <View style={styles.dateHead}>
            <View style={styles.dateHeadText}>
              {/* The screen's name on the live day, the day itself once you
                  have swiped off it — the date is the thing worth saying when
                  it is not today, and "Your live day" below already says which
                  of the two you are looking at. */}
              <Text style={type.h2}>{selectedDate === today ? 'Timeline' : shortDate(selectedDate)}</Text>
              <Text style={styles.dateSub}>{selectedDate === today ? 'Your live day' : 'Recorded day'} · swipe to change</Text>
            </View>
            <View style={styles.headActions}>
              {/* The month, for a day too far back to be worth swiping to. */}
              <Pressable onPress={() => setMonthOpen(true)} accessibilityRole="button" accessibilityLabel="Open the calendar" hitSlop={10} style={styles.iconButton}><CalendarIcon /></Pressable>
              <Pressable onPress={() => setSelectedDate(today)} accessibilityRole="button" style={styles.todayButton}><Text style={styles.todayButtonText}>Today</Text></Pressable>
              <ThreeDotsMenu items={headerMenuItems} />
            </View>
          </View>

          {/* The week is the day picker. Every column says how much of that day
              got recorded, so choosing one is choosing a day you can already
              see the shape of. */}
          <View ref={stripRef} collapsable={false}>
            <WeekStrip
              days={week}
              selected={selectedDate}
              onSelect={setSelectedDate}
              onStep={(weeks) => step(7, weeks > 0 ? 1 : -1)}
              canGoForward={!isToday}
            />
          </View>

          {/* One line, not a card.
              The counts live under their own day in the strip above; what is
              left here is the pair of doors — answer what is outstanding, or
              read back what is not. As a card this was two figures at 26pt
              with a rule between them, a third of the screen spent saying what
              seven columns already say. */}
          <View style={styles.questionsBar}>
            <Pressable
              onPress={() => onCheckIn?.(undefined)}
              disabled={!onCheckIn || unanswered === 0}
              accessibilityRole="button"
              accessibilityLabel={
                unanswered === 0
                  ? 'Nothing unanswered'
                  : `${unanswered} unanswered. Opens the check-in.`
              }
              hitSlop={8}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <Text style={styles.questionsLink}>
                {unanswered === 0 ? (
                  <Text style={styles.questionsQuiet}>Nothing unanswered</Text>
                ) : (
                  `Answer ${unanswered} →`
                )}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setResponsesOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`${events.length} answered. Opens the responses.`}
              hitSlop={8}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <Text style={styles.questionsLink}>
                {events.length === 0 ? (
                  <Text style={styles.questionsQuiet}>Nothing answered yet</Text>
                ) : (
                  `See ${events.length} answered →`
                )}
              </Text>
            </Pressable>
          </View>

          {/* The unified day timeline & check-ins card. */}
          <CheckInTimeline
            points={points}
            state={state}
            date={selectedDate}
            nowAt={isToday ? now.getHours() * 60 + now.getMinutes() : 24 * 60}
            waiting={waiting}
            night={night}
            title={isToday ? "Today's timeline & check-ins" : `Timeline · ${shortDate(selectedDate)}`}
            onOpen={(point) =>
              // Only a slot carries a target: a trigger or a standing question
              // is not a check-in that can be marked done for an hour.
              onCheckIn?.(point.kind === 'slot' ? { at: point.at, date: selectedDate } : undefined)
            }
            onSpeak={
              onSpeak && ((question, time) => onSpeak(question, { date: selectedDate, time }))
            }
            onManageRoutines={onManageRoutines}
            onSelectRoutine={(id) => setRoutineFilter(id ?? null)}
          />

          <View style={styles.topGrid}>
            <Card style={styles.scoreCard}>
              <Text style={type.eyebrow}>Day score</Text>
              <View style={styles.scoreLine}><Text style={[styles.scoreValue, feeling.score === null && styles.scoreOff]}>{feeling.score ?? '—'}</Text><Text style={styles.scoreDenom}>/100</Text></View>
              {/* The two halves the figure is an average of. Shown because the
                  average hides the thing worth knowing: a 60 built from a good
                  mood and a tired body is a different day from a 60 built the
                  other way round, and only one of them is worth acting on. */}
              <Half label="Emotional" value={feeling.mood} tone={color.primary} />
              <Half label="Physical" value={feeling.body} tone={color.secondary} />
              <Text style={styles.scoreCaption} numberOfLines={2}>{feeling.caption}</Text>
            </Card>
            <Card style={styles.scoreCard}>
              <Text style={type.eyebrow}>Readiness</Text>
              <View style={styles.scoreLine}><Text style={[styles.scoreValue, !healthScore && styles.scoreOff]}>{healthScore?.score ?? '—'}</Text><Text style={styles.scoreDenom}>/100</Text></View>
              <Text style={styles.scoreCaption} numberOfLines={2}>{healthScore ? healthScore.summary : 'Needs health history'}</Text>
            </Card>
          </View>

          {/* Under the day's measures, because it is one of them: how far you
              went and where you stopped belong beside how far you walked. */}
          <TravelCard state={state} date={selectedDate} distance={metrics?.distance} />

          <Card style={styles.metricsCard}>
            <View style={styles.sectionHead}><Text style={type.eyebrow}>Daily overview</Text><Text style={styles.sectionCount}>{events.length} entries · {checkIns}/5 check-ins</Text></View>
            <View style={styles.metrics}>
              <Metric label="Sleep" value={night ? hoursLabel(night.total) : '—'} accent={color.sleep} />
              <Metric label="Steps" value={metrics?.steps?.toLocaleString() ?? '—'} accent={color.primary} />
              <Metric label="Heart" value={metrics?.restingHr ? `${Math.round(metrics.restingHr)} bpm` : '—'} accent={color.heart} />
              <View style={styles.metric}>
                <Text style={styles.metricLabel}>Water</Text><Text style={[styles.metricValue, { color: color.water }]}>{(water / 1000).toFixed(1)} L</Text>
                <Pressable onPress={() => actions.addWater(GLASS_ML, filedOn)} accessibilityRole="button" accessibilityLabel={`Add ${GLASS_ML} millilitres of water to this day`} style={styles.waterAdd}><Text style={styles.waterAddText}>+ {GLASS_ML}ml</Text></Pressable>
              </View>
            </View>
          </Card>

          <Card style={styles.railCard}>
            <View style={styles.sectionHead}>
              <View><Text style={type.eyebrow}>Daily timeline</Text><Text style={styles.railHint}>Hold to zoom into exact timing</Text></View>
              {night && <Text style={styles.sleepSummary}>{night.bed} → {night.wake}</Text>}
            </View>
            <Pressable onLongPress={() => setZoomed(true)} onPressOut={() => setZoomed(false)} delayLongPress={250} accessibilityRole="adjustable" accessibilityLabel="Daily timeline. Press and hold to show exact times.">
              <DayRail events={events} night={night} answered={answered} zoomed={zoomed} />
            </Pressable>
            <View style={styles.railLegend}>
              <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: color.sleep }]} /><Text style={styles.legendText}>Sleep</Text></View>
              <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: color.good }]} /><Text style={styles.legendText}>Check-in</Text></View>
              <Text style={styles.legendText}>{zoomed ? 'Exact hour marks' : '24-hour overview'}</Text>
            </View>
          </Card>

          <Card style={styles.captureCard}>
            {/* Categories, then the tags that live under them, then what
                raised the entry. Three rows that narrow the list below, and
                nothing else — the card used to open with a row of kind chips
                and a box to type into, which was a second way to record on a
                page whose whole job is reading back what was recorded. One
                capture, in the corner, like everywhere else.

                The heading comes first because it is the coarser question and
                because it decides what the row beneath it offers. */}
            <CategoryPicker
              categories={categories}
              value={activeCategory ?? undefined}
              onChange={pickCategory}
              onCreate={createCategory}
              onEdit={() => setTagManagerOpen(true)}
            />

            {/* No menu of its own. Renaming a tag and renaming the heading it
                sits under are the same errand, and they open the same sheet —
                two buttons for it read as two places to go. */}
            <Text style={styles.rowLabel}>
              {activeCategory ? `${filterCategory?.label} tags` : 'Tags'}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              {offered.length === 0 ? (
                <Text style={styles.historyEmpty}>
                  {activeCategory
                    ? `Nothing under ${filterCategory?.label} yet — add tags to it in Tags.`
                    : 'No tags yet — make one in Tags.'}
                </Text>
              ) : (
                offered.map((tag) => {
                  const on = tagFilter === tag.id;
                  return (
                    <Pressable
                      key={tag.id}
                      // Tapping the chosen one again clears it: the only way
                      // back to everything, short of a second control saying so.
                      onPress={() => setTagFilter(on ? null : tag.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={
                        on ? `Stop filtering by ${tag.label}` : `Only ${tag.label}`
                      }
                      // Selected fills, like the kind chips above it — but with
                      // the tag's own colour rather than the app's accent, so
                      // the row still reads as that tag rather than as a second
                      // set of blue buttons.
                      style={[
                        styles.chip,
                        on && { backgroundColor: tag.color, borderColor: tag.color },
                      ]}
                    >
                      <TagGlyph name={tag.icon} color={on ? color.onAccent : tag.color} size={12} />
                      <Text
                        style={[
                          styles.chipText,
                          { color: on ? color.onAccent : tag.color },
                        ]}
                        numberOfLines={1}
                      >
                        {tag.label}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>

            {/* Which part of the day an answer came out of, when any of them
                has produced one. Below the tags because it is a different
                question from what an entry is about — and drawn only when
                there is something to ask it of, so a journal with no routines
                never sees a row explaining routines. */}
            {offeredRoutines.length > 0 && (
              <>
                <Text style={styles.rowLabel}>Routines</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chips}
                >
                  {offeredRoutines.map((routine) => {
                    const on = routineFilter === routine.id;
                    return (
                      <Pressable
                        key={routine.id}
                        // Tapping the chosen one again clears it, as the tags
                        // above do — one gesture back to everything.
                        onPress={() => setRoutineFilter(on ? null : routine.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={
                          on
                            ? `Stop filtering by ${routine.label}`
                            : `Only what ${routine.label} raised`
                        }
                        style={[styles.chip, on && styles.chipOn]}
                      >
                        <Text
                          style={[styles.chipText, on && styles.chipTextOn]}
                          numberOfLines={1}
                        >
                          {routine.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </>
            )}

          </Card>

          <View style={styles.feedHead}>
            {/* Both filters named, because both are narrowing what is below
                and a header that mentioned only one would be describing half
                the reason something is missing. */}
            <Text style={type.eyebrow}>
              {['Entries', feedFilter && QUICK_KIND[feedFilter], filterLabel, filterRoutine?.label]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <View style={styles.feedHeadRight}>
              {(feedFilter || activeTag || activeCategory || routineFilter) && (
                <Pressable
                  onPress={() => {
                    setFeedFilter(null);
                    setTagFilter(null);
                    setCategoryFilter(null);
                    setRoutineFilter(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Show every entry"
                  hitSlop={8}
                >
                  <Text style={styles.showAll}>Show all</Text>
                </Pressable>
              )}
              <Text style={styles.sectionCount}>{shown.length}</Text>
            </View>
          </View>
          {shown.length === 0 ? (
            <Card style={styles.emptyCard}>
              <EmptyState>
                {feedFilter || filterLabel || filterRoutine
                  ? `No ${[filterLabel, feedFilter && QUICK_KIND[feedFilter].toLowerCase()]
                      .filter(Boolean)
                      .join(' ')} entries${
                      filterRoutine ? ` from ${filterRoutine.label}` : ''
                    } on this day.`
                  : 'Nothing recorded for this day yet.'}
              </EmptyState>
            </Card>
          ) : (
            <Card style={styles.feedCard}>{shown.map((event, index) => <EventRow key={event.id} event={event} last={index === shown.length - 1} tags={state.tags} routine={state.routines.find((r) => r.id === event.routineId)} />)}</Card>
          )}
        </View>
      </ScrollView>

      {responsesOpen && (
        <ResponsesSheet
          events={events}
          title={isToday ? "Today's responses" : `Responses · ${shortDate(selectedDate)}`}
          onClose={() => setResponsesOpen(false)}
        />
      )}

      {monthOpen && (
        <MonthPicker
          selected={selectedDate}
          onSelect={(date) => {
            setSelectedDate(date);
            setMonthOpen(false);
          }}
          onClose={() => setMonthOpen(false)}
        />
      )}

      {tagManagerOpen && (
        <TagManager onClose={() => setTagManagerOpen(false)} />
      )}
    </View>
  );
}

function DayRail({ events, night, answered, zoomed }: { events: TimelineEvent[]; night?: Night; answered: string[]; zoomed: boolean }) {
  const height = zoomed ? 500 : 190;
  const ticks = zoomed ? Array.from({ length: 25 }, (_, i) => i * 60) : [0, 360, 720, 1080, 1440];
  const place = (minute: number) => Math.max(0, Math.min(height, (minute / 1440) * height));
  // Ordered by where each one lands on the rail, not by the feed's order: an
  // entry with no clock time is drawn at midday but sorts first by time, and
  // `stack` can only push rows apart if they arrive top to bottom.
  const marks = events
    .filter((event) => event.kind !== 'Sleep')
    .map((event) => ({ event, minute: event.time ? minutesOfDay(event.time) : 12 * 60 }))
    .sort((a, b) => a.minute - b.minute);
  return <View style={[styles.rail, { height }]}>
    <View style={styles.railLine} />
    {ticks.map((minute) => <View key={minute} style={[styles.hourTick, { top: place(minute) }]}><Text style={[styles.hourLabel, !zoomed && minute % 360 !== 0 && styles.hidden]}>{fromMinutes(minute)}</Text><View style={styles.hourRule} /></View>)}
    {night && <><View style={[styles.sleepBand, { top: 0, height: place(minutesOfDay(night.wake)) }]} /><View style={[styles.sleepBand, { top: place(minutesOfDay(night.bed)), bottom: 0 }]} />{zoomed && <Text style={styles.sleepLabel}>Asleep · {night.bed} → {night.wake}</Text>}</>}
    {CHECK_IN_SLOTS.map((slot) => <View key={slot.key} style={[styles.checkMark, { top: place(slot.at), backgroundColor: answered.includes(slotSeenId(slot.key)) ? color.good : color.line }]} />)}
    {stack(marks.map((mark) => place(mark.minute))).map((top, i) => {
      const { event } = marks[i];
      const accent = KIND_DOMAIN[event.kind] === 'personal' ? color.primary : color.secondary;
      return <View key={event.id} style={[styles.railEvent, { top }]}><View style={[styles.railEventDot, { backgroundColor: accent }]} /><Text numberOfLines={1} style={styles.railEventText}>{zoomed ? `${event.time || '12:00'} · ${event.title}` : event.kind}</Text></View>;
    })}
  </View>;
}

/**
 * Nudges rows apart so two entries at the same minute are both readable.
 *
 * Back-filled entries all take midday and a busy hour stacks anyway, which
 * drew every one of them on top of the last — one legible label and a pile of
 * overprinted text behind it. Each row keeps its own line at the cost of a few
 * pixels of accuracy, which is the trade the dot on the left already makes.
 */
function stack(tops: number[], gap = 15): number[] {
  let floor = -Infinity;
  return tops.map((top) => {
    const at = Math.max(top, floor + gap);
    floor = at;
    return at;
  });
}

/**
 * One record on the day.
 *
 * A task still open is drawn in the overdue red, and its node with it. Every
 * other row on this list is a thing that happened and is finished happening —
 * a meal eaten, a person met. A task is the one record that is a claim about
 * the future, so it is the one worth marking while it is still outstanding.
 */
function EventRow({
  event,
  last,
  tags,
  routine,
}: {
  event: TimelineEvent;
  last: boolean;
  tags: Tag[];
  /** The routine that raised it, already resolved — undefined for most rows. */
  routine?: Routine;
}) {
  // Resolved here rather than stored on the event: a tag renamed or recoloured
  // has to change everywhere it appears, and a deleted one has to disappear
  // rather than leave a row referring to a label nobody can see any more.
  const worn = (event.tagIds ?? [])
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => !!tag);

  const open = event.kind === 'Task' && !event.closed;
  const accent = open
    ? color.overdue
    : event.domain === 'personal'
      ? color.primary
      : color.secondary;
  return <View style={styles.event}><Text style={styles.eventTime}>{event.time || '—'}</Text><View style={styles.spine}>{!last && <View style={styles.spineLine} />}<View style={[styles.node, { backgroundColor: accent }]} /></View><View style={styles.eventBody}><Text style={[styles.eventKind, open && styles.kindDue]}>{open ? 'Task · due' : event.kind}</Text><Text style={[type.body, open && styles.due, event.closed && styles.closed]}>{event.title}</Text>{event.detail && <Text style={styles.eventDetail}>{event.detail}</Text>}{(worn.length > 0 || routine) && <View style={styles.eventTags}>{routine && <View style={styles.eventRoutine}><Text style={styles.eventRoutineText} numberOfLines={1}>⟳ {routine.label}</Text></View>}{worn.map((tag) => <View key={tag.id} style={styles.eventTag}><TagGlyph name={tag.icon} color={tag.color} size={11} /><Text style={[styles.eventTagText, { color: tag.color }]}>{tag.label}</Text></View>)}</View>}</View></View>;
}

function Metric({ label, value, accent }: { label: string; value: string; accent: string }) {
  return <View style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={[styles.metricValue, { color: accent }]}>{value}</Text></View>;
}

function shiftDate(date: string, days: number): string { const at = new Date(`${date}T12:00:00`); at.setDate(at.getDate() + days); return dayKey(at); }

/**
 * One half of the day score: a word, a bar, a figure.
 *
 * The bar is the point — two numbers side by side have to be compared, where
 * two bars are compared for you. An absent half draws its track empty rather
 * than at zero, because "not recorded" and "as bad as it gets" are opposite
 * things that a bar at nought would say identically.
 */
function Half({ label, value, tone }: { label: string; value: number | null; tone: string }) {
  return (
    <View style={styles.half}>
      <Text style={styles.halfLabel}>{label}</Text>
      <View style={styles.halfTrack}>
        {value !== null && (
          <View style={[styles.halfFill, { width: `${value}%`, backgroundColor: tone }]} />
        )}
      </View>
      <Text style={[styles.halfValue, value === null && styles.scoreOff]}>{value ?? '–'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // Two doors on one line. The numbers they refer to are in the strip above,
  // under the days they belong to.
  questionsBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 2,
    marginBottom: 6,
  },
  questionsLink: { ...type.small, fontSize: 12, fontFamily: 'InterSemiBold', color: color.primaryInk },
  questionsQuiet: { ...type.small, fontSize: 12, fontFamily: 'Inter', color: color.inkFaint },
  pressed: { opacity: 0.7 },
  root: { flex: 1, backgroundColor: color.surface }, scroll: { flex: 1 }, content: { padding: 16, gap: 14 },
  dateHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, dateHeadText: { flexShrink: 1 }, dateSub: { ...type.small, marginTop: 2 }, headActions: { flexDirection: 'row', alignItems: 'center', gap: 10 }, iconButton: { padding: 4 }, todayButton: { borderWidth: hairline.borderWidth, borderColor: color.primary, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 7 }, todayButtonText: { ...type.small, fontFamily: 'InterSemiBold', color: color.primaryInk },
  topGrid: { flexDirection: 'row', gap: 10 }, scoreCard: { flex: 1, padding: 14, minHeight: 128 }, scoreLine: { flexDirection: 'row', alignItems: 'baseline', marginTop: 8 }, scoreValue: { ...type.metric, color: color.primary }, scoreOff: { color: color.inkFaint }, scoreDenom: { ...type.unit }, scoreCaption: { ...type.small, fontSize: 11, marginTop: 4 },
  due: { color: color.overdue },
  kindDue: { color: color.overdue },
  half: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  halfLabel: { ...type.small, fontSize: 10, color: color.inkFaint, width: 56 },
  halfTrack: { flex: 1, height: 4, borderRadius: radius.full, backgroundColor: color.line, overflow: 'hidden' },
  halfFill: { height: 4, borderRadius: radius.full },
  halfValue: { ...type.small, fontSize: 10, fontFamily: 'InterSemiBold', width: 20, textAlign: 'right' },
  metricsCard: { padding: 14, gap: 12 }, sectionHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }, sectionCount: { ...type.small, fontSize: 11, textAlign: 'right' }, metrics: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: hairline.borderWidth, borderTopColor: color.line }, metric: { width: '50%', paddingTop: 12, gap: 3 }, metricLabel: { ...type.eyebrow, fontSize: 10 }, metricValue: { ...type.body, fontFamily: 'InterSemiBold', fontSize: 16 }, waterAdd: { alignSelf: 'flex-start', paddingVertical: 2 }, waterAddText: { ...type.small, fontFamily: 'InterSemiBold', fontSize: 11, color: color.water },
  railCard: { padding: 14, gap: 10 }, railHint: { ...type.small, fontSize: 11, marginTop: 2 }, sleepSummary: { ...type.small, fontFamily: 'InterSemiBold', color: color.sleep }, rail: { marginLeft: 44, position: 'relative', marginTop: 2 }, railLine: { position: 'absolute', top: 0, bottom: 0, left: 12, width: 2, backgroundColor: color.line }, hourTick: { position: 'absolute', left: -44, right: 0, flexDirection: 'row', alignItems: 'center', marginTop: -7 }, hourLabel: { ...type.small, width: 36, fontSize: 10, color: color.inkFaint }, hourRule: { flex: 1, height: hairline.borderWidth, backgroundColor: color.line }, hidden: { opacity: 0 }, sleepBand: { position: 'absolute', left: 5, width: 14, backgroundColor: color.sleep, opacity: 0.22, borderRadius: radius.full }, sleepLabel: { position: 'absolute', left: 26, top: 4, ...type.small, color: color.sleep, fontFamily: 'InterSemiBold', fontSize: 11 }, checkMark: { position: 'absolute', left: 8, width: 10, height: 10, borderRadius: radius.full, marginTop: -5, borderWidth: 2, borderColor: color.card }, railEvent: { position: 'absolute', left: 27, right: 0, flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -8 }, railEventDot: { width: 8, height: 8, borderRadius: radius.full }, railEventText: { ...type.small, fontFamily: 'InterMedium', fontSize: 11, flex: 1 }, railLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' }, legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 }, legendDot: { width: 8, height: 8, borderRadius: radius.full }, legendText: { ...type.small, fontSize: 11 },
  eventRoutine: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.full, borderWidth: hairline.borderWidth, borderColor: color.line, paddingVertical: 1, paddingHorizontal: 7 },
  eventRoutineText: { ...type.small, fontSize: 11, color: color.textMuted },
  captureCard: { padding: 14, gap: 12 }, chips: { gap: 8 }, chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: hairline.borderWidth, borderColor: color.line, borderRadius: radius.full, paddingVertical: 7, paddingHorizontal: 12 }, chipOn: { backgroundColor: color.primary, borderColor: color.primary }, chipText: { ...type.small, fontFamily: 'InterSemiBold', fontSize: 12 }, chipTextOn: { color: color.onAccent },
  /* Outlined, never filled — a tag's colour belongs to its word everywhere in
     the app, and a solid chip here would be the one place that breaks. That
     also keeps it visibly a different axis from the filled kind chips above. */
  tagChip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: hairline.borderWidth, borderColor: color.line, borderRadius: radius.full, paddingVertical: 6, paddingHorizontal: 10 },
  tagChipText: { ...type.small, fontSize: 12 },
  tagChipTextOn: { fontFamily: 'InterSemiBold' },
  /* Names the row under it, in the same voice as the category picker's own
     label — two unlabelled rows of chips would be two controls with no way to
     tell which axis either one is. */
  rowLabel: { ...type.eyebrow, fontSize: 10, color: color.inkFaint, marginBottom: -6 },
  historyEmpty: { ...type.small, color: color.inkFaint, paddingVertical: 6 },
  feedHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }, feedHeadRight: { flexDirection: 'row', alignItems: 'center', gap: 10 }, showAll: { ...type.small, fontSize: 11, fontFamily: 'InterSemiBold', color: color.primaryInk }, emptyCard: { padding: 16 }, feedCard: { overflow: 'hidden' }, event: { flexDirection: 'row', paddingHorizontal: 14 }, eventTime: { ...type.small, width: 48, paddingTop: 14, fontSize: 12 }, spine: { width: 16, alignItems: 'center' }, spineLine: { position: 'absolute', top: 18, bottom: 0, width: hairline.borderWidth, backgroundColor: color.line }, node: { width: 8, height: 8, borderRadius: radius.full, marginTop: 16 }, eventBody: { flex: 1, paddingVertical: 11, paddingLeft: 10, borderBottomWidth: hairline.borderWidth, borderBottomColor: color.line }, eventKind: { ...type.eyebrow, fontSize: 10 }, eventDetail: { ...type.small, marginTop: 3, fontSize: 12 }, closed: { color: color.inkFaint, textDecorationLine: 'line-through' },
  eventTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 5 },
  eventTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  eventTagText: { ...type.small, fontSize: 11, fontFamily: 'InterSemiBold' },
});
