import React from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Line, Path, Polyline, Rect } from 'react-native-svg';
import type { Account } from '../auth';
import { Ring } from '../components/Ring';
import { todayLabel } from '../lib/date';
import { pendingPrompts } from '../lib/prompts';
import {
  nextMeeting,
  personalCompletion,
  productivityScore,
  todayEmotions,
  todayMeals,
  todayMeetings,
  todayNight,
  useStore,
} from '../store';
import { color, type } from '../theme';
import type { Domain } from '../types';

type Props = {
  account: Account;
  onOpen: (domain: Domain) => void;
  onCapture: () => void;
  onOpenAccount: () => void;
  onOpenTimeline: () => void;
  onCheckIn: () => void;
  loading: boolean;
};

/** Clearance around the dividing line so nothing collides with the FAB. */
const SEAM = 64;

/**
 * Horizon Dashboard — a 50/50 vertical split.
 *
 * Both halves are laid out in the same reading order (title, then data, then
 * the way in). The earlier mirrored version put the two titles at opposite
 * ends of the screen, which made the split read as one long scroll rather
 * than two parallel domains.
 */
export function Dashboard({
  account,
  onOpen,
  onCapture,
  onOpenAccount,
  onOpenTimeline,
  onCheckIn,
  loading,
}: Props) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  // What the check-in would ask right now — the count is the whole affordance.
  const open = pendingPrompts(state).length;

  const night = todayNight(state);
  const emotions = todayEmotions(state);
  const meals = todayMeals(state);
  const score = productivityScore(state);
  const meeting = nextMeeting(state);
  const meetings = todayMeetings(state);
  const doneTasks = state.tasks.filter((t) => t.done).length;

  const pulse = usePulse(loading);
  const initial = (account.email?.[0] ?? 'G').toUpperCase();

  return (
    <View style={styles.root}>
      {/* ══ Personal ══ */}
      <Animated.View style={[styles.half, { opacity: pulse }]}>
        <Pressable
          onPress={() => onOpen('personal')}
          accessibilityRole="button"
          accessibilityLabel="Open Personal Horizon"
          style={[styles.inner, styles.personal, { paddingTop: insets.top + 12, paddingBottom: SEAM }]}
        >
          {/* Date stamp + global controls */}
          <View style={styles.topBar}>
            {/* Three controls plus a date stamp is a full row on a small
                screen; the stamp is the part that can give way. */}
            <Text style={[type.label, styles.dim, styles.stamp]} numberOfLines={1}>
              {todayLabel()}
            </Text>
            <View style={styles.topActions}>
              {open > 0 && (
                <Pressable
                  onPress={onCheckIn}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`Check in, ${open} question${open === 1 ? '' : 's'}`}
                  style={styles.ghostBtn}
                >
                  <Text style={styles.ghostBtnText}>Check in · {open}</Text>
                </Pressable>
              )}
              <Pressable
                onPress={onOpenTimeline}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Open timeline"
                style={styles.ghostBtn}
              >
                <Text style={styles.ghostBtnText}>Timeline</Text>
              </Pressable>
              <Pressable
                onPress={onOpenAccount}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Account"
                style={styles.avatar}
              >
                <Text style={styles.avatarText}>{initial}</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.titleRow}>
            <View>
              <Text style={[type.label, styles.dim]}>Wellbeing</Text>
              <Text style={[type.h2, styles.titleLight]}>Personal</Text>
            </View>
            <Ring progress={personalCompletion(state)} />
          </View>

          {/* The spare room in each half carries a thin trend, not blank space */}
          <View style={styles.vizSlot}>
            <SleepTrend nights={state.nights.slice(-7).map((n) => n.total)} />
          </View>

          <View style={styles.statRow}>
            <Stat lead label="Sleep" value={night ? `${night.total.toFixed(1)}h` : 'Not set'} />
            <Stat label="Mood" value={emotions[0] ?? 'Not set'} />
            <Stat label="Meals" value={String(meals.length)} />
          </View>

          <Affordance label="Open personal" />
        </Pressable>
      </Animated.View>

      {/* ══ Professional ══ */}
      <Animated.View style={[styles.half, { opacity: pulse }]}>
        <Pressable
          onPress={() => onOpen('professional')}
          accessibilityRole="button"
          accessibilityLabel="Open Professional Horizon"
          style={[
            styles.inner,
            styles.professional,
            { paddingTop: SEAM, paddingBottom: insets.bottom + 20 },
          ]}
        >
          <View style={styles.titleRow}>
            <View>
              <Text style={[type.label, styles.dim]}>Output</Text>
              <Text style={[type.h2, styles.titleLight]}>Professional</Text>
            </View>
            <Ring progress={score === null ? 0 : score / 100} />
          </View>

          <View style={styles.statRow}>
            <Stat lead label="Output" value={score === null ? 'Not set' : `${score}%`} />
            <Stat label="Next" value={meeting ? meeting.time : 'Clear'} />
            <Stat label="Tasks" value={`${doneTasks}/${state.tasks.length}`} />
          </View>

          <View style={styles.vizSlot}>
            <ProjectLines projects={state.projects.slice(0, 3)} />
          </View>

          {meeting ? (
            <Text style={styles.upNext} numberOfLines={1}>
              Up next · {meeting.time} {meeting.title}
            </Text>
          ) : (
            <Text style={styles.upNext}>
              {meetings.length ? 'All meetings attended' : 'Nothing scheduled'}
            </Text>
          )}

          <Affordance label="Open professional" />
        </Pressable>
      </Animated.View>

      {/* ══ Universal Add — on the dividing line, with its purpose spelled out ══ */}
      <View pointerEvents="box-none" style={styles.fabSlot}>
        <Pressable
          onPress={onCapture}
          accessibilityRole="button"
          accessibilityLabel="Capture an entry"
          style={styles.fab}
          hitSlop={12}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Path d="M12 5v14M5 12h14" stroke={color.textLight} strokeWidth={1.25} />
          </Svg>
        </Pressable>
        <Text style={styles.fabCaption}>Capture</Text>
      </View>
    </View>
  );
}

