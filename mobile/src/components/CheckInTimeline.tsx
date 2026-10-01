import { EntryFiling } from './EntryFiling';
import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type NativeSyntheticEvent,
  type TextInputEndEditingEventData,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Path } from 'react-native-svg';
import { checkInStatusIcon } from '../lib/checkInStatus';
import { hoursLabel, minutesOfDay, fromMinutes, dayKey } from '../lib/date';
import { sleepFiling } from '../lib/sleep';
import { routineSilences, type CheckPoint, type CheckPointStatus, type CheckQuestion } from '../lib/prompts';
import { ActionPill } from './ActionPill';
import { FeelScale } from './FeelScale';
import { PillRow } from './PillRow';
import { TimeField } from './TimeField';
import { toast } from './Toast';
import { actions, getState } from '../store';
import { blockTone, color, font, hairline, radius, space, toneOf, type } from '../theme';
import {
  ENERGY_FACES,
  ENERGY_WORDS,
  MAX_DAY_PARTS,
  MOOD_FACES,
  MOOD_WORDS,
  type Night,
  type State,
} from '../types';
import { daysLabel } from '../types';
import { getRoutineBlocksForDate } from './RoutineTimeline';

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

const TICK_W = 2;
const TICK_H = 10;
/**
 * How tall a part of the day stands, against a question's ten.
 *
 * The rail carries two different things and was drawing them identically: the
 * parts of the day — the ones ticked under Edit Timeline, which are the frame
 * the day is read against — and the individual questions hung along it. Same
 * height, and the frame disappeared into the things it was framing.
 *
 * Sixteen against ten inside a rail of twenty-six: tall enough to read as a
 * different order of thing at a glance, short enough to stay clear of the
 * rail's edges and of the bar sitting above it.
 */
const SLOT_TICK_H = 16;
const DOT = 13;

/** The rail, the rows of the bar above it, and the glyphs above those. */
/**
 * How much wider than the screen the day is drawn.
 *
 * Half again. Enough that an hour is a thumb's width rather than a few pixels,
 * and not so much that reading the whole day means three swipes.
 */
const CANVAS_SCALE = 1.5;
/**
 * The column down the left of the bars that names each row.
 *
 * Sized to a glyph and the count beside it, because that is all it holds now.
 * It was 78 and held a word as well — the same word down every row of a group,
 * ellipsized on the long ones — and the hours it was taking that width from
 * are what the card is for. The words are still on the cells for a screen
 * reader, and on the rows themselves for everybody else.
 */
const NAME_W = 34;
/**
 * The gap between a row's name and its bar, and so the whole chart's gutter.
 *
 * One number rather than a literal at each use, because it is the thing that
 * has to agree: the hour axis, the night's note and every routine bar are all
 * positioned as a percentage of the space to the right of the names, and a
 * chart where two of those three start at a different x is a chart whose
 * 12:00 is in two places.
 */
const LANE_GUTTER = 8;
/**
 * How tall one lane is, on both sides of the chart.
 *
 * Set by the name rather than by the bar: the bar is ten points and a name is
 * sixteen, and a row sized to the bar would clip every word beside it.
 */
const ROW_H = 16;
const RAIL_H = 26;
const LANE_H = 10;
const LANE_GAP = 3;
const PIN = 20;

/**
 * Three states, three colours, one legend for the whole card.
 *
 * Green answered, red unanswered, grey still to come — the same three states
 * `checkInStatus` names, so a mark's colour and the list it lands in under the
 * rail always say the same thing. They did not before: the lists lumped
 * `missed` and `overdue` together as unanswered and `now` in with what is still
 * to come, while the rail drew five colours across those same five states. So
 * a question listed as unanswered could be amber on the line an inch above it,
 * and the line had no legend anywhere to read either colour against.
 *
 * Two distinctions are given up for that, deliberately. An hour that has just
 * gone by is no longer a different colour from one that went by this morning —
 * both are simply unanswered — and the check-in due right now is no longer
 * picked out in blue. Neither was a state the card ever named in words; the
 * three that follow are.
 */
const TONE: Record<CheckPointStatus, string> = {
  done: color.secondary,
  missed: color.overdue,
  overdue: color.overdue,
  now: color.inkSoft,
  ahead: color.inkSoft,
};

