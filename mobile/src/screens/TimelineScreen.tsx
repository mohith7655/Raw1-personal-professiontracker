import React from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { isApiConfigured, summariseDay } from '../ai';
import { FilingPicker } from '../components/FilingPicker';
import { Checkbox } from '../components/Checkbox';
import { toast } from '../components/Toast';
import { EntryActions } from '../components/EntryActions';
import { EntryComposer } from '../components/EntryComposer';
import { useFloatingChromeScroll } from '../components/FloatingChrome';
import { CheckInTimeline } from '../components/CheckInTimeline';
import { LocationGlyph } from '../components/LocationGlyph';
import { StaticMap } from '../components/StaticMap';
import { SpeedDialFAB } from '../components/SpeedDialFAB';
import { ThreeDotsMenu } from '../components/ThreeDotsMenu';
import { ResponsesSheet } from '../components/ResponsesSheet';
import { CalendarIcon, MonthPicker } from '../components/MonthPicker';
import { Card, EmptyState } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { Pill } from '../components/ui';
import { TagWord } from '../components/TagWord';
import { TravelCard } from '../components/TravelCard';
import { WeekStrip } from '../components/WeekStrip';
import { runsOf } from '../lib/mentions';
import { dayKey, hoursLabel, shortDate } from '../lib/date';
import { dayIsDone, isStale } from '../lib/daySummary';
import { dayFeeling } from '../lib/feeling';
import { band, readiness, type Component } from '../lib/health';
import {
  checkPoints,
  isAnswerMark,
  pendingPrompts,
  pointPromptId,
  unansweredOn,
  weekCheckIns,
  type CheckQuestion,
} from '../lib/prompts';
import { settlementOf } from '../lib/settle';
import { buildTimeline, nested, newestFirst, sourceMark, type TimelineEvent, type TimelineKind } from '../lib/timeline';
import { actions, answeredOn, hydrationFor, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import {
  tagsIn, categoriesOf, isCategory, GLASS_ML, type Place, type Routine, type Tag } from '../types';

type QuickKind = 'sleep' | 'emotion' | 'meal' | 'task' | 'idea' | 'meeting';
type VitalKind = 'sleep' | 'steps' | 'water';
type VitalDay = { date: string; sleep: number | null; steps: number | null; water: number | null };

/** Each tile's colour, so the tile and the week under it read as one thing. */
const VITAL_TINT: Record<VitalKind, string> = {
  sleep: color.sleep,
  steps: color.secondary,
  water: color.water,
};

/** One day's reading, in the units that measure says. */
const vitalReading = (kind: VitalKind, value: number | null): string => {
  if (value === null) return 'No data';
  if (kind === 'sleep') return hoursLabel(value);
  if (kind === 'steps') return Math.round(value).toLocaleString();
  return `${Math.round(value)} ml`;
};

/**
 * The chip's kind as the timeline names it, so picking a chip can show what
 * has been recorded under it. `meeting` is the one that differs by more than
 * capitals, which is why this is a map rather than a title-case call.
 */
const QUICK_KIND: Record<QuickKind, TimelineKind> = {
  sleep: 'Sleep',
  emotion: 'Emotion',
  meal: 'Meal',
  task: 'Task',
  idea: 'Idea',
  meeting: 'Meeting',
};

/**
 * A funnel — the filter sign, in the corner of the card that does the filtering.
 *
 * Drawn here rather than imported because it is this card's own control and
 * nothing else in the app filters: an icon in `components/` is a promise that
 * two screens share it.
 */
function FilterIcon({ tint = color.inkSoft }: { tint?: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        d="M4 5h16l-6 7v6l-4 2v-8L4 5z"
        stroke={tint}
        strokeWidth={1.5}
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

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
  onOpenCategory,
}: {
  onBack?: () => void;
  /**
   * Opens the check-in sheet. Absent where nothing can answer, e.g. a preview.
   * Raised with the point tapped, so a missed slot reopens as itself, and a
   * missed question as the question — `focusPromptId` asks it first.
   */
  onCheckIn?: (target?: { at: number; date: string }, focusPromptId?: string) => void;
  /** Answers one question out loud, on the day and hour it was asked. */
  onSpeak?: (question: CheckQuestion, at: { date: string; time: string }) => void;
  /** Opens the Triggers management screen. */
  onManageRoutines?: () => void;
  /**
   * Opens one heading's whole record — see `CategoryLogScreen`.
   *
   * A separate page rather than a mode of this one. This screen is a day: the
   * week strip picks it and the chips narrow it, and a heading read back over
   * months has no day to be shown on. Absent where there is nowhere to go,
   * which is how the link below knows not to offer.
   */
  onOpenCategory?: (categoryId: string) => void;
}) {
  const { onScroll, headerInset } = useFloatingChromeScroll();
  const insets = useSafeAreaInsets();
  const state = useStore();
  const [selectedDate, setSelectedDate] = React.useState(dayKey());
  const [monthOpen, setMonthOpen] = React.useState(false);
  const [vitalOpen, setVitalOpen] = React.useState<VitalKind | null>(null);
  /**
   * Whether the three rows that narrow the list have been opened by hand.
   *
   * Shut to begin with. Most days the question is "what happened", and three
   * rows of headings, tags and routines answering a narrower one filled the
   * card before the day's own entries got a look in. The sign in the corner
   * brings them back. Nothing can be filtering before they have been opened —
   * the chips that filter are the rows themselves — and the sign carries a dot
   * while anything is, so a list narrowed and then put away still says so.
   */
  const [filtersOpen, setFiltersOpen] = React.useState(false);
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
  /** The entries window; the rest of the page remains about the selected day. */
  const [span, setSpan] = React.useState<'day' | 'last7'>('day');
  const today = dayKey();
  const timeline = React.useMemo(() => buildTimeline(state), [state]);
  const events = React.useMemo(() => timeline.filter((event) => event.date === selectedDate), [timeline, selectedDate]);
  const night = state.nights.find((item) => item.date === selectedDate);
  const metrics = state.metrics[selectedDate];
  const water = hydrationFor(state, selectedDate);
  const healthScore = readiness(state, selectedDate);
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
  const categories = React.useMemo(() => categoriesOf(tagsIn(state.tags, 'question')), [state.tags]);
  // Resolved the same way as the tag, and for the same reason: a category
  // deleted while it was chosen must stop narrowing anything.
  const filterCategory = categories.find((tag) => tag.id === categoryFilter) ?? null;
  const activeCategory = filterCategory?.id ?? null;
  /**
   * Every tag that is not itself a category — the filter's tag row.
   *
   * Categories are kept out of it — they have their own row directly above,
   * and a label in both would be two buttons doing the same thing. Narrowing
   * to the chosen heading's own tags is the filing control's job, the same
   * way it does it everywhere else.
   */
  const offered = React.useMemo(() => {
    const heads = new Set(categories.map((tag) => tag.id));
    return state.tags.filter((tag) => !heads.has(tag.id));
  }, [state.tags, categories]);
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
   * Whether anything is actually narrowing the list.
   *
   * All four axes, because any one of them makes the list shorter than the
   * day. This is what the sign in the card's corner wears its dot for: with
   * the rows put away there is otherwise nothing on screen saying that what
   * you are reading is a filtered day rather than a quiet one.
   */
  const filtering = !!(feedFilter || activeTag || activeCategory || routineFilter);
  /**
   * Whether those rows are on screen.
   *
   * Either you asked for them, or something is already filtering — a list cut
   * down by a chip that is not drawn is a list with no way back, and no sign
   * of why it is short.
   */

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

  /*
   * A heading used to be writable from here, on the reasoning that the moment
   * you notice one is missing is the moment you are filing something under it.
   * It is written on the Tags screen now, with every other change to the
   * vocabulary — one place where the words are decided, and everywhere else
   * picks from them.
   */

  // No "Manage Triggers" here. This menu belongs to the day on screen — which
  // day is being read, and how — and an item that walked off to another screen
  // was the one thing in it that did not answer that. The speed dial still
  // offers it, which is where an action rather than a way of looking belongs.
  const headerMenuItems = React.useMemo(
    () => [
      {
        key: 'month',
        label: 'Open Calendar Month',
        emoji: '📅',
        onPress: () => setMonthOpen(true),
      },
      /**
       * Reading back what the day was answered with.
       *
       * It used to be a link under the week strip, and that link is gone — but
       * it was the only way into the sheet, so taking the words off the page
       * without putting the door somewhere would have deleted the sheet rather
       * than the link. Here, because it is a thing you occasionally go looking
       * for rather than one of the day's headline numbers.
       */
      {
        key: 'responses',
        label: 'See answered questions',
        emoji: '✅',
        onPress: () => setResponsesOpen(true),
      },
    ],
    [],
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
        key: 'routines',
        label: 'Manage Triggers',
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
  /**
   * The day's entries, as a list to read rather than a picture of the day.
   *
   * Newest first — see `newestFirst`, which says why this one list runs the
   * other way from the rail beside it.
   */
  const spanEvents = React.useMemo(() => {
    if (span === 'day') return events;
    const from = new Date();
    from.setDate(from.getDate() - 6);
    const floor = dayKey(from);
    return timeline.filter((event) => event.date >= floor && event.date <= today);
  }, [span, events, timeline, today]);

  const shown = React.useMemo(
    () =>
      newestFirst(
        spanEvents.filter(
          (event) =>
            (!feedFilter || event.kind === QUICK_KIND[feedFilter]) &&
            inFilter(event.tagIds) &&
            inRoutine(event.routineId),
        ),
      ),
    [spanEvents, feedFilter, inFilter, inRoutine],
  );

  const isToday = selectedDate === today;
  const now = new Date();
  const points = checkPoints(state, now, selectedDate, events);

  /**
   * The day, summarised once it is over.
   *
   * Read off `events` rather than off `shown`: a filter is a way of looking at
   * the day, and a summary of "the day, but only the meals" is a summary of
   * something that never happened.
   *
   * Written once and kept — see `DaySummary`. The effect below is what buys
   * it, and it is deliberately the only thing that does: there is no button,
   * because the day ending is the event this waits for and a day is not
   * finished on request.
   */
  const daySummary = state.daySummaries?.[selectedDate];

  /**
   * Days already sent, so a render never re-buys one.
   *
   * The effect runs on every write to the journal — the store is one object
   * and any change replaces it — so without this, a day whose summary the
   * model declined would be asked again on the next keystroke, and a slow
   * reply would be asked again while it was still in flight.
   */
  const asked = React.useRef(new Set<string>());

  React.useEffect(() => {
    // Nothing AI-backed works in a build with no server, and a day is not
    // worth a request until it is over — see `dayIsDone`.
    if (!isApiConfigured) return;
    if (!dayIsDone(state, selectedDate, events)) return;

    const saved = state.daySummaries?.[selectedDate];
    // A summary that still describes the day is the finished article. One the
    // day has outgrown is re-bought, which is the case an entry filed after
    // the summary creates.
    if (saved && !isStale(saved, events)) return;

    const key = `${selectedDate}:${saved?.signature ?? 'none'}:${events.length}`;
    if (asked.current.has(key)) return;
    asked.current.add(key);

    let live = true;
    void summariseDay(selectedDate, events).then((summary) => {
      // A day left behind while the model was thinking still gets its summary
      // — it is filed against its own date, not against whatever is on screen
      // — but a screen that has gone away does not write into a dead tree.
      if (live && summary) actions.saveDaySummary(summary);
    });
    return () => {
      live = false;
    };
  }, [state, selectedDate, events]);
  // Normally the seven days up to today; slid back only far enough to keep a
  // day reached by swiping inside the strip.
  const weekEnd = selectedDate >= shiftDate(today, -6) ? today : shiftDate(selectedDate, 3);
  const vitalDays = React.useMemo<VitalDay[]>(() => {
    return Array.from({ length: 7 }, (_, index) => {
      const date = shiftDate(weekEnd, index - 6);
      const recordedWater = Object.hasOwn(state.hydration, date) || state.metrics[date]?.hydration !== undefined;
      return {
        date,
        sleep: state.nights.find((item) => item.date === date)?.total ?? null,
        steps: state.metrics[date]?.steps ?? null,
        water: recordedWater ? hydrationFor(state, date) : null,
      };
    });
  }, [state, weekEnd]);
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
  /**
   * What is still coming on the day being looked at.
   *
   * `pendingPrompts` reads the clock, so it only means anything about today —
   * a day that is over has no "waiting" whatever it left unanswered.
   *
   * There was a second number beside it, counting what a past day never
   * answered, and it existed for the pair of links under the strip. Those are
   * gone and so is it: the strip counts unanswered per column, which is where
   * that number belonged, and `unansweredOn` still does the counting there.
   */
  const waiting = isToday ? pendingPrompts(state).length : 0;

  /** The sheet listing what the day's questions were answered with. */
  const [responsesOpen, setResponsesOpen] = React.useState(false);
  /**
   * The row the reader has picked up, if any.
   *
   * One at a time, and only that one draws the ✎ that opens the sheet — see
   * `EventRow`. Held here rather than on the row so that picking a second puts
   * the first down: two pencils on one day is the column this was meant to be
   * rid of.
   */
  const [picked, setPicked] = React.useState<string | null>(null);
  /**
   * The words a new task is being written from, or null.
   *
   * Held here rather than inside the actions sheet because the sheet closes
   * first: the composer is the thing on screen afterwards, and one sheet
   * sliding out from under another is how a stack of modals goes wrong.
   */
  const [spawning, setSpawning] = React.useState<string | null>(null);
  /** The record whose actions are open, if any — see `EntryActions`. */
  const [acting, setActing] = React.useState<TimelineEvent | null>(null);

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
        if (onBack && gesture.dx > 72 && (gesture.x0 < 60 || !onStrip.current)) {
          onBack();
          return;
        }
        step(onStrip.current ? 7 : 1, gesture.dx > 0 ? -1 : 1);
      },
    });
  }, [step, onBack]);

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
      <ScrollView
        style={styles.scroll}
        /* As a tab the app header floats over this page, so the day starts
           below it and scrolls up underneath — see `FloatingChrome`. Pushed,
           it is covering the header with its own, and the inset would be a
           band of nothing under the chevron. */
        contentContainerStyle={[
          styles.content,
          { paddingTop: onBack ? 0 : headerInset, paddingBottom: insets.bottom + 160 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        <View {...swipe.panHandlers} style={[styles.screenSections, NO_SELECT]}>
          {/* The week is the day picker, and the top of the page. Every column
              says how much of that day got recorded, so choosing one is
              choosing a day you can already see the shape of.

              There was a row above it: "Timeline" in a heading — the name the
              lit tab below already wears — with the calendar, Today and the ⋮
              beside it. A whole band of the screen for three small buttons, so
              the buttons moved onto the week's own line and the band went. The
              day being read is the outlined column. */}
          <View ref={stripRef} collapsable={false}>
            <WeekStrip
              days={week}
              selected={selectedDate}
              onSelect={setSelectedDate}
              onStep={(weeks) => step(7, weeks > 0 ? 1 : -1)}
              canGoForward={!isToday}
              actions={
                <>
                  {/* The month, for a day too far back to be worth swiping to. */}
                  <Pressable
                    onPress={() => setMonthOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Open the calendar"
                    hitSlop={10}
                    style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                  >
                    <CalendarIcon size={15} />
                  </Pressable>
                  <Pressable
                    onPress={() => setSelectedDate(today)}
                    accessibilityRole="button"
                    accessibilityLabel="Back to today"
                    hitSlop={6}
                    style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.todayButtonText}>Today</Text>
                  </Pressable>
                  <ThreeDotsMenu size="sm" items={headerMenuItems} />
                </>
              }
            />
          </View>

          {/* The pair of links that used to sit here — "Answer 2 →" and "See 1
              answered →" — are gone. Both were counts of the day, and the week
              strip directly above already draws those under every one of its
              seven columns; the card directly below lists the outstanding
              questions by name and opens each of them. Two links restating the
              neighbours either side of them.

              Nothing became unreachable. The check-in opens from the nudge
              bar, from any point on the timeline and from the still-unanswered
              list; the responses moved into this page's own ⋮. */}

          {/* The unified day timeline & check-ins card. */}
          <CheckInTimeline
            points={points}
            state={state}
            date={selectedDate}
            nowAt={isToday ? now.getHours() * 60 + now.getMinutes() : 24 * 60}
            waiting={waiting}
            night={night}
            onOpen={(point) =>
              // A slot and a question carry their day and minute, and a
              // question itself as well, to be asked first — the way the
              // inbox opens one. Without them a question tapped in the
              // unanswered list opened today's queue, which on another day or
              // at another hour did not hold it. A trigger is raised by an
              // arrival rather than an hour, so it has neither.
              point.kind === 'trigger'
                ? onCheckIn?.()
                : onCheckIn?.(
                    { at: point.at, date: selectedDate },
                    point.kind === 'ask' ? pointPromptId(point.key) : undefined,
                  )
            }
            onSpeak={
              onSpeak && ((question, time) => onSpeak(question, { date: selectedDate, time }))
            }
            onManageRoutines={onManageRoutines}
            onSelectRoutine={(id) => setRoutineFilter(id ?? null)}
          />

          {/* The day's measures, in one box.
              
              Five cards sat loose on the page before — two scores, three
              vitals — each its own white rectangle on a near-white ground, so
              nothing said they were answers to one question. They are: how the
              day is going. The box says so, and the sunken ground under it is
              what makes the cards inside read as *cards*: white on white is a
              hairline, white on a sunk grey is an object.
              
              No heading on it. "Daily balance & readiness" was the two cards
              inside it read out in advance, and the sentence beside it — "Body
              only — say how you feel" — said what the empty Emotional meter
              two inches below already shows. A box does not need to announce
              what is plainly inside it. */}
          <View style={styles.group}>
          <View style={styles.topGrid}>
            <Card style={styles.scoreCard}>
              <View style={styles.scoreHead}>
                <Text style={type.eyebrow}>Day score</Text>
                {/* `band` reads a measure against its usual, and a day score is
                    already scaled the same way — 50 is the middle of it. One
                    word saves deciding whether 47 is a bad day or an ordinary
                    one, which is the question the number alone leaves open. */}
                {feeling.score !== null && <Pill label={band(feeling.score / 100)} tone="accent" />}
              </View>
              <View style={styles.scoreLine}><Text style={[styles.scoreValue, feeling.score === null && styles.scoreOff]}>{feeling.score ?? '—'}</Text><Text style={styles.scoreDenom}>/100</Text></View>
              {/* The two halves the figure is an average of. Shown because the
                  average hides the thing worth knowing: a 60 built from a good
                  mood and a tired body is a different day from a 60 built the
                  other way round, and only one of them is worth acting on. */}
              <Half label="Emotional" value={feeling.mood} tone={color.primary} />
              <Half label="Physical" value={feeling.body} tone={color.secondary} />
            </Card>
            <Card style={styles.scoreCard}>
              <View style={styles.scoreHead}>
                <Text style={type.eyebrow}>Readiness</Text>
                {/* Against yesterday, the same pill the health screen wears.
                    Readiness is only meaningful as a direction — 47 says
                    nothing on its own, 47 after 41 says the night worked. */}
                {healthScore && healthScore.delta !== null && healthScore.delta !== 0 && (
                  <Pill
                    label={`${healthScore.delta > 0 ? '↑ +' : '↓ '}${healthScore.delta}`}
                    tone={healthScore.delta > 0 ? 'good' : 'neutral'}
                  />
                )}
              </View>
              <View style={styles.scoreLine}><Text style={[styles.scoreValue, styles.readyValue, !healthScore && styles.scoreOff]}>{healthScore?.score ?? '—'}</Text><Text style={styles.scoreDenom}>/100</Text></View>
              {/* What the score is made of, drawn rather than described.
              
                  This was the summary sentence — "Sleep length is below your
                  two-week usual, which is what moved today's score most" —
                  which took three lines to name one measure and its
                  direction, and got cut off before the direction on a narrow
                  phone. The measures are all here instead, each as far from
                  the middle of its own track as it is from your fortnight:
                  right of centre is above your usual, left is below. The card
                  beside this reads the same way. */}
              {healthScore ? (
                healthScore.components.map((part) => (
                  <Drift key={part.key} label={DRIFT_LABEL[part.key]} ratio={part.ratio} />
                ))
              ) : (
                <Text style={styles.scoreCaption}>Needs health history</Text>
              )}
            </Card>
          </View>

          <View style={styles.quickVitals}>
            <Pressable
              onPress={() => setVitalOpen((open) => (open === 'sleep' ? null : 'sleep'))}
              accessibilityRole="button"
              accessibilityLabel="Show sleep for the last 7 days"
              style={({ pressed }) => [styles.quickVital, pressed && styles.pressed]}
            >
              {/* The glyph alone. The word under a figure this size was the
                  third thing on a card that says one thing, and a moon, a
                  footprint and a drop are not words anybody has to learn. The
                  press still reads out "Show sleep for the last 7 days". */}
              <Text style={styles.quickVitalLabel}>🌙</Text>
              <Text style={styles.quickVitalValue} numberOfLines={1} adjustsFontSizeToFit>
                {night ? hoursLabel(night.total) : '—'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setVitalOpen((open) => (open === 'steps' ? null : 'steps'))}
              accessibilityRole="button"
              accessibilityLabel="Show steps for the last 7 days"
              style={({ pressed }) => [styles.quickVital, pressed && styles.pressed]}
            >
              <Text style={styles.quickVitalLabel}>👟</Text>
              <Text style={styles.quickVitalValue} numberOfLines={1} adjustsFontSizeToFit>
                {metrics?.steps?.toLocaleString() ?? '—'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setVitalOpen((open) => (open === 'water' ? null : 'water'))}
              accessibilityRole="button"
              accessibilityLabel="Show water for the last 7 days"
              style={({ pressed }) => [styles.quickVital, pressed && styles.pressed]}
            >
              <Text style={styles.quickVitalLabel}>💧</Text>
              <Text
                style={[styles.quickVitalValue, { color: color.water }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {water > 0 ? `${water} ml` : `+${GLASS_ML} ml`}
              </Text>
            </Pressable>
          </View>

          {/* The week behind the tile just pressed, under it.
          
              It was a bottom sheet: a dimmed page, a panel over the day, a
              Done button — the whole apparatus of leaving somewhere, for seven
              numbers. They belong under the tile they come from, on the page
              that raised them, and pressing the tile again puts them away. */}
          {vitalOpen && (
            <View style={styles.vitalDrop}>
              {vitalDays.map((day) => (
                <View key={day.date} style={styles.vitalDropRow}>
                  <Text style={styles.vitalDropDate}>{shortDate(day.date)}</Text>
                  <Text style={[styles.vitalDropValue, { color: VITAL_TINT[vitalOpen] }]}>
                    {vitalReading(vitalOpen, day[vitalOpen])}
                  </Text>
                </View>
              ))}
              {vitalOpen === 'water' && (
                <Pressable
                  onPress={() => actions.addWater(GLASS_ML, filedOn)}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${GLASS_ML} millilitres of water to this day`}
                  style={({ pressed }) => [styles.addWaterButton, pressed && styles.pressed]}
                >
                  <Text style={styles.addWaterButtonText}>+ Add {GLASS_ML} ml</Text>
                </Pressable>
              )}
            </View>
          )}
          </View>

          {/* Outside the box, because it is not one of the day's measures: how
              far you went and where you stopped is a record of the day rather
              than a reading of it. */}
          <TravelCard state={state} date={selectedDate} distance={metrics?.distance} />

          <View style={styles.rangeToolbar}>
            <View style={styles.rangeSegment} accessibilityRole="radiogroup">
              {(
                [
                  ['Today', () => { setSpan('day'); setSelectedDate(today); }, span === 'day' && selectedDate === today],
                  ['Yesterday', () => { setSpan('day'); setSelectedDate(shiftDate(today, -1)); }, span === 'day' && selectedDate === shiftDate(today, -1)],
                  ['Past 7d', () => setSpan('last7'), span === 'last7'],
                ] as [string, () => void, boolean][]
              ).map(([label, pick, active]) => (
                <Pressable
                  key={label}
                  onPress={pick}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Show ${label}`}
                  style={({ pressed }) => [
                    styles.rangeOption,
                    active && styles.rangeOptionActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.rangeOptionText, active && styles.rangeOptionTextActive]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.rangeActions}>
              <Text style={styles.rangeCount}>{shown.length} {shown.length === 1 ? 'Entry' : 'Entries'}</Text>
              <Pressable
                onPress={() => setFiltersOpen((open) => !open)}
                accessibilityRole="button"
                accessibilityState={{ expanded: filtersOpen }}
                accessibilityLabel={filtersOpen ? 'Hide the filters' : 'Show the filters'}
                hitSlop={8}
                style={({ pressed }) => [styles.filterSign, pressed && styles.pressed]}
              >
                <FilterIcon tint={filtering ? color.primaryInk : color.inkSoft} />
                {filtering && <View style={styles.filterDot} />}
              </Pressable>
            </View>
          </View>

          {filtersOpen && (
            <Card style={styles.captureCard}>

            {/* A category with the tags that live under it beside it, then
                what raised the entry. Two rows that narrow the list below, and
                nothing else — the card used to open with a row of kind chips
                and a box to type into, which was a second way to record on a
                page whose whole job is reading back what was recorded. One
                capture, in the corner, like everywhere else.

                The first is the shared filing control, not a picker of this
                page's own: a category chosen to narrow the day looks and
                behaves exactly like one chosen to file an entry, so the two
                read as the same thing — which they are. Not faded behind it,
                though: narrowing is not filing. One tag at a time, because
                this narrows rather than files: choosing a second replaces the
                first. */}
            <FilingPicker
              categories={categories}
              tags={offered}
              categoryId={activeCategory ?? undefined}
              tagIds={activeTag ? [activeTag] : []}
              locked={false}
              onCategory={pickCategory}
              onToggleTag={(id) => setTagFilter((current) => (current === id ? null : id))}
            />

            {/* The way out of the day, offered only once there is a heading to
                take.

                The chip above narrows *this day* to the heading, which is what
                it has always done and what the page is for. The other question
                a heading exists to answer — what it has held all along — has
                no day to be asked on, so it gets a page of its own and this is
                the door to it. A link rather than a second meaning for the
                chip: one tap that narrows a day and another that leaves the
                screen entirely would be two errands on one control, told apart
                only by which one you did last. */}
            {activeCategory && onOpenCategory && (
              <Pressable
                onPress={() => onOpenCategory(activeCategory)}
                accessibilityRole="button"
                accessibilityLabel={`See everything filed under ${filterCategory?.label}`}
                style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}
              >
                <Text style={styles.seeAllText}>
                  See everything under {filterCategory?.label} →
                </Text>
              </Pressable>
            )}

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
          )}

          {/* Above the entries rather than under them: it is the reading of
              the day, and the day itself is what follows. Nothing is drawn
              while the model is thinking — the AI in this app is additive, so
              a summary that is not ready yet looks like a day that has not
              been summarised, which is exactly what it is. */}
          {daySummary && (
            <Card style={styles.summaryCard}>
              <Text style={type.eyebrow}>
                {isToday ? 'Today in summary' : `${shortDate(selectedDate)} in summary`}
              </Text>
              <Text style={styles.summaryHeadline}>{daySummary.headline}</Text>
              <Text style={styles.summaryBody}>{daySummary.summary}</Text>
            </Card>
          )}

          <View style={styles.feedHead}>
            <View style={styles.feedTitle}>
              <Text style={type.eyebrow}>
                {[
                  'Entries',
                  span === 'last7' && 'Past 7 days',
                  feedFilter && QUICK_KIND[feedFilter],
                  filterLabel,
                  filterRoutine?.label,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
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
            <View style={styles.feedCard}>{nested(shown).map((event, index, rows) => <EventRow key={event.id} event={event} under={event.under} last={index === rows.length - 1} tags={state.tags} places={state.places} routine={state.routines.find((r) => r.id === event.routineId)} picked={picked === event.id} onPick={() => setPicked((was) => (was === event.id ? null : event.id))} onOpen={() => setActing(event)} />)}</View>
          )}
        </View>
      </ScrollView>

      {/* Read off `events` rather than held whole, so a record edited in the
          sheet redraws it rather than leaving the copy it opened with. Gone
          from the day — deleted — closes it. */}
      {acting && (
        <EntryActions
          event={events.find((e) => e.id === acting.id) ?? acting}
          onClose={() => setActing(null)}
          /* The words go to the composer rather than straight into a task: a
             task made from a meeting is exactly the one that wants a deadline
             on it, and the actions sheet has no room to ask. */
          onSpawnTask={(words) => {
            setActing(null);
            setSpawning(words);
          }}
        />
      )}

      {/* A task being written out of something else — see `EntryComposer`. */}
      {spawning !== null && (
        <EntryComposer
          kind="task"
          seed={{ title: spawning }}
          onClose={() => setSpawning(null)}
        />
      )}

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

    </View>
  );
}

/**
 * One record on the day.
 *
 * A task still open is drawn in the overdue red, and its node with it. Every
 * other row on this list is a thing that happened and is finished happening —
 * a meal eaten, a person met. A task is the one record that is a claim about
 * the future, so it is the one worth marking while it is still outstanding.
 */
/**
 * An entry's words, with the questions it was asked drawn as questions.
 *
 * A template run files as every question above the answer it got — see
 * `asAsked` — and filed as one flat string all of it arrived in the same
 * grey, so a row was a wall of text in which the things the app asked and the
 * things the person said were indistinguishable. The questions are the spine
 * of the record and reading one back means finding them first.
 *
 * The shape is read rather than guessed at, and that matters: `asAsked` joins
 * each question to its answer with a single break and separates the pairs with
 * a blank line, so the first line of a block of two or more *is* the question.
 * Matching on a trailing "?" would have been the guess — it would have bolded
 * a question somebody asked inside an answer, and missed every question of
 * their own that does not end in one.
 *
 * A single line is left exactly as it was: an ordinary entry was never an
 * interview, and the name a run was given is not a question either.
 */
function EntryText({
  text,
  style,
  names = [],
  tint,
}: {
  text: string;
  style?: StyleProp<TextStyle>;
  /**
   * The people to light up inside the words — see `runsOf`.
   *
   * A meeting's record is mostly prose about people, and the people in it were
   * invisible: four names in one sentence, and nothing on the page saying any
   * of them was a name. The chips on the row say *who*; this says *where*.
   */
  names?: string[];
  /** The heading's colour, so a name reads as one of its people. */
  tint?: string;
}) {
  /** One line, with the names in it drawn as labels — see `runsOf`. */
  const lit = (line: string, key: React.Key, lineStyle?: StyleProp<TextStyle>) => {
    const runs = runsOf(line, names);
    if (runs.length === 1 && !runs[0].name) {
      return (
        <Text key={key} style={lineStyle}>
          {line}
        </Text>
      );
    }
    return (
      <Text key={key} style={lineStyle}>
        {runs.map((run, i) =>
          run.name ? (
            // A hash in front, because that is what a label looks like
            // everywhere else in this app — the chip on the row, the picker it
            // was chosen from, the filter that finds it again.
            //
            // Not through `hashed`, which lower-cases: that is right for a
            // label somebody typed and wrong for a name. "Mohith" is a name
            // and "mohith" is not, and the case is the only thing carrying it.
            <Text key={i} style={[styles.entryName, tint ? { color: tint } : null]}>
              #{run.text}
            </Text>
          ) : (
            run.text
          ),
        )}
      </Text>
    );
  };

  const blocks = text.split(/\n{2,}/);
  if (blocks.length === 1 && !blocks[0].includes('\n')) {
    return lit(text, 'one', style);
  }

  return (
    <View style={styles.entryBlocks}>
      {blocks.map((block, index) => {
        const [first, ...rest] = block.split('\n');
        const asked = rest.length > 0;
        return (
          <Text key={index} style={style}>
            <Text style={asked ? styles.askedLine : undefined}>{first}</Text>
            {asked ? '\n' : ''}
            {asked ? lit(rest.join('\n'), `${index}:body`) : null}
          </Text>
        );
      })}
    </View>
  );
}

function EventRow({
  event,
  under,
  last,
  tags,
  places,
  routine,
  picked,
  onPick,
  onOpen,
}: {
  event: TimelineEvent;
  last: boolean;
  tags: Tag[];
  places: Place[];
  /** The routine that raised it, already resolved — undefined for most rows. */
  routine?: Routine;
  /**
   * Whether this is the row the reader has their finger on.
   *
   * One at a time, and only that one shows the way in. A ✎ on every row is a
   * column of them down the side of a day — the same glyph repeated eight
   * times, which stops being a control and becomes a texture. Asked for by
   * pressing the row, which is where the attention already is.
   */
  picked: boolean;
  /**
   * Whether this came out of the row above it — see `nested`.
   *
   * Drawn indented, under its parent and out of clock order. A task a meeting
   * left you owing belongs with the meeting; four rows below it under a
   * heading of its own, the connection is something the reader has to guess.
   */
  under?: boolean;
  /** Picks this row, or puts it down again. */
  onPick: () => void;
  /** Opens what can be done to this record — see `EntryActions`. */
  onOpen: () => void;
}) {
  // Resolved here rather than stored on the event: a tag renamed or recoloured
  // has to change everywhere it appears, and a deleted one has to disappear
  // rather than leave a row referring to a label nobody can see any more.
  const worn = (event.tagIds ?? [])
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => !!tag)
    /* Headings first, labels after, whatever order they were filed in.
       The heading is what the row is about and the labels qualify it, so the
       pair reads one way round; left in storage order it read whichever way
       the entry happened to be tagged, which made the same two facts lead
       with a different one on every other row. */
    .sort((a, b) => Number(isCategory(tags, b)) - Number(isCategory(tags, a)));
  const place = event.placeId ? places.find((item) => item.id === event.placeId) : undefined;

  const open = event.kind === 'Task' && !event.closed;
  const accent = open
    ? color.overdue
    : event.domain === 'personal'
      ? color.primary
      : color.secondary;
  /**
   * Where it is filed — the first line of the card.
   *
   * It sat under the words, which is where a footnote goes, and this is not a
   * footnote. Scanning a day is scanning for a kind of thing: the meals, the
   * work, what came out of the gym. Reading the sentence and only then finding
   * the heading it was filed under is the answer arriving after the question
   * it settles.
   *
   * Above the kind as well as above the words, because the two are not the
   * same claim: "Idea" is the app's word for which record this is, and the
   * heading is the reader's own word for what it is about. The reader's is the
   * one they came to the day looking for.
   */
  /**
   * The heading the row is filed under, if any — the reader's own word for
   * what it is about, and what makes a person on it a *Social* person rather
   * than just a name.
   */
  const heading = worn.find((tag) => isCategory(tags, tag));

  // A person can be both read out of the words and deliberately filed as a
  // label. It is still one person, so keep the structured label rather than
  // drawing a second identical person chip beside it.
  const visiblePeople = (event.people ?? []).filter(
    (name) => !worn.some((tag) => tag.label.trim().toLowerCase() === name.trim().toLowerCase()),
  );

  /**
   * The names worth lighting inside the words.
   *
   * Two sources, and they answer two different questions. `event.people` is
   * what the row read out of its own sentences — see `peopleOn` — and the
   * labels it wears are what somebody decided was worth filing under, which
   * includes every person they made a tag for. A name in either is a name.
   */
  const lit = React.useMemo(
    () => [...new Set([...(event.people ?? []), ...worn.map((tag) => tag.label)])],
    [event.people, worn],
  );

  /**
   * Who put this row in the journal — see `EntrySource`.
   *
   * The glyph alone here, with the sentence on the screen reader and in the
   * sheet: this line already carries a routine, a heading, the labels under it
   * and the names the row found, and "Written by hand" spelled out would be
   * the longest thing on it and the least often surprising.
   *
   * It trails the filing rather than leading it. It led the line for a while,
   * on the argument that "was this mine" is asked before reading what a row
   * claims — but that is a question about a row you have already decided to
   * read, and the heading is how you decide. Two glyphs in front of it, one of
   * them on nearly every row, made the heading the third thing on the line and
   * the filing something you found rather than something you scanned.
   */
  const mark = sourceMark(event);

  /**
   * The claim this row makes about the future, if it makes one — see
   * `settlementOf`. Null on the four kinds that only record what happened.
   */
  const settle = settlementOf(event);

  const filed = (mark || worn.length > 0 || routine || visiblePeople.length > 0) && (
    <View style={styles.eventTags}>
      {/* What the row is filed under, at the head of the line it shares.

          The heading and its labels are the reader's own words for what the
          entry is about, and scanning a day is scanning for them. Everything
          else on this line — who wrote the row, which routine raised it — is
          provenance: worth having on the row, never worth reading first. Those
          two led the line and pushed the heading along behind a glyph and a
          rule's name, so the word the eye came for arrived third. */}
      {worn.map((tag) => (
        <TagWord key={tag.id} tag={tag} heading={isCategory(tags, tag)} />
      ))}
      {mark && (
        <Text
          style={styles.eventSource}
          accessible
          accessibilityLabel={mark.label}
        >
          {mark.glyph}
        </Text>
      )}
      {routine && (
        <View style={styles.eventRoutine}>
          <Text style={styles.eventRoutineText} numberOfLines={1}>⟳ {routine.label}</Text>
        </View>
      )}

      {/* Who the row names, pushed to the far end of the line.
          A name was the one thing a row could hold and not show — it sat in
          the third line of a detail people skim past, so scanning a week for
          the afternoons involving Mohith meant reading every one of them.

          In the heading's own colour, which is the whole of what "a Social
          person" means here: the same name on a Professional entry is drawn
          in Professional's colour, because who somebody is to you depends on
          which part of your life they turn up in. Falls back to plain ink on
          a row filed under nothing, rather than borrowing a colour that would
          claim a heading it does not have. */}
      {visiblePeople.length > 0 && (
        <View style={styles.eventPeople}>
          {visiblePeople.map((name) => (
            <View
              key={name}
              // Grouped, so a screen reader says "Social person: Mohith Kumar"
              // as one thing rather than reading a bare name out of a row.
              accessible
              accessibilityLabel={`${heading ? `${heading.label} person` : 'Person'}: ${name}`}
              style={[styles.eventPerson, heading ? { borderColor: heading.color } : null]}
            >
              <Text
                numberOfLines={1}
                style={[styles.eventPersonText, heading ? { color: heading.color } : null]}
              >
                {name}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  return (
    <Pressable
      onPress={onPick}
      accessibilityRole="button"
      accessibilityState={{ selected: picked }}
      accessibilityLabel={`${event.kind} at ${event.time || 'no time'}: ${event.title}. ${
        picked ? 'Selected.' : 'Select it to edit or delete it.'
      }`}
      style={({ pressed }) => [
        styles.event,
        under && styles.eventUnder,
        picked && styles.eventPicked,
        pressed && styles.eventPressed,
      ]}
    >
      {/*
        When it happened, and — once the row is picked up — the way into it.

        The button used to sit under the words, inside the entry, which put a
        control in the middle of the thing it acts on: a row of prose, then a
        pill, then the next row's prose. This column is already the row's
        margin rather than its content — the clock lives here and belongs to
        the record without being part of it — so the way in belongs here too,
        directly under the time it edits.

        It costs the word its glyph. A ✎ beside "Edit" was affordable across
        the body's full width and is not across 44 points, and of the two the
        word is the half that needs no learning.
      */}
      <View style={styles.eventWhen}>
        {!last && <View style={[styles.timeLine, { backgroundColor: accent }]} />}
        {/* The ring and the rail carry the colour; the clock inside is black.
            A time written in the category's own red or green reads as a
            judgement on the hour — a red 14:56 looks like a late one — when
            all it is saying is which heading the row is filed under, which the
            ring around it and the chip beside it both already say. Black
            rather than a grey, because nine points inside a coloured ring is
            the smallest type on the page and it has to stay readable. */}
        <Text style={[styles.eventTime, { borderColor: accent }]}>{event.time || '—'}</Text>
        {/* How the hour left you, directly under the hour.

            These were the last two things on the detail line, where a face
            lands wherever that sentence happens to end — a different indent on
            every row, at the tail of the smallest grey type on the page. The
            whole point of answering a night with a face rather than a number
            is that a fortnight of them can be read down a column, and there
            was no column. Here there is: the clock's own margin, one face
            above the other, at the same place on every row that has them. */}
        {!!event.feels?.length && (
          <View style={styles.eventFeels}>
            {event.feels.map((face) => (
              <Text key={face} style={styles.eventFeel}>
                {face}
              </Text>
            ))}
          </View>
        )}
        {/* One row at a time, and only that one shows the way in — see
            `picked`. A control on every row is a column of the same shape
            down the side of a day, which stops reading as a control. */}
        {picked && (
          <Pressable
            onPress={onOpen}
            accessibilityRole="button"
            accessibilityLabel={`Edit or delete this ${event.kind.toLowerCase()}`}
            hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
            style={({ pressed }) => [styles.eventEdit, pressed && styles.eventEditOn]}
          >
            <Text style={styles.eventEditText}>Edit</Text>
          </Pressable>
        )}
      </View>
      <View style={[styles.eventBody, under && styles.eventBodyUnder]}>
        {/* Where it is filed, first of the three. Scanning a day is scanning
            for a heading — the meals, the work, what came out of the gym —
            and the heading was arriving second, under a word the app chose
            for the kind of record. The kind is the app's vocabulary; the
            heading is the reader's, and the reader's goes on top. */}
        {/* What it came out of, said once at the top of the row. The indent
            says these belong together; this says why. */}
        {under && <Text style={styles.eventFrom}>↳ from the entry above</Text>}
        {filed}
        {/*
          The kind, gone from the row — except where it is carrying a state.

          It was the app's word for which of its seven lists a record lives in,
          drawn in grey over the reader's own heading, and the two rarely
          agree: "IDEA" under Health, under Emotion, under Meals. Two
          vocabularies stacked, and the top one is the one the reader chose.

          "Task · due" stays, because that is not a name for the record. It is
          a claim the row is making about the future — this is still owed — and
          nothing else on the row says it.
        */}
        {open && <Text style={[styles.eventKind, styles.kindDue]}>Task · due</Text>}
        <View style={styles.eventTitleLine}>
          <View style={styles.eventTitleCopy}>
        <EntryText
          text={event.title}
          style={[styles.eventText, open && styles.due, event.closed && styles.closed]}
          // Who to light up: the names the row already found in its own words,
          // and the labels it is filed under. The second is what makes "when
          // created those tags" true — a name you turned into a tag lights up
          // wherever it is written, and one you did not stays prose.
          names={lit}
          tint={heading?.color}
        />
          </View>
          {settle && (
            <Pressable
              onPress={() => {
                settle.run();
                toast(settle.said);
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: !!event.closed }}
              accessibilityLabel={settle.label}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={({ pressed }) => [styles.eventSettle, pressed && styles.tickOn]}
            >
              <Checkbox on={!!event.closed} tint={accent} size={18} />
            </Pressable>
          )}
        </View>
        {event.detail && <Text style={styles.eventDetail}>{event.detail}</Text>}
        {/* What was written about the record, under what the record says. In
            the caption grey and marked, because it is an annotation rather
            than more of the entry — see `Idea.aside`. */}
        {!!event.aside && <Text style={styles.eventAside}>✎ {event.aside}</Text>}

        {/* Where it happened, last, under everything the row says.

            It was a chip at the head of the row among the heading and the
            labels, which put an address in the one line the eye uses to work
            out what a row *is* — and an address is long, so it pushed the
            labels along and truncated itself doing it. Where you were is
            context for the entry rather than part of its filing, so it reads
            after the entry, the way a dateline does. */}
        {place && (
          <StaticMap
            points={[place]}
            label={`Map of ${place.name}`}
            style={styles.eventMap}
          >
            <View style={styles.eventMapLabel}>
              <LocationGlyph size={12} tint={color.primaryInk} />
              <Text numberOfLines={1} style={styles.eventMapLabelText}>{place.name}</Text>
            </View>
          </StaticMap>
        )}

      </View>

    </Pressable>
  );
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
/**
 * One half of the day score: what it is worth, then how full it is.
 *
 * The label, the bar and the figure used to share a row, which left the bar
 * about sixty pixels wide on a half-width card — too short for the difference
 * between a 40 and a 60 to be visible, so the bar was decoration and the
 * number did all the work. Stacked, the bar spans the card and the length
 * itself is the reading.
 */
function Half({ label, value, tone }: { label: string; value: number | null; tone: string }) {
  return (
    <View style={styles.half}>
      <View style={styles.halfHead}>
        <Text style={styles.halfLabel}>{label}</Text>
        <Text style={[styles.halfValue, value === null && styles.scoreOff]}>{value ?? '–'}</Text>
      </View>
      <View style={styles.halfTrack}>
        {value !== null && (
          <View style={[styles.halfFill, { width: `${value}%`, backgroundColor: tone }]} />
        )}
      </View>
    </View>
  );
}

/** The four measures, in the room a half-width card has for a word. */
const DRIFT_LABEL: Record<Component['key'], string> = {
  sleep: 'Sleep',
  deep: 'Deep',
  hrv: 'HRV',
  restingHr: 'Resting',
};

/**
 * One measure of readiness, against your own fortnight.
 *
 * Not a `Half`, though it looks like one: a half of the day score is a value
 * out of a hundred and fills from the left, where this is a *deviation* and
 * has to fill from the middle — 0.5 is "exactly your usual", and a bar that
 * started at the left edge would draw an ordinary night as half a good one.
 * The tick in the middle is the fortnight; the block is how far off it today
 * sits, and which side it fell.
 */
function Drift({ label, ratio }: { label: string; ratio: number }) {
  const held = Math.max(0, Math.min(1, ratio));
  const from = Math.min(held, 0.5);
  const width = Math.abs(held - 0.5);
  const above = held >= 0.5;
  return (
    <View style={styles.half}>
      <View style={styles.halfHead}>
        <Text style={styles.halfLabel}>{label}</Text>
        <Text style={[styles.driftBand, { color: above ? color.secondary : color.warn }]}>
          {band(held)}
        </Text>
      </View>
      <View style={styles.halfTrack}>
        <View style={styles.driftMid} />
        <View
          style={[
            styles.halfFill,
            {
              position: 'absolute',
              left: `${from * 100}%`,
              width: `${width * 100}%`,
              backgroundColor: above ? color.secondary : color.warn,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  root: { flex: 1, backgroundColor: color.surface }, scroll: { flex: 1 },
  /**
   * The page's whole rhythm, tightened.
   *
   * A day is a list you scan, and it was costing most of a screen before the
   * first entry: 16 of padding, 14 between every card, and each card 14 more
   * inside it meant the gap between two figures was wider than the figures.
   * Nothing is smaller here — every word and number is the size it was — only
   * the air between them.
   */
  content: { paddingHorizontal: 12, paddingVertical: 0 },
  /** A small, even rhythm keeps the home sections distinct without card-sized gaps. */
  screenSections: { gap: 6 },
  /**
   * The page's controls, on the week's line — see `WeekStrip`'s `actions`.
   * Sized to that line rather than to a header of their own: the week's label
   * and its count are 12pt, and a 36pt button beside them made the line a
   * header again.
   */
  iconButton: { padding: 2 },
  todayButton: { borderWidth: hairline.borderWidth, borderColor: color.primary, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  todayButtonText: { ...type.small, fontSize: 11, lineHeight: 16, fontFamily: font.semibold, color: color.primaryInk },
  /**
   * The box the day's measures sit in.
   *
   * Sunk rather than white, and that is the whole trick: the cards inside it
   * are the app's ordinary white, and white on a sunk ground is an object
   * where white on white is a hairline. The page keeps its own near-white, so
   * the three tones read as page, group, card — outermost quietest.
   */
  group: {
    padding: 10,
    gap: 8,
    borderRadius: radius.xl,
    backgroundColor: color.sunken,
  },
  topGrid: { flexDirection: 'row', gap: 8 }, scoreCard: { flex: 1, padding: 12, minHeight: 112 }, scoreHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }, scoreLine: { flexDirection: 'row', alignItems: 'baseline', marginTop: 4 }, scoreValue: { ...type.metric, color: color.primary }, readyValue: { color: color.ink }, scoreOff: { color: color.inkFaint }, scoreDenom: { ...type.unit }, scoreCaption: { ...type.small, fontSize: 11, marginTop: 3 },
  due: { color: color.overdue },
  kindDue: { color: color.overdue },
  half: { marginTop: 6, gap: 3 },
  halfHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 },
  halfLabel: { ...type.small, fontSize: 10, color: color.inkFaint },
  halfTrack: { height: 6, borderRadius: radius.full, backgroundColor: color.line, overflow: 'hidden' },
  halfFill: { height: 6, borderRadius: radius.full },
  halfValue: { ...type.small, fontSize: 10, fontFamily: font.semibold, color: color.ink },
  /** One word for where the measure sits — see `band`. */
  driftBand: { ...type.small, fontSize: 10, fontFamily: font.semibold },
  /** Your own fortnight, as a tick at the middle of the track. */
  driftMid: { position: 'absolute', left: '50%', width: 1, top: 0, bottom: 0, backgroundColor: color.inkFaint },
  sectionCount: { ...type.small, fontSize: 11, textAlign: 'right' },
  quickVitals: { flexDirection: 'row', gap: 8, marginVertical: 4 },
  quickVital: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 6, paddingVertical: 10, borderRadius: radius.lg, backgroundColor: color.card, ...hairline },
  quickVitalLabel: { fontSize: 14, lineHeight: 18 },
  quickVitalValue: { ...type.small, fontSize: 15, lineHeight: 19, fontFamily: font.bold, color: color.ink },
  /** The drop-down under the tiles: rows of a date and its reading. */
  vitalDrop: { backgroundColor: color.card, borderRadius: radius.lg, paddingHorizontal: 12, paddingVertical: 2 },
  vitalDropRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 7, borderBottomWidth: hairline.borderWidth, borderBottomColor: color.line },
  vitalDropDate: { ...type.small, fontSize: 12, color: color.inkSoft },
  vitalDropValue: { ...type.small, fontSize: 12.5, fontFamily: font.semibold },
  addWaterButton: { marginTop: 10, paddingVertical: 12, borderRadius: radius.md, alignItems: 'center', backgroundColor: color.primarySoft },
  addWaterButtonText: { ...type.button, fontSize: 14, color: color.primaryInk },
  eventRoutine: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.full, borderWidth: hairline.borderWidth, borderColor: color.line, paddingVertical: 1, paddingHorizontal: 7 },
  eventRoutineText: { ...type.small, fontSize: 11, color: color.inkSoft },
  captureCard: { padding: 12, gap: 8 }, chips: { gap: 8 }, chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: hairline.borderWidth, borderColor: color.line, borderRadius: radius.full, paddingVertical: 7, paddingHorizontal: 12 }, chipOn: { backgroundColor: color.primary, borderColor: color.primary }, chipText: { ...type.small, fontFamily: font.semibold, fontSize: 12 }, chipTextOn: { color: color.onAccent },
  /* Names the row under it, in the same voice as the filing control's own
     labels above — two unlabelled rows of chips would be two controls with no
     way to tell which axis either one is. */
  rowLabel: { ...type.eyebrow, fontSize: 10, color: color.inkFaint, marginBottom: -6 },
  rangeToolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rangeSegment: { flexDirection: 'row', alignItems: 'center', padding: 4, borderRadius: radius.full, backgroundColor: color.sunken },
  rangeOption: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.full },
  rangeOptionActive: { backgroundColor: color.card, ...hairline },
  rangeOptionText: { ...type.small, fontSize: 12, color: color.inkSoft },
  rangeOptionTextActive: { color: color.ink, fontFamily: font.semibold },
  rangeActions: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 0 },
  rangeCount: { ...type.small, fontSize: 12, color: color.inkFaint },
  filterSign: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: radius.full,
    backgroundColor: color.primary,
  },
  /** The door out of the day, into one heading's whole record. */
  seeAll: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.full,
    backgroundColor: color.primaryFixed,
  },
  seeAllText: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.primaryInk },
  feedHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }, feedTitle: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 }, feedHeadRight: { flexDirection: 'row', alignItems: 'center', gap: 10 }, showAll: { ...type.small, fontSize: 11, fontFamily: font.semibold, color: color.primaryInk }, emptyCard: { padding: 14 }, feedCard: { overflow: 'hidden' }, /* The rail hugs the page's own margin. The column used to sit 12 in from
     the edge on top of the page's 12, which put the circles a thumb's width
     into the page and left the words starting near the middle of a phone.
     Nothing else on the screen is inset twice. */
  event: { flexDirection: 'row', paddingLeft: 0, paddingRight: 12 }, /** A row is a control now, so it answers a finger landing on it. */ eventPressed: { opacity: 0.6 }, /** The row being looked at, lifted off the ones around it. */ eventPicked: { backgroundColor: color.sunken }, /* The time, the node and the line all hang off the body's top padding:
     move one and the dot stops sitting on the first line of its own row. */
  /** The row's margin: the clock, and the way in once the row is picked up. */
  eventWhen: { width: 38, alignItems: 'center', alignSelf: 'stretch', position: 'relative' },
  /** A continuous, coloured line begins at a time circle and reaches the next. */
  timeLine: { position: 'absolute', top: 26, bottom: -8, width: 2, borderRadius: radius.full },
  eventTime: { ...type.small, width: 32, height: 32, marginTop: 10, borderRadius: radius.full, borderWidth: 2, borderColor: color.primary, backgroundColor: color.card, color: color.ink, fontFamily: font.semibold, fontSize: 9, lineHeight: 28, textAlign: 'center', textAlignVertical: 'center' },
  /**
   * How the hour left you, under the clock it belongs to.
   *
   * Opaque and capsuled for the same reason the Edit pill in this column is:
   * the coloured rail runs the height of the row behind everything here, and a
   * face sitting on it reads as a face with a wire through it.
   */
  eventFeels: { marginTop: 4, alignItems: 'center', gap: 1, paddingVertical: 3, borderRadius: radius.full, backgroundColor: color.card },
  eventFeel: { fontSize: 12, lineHeight: 15 },
  tickOn: { opacity: 0.6 },
  eventBody: { flex: 1, paddingVertical: 8, paddingLeft: 8, borderBottomWidth: hairline.borderWidth, borderBottomColor: color.line },
  eventBodyUnder: { paddingLeft: 30 },
  eventKind: { ...type.eyebrow, fontSize: 10 }, eventDetail: { ...type.small, marginTop: 2, fontSize: 12 },
  /** An open row keeps its explicit way in without reintroducing a time column. */
  eventEdit: { alignItems: 'center', alignSelf: 'stretch', marginTop: 7, paddingHorizontal: 6, paddingVertical: 4, borderRadius: radius.full, backgroundColor: color.card, borderWidth: hairline.borderWidth, borderColor: color.line },
  eventEditOn: { opacity: 0.6 }, eventEditText: { ...type.small, fontSize: 11, fontFamily: font.semibold, color: color.ink },
  eventTitleLine: { flexDirection: 'row', alignItems: 'flex-start' }, eventTitleCopy: { flex: 1 }, eventSettle: { marginLeft: 8, paddingTop: 1 },
  /** A line written by hand about the record, quieter than the record itself. */ eventAside: { ...type.small, marginTop: 2, fontSize: 12, color: color.inkSoft }, closed: { color: color.inkFaint, textDecorationLine: 'line-through' },
  // Above the words now, so the space belongs under it rather than over it.
  /**
   * A row that came out of the one above it — see `nested`.
   *
   * An indent and a tinted ground, which is the whole of it: the connection is
   * a fact about where the row sits, and a box or a bracket around a group
   * would be a second structure drawn over a day that already has one.
   */
  eventUnder: { backgroundColor: color.sunken },
  eventFrom: { ...type.small, fontSize: 10, color: color.inkFaint, marginTop: 2 },
  eventTags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 3 },
  /**
   * The authorship glyph, quieter than anything it sits beside.
   *
   * In the faintest ink the theme has, because it is on every row that has an
   * author — which is most of them — and a mark that appears everywhere has to
   * be readable when it is looked for and invisible when it is not. The two
   * that stand out do so by being a different glyph, not a louder one.
   */
  eventSource: { ...type.small, fontSize: 11, lineHeight: 14, color: color.inkFaint },

  /**
   * Who the row names, at the far end of the line it shares with the filing.
   *
   * `marginLeft: 'auto'` rather than a column of its own: the filing is short
   * and the names are few, so they fit on one line — and a second line for one
   * chip is exactly the air this page was asked to give back. It wraps under
   * when they do not fit, which is what the flex-wrap above it is for.
   */
  eventPeople: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginLeft: 'auto' },
  eventPerson: {
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.full,
    paddingHorizontal: 7,
    paddingVertical: 1,
    maxWidth: 140,
  },
  eventPersonText: { ...type.small, fontSize: 10.5, fontFamily: font.semibold, color: color.inkSoft },
  /** A saved place is a glanceable map under the entry it belongs to. */
  eventMap: {
    height: 96,
    marginTop: 8,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  eventMapLabel: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    maxWidth: '80%',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: color.card,
  },
  eventMapLabelText: { ...type.small, flexShrink: 1, fontSize: 11, fontFamily: font.medium, color: color.ink },
  /* A question and its answer read as a pair; the gap is what separates one
     pair from the next, which a blank line inside one <Text> cannot do. */
  /**
   * A name, inside the words it was written in.
   *
   * Semibold and hashed rather than a chip: it sits in the middle of a
   * sentence, and a bordered pill in a paragraph breaks the line it is on. The
   * colour comes from the heading the entry is filed under — see `tint` — so a
   * person reads as one of that category's people here exactly as they do on
   * the chip at the top of the row.
   */
  entryName: { fontFamily: font.semibold, color: color.primaryInk },
  entryBlocks: { gap: 10 },
  /**
   * An entry's own words, a step down from `type.body`.
   *
   * The body size is right for a page you read one of; the entries list is
   * twenty of them under a day's worth of chips, times and headings, and at
   * 14.5 the words dwarfed everything around them — a two-line answer took
   * more of the screen than the whole card above it. Smaller, but not small:
   * it is still the only thing on the row anybody came to read.
   */
  eventText: { ...type.body, fontSize: 13, lineHeight: 19 },
  askedLine: { fontFamily: font.semibold, color: color.ink },
  /* The one card on the page that is written rather than recorded, so it is
     tinted rather than white — the palest wash of the accent, which is what
     `primarySoft` is for. Loud enough to separate a reading of the day from
     the day, quiet enough not to outrank it. */
  summaryCard: { padding: 14, gap: 4, marginTop: 4, backgroundColor: color.primarySoft },
  summaryHeadline: { ...type.h3 },
  summaryBody: { ...type.body, color: color.inkSoft },
});