/** `lead` marks the headline figure; the other two sit a step down. */
function Stat({ label, value, lead }: { label: string; value: string; lead?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={[type.label, styles.statLabel]}>{label}</Text>
      <Text style={[styles.statValue, lead && styles.statValueLead]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

/** Makes "this half is a door" explicit rather than something to discover. */
function Affordance({ label }: { label: string }) {
  return (
    <View style={styles.affordance}>
      <Text style={[type.label, styles.affordanceText]}>{label}</Text>
      <Svg width={14} height={14} viewBox="0 0 24 24">
        <Path d="M5 12h13M12 5l7 7-7 7" stroke={color.textLight} strokeWidth={1.5} fill="none" />
      </Svg>
    </View>
  );
}

/** 7-night sleep trend, 1px, no fill — same language as the detail charts. */
function SleepTrend({ nights }: { nights: number[] }) {
  const [size, setSize] = React.useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) =>
    setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });

  if (nights.length < 2) {
    return <View style={styles.fill} onLayout={onLayout} />;
  }

  const max = Math.max(...nights) || 1;
  const min = Math.min(...nights);
  const span = Math.max(0.5, max - min);
  const points = nights
    .map((v, i) => {
      const x = (i / (nights.length - 1)) * size.w;
      const y = size.h - ((v - min) / span) * (size.h - 8) - 4;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <View style={styles.fill} onLayout={onLayout}>
      {size.w > 0 && (
        <Svg width={size.w} height={size.h}>
          <Line
            x1={0}
            x2={size.w}
            y1={size.h - 4}
            y2={size.h - 4}
            stroke={color.textLight}
            strokeOpacity={0.25}
            strokeWidth={1}
          />
          <Polyline
            points={points}
            stroke={color.textLight}
            strokeOpacity={0.85}
            strokeWidth={1}
            fill="none"
          />
        </Svg>
      )}
    </View>
  );
}

/** Project completion as three hairline bars. */
function ProjectLines({ projects }: { projects: { id: string; progress: number }[] }) {
  const [width, setWidth] = React.useState(0);

  if (!projects.length) return <View style={styles.fill} />;

  return (
    <View
      style={styles.fill}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 && (
        <Svg width={width} height={projects.length * 14}>
          {projects.map((p, i) => (
            <React.Fragment key={p.id}>
              <Rect
                x={0.5}
                y={i * 14 + 0.5}
                width={width - 1}
                height={7}
                stroke={color.textLight}
                strokeOpacity={0.3}
                strokeWidth={1}
                fill="none"
              />
              <Rect
                x={0.5}
                y={i * 14 + 0.5}
                width={Math.max(1, ((width - 1) * p.progress) / 100)}
                height={7}
                fill={color.textLight}
                fillOpacity={0.8}
              />
            </React.Fragment>
          ))}
        </Svg>
      )}
    </View>
  );
}

/** Loading state: slow pulse between 0.5 and 1.0 on both halves. */
function usePulse(active: boolean) {
  const value = React.useRef(new Animated.Value(1)).current;

  React.useEffect(() => {
    if (!active) {
      Animated.timing(value, { toValue: 1, duration: 220, useNativeDriver: true }).start();
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, {
          toValue: 0.5,
          duration: 900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(value, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, value]);

  return value;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  half: { flex: 1 },
  inner: { flex: 1, paddingHorizontal: 24 },
  personal: { backgroundColor: color.personal },
  professional: { backgroundColor: color.professional },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  stamp: { flexShrink: 1, marginRight: 10 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ghostBtn: {
    borderWidth: 1,
    borderColor: 'rgba(252,252,252,0.5)',
    borderRadius: 4,
    paddingVertical: 7,
    paddingHorizontal: 11,
  },
  ghostBtnText: { ...type.label, fontSize: 9, color: color.textLight },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(252,252,252,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...type.label, fontSize: 11, color: color.textLight },

  titleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  titleLight: { color: color.textLight, marginTop: 6 },
  dim: { color: 'rgba(252,252,252,0.62)' },

  vizSlot: { flex: 1, justifyContent: 'center', paddingVertical: 16 },
  fill: { flex: 1, justifyContent: 'center' },

  statRow: { flexDirection: 'row', gap: 24 },
  stat: { flexShrink: 1 },
  statLabel: { color: 'rgba(252,252,252,0.55)', fontSize: 10 },
  statValue: { ...type.data, fontSize: 16, color: color.textLight, marginTop: 4 },
  statValueLead: { fontSize: 24 },

  upNext: { ...type.dataXs, color: 'rgba(252,252,252,0.75)', marginTop: 14 },

  affordance: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18 },
  affordanceText: { color: color.textLight, fontSize: 10 },

  fabSlot: {
    position: 'absolute',
    top: '50%',
    left: 0,
    right: 0,
    alignItems: 'center',
    marginTop: -28,
    zIndex: 20,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabCaption: {
    ...type.label,
    fontSize: 9,
    color: 'rgba(252,252,252,0.75)',
    marginTop: 6,
  },
});