/** The wash inside a circle, so a checkpoint's state reads without squinting. */
const HALO: Partial<Record<CheckPointStatus, string>> = {
  done: color.secondaryFixed,
  missed: color.overdueFixed,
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
  /**
   * One hour on the rail is not a scale, and the constant this used to return
   * put everything drawn against it in the same 2% of the card: hide four of
   * the five parts of the day under Edit Timeline and every routine bar
   * collapsed to a sliver in the middle, along with the now-marker. A day with
   * one part is still a day, so it falls back to the clock — the one scale a
   * day always has.
   */
  if (anchors.length < 2) return (at: number) => Math.max(0, Math.min(100, (at / 1439) * 100));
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

/**
 * What a stretch of the day is, for the row it shares.
 *
 * The kinds a block is drawn as, plus sleep, which is not a block but is a
 * stretch of the day like one. This is the axis the rows are grouped on: three
 * meals are three bars on one Meals row, not three rows that each say a
 * different word for eating.
 */
type DayGroup = 'sleep' | 'focus' | 'meal' | 'break' | 'personal' | 'meeting';

/** What each row calls itself, and the one glyph that stands for all of it. */
const GROUP_ROW: Record<DayGroup, { label: string; icon: string }> = {
  sleep: { label: 'Sleep', icon: '🌙' },
  meal: { label: 'Meals', icon: '🍽️' },
  focus: { label: 'Focus', icon: '💼' },
  break: { label: 'Breaks', icon: '☕' },
  personal: { label: 'Personal', icon: '🌿' },
  meeting: { label: 'Meetings', icon: '👥' },
};

/** The order the rows read in, so the bar does not reshuffle as a day fills. */
const GROUP_ORDER: DayGroup[] = ['sleep', 'focus', 'meeting', 'meal', 'break', 'personal'];

/** One stretch of the day on the bar above the line. */
type DaySpan = {
  key: string;
  /** Which row it shares — see `DayGroup`. */
  group: DayGroup;
  /** Percentages along the same scale the rail uses. */
  from: number;
  to: number;
  fill: string;
  /** What the stretch is, in one glyph — a moon, a fork, a pair of legs. */
  icon: string;
  label: string;
  /**
   * The routine this stretch came out of, where one did.
   *
   * Carried so the row can be named after it. The rows are grouped by kind,
   * and "Focus" is what the app calls the kind rather than what the user
   * called the thing — somebody with a Work Day routine and a Side Project
   * routine got one row reading "Focus" for both, and no way to tell from the
   * card which stretch belonged to which.
   *
   * Absent on a meal and on sleep: neither comes from a routine, and both
   * already say what they are.
   */
  owner?: string;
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
function laneUp(spans: DaySpan[], max = 3): DaySpan[][] {
  const rows: DaySpan[][] = [];

  for (const span of [...spans].sort((a, b) => a.from - b.from)) {
    const room = rows.find((row) => row[row.length - 1].to <= span.from + 0.5);
    if (room) room.push(span);
    else if (rows.length < max) rows.push([span]);
    // Past the cap the bar is taller than the line it describes. The rest land
    // on the last row and overlap, which the list below spells out.
    else rows[max - 1].push(span);
  }

  return rows;
}

/** One labelled row of the bar: what it is, and the stretches drawn on it. */
type DayRow = {
  group: DayGroup;
  label: string;
  /**
   * The routine every stretch on this row came from, where they all came from
   * one. Undefined on a mixed row, and on rows made of things no routine owns.
   */
  owner?: string;
  icon: string;
  spans: DaySpan[];
  ofGroup: number;
};

/**
 * The day's stretches gathered into one row per kind of thing.
 *
 * Breakfast, lunch and dinner are the same answer to "what was this stretch
 * for" — three rows each saying a different word for eating pushed the rest of
 * the day off the card, and the reader had to reassemble "when do I eat" from
 * rows that were never next to each other. One Meals row with three bars says
 * it in the space of one.
 *
 * A kind whose stretches overlap still takes a second row rather than drawing
 * one on top of another, because a block that silently disappears is the thing
 * `laneUp` exists to prevent — two meetings at once are two rows of Meetings,
 * and only the first says so.
 */
/**
 * Whose row this is, when it is all one routine's.
 *
 * "Focus" is the app's word for a kind of block, not the user's word for the
 * stretch. A day running a Work Day routine and a Side Project routine drew
 * one row reading "Focus" over both, and nothing on the card said which bar
 * belonged to which — the routine has a name, the block already carries it,
 * and it was simply never shown.
 *
 * It replaces the kind on the row rather than sitting under it. Stacking them
 * put "Focus" over "Work" and "Focus" over "Meals" — the word the two rows
 * share, twice, in the larger type, above the words that tell them apart. The
 * glyph at the head of the row still says which kind it is, and says it
 * without spending a line.
 *
 * The cost is a journal with one routine in it: every row then reads that
 * routine's name, and Sleep, Focus, Meals and Breaks are told apart by their
 * glyphs alone. That is the trade — the glyph is a weaker signal than the
 * word, and it is the right way round for anybody running more than one.
 *
 * Undefined for a row holding more than one routine, because there is no
 * single true name for it and picking either would be wrong about half the
 * bars. Undefined too for the rows no routine owns — sleep, and a meal logged
 * by hand — which is why it is read off the spans rather than off the day.
 */
function rowOwner(lane: DaySpan[]): string | undefined {
  const owners = new Set(lane.map((span) => span.owner).filter(Boolean));
  return owners.size === 1 ? [...owners][0] : undefined;
}

function groupRows(spans: DaySpan[]): DayRow[] {
  const rows: DayRow[] = [];

  for (const group of GROUP_ORDER) {
    const mine = spans.filter((span) => span.group === group);
    if (mine.length === 0) continue;

    // Two per kind: past that the overlap is dense enough that the list below
    // is the honest way to read it, and the bar should stay a bar.
    laneUp(mine, 2).forEach((lane, index) => {
      rows.push({
        group,
        label: GROUP_ROW[group].label,
        owner: rowOwner(lane),
        icon: GROUP_ROW[group].icon,
        spans: lane,
        ofGroup: index,
      });
    });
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

const TIMELINE_CONFIG_KEY = 'personal-tracker:timeline-filters';

/** The part's own id, from the rail point that stands for it. */
const partId = (key: string) => key.replace('slot:', '');

export function CheckInTimeline({
  points,
  nowAt,
  waiting,
  night,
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
  /** The point tapped, so the host can raise that check-in rather than now's. */
  onOpen: (point: CheckPoint) => void;
  /** One question, answered out loud instead of typed. */
  onSpeak?: (question: CheckQuestion, time: string) => void;
  state?: State;
  date?: string;
  onManageRoutines?: () => void;
  onSelectRoutine?: (routineId: string | undefined) => void;
}) {
  const [hiddenTimes, setHiddenTimes] = React.useState<string[]>([]);
  const [hiddenRoutines, setHiddenRoutines] = React.useState<string[]>([]);
  /**
   * Whether the settings sheet is open.
   *
   * One sheet, not two modes. The ⋮ used to open a menu of exactly two items —
   * "Edit Timeline" and "Edit Routines" — each opening the same sheet showing
   * one half of it. That is a tap spent choosing between two halves of one
   * question: which of the day's parts to draw, and which routines to draw
   * beside them. They are read together and changed together, so they are on
   * one page and the ⋮ goes straight to it.
   */
  const [editing, setEditing] = React.useState(false);
  /** Whether the night's own two scales are open under the rail. */
  const [feelingNight, setFeelingNight] = React.useState(false);

  /**
   * The canvas, and where it is parked.
   *
   * Wider than the card by half, so an hour is wide enough to read and to hit.
   * Measured off the window rather than the card, because the card's own width
   * is not known until it has laid out and the canvas has to have a width to
   * lay out *with* — one frame of the chart at the wrong size is a visible
   * jump on every open.
   */
  const panRef = React.useRef<ScrollView>(null);
  /**
   * How tall the block of hours is, reported by the block itself.
   *
   * It is the axis, the rail and — on a day that has one — the night's note
   * under it, so its height is not a constant and cannot be written down here.
   * The frozen "Time" cell matches whatever it comes to, which is what keeps
   * the two columns in register on the days that have something extra on them.
   */
  const [axisH, setAxisH] = React.useState(60);
  /**
   * How wide the window onto the canvas actually is.
   *
   * Not the screen. The names are a frozen column beside the scroller, so the
   * visible slice of the day is the card less that column and the card's own
   * padding — a hundred points narrower than the screen. Centring against the
   * screen's width scrolls short by half of that difference, which is why the
   * hour you are in opened well right of the middle instead of in it.
   *
   * Zero until the scroller has laid out, and the screen stands in for the one
   * frame before it reports.
   */
  const [viewW, setViewW] = React.useState(0);
  const { width: screenW } = useWindowDimensions();
  const canvasW = Math.round(screenW * CANVAS_SCALE);
  /** Whether `nowAt` is a real clock reading or just where a past day ended. */
  const isToday = !date || date === dayKey();

  /**
   * Opens on the hour you are in, not on midnight.
   *
   * A day that does not fit is a day you have to scroll to the present before
   * it says anything, every single time. Centred rather than left-aligned so
   * the hours either side of now are both in view, and clamped so the two ends
   * of the day park against the edges instead of showing empty canvas.
   */
  React.useEffect(() => {
    const viewport = viewW || screenW;
    const at = (positionOf(nowAt) / 100) * canvasW;
    panRef.current?.scrollTo({
      x: Math.max(0, Math.min(canvasW - viewport, at - viewport / 2)),
      animated: false,
    });
  }, [canvasW, screenW, viewW, nowAt]);

  React.useEffect(() => {
    AsyncStorage.getItem(TIMELINE_CONFIG_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed.hiddenTimes)) setHiddenTimes(parsed.hiddenTimes);
            if (Array.isArray(parsed.hiddenRoutines)) setHiddenRoutines(parsed.hiddenRoutines);
          } catch (e) {}
        }
      })
      .catch(() => {});
  }, []);

  const persistConfig = (nextTimes: string[], nextRoutines: string[]) => {
    setHiddenTimes(nextTimes);
    setHiddenRoutines(nextRoutines);
    AsyncStorage.setItem(
      TIMELINE_CONFIG_KEY,
      JSON.stringify({ hiddenTimes: nextTimes, hiddenRoutines: nextRoutines }),
    ).catch(() => {});
  };

  const allSlots = React.useMemo(() => points.filter((p) => p.kind === 'slot'), [points]);
  const slots = React.useMemo(() => {
    return allSlots.filter((p) => !hiddenTimes.includes(p.time));
  }, [allSlots, hiddenTimes]);

  // Both of the user's kinds draw as circles; only the bubble tells them apart.
  const marks = points.filter((p) => p.kind !== 'slot');
  const done = points.filter((p) => p.status === 'done').length;
  const behind = points.filter((p) => p.status === 'overdue').length;
  const positionOf = React.useMemo(() => positioner(slots.length > 0 ? slots : allSlots), [slots, allSlots]);

  const routineBlocks = React.useMemo(() => {
    if (!state || !date) return [];
    const allBlocks = getRoutineBlocksForDate(state, date, nowAt, date === dayKey());
    return allBlocks.filter((b) => !hiddenRoutines.includes(b.routineId || b.id));
  }, [state, date, nowAt, hiddenRoutines]);

  const mealsForDate = React.useMemo(() => {
    if (!state) return [];
    const targetDate = date ?? dayKey();
    return (state.meals ?? []).filter((m) => m.date === targetDate);
  }, [state, date]);

  const openNow = slots.some((p) => p.status === 'now');

  /**
   * The day's questions, and which of them are still unanswered.
   *
   * The bars above say what the day is *made of* — the stretches, the blocks,
   * the hours — and the rail says where the check-ins fall on them. Neither
   * answers the question anybody actually opens this card with: what is owed,
   * and since when. The header carried a five-word version of it ("2 past
   * due") and the rest had to be reassembled by reading marks along a line.
   *
   * Counted over the user's own moments — their triggers and their questions —
   * rather than over the app's five parts of the day. The parts are a ruler;
   * these are the things that were actually asked for.
   *
   * `marks` is already every point that is not a slot, so both readings come
   * off the same list the rail is drawn from and cannot disagree with it.
   */
  /**
   * How many questions each moment on the rail is holding, one number per
   * position.
   *
   * The line said *when* a moment falls and what state it is in; it never said
   * how much was there. Two red ticks an inch apart could be one question and
   * six, and the only way to find out was to tap each of them.
   *
   * Summed per minute rather than drawn per point, because a slot and a
   * question of your own routinely land on the same hour — two numbers at one
   * position is two numbers on top of each other. The colour of a shared minute
   * is the most urgent state on it: a moment holding one answered question and
   * one still outstanding is outstanding.
   */
  const railCounts = React.useMemo(() => {
    /** Unanswered outranks still-to-come, which outranks answered. */
    const rank = (status: CheckPointStatus) =>
      status === 'missed' || status === 'overdue' ? 2 : status === 'done' ? 0 : 1;

    const byMinute = new Map<number, { at: number; n: number; status: CheckPointStatus }>();
    for (const point of [...slots, ...marks]) {
      // `entries` is what a slot already had filed against it; a mark carries
      // none by construction. Both halves are questions the moment is about.
      const n = point.questions.length + point.entries.length;
      if (n === 0) continue;
      const had = byMinute.get(point.at);
      if (!had) {
        byMinute.set(point.at, { at: point.at, n, status: point.status });
        continue;
      }
      had.n += n;
      if (rank(point.status) > rank(had.status)) had.status = point.status;
    }
    return [...byMinute.values()];
  }, [slots, marks]);

  /**
   * What the list beneath shows: the questions still unanswered, and only
   * those — the owner's call.
   *
   * It was three lists behind a strip of three glyphs (answered, unanswered,
   * still to come) and a sideways swipe between them, opening on what was
   * coming. The strip was a second legend for the rail right above it, and the
   * one list worth reading on a timeline is what the day still owes: what is
   * coming is on the rail already, and what is answered needs nothing.
   */
  const listed = React.useMemo(
    () =>
      marks
        .filter((p) => p.status === 'missed' || p.status === 'overdue')
        .sort((a, b) => a.at - b.at),
    [marks],
  );
  /**
   * The first few, named — and all of them once asked for.
   *
   * Past three the list is a second rail rather than a summary, so it opens
   * short. But "+13 more" was a line of text that did nothing when pressed,
   * which left thirteen unanswered questions with no way to see them; it is
   * the way to the rest now, and "Show fewer" puts it back.
   */
  const [allListed, setAllListed] = React.useState(false);
  const shownRows = allListed ? listed : listed.slice(0, 3);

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

  /** The date this rail is drawn for — today, unless it is being read back. */
  const shownDate = date ?? dayKey();
  /**
   * The faces beside the hours.
   *
   * The night's own answer where there is one, and the day's where there is
   * not. The label used to show the day's mood only, and a record somebody
   * already made should not vanish from where they are used to seeing it
   * because the app has since learnt to ask a better question.
   */
  const nightFeel = night?.feel ?? {};
  const dayFeel = state?.feels?.[shownDate];
  const shownMood = nightFeel.mood ?? dayFeel?.mood;
  const nightFace = shownMood ? MOOD_FACES[shownMood - 1] : '';
  const nightEnergyFace = nightFeel.energy ? ENERGY_FACES[nightFeel.energy - 1] : '';
  const emotionTags = state?.emotions?.[shownDate] ?? [];

  /**
   * What the day was spent doing, for the bar above the line.
   *
   * Sleep leads it. It was drawn only as a wash on the rail, on the reasoning
   * that the night is a backdrop to the day rather than one more labelled
   * lane — but a backdrop cannot be labelled, and the hours of it ended up
   * said in a floating line of text with no row of its own to belong to. It
   * is a stretch of the day like any other stretch, and it reads as one: a
   * named row, a bar at the hours it covers, and the night's own reading
   * hanging underneath it. The wash stays where it is; it is what ties the
   * row back to the rail.
   */
  const dayLanes = React.useMemo(() => {
    const spans: DaySpan[] = [
      ...mealsForDate.map((meal) => {
        const startMin = minutesOfDay(meal.time);
        const endMin = Math.min(1439, startMin + 30);
        return {
          key: `logged-meal:${meal.id}`,
          group: 'meal' as DayGroup,
          from: positionOf(startMin),
          to: positionOf(endMin),
          fill: blockTone.meal.base,
          icon: '🍽️',
          label: meal.text ? `${meal.kind ? meal.kind : 'Meal'}: ${meal.text}, ${meal.time}` : `Meal, ${meal.time}`,
          past: startMin <= nowAt,
        };
      }),
      ...routineBlocks.map((block) => ({
        key: `block:${block.id}`,
        group: block.kind as DayGroup,
        from: positionOf(block.startMin),
        to: positionOf(block.endMin),
        fill: toneOf(block.kind).base,
        icon: block.emoji,
        label: `${block.label}, ${block.startTime} to ${block.endTime}`,
        owner: block.routineName,
        past: block.status === 'done',
      })),
    ];
    return laneUp(spans);
  }, [night, sleep, mealsForDate, routineBlocks, positionOf, nowAt]);

  /** The same stretches as `dayLanes`, gathered one row per kind of thing. */
  const dayRows = React.useMemo(
    () => groupRows(dayLanes.flat()),
    [dayLanes],
  );

  const dayPins = React.useMemo(() => pinRow(dayLanes), [dayLanes]);

  /**
   * Which bar row the night's note hangs under.
   *
   * The note is a reading of one stretch of the day, so it belongs beneath
   * that stretch, the way a caption sits under its picture. Under the rail it
   * was a line of words wedged between the hours and the first bar — next to
   * everything and about nothing in particular.
   *
   * The last of the group's rows rather than the first, so a night that took
   * two lanes is captioned under both of them rather than through the middle.
   */
  const sleepRowKey = React.useMemo(() => {
    const rows = dayRows.filter((row) => row.group === 'sleep');
    const last = rows[rows.length - 1];
    return last ? `${last.group}:${last.ofGroup}` : null;
  }, [dayRows]);

  /**
   * The night: how long it was, how it left you, and the way to say so.
   *
   * It sits in the tracks' own column, so `left` still means the hour it means
   * everywhere else on this card, and the note lines up under the stretch of
   * bar it is a reading of.
   *
   * Pressing the note opens the two scales — see `renderNightFeel`, which
   * draws them under the chart rather than inside this sideways canvas.
   */
  const renderNight = () => {
    if (!night || sleep.length === 0) return null;

    return (
      <View style={styles.sleepLane}>
        <Pressable
          onPress={() => setFeelingNight((was) => !was)}
          hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityState={{ expanded: feelingNight }}
          accessibilityLabel={`Slept ${hoursLabel(night.total)}. Say how the night left you.`}
          style={({ pressed }) => [
            styles.sleepNoteLabel,
            { left: `${sleep[0].from}%` },
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.sleepNoteText} numberOfLines={1}>
            🌙 {hoursLabel(night.total)}
            {nightFace ? `  ${nightFace}` : ''}
            {nightEnergyFace ? ` ${nightEnergyFace}` : ''}
            {emotionTags.length > 0 ? `  ${emotionTags.join(' · ')}` : ''}
            {nightFace || nightEnergyFace ? '' : '  + how it felt'}
          </Text>
        </Pressable>
      </View>
    );
  };

  /**
   * What the hours cannot say — the two scales, the window and the filing —
   * opened by pressing the night's note.
   *
   * Under the whole chart rather than under the note, and at the card's width.
   * It used to sit inside the day's canvas, right below the note, which is a
   * strip that scrolls sideways and can be several screens wide: the panel was
   * as wide as the canvas, half of it off the edge, and the category row inside
   * it — itself a sideways scroller — had no height to measure against and
   * swelled into a grey slab that pushed both scales out of sight. A form
   * cannot live in a canvas that scrolls sideways, so it sits under it.
   *
   * The same two scales the day is asked on, because "how did that leave you"
   * is one question whether it is asked of a night or a day.
   */
  const renderNightFeel = () => {
    if (!feelingNight || !night || sleep.length === 0) return null;
    const filing = sleepFiling((state ?? getState()).tags);
    return (
      <View style={styles.nightFeel}>
        {/* Sleep has one home, not a category the person has to choose every
            time: Health / Sleep. */}
        <EntryFiling tagIds={filing} onChange={() => {}} editing={false} />

        <View style={styles.nightFeelRest}>
        <Text style={styles.nightFeelHead}>How the night left you</Text>

        {/* The window itself, and it is editable.

            It used to be the second half of the heading — "· 00:18 →
            08:24" — which is the one number on this card most likely to be
            wrong and was the only one with no way to correct it. A watch
            that lost the wrist at four in the morning reports a night that
            ended then, and every reading built on the hours is wrong with
            it: the span, the band drawn on the rail, the sleep that feeds
            the day's score. Correcting it is one field, so it is one
            field. See `setNightHours`, which recomputes the span rather
            than letting the two disagree. */}
        <View style={styles.nightHours}>
          <View style={styles.nightHour}>
            <TimeField
              label="Asleep"
              title="When did the night start?"
              value={night.bed}
              onChange={(bed) => actions.setNightHours(shownDate, bed, night.wake)}
              compact
            />
          </View>
          <Text style={styles.nightHoursArrow}>→</Text>
          <View style={styles.nightHour}>
            <TimeField
              label="Awake"
              title="When did it end?"
              value={night.wake}
              onChange={(wake) => actions.setNightHours(shownDate, night.bed, wake)}
              compact
            />
          </View>
          <Text style={styles.nightHoursTotal}>{hoursLabel(night.total)}</Text>
        </View>

        <FeelScale
          label="Mood"
          faces={MOOD_FACES}
          words={MOOD_WORDS}
          value={night.feel?.mood}
          onChange={(mood) => actions.setNightFeel(shownDate, { mood })}
        />
        <FeelScale
          label="Energy"
          faces={ENERGY_FACES}
          words={ENERGY_WORDS}
          value={night.feel?.energy}
          onChange={(energy) => actions.setNightFeel(shownDate, { energy })}
        />
        {/* The way out, not the way to keep it: every face and every tag
            is filed the moment it is tapped. A panel with no way to shut
            it still reads as a form left open, though — so this closes it,
            and says what it is doing rather than implying the answers were
            waiting on it. */}
        <PillRow>
          <ActionPill
            onPress={() => setFeelingNight(false)}
            accessibilityLabel="Done. Everything here is already saved."
          />
        </PillRow>
        </View>
      </View>
    );
  };

  return (
    <View>
      <View style={styles.section}>
        <View style={styles.head}>
          {/* "The day", not "Timeline".

              The page this sits on is called Timeline and is in the tab bar
              under that name, so a card inside it wearing the same word named
              the page a second time and left the card itself unnamed. What it
              draws is the day: the hours, what ran through them, and what is
              still owed on them. */}
          <Text style={styles.cardTitle} numberOfLines={1}>
            The day
          </Text>
          {/* Straight to the sheet. This was a menu of two items which both
              opened the same sheet, one half of it each — a tap spent choosing
              between two halves of one question. Nothing else was ever in the
              menu: "Manage Triggers" was taken out of it because an item that
              walks off to another screen does not answer "what does this rail
              draw", and the Triggers screen is reached from the page header. */}
          <Pressable
            onPress={() => setEditing(true)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Edit the timeline and its routines"
            style={({ pressed }) => [styles.headEdit, pressed && styles.pressed]}
          >
            <Text style={styles.headEditGlyph}>⋮</Text>
          </Pressable>
        </View>

        {/* The day, on a canvas wider than the card, pannable left and right.

            A whole day squeezed into a phone's width puts breakfast and lunch
            within a few pixels of each other: the bars are legible as a shape
            and unreadable as hours, and nothing can be tapped accurately. The
            canvas is half as wide again and the card is a window onto it, so
            the same day can be read at a size where an hour is an hour.

            One scroller around the whole chart rather than one per row, which
            is what keeps it honest: the hours, the night's note and every bar
            share a single canvas and a single offset, so they cannot drift out
            of step with each other however far across the day you are.

            It starts at the left edge — the morning — and scrolls to now on
            first draw, since the hour you are in is the one you opened it for.
            `alwaysBounceHorizontal` is off so the card does not rock on a day
            narrow enough to fit. */}
        {/* The chart, as a frozen column of names beside a canvas that pans.

            The names used to ride along inside the scroller, so panning to the
            afternoon took Sleep, Work and Meals off the left edge with it —
            which leaves a chart of anonymous bars, and the one thing a reader
            needs in order to know which row is which is the thing that scrolls
            away first.

            So the names sit outside the scroller and the tracks inside it. The
            two columns are kept in step by height rather than by measurement:
            every lane is `ROW_H` tall on both sides with the same gap between
            them, and the block of hours — whose height depends on whether
            there is a night to draw under it — reports its own height through
            `onLayout`, which the "Time" cell then matches. Guessing that
            height instead is how a chart ends up a few points out of register
            on exactly the days that have something extra on them. */}
        <View testID="day-icons" style={styles.chartRow}>
          <View style={styles.nameColumn}>
            <View
              style={{ height: axisH, justifyContent: 'center' }}
              accessible
              accessibilityLabel="Time"
            >
              <Text style={styles.parallelIcon}>🕐</Text>
            </View>

            {dayRows.map((row, at) => {
              const before = at > 0 ? dayRows[at - 1] : undefined;
              const named = row.ofGroup === 0 || row.owner !== before?.owner;
              return (
                <View
                  key={`name:${row.group}:${row.ofGroup}`}
                  style={styles.nameCell}
                  accessible={named}
                  accessibilityLabel={named ? (row.owner ?? row.label) : undefined}
                >
                  {named && (
                    <>
                      {/* The glyph, and only the glyph.

                          The word beside it was the same word on every row of
                          a group and it took two thirds of the column — a
                          name column wide enough for "Side Project" is a day
                          drawn in the space left over. The glyph is what tells
                          one row from another at a glance, the full name is
                          one tap away on the row itself, and a screen reader
                          still hears the words: they are on the cell. */}
                      <Text style={styles.parallelIcon}>{row.icon}</Text>
                      {/* Not on the night: its two bands are the two ends of
                          one sleep, and a 2 beside the glyph reads as two of
                          them. */}
                      {row.spans.length > 1 && row.group !== 'sleep' && (
                        <Text style={styles.parallelCount}>{row.spans.length}</Text>
                      )}
                    </>
                  )}
                </View>
              );
            })}
          </View>

        <ScrollView
          horizontal
          ref={panRef}
          showsHorizontalScrollIndicator={false}
          alwaysBounceHorizontal={false}
          // A tap on a tick is a tap, not the start of a drag. Without this the
          // rail's own controls need a second press after any scroll.
          keyboardShouldPersistTaps="handled"
          // The width the day is actually read through — see `viewW`. It is
          // the card's width less the names, and only the scroller knows it.
          onLayout={(e) => setViewW(e.nativeEvent.layout.width)}
          contentContainerStyle={styles.pan}
        >
        <View testID="day-canvas" style={{ width: canvasW }}>
          {/* 1. Timeline Axis: Time Numbers & Rail with Ticks on TOP */}
          <View
            style={styles.timelineAxisSection}
            onLayout={(e) => setAxisH(e.nativeEvent.layout.height)}
          >
            <View testID="hour-axis" style={styles.topLabelsRow}>
              {slots.map((point) => (
                <Text
                  key={`top-lbl:${point.key}`}
                  numberOfLines={1}
                  style={[
                    styles.topLabelText,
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

            {/* The clock, on its own line between the hours and the rail, and
                directly over the spot the day has got to. Its own row rather
                than a twelfth label among the hours: it is not a point on the
                scale, and sitting in that row it read as one — and collided
                with whichever hour it was nearest. Grey and a size down, so it
                reads as "you are here". Only on today: on any other day the
                rail's elapsed part is the whole day and a clock over it would
                be a lie. */}
            {isToday && (
              <View style={styles.nowClockRow}>
                <Text
                  testID="now-clock"
                  numberOfLines={1}
                  style={[styles.nowClock, { left: `${positionOf(nowAt)}%` }]}
                >
                  {fromMinutes(nowAt)}
                </Text>
              </View>
            )}

            {/* Timeline Rail */}
            <View style={styles.rail}>
              <View style={styles.line} />

              {/* Sleep bands drawn directly on the rail as a soft wash */}
              {sleep.map((band, i) => (
                <View
                  key={`sleep-rail:${i}`}
                  style={[
                    styles.sleepWash,
                    {
                      left: `${band.from}%`,
                      width: `${Math.max(2, band.to - band.from)}%`,
                    },
                  ]}
                />
              ))}
              <View style={[styles.lineElapsed, { width: `${positionOf(nowAt)}%` }]} />

              {slots.map((point) => {
                return (
                  <Pressable
                    key={point.key}
                    onPress={() => toggle(point)}
                    hitSlop={{ top: 12, bottom: 12, left: 14, right: 14 }}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: point.key === openKey }}
                    accessibilityLabel={`${point.time}, ${point.label}. ${point.questions.length} questions.`}
                    style={[styles.tickHit, { left: `${positionOf(point.at)}%` }]}
                  >
                    <View
                      // Named like the marks below, so the two can be told
                      // apart when the rail is read back.
                      testID="day-slot"
                      style={[
                        styles.tick,
                        styles.tickSlot,
                        { backgroundColor: TONE[point.status] },
                        point.key === openKey && styles.tickOpen,
                      ]}
                    />
                  </Pressable>
                );
              })}

              {marks.map((point) => (
                <Pressable
                  key={point.key}
                  onPress={() => toggle(point)}
                  hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: point.key === openKey }}
                  accessibilityLabel={`${point.time}. ${point.label}`}
                  style={[styles.tickHit, { left: `${positionOf(point.at)}%` }]}
                >
                  <View
                    // Named so the legend it carries can be read back — the
                    // bars and the ledger are marked the same way.
                    testID="day-mark"
                    style={[
                      styles.tick,
                      { backgroundColor: TONE[point.status] },
                      point.key === openKey && styles.tickOpen,
                    ]}
                  />
                </Pressable>
              ))}
            </View>

            {/* The numbers, under the marks they count.
                Its own row rather than a child of each tick: a tick is two
                points wide, and a number centred inside one would be laid out
                against a box narrower than a single digit. Same margins and
                the same centring as the hours above, so a count, its tick and
                its hour all line up in one column. */}
            {railCounts.length > 0 && (
              <View style={styles.railCounts}>
                {railCounts.map((spot) => (
                  <Text
                    key={`count:${spot.at}`}
                    testID="rail-count"
                    style={[styles.railCount, { left: `${positionOf(spot.at)}%`, color: TONE[spot.status] }]}
                    numberOfLines={1}
                  >
                    {spot.n}
                  </Text>
                ))}
              </View>
            )}

            {/* Sleep wording directly below the timeline bar */}
            {renderNight()}
          </View>

          {/* 2. Routine Bars below Timeline Axis */}
          {dayRows.length > 0 && (
            <View style={styles.routineParallelSection}>
              {dayRows.map((row, at) => {
                /*
                 * Whether this row says its own name.
                 *
                 * A kind that needed a second row is the same kind, and saying
                 * its name twice reads as two different things — so a
                 * continuation stays blank. But a row named after its routine
                 * is only a continuation while the routine is the same one: two
                 * routines' focus stretches that could not share a lane are two
                 * different things, and blanking the second would hand its bars
                 * to the routine named above it.
                 */
                const before = at > 0 ? dayRows[at - 1] : undefined;
                const named =
                  row.ofGroup === 0 || row.owner !== before?.owner;

                return (
                <React.Fragment key={`parallel:${row.group}:${row.ofGroup}`}>
                  <View
                    style={styles.parallelRow}
                    // Every stretch on the row, named: the bars say when, and this
                    // is the only thing that says which is which. The routine
                    // rides along where there is one, for the same reason it is
                    // drawn — "Focus" alone does not say whose focus.
                    accessibilityLabel={
                      `${row.label}${row.owner ? ` · ${row.owner}` : ''}: ` +
                      row.spans.map((s) => s.label).join('; ')
                    }
                  >
                    <View style={styles.parallelTrackArea}>
                      {row.spans.map((seg) => {
                        const width = Math.max(2, seg.to - seg.from);
                        return (
                          <View
                            key={seg.key}
                            testID="day-bar"
                            style={[
                              styles.parallelSpanBar,
                              {
                                left: `${Math.min(seg.from, 100 - width)}%`,
                                width: `${width}%`,
                                backgroundColor: seg.fill,
                                opacity: seg.past ? 0.45 : 1,
                              },
                            ]}
                          />
                        );
                      })}
                      <View style={[styles.dayNow, { left: `${positionOf(nowAt)}%` }]} />
                    </View>
                  </View>
                </React.Fragment>
                );
              })}
            </View>
          )}
        </View>
        </ScrollView>
        </View>

        {renderNightFeel()}

        {/* 3. What the day still owes, under the shape of the day.
            The bars say what the day is made of and the rail says where the
            check-ins fall on it; neither says what is left. */}
        {marks.length > 0 && (
          <View style={styles.ledger} testID="day-ledger">
            {/* The unanswered ones by hour and name. "2 past due" says how
                many and nothing about which or when, which is the half of it
                that decides whether you deal with them now. Each row carries
                its state between the hour and the question, so the heading
                does not have to. */}
            {shownRows.length > 0 && (
              <View style={styles.upNext}>
                <Text style={styles.upNextLabel}>STILL UNANSWERED</Text>
                {shownRows.map((point) => (
                  <Pressable
                    key={`up:${point.key}`}
                    onPress={() => toggle(point)}
                    accessibilityRole="button"
                    accessibilityLabel={`${point.time}, ${point.label}. ${
                      point.questions.length === 1
                        ? '1 question'
                        : `${point.questions.length} questions`
                    }, not answered.`}
                    style={({ pressed }) => [styles.upNextRow, pressed && styles.pressed]}
                  >
                    {/* The hour it was asked for, which for a question a
                        routine raises is worked out rather than stored — see
                        `checkPoints`. */}
                    <Text style={styles.upNextTime}>{point.time}</Text>
                    <Text style={styles.upNextIcon}>{checkInStatusIcon(point.status)}</Text>
                    {/* No count at the end of the row. It is still spoken. */}
                    <Text style={styles.upNextName} numberOfLines={1}>
                      {point.label}
                    </Text>
                  </Pressable>
                ))}
                {listed.length > 3 && (
                  <Pressable
                    onPress={() => setAllListed((was) => !was)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: allListed }}
                    accessibilityLabel={
                      allListed
                        ? 'Show fewer unanswered questions'
                        : `Show all ${listed.length} unanswered questions`
                    }
                    style={({ pressed }) => [styles.upNextToggle, pressed && styles.pressed]}
                  >
                    <Text style={styles.upNextToggleText}>
                      {allListed ? 'Show fewer' : `+${listed.length - shownRows.length} more`}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* The honest end of the list, said rather than left as a gap the
                reader has to interpret. */}
            {listed.length === 0 && (
              <Text style={styles.upNextMore}>
                {marks.every((p) => p.status === 'done')
                  ? 'Everything this day asked for has been answered.'
                  : 'Nothing has been missed.'}
              </Text>
            )}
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
                {checkInStatusIcon(opened.status)} {STATE_WORD[opened.status]}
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

      </View>

      {/* Timeline Editing Config Modal (Times to show / Routines to show) */}
      <Modal
        transparent
        visible={editing}
        animationType="slide"
        onRequestClose={() => setEditing(false)}
        statusBarTranslucent
      >
        {/* The scrim is a button behind the sheet, not a button wrapped around
            it.

            It used to be the outer of two nested `Pressable`s — one to catch a
            tap outside, one around the sheet swallowing taps inside — with the
            scrolling content inside both. A `Pressable` arms the responder
            system on touch, so every drag that began on this sheet started as
            a press the ScrollView then had to take the responder back from:
            the list held still for a moment and then caught up in a jump,
            which is the whole of what "not scrolling smoothly" is.

            Sibling instead of ancestor. The scrim fills the modal behind the
            sheet and closes on a tap; the sheet is a plain `View` and its
            ScrollView owns every touch that lands on it from the first pixel
            of movement. Nothing is swallowed, because nothing above the sheet
            is listening any more. */}
        <View style={styles.scrim}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setEditing(false)}
            accessibilityRole="button"
            accessibilityLabel="Close Edit Timeline"
          />
          <View style={styles.sheet}>
            <View style={styles.sheetHead}>
              <Text style={styles.bubbleLabel}>
                Edit Timeline
              </Text>
              <Pressable
                onPress={() => setEditing(false)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Text style={styles.closeBtnText}>✕</Text>
              </Pressable>
            </View>

            <ScrollView
              style={styles.sheetBody}
              contentContainerStyle={styles.sheetInner}
              // The hours are text fields, so the keyboard opens over this
              // list. Without this the first tap after it opens only dismisses
              // the keyboard and the control under the finger does nothing —
              // which reads as the sheet ignoring you, the same complaint from
              // the other end.
              keyboardShouldPersistTaps="handled"
            >
              {/* The day's own parts first, because they are the axis
                  everything else is drawn against — the routines below hang
                  off these hours, and choosing which routines to show is a
                  question about a rail that has to exist first. */}
              <Text style={styles.modalSectionHead}>PARTS OF THE DAY</Text>
              <Text style={styles.sheetEyebrow}>
                Tap an hour to set when that part of your day begins. The box says whether it is
                drawn on the axis above.
              </Text>

              {(
                <View style={styles.modalItemsList}>
                  {allSlots.map((slotItem) => {
                    const isVisible = !hiddenTimes.includes(slotItem.time);
                    return (
                      // The row is no longer one button. The hour on the left
                      // is set on the phone's own wheel and the box on the
                      // right says whether the rail draws it — two different
                      // answers, so two different targets rather than a row
                      // where half of it does something the rest does not.
                      <View
                        key={`toggle-time:${slotItem.key}`}
                        style={styles.modalRowItem}
                      >
                        <Text style={styles.modalRowEmoji}>⏱️</Text>
                        <View style={{ flex: 1, gap: 4 }}>
                          {/* These five used to be fixed in the code, which
                              told someone who wakes at five that their morning
                              began at four — and the rail, the queue and every
                              "missed" mark were all built on that. */}
                          <TimeField
                            compact
                            label={`When ${slotItem.label} begins`}
                            title={`When does ${slotItem.label} begin?`}
                            value={slotItem.time}
                            onChange={(next: string) =>
                              actions.setSlotTime(partId(slotItem.key), next)
                            }
                          />
                          {/* The name is the reader's too. "Morning" is only
                              the app's guess at what somebody calls the part
                              of their day that starts at four. */}
                          <TextInput
                            defaultValue={slotItem.label}
                            onEndEditing={(e: NativeSyntheticEvent<TextInputEndEditingEventData>) =>
                              actions.renameDayPart(partId(slotItem.key), e.nativeEvent.text)
                            }
                            placeholder="Name this part of the day"
                            placeholderTextColor={color.inkFaint}
                            accessibilityLabel={`Name of ${slotItem.label}`}
                            style={styles.modalRowName}
                          />
                        </View>
                        <Pressable
                          onPress={() => {
                            const next = isVisible
                              ? [...hiddenTimes, slotItem.time]
                              : hiddenTimes.filter((t) => t !== slotItem.time);
                            persistConfig(next, hiddenRoutines);
                          }}
                          hitSlop={10}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: isVisible }}
                          accessibilityLabel={`Show ${slotItem.label} on the timeline`}
                          style={({ pressed }) => [pressed && styles.pressed]}
                        >
                          <View style={[styles.checkboxBox, isVisible && styles.checkboxBoxActive]}>
                            {isVisible && <Text style={styles.checkboxCheck}>✓</Text>}
                          </View>
                        </Pressable>

                        {/* Never on the last one: a day divided into nothing
                            has no rail to draw and no check-in to open. */}
                        {allSlots.length > 1 && (
                          <Pressable
                            onPress={() => actions.removeDayPart(partId(slotItem.key))}
                            hitSlop={10}
                            accessibilityRole="button"
                            accessibilityLabel={`Remove ${slotItem.label}`}
                            style={({ pressed }) => [pressed && styles.pressed]}
                          >
                            <Text style={styles.modalRowRemove}>✕</Text>
                          </Pressable>
                        )}
                      </View>
                    );
                  })}

                  {/* A day is not five parts because five is right — it is
                      five because that is what the app shipped with. Somebody
                      who works nights, or wants a mid-afternoon one, adds it
                      here. */}
                  {allSlots.length < MAX_DAY_PARTS && (
                    <Pressable
                      onPress={() => {
                        const made = actions.addDayPart('New part', '12:00');
                        if (made) toast('Added. Set its hour and name above.');
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Add a part of the day"
                      style={({ pressed }) => [styles.modalAddRow, pressed && styles.pressed]}
                    >
                      <Text style={styles.modalAddText}>+ Add a part of the day</Text>
                    </Pressable>
                  )}
                </View>
              )}

              <Text style={[styles.modalSectionHead, styles.modalSectionNext]}>ROUTINES</Text>
              <Text style={styles.sheetEyebrow}>
                Which routine bars are drawn parallel to the timeline above.
              </Text>

              {(
                <View style={styles.modalItemsList}>
                  {state && state.routines.map((routine) => {
                    const rId = routine.id;
                    const isVisible = !hiddenRoutines.includes(rId);
                    /**
                     * Why a ticked routine is drawing nothing, when it is.
                     *
                     * The tick is a preference and the bar is a fact, and the
                     * two were being read as the same thing: three routines
                     * ticked and one bar on the rail looks like the tick not
                     * working. Three of them can never draw today, each for a
                     * reason the reader could have known —
                     *
                     * - a routine with no blocks has no hours to draw. "My
                     *   triggers" is the everyday case: it is made to hold
                     *   triggers and is given no times at all, so it appears
                     *   here beside routines that do draw and behaves
                     *   differently for a reason nothing on screen states.
                     * - a routine switched off, or one that does not run
                     *   today — the line above already says "Weekdays", which
                     *   is not the same as noticing it is Saturday.
                     *
                     * Said on the row rather than by hiding it: the choice is
                     * still worth making for the days it does run.
                     */
                    const blocks = state.breaks.slots.filter(
                      (slot) => slot.routineId === rId,
                    ).length;
                    const quiet =
                      blocks === 0
                        ? 'No blocks yet — add times under Manage, or it has nothing to draw'
                        : !routine.enabled
                          ? 'Switched off, so it draws nothing'
                          : routineSilences(state, shownDate, rId)
                            ? 'Not running on this day'
                            : null;
                    return (
                      <Pressable
                        key={`toggle-routine:${rId}`}
                        onPress={() => {
                          const next = isVisible
                            ? [...hiddenRoutines, rId]
                            : hiddenRoutines.filter((id) => id !== rId);
                          persistConfig(hiddenTimes, next);
                        }}
                        style={({ pressed }) => [styles.modalRowItem, pressed && styles.pressed]}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: isVisible }}
                        accessibilityLabel={`Show routine ${routine.label}`}
                      >
                        <Text style={styles.modalRowEmoji}>🔄</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.modalRowTitle}>{routine.label}</Text>
                          <Text style={styles.modalRowSub}>
                            {daysLabel(routine.days)} · {routine.enabled ? 'Active' : 'Disabled'}
                          </Text>
                          {/* Only where the tick and the rail disagree. On a
                              routine that is drawing, the line above is the
                              whole story and a second one would be noise. */}
                          {isVisible && quiet && (
                            <Text style={styles.modalRowQuiet}>{quiet}</Text>
                          )}
                        </View>
                        <View style={[styles.checkboxBox, isVisible && styles.checkboxBoxActive]}>
                          {isVisible && <Text style={styles.checkboxCheck}>✓</Text>}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </ScrollView>

            <PillRow>
              {(hiddenTimes.length > 0 || hiddenRoutines.length > 0) && (
                <Pressable
                  onPress={() => persistConfig([], [])}
                  style={styles.modalResetBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.modalResetBtnText}>Show All</Text>
                </Pressable>
              )}
              <ActionPill onPress={() => setEditing(false)} accessibilityLabel="Done" />
            </PillRow>
          </View>
        </View>
      </Modal>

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
        {/* The same shape as the sheet above, and for the same reason: a
            scrim behind rather than a Pressable around, so a list of a day's
            entries scrolls from the first pixel of the drag. */}
        <View style={styles.scrim}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setFullKey(null)}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
          {full && (
            <View style={styles.sheet}>
              <View style={styles.sheetHead}>
                <Text style={styles.bubbleTime}>{full.time}</Text>
                <Text style={styles.bubbleLabel} numberOfLines={1}>
                  {full.label}
                </Text>
                <Text style={[styles.bubbleState, { color: TONE[full.status] }]}>
                  {checkInStatusIcon(full.status)} {STATE_WORD[full.status]}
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
            </View>
          )}
        </View>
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
  /**
   * The day's chart, in the same box the week above it wears.
   *
   * Sunk, with the chart itself on white inside it: the rails and lanes are
   * the structure *within* the section, and they were carrying the job of
   * saying where the section itself began as well.
   */
  section: { padding: 10, borderRadius: radius.xl, backgroundColor: color.sunken },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  headText: { flex: 1, minWidth: 0 },
  cardTitle: { ...type.body, fontSize: 16, fontFamily: font.semibold, color: color.ink },
  subInfoText: {
    ...type.small,
    fontSize: 12,
    color: color.inkSoft,
    marginTop: 2,
  },
  /** The scroller itself takes no width from the card. */
  pan: { flexGrow: 0 },
  timelineAxisSection: {
    marginBottom: 0,
    position: 'relative',
  },
  topLabelsRow: {
    height: 18,
    position: 'relative',
    // No inset of its own: the hours share the panning canvas with the bars,
    // so the canvas's left edge is 00:00 for both. They used to be a
    // names-column apart — 12:00 sat 104px left of the stretch of bar it was
    // labelling, on every row — and the names are a frozen column now.
    marginRight: PAD,
    marginBottom: 8,
  },
  topLabelText: {
    position: 'absolute',
    width: LABEL_W,
    marginLeft: -PAD,
    textAlign: 'center',
    ...type.small,
    fontSize: 11,
    fontFamily: font.semibold,
    color: color.inkSoft,
  },
  /**
   * The counts under the rail, laid out the way the hours above it are.
   *
   * Short: it holds one line of 9pt digits and sits between the rail and the
   * night's note, both of which are already tight against it.
   */
  railCounts: {
    height: 12,
    position: 'relative',
    marginHorizontal: PAD,
    marginTop: 1,
  },
  railCount: {
    position: 'absolute',
    width: LABEL_W,
    marginLeft: -PAD,
    textAlign: 'center',
    ...type.small,
    fontSize: 9,
    fontFamily: font.bold,
  },
  routineParallelSection: {
    marginRight: PAD,
    marginBottom: 12,
    gap: 8,
  },
  /** One lane's track. Its height is what the name beside it is set to. */
  parallelRow: {
    height: ROW_H,
    justifyContent: 'center',
  },
  /** The names, outside the scroller — see the note where they are drawn. */
  chartRow: {
    flexDirection: 'row',
    backgroundColor: color.card,
    borderRadius: radius.lg,
    padding: 8,
  },
  nameColumn: {
    width: NAME_W,
    // Hard against the card's padding. The half-label inset the hours carry is
    // there so the end labels stay inside the rail; a column of words is not a
    // rail, and indenting it by that only moved the names off the card's edge.
    marginRight: LANE_GUTTER,
    // The same gap the lanes have between them, so the two columns step down
    // the card together.
    gap: 8,
    marginBottom: 12,
  },
  nameCell: {
    height: ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  parallelIcon: {
    fontSize: 14,
    // Fixed, and centred in it. Emoji are not one width — 💼 and 🍽 differ by
    // a couple of points — so a glyph sized to itself started each name at a
    // slightly different x and the column of names read as ragged.
    width: 18,
    textAlign: 'center',
  },
  /**
   * What the row is, said as a title.
   *
   * These are the names of the day's parts — Sleep, Focus, Meals — and they
   * were set in the same grey caption type as the small print under the
   * card's heading, which read as annotation on the bars rather than as the
   * bars' own names. Ink and semibold, a point larger, so the column reads
   * as a list of titles down the left of the chart.
   */
  parallelName: {
    ...type.small,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: font.semibold,
    color: color.ink,
    flex: 1,
  },
  // How many stretches are on the row, since the bars no longer each carry a
  // name of their own. Only when there is more than one to count.
  parallelCount: {
    ...type.small,
    fontSize: 10,
    color: color.inkFaint,
  },
  parallelTrackArea: {
    flex: 1,
    height: 10,
    borderRadius: radius.full,
    backgroundColor: color.sunken,
    position: 'relative',
    overflow: 'hidden',
  },
  parallelSpanBar: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: radius.full,
  },
  /**
   * What the day still owes, under the shape of the day.
   *
   * Ruled off above rather than boxed: it is the same card's last word about
   * the same day, not a second card that happens to be inside the first.
   */
  ledger: {
    marginTop: 0,
    paddingTop: 0,
    gap: 6,
  },
  upNext: { gap: 2 },
  upNextLabel: { ...type.eyebrow, fontSize: 9, color: color.inkFaint, marginBottom: 2 },
  upNextRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  /**
   * The hour, in a fixed column so three rows read down as a list of times
   * rather than as three sentences that happen to start with numbers.
   */
  upNextTime: {
    ...type.small,
    fontSize: 12,
    fontFamily: font.semibold,
    color: color.ink,
    width: 44,
  },
  /** The row's state, between its hour and its question. */
  upNextIcon: { fontSize: 11, lineHeight: 16 },
  upNextName: { ...type.small, fontSize: 12, color: color.ink, flex: 1 },
  upNextMore: { ...type.small, fontSize: 11, color: color.inkFaint },
  /** The way to the rest of the list: pressable, so it reads in the accent's ink. */
  upNextToggle: { alignSelf: 'flex-start', paddingVertical: space(1) },
  upNextToggleText: { ...type.small, fontFamily: font.semibold, color: color.primaryInk },

  qCountBadge: {
    position: 'absolute',
    top: -16,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    zIndex: 10,
  },
  qCountBadgePending: {
    backgroundColor: blockTone.meal.fixed,
    borderColor: blockTone.meal.base,
  },
  qCountBadgeDone: {
    backgroundColor: blockTone.break.fixed,
    borderColor: blockTone.break.base,
  },
  qCountText: {
    ...type.small,
    fontSize: 9,
    fontFamily: font.bold,
    color: blockTone.meal.ink,
  },
  qCountTextDone: {
    color: color.secondary,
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
    backgroundColor: color.sunken,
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
  rail: { height: RAIL_H, position: 'relative', marginRight: PAD },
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
  /** A soft indigo wash drawn behind the rail to show when sleep happened. */
  sleepWash: {
    position: 'absolute',
    top: (RAIL_H - 10) / 2,
    height: 10,
    borderRadius: radius.full,
    backgroundColor: color.sleep,
    opacity: 0.22,
  },
  /**
   * The lane the night's note gets to itself.
   *
   * Height rather than a negative offset: the label is a target, and a target
   * that overlaps the row above it is a target that steals taps from whatever
   * is up there — the hour numbers when this sat on the rail, the Sleep bar
   * now that it hangs under one.
   */
  sleepLane: {
    height: 20,
    position: 'relative',
    // The note is a reading of the stretch of bar above it and is placed by
    // the same percentage, so it belongs in the same column. Its own comment
    // has always said it sat there; the margin said otherwise.
    marginRight: PAD,
    justifyContent: 'flex-start',
    marginTop: 4,
  },
  sleepNoteLabel: {
    position: 'absolute',
    top: 0,
    paddingVertical: 2,
    paddingRight: 6,
  },
  sleepNoteText: {
    ...type.small,
    fontSize: 10,
    color: color.sleep,
    fontFamily: font.medium,
  },
  nightFeel: {
    marginTop: 4,
    marginBottom: 4,
    padding: 12,
    gap: 10,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  /** The panel under its filing, spaced as the panel is. */
  nightFeelRest: { gap: 10 },
  nightFeelHead: { ...type.eyebrow, fontSize: 10, color: color.sleep },
  /**
   * The night's window, as two fields rather than as a caption.
   *
   * Baseline-aligned rather than stretched: the two times are the same size
   * and the arrow between them belongs to neither, so a row that let either
   * one grow would slide the arrow off the middle of the pair it joins.
   */
  nightHours: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nightHour: { flexShrink: 0 },
  nightHoursArrow: { ...type.small, fontSize: 12, color: color.inkFaint },
  // Pushed to the far end, because it is the reading and the two fields are
  // the inputs to it — see `setNightHours`.
  nightHoursTotal: { ...type.small, fontSize: 11, color: color.sleep, flex: 1, textAlign: 'right' },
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
    backgroundColor: color.primary,
  },
  statusBadgeNowText: {
    ...type.eyebrow,
    fontSize: 9,
    color: color.onAccent,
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
  /** A part of the day, which is the rail's structure rather than a thing on it. */
  tickSlot: { height: SLOT_TICK_H },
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
  // The same three the marks under them carry — an hour printed in one colour
  // over a tick drawn in another is two readings of one moment.
  labelDone: { color: color.secondary },
  labelNow: { fontFamily: font.semibold, color: color.inkSoft },
  /**
   * The clock's own line, tucked between the hours and the rail.
   *
   * Short, and laid out like the hours above it and the counts below it, so
   * the three read as one column over the same minute.
   */
  nowClockRow: {
    height: 12,
    position: 'relative',
    marginRight: PAD,
    // Eats half the gap the hours already leave above the rail, so adding a
    // line does not push the rail a whole line down the card.
    marginTop: -4,
    marginBottom: 0,
  },
  /** The clock over the rail's leading edge — quieter than the hours above it. */
  nowClock: {
    position: 'absolute',
    width: LABEL_W,
    marginLeft: -PAD,
    textAlign: 'center',
    ...type.small,
    fontSize: 10,
    lineHeight: 12,
    fontFamily: font.regular,
    color: color.inkFaint,
  },
  labelLate: { color: color.overdue },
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
  /** Names one half of the settings sheet, now that both halves share a page. */
  modalSectionHead: {
    ...type.eyebrow,
    fontSize: 11,
    letterSpacing: 0.9,
    color: color.ink,
    fontFamily: font.semibold,
  },
  /** The gap that says a new section has started rather than a new row. */
  modalSectionNext: { marginTop: 22 },
  /** The ⋮ in the card's header, which opens the sheet rather than a menu. */
  headEdit: { paddingHorizontal: 6, paddingVertical: 2 },
  headEditGlyph: { ...type.body, fontSize: 18, color: color.inkSoft, lineHeight: 20 },
  recordAsk: { ...type.body, fontSize: 13, color: color.inkSoft },
  sheetAction: {
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingVertical: 12,
    alignItems: 'center',
  },
  sheetActionText: { ...type.button, color: color.onAccent },
  closeBtnText: { fontSize: 18, color: color.inkSoft, fontFamily: font.bold, paddingHorizontal: 6 },
  modalItemsList: { gap: 8, marginTop: 8 },
  modalRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  modalRowEmoji: { fontSize: 18 },
  modalRowTitle: { ...type.body, fontFamily: font.semibold, color: color.ink },
  // The part's name, editable in place. No border: it is the row's title, and
  // a box around it would make the row read as a form rather than a list.
  modalRowName: {
    ...type.small,
    fontSize: 12,
    color: color.inkSoft,
    padding: 0,
  },
  modalRowRemove: { ...type.small, fontSize: 14, color: color.inkFaint },
  modalAddRow: {
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: color.line,
    borderStyle: 'dashed',
  },
  modalAddText: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.primary },
  /**
   * The reason a ticked routine is not on the rail today.
   *
   * Warm rather than red: nothing is broken — a routine with no blocks and a
   * routine that does not run on a Saturday are both working as set up, and
   * this is the sentence that says so.
   */
  modalRowQuiet: {
    ...type.small,
    fontSize: 10,
    color: color.warn,
    marginTop: 2,
  },
  modalRowSub: { ...type.small, fontSize: 11, color: color.inkSoft, marginTop: 1 },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: color.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.card,
  },
  checkboxBoxActive: { backgroundColor: color.primary, borderColor: color.primary },
  checkboxCheck: { color: color.onAccent, fontSize: 13, fontFamily: font.bold },
  modalResetBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: radius.lg,
    backgroundColor: color.surface,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  modalResetBtnText: { ...type.button, color: color.inkSoft },
});
