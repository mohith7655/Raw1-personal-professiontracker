import React from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Ring } from '../components/Ring';
import {
  nextMeeting,
  personalCompletion,
  productivityScore,
  todayEmotions,
  todayNight,
  useStore,
} from '../store';
import { color, type } from '../theme';
import type { Domain } from '../types';

type Props = {
  onOpen: (domain: Domain) => void;
  onCapture: () => void;
  loading: boolean;
};

/**
 * Horizon Dashboard — a 50/50 vertical split. The whole navigation paradigm
 * rests on this: personal above the line, professional below, capture on it.
 */
export function Dashboard({ onOpen, onCapture, loading }: Props) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const night = todayNight(state);
  const emotions = todayEmotions(state);
  const score = productivityScore(state);
  const meeting = nextMeeting(state);

  const personalEmpty = !night && emotions.length === 0;
  const professionalEmpty = score === null && !meeting;

  const pulse = usePulse(loading);

  return (
    <View style={styles.root}>
      {/* ── Personal (top) ── */}
      <Animated.View style={[styles.half, { opacity: pulse }]}>
        <Pressable
          onPress={() => onOpen('personal')}
          style={[styles.halfInner, styles.personal, { paddingTop: insets.top + 24 }]}
        >
          <View style={styles.headRow}>
            <View>
              <Text style={[type.label, styles.dimLight]}>Wellbeing</Text>
              <Text style={[type.h2, styles.titleLight]}>Personal</Text>
            </View>
            <Ring progress={personalCompletion(state)} />
          </View>

          <View>
            {personalEmpty ? (
              <Text style={styles.awaiting}>Awaiting data</Text>
            ) : (
              <View style={styles.dataRow}>
                <Metric label="Sleep" value={night ? `${night.total.toFixed(1)}h` : '—'} />
                <Metric label="State" value={emotions[0] ?? '—'} />
              </View>
            )}
          </View>
        </Pressable>
      </Animated.View>

      {/* ── Professional (bottom) ── */}
      <Animated.View style={[styles.half, { opacity: pulse }]}>
        <Pressable
          onPress={() => onOpen('professional')}
          style={[styles.halfInner, styles.professional, { paddingBottom: insets.bottom + 24 }]}
        >
          <View>
            {professionalEmpty ? (
              <Text style={styles.awaiting}>Awaiting data</Text>
            ) : (
              <View style={styles.dataRow}>
                <Metric label="Output" value={score === null ? '—' : `${score}%`} />
                <Metric
                  label="Next"
                  value={meeting ? `${meeting.time} — ${meeting.title}` : 'Clear'}
                  compact
                />
              </View>
            )}
          </View>

          <View style={styles.headRow}>
            <View>
              <Text style={[type.label, styles.dimLight]}>Output</Text>
              <Text style={[type.h2, styles.titleLight]}>Professional</Text>
            </View>
            <Ring progress={score === null ? 0 : score / 100} />
          </View>
        </Pressable>
      </Animated.View>

      {/* ── Universal Add — sits exactly on the dividing line ── */}
      <Pressable
        onPress={onCapture}
        accessibilityRole="button"
        accessibilityLabel="Universal capture"
        style={styles.fab}
        hitSlop={12}
      >
        <Svg width={20} height={20} viewBox="0 0 24 24">
          <Path d="M12 5v14M5 12h14" stroke={color.textLight} strokeWidth={1.25} />
        </Svg>
      </Pressable>
    </View>
  );
}

/** `compact` drops the readout a step for values that carry a label as well
 *  as a number, so "14:00 — Design review" still fits one line. */
function Metric({ label, value, compact }: { label: string; value: string; compact?: boolean }) {
  return (
    <View style={styles.metric}>
      <Text style={[type.label, styles.dimLight]}>{label}</Text>
      <Text style={[styles.metricValue, compact && styles.metricValueCompact]} numberOfLines={1}>
        {value}
      </Text>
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
  halfInner: { flex: 1, paddingHorizontal: 24, paddingVertical: 32, justifyContent: 'space-between' },
  personal: { backgroundColor: color.personal },
  professional: { backgroundColor: color.professional },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  titleLight: { color: color.textLight, marginTop: 8 },
  dimLight: { color: 'rgba(252,252,252,0.62)' },
  dataRow: { flexDirection: 'row', gap: 28 },
  metric: { flexShrink: 1 },
  metricValue: {
    ...type.data,
    color: color.textLight,
    marginTop: 6,
  },
  metricValueCompact: { fontSize: 16 },
  awaiting: { ...type.dataXs, color: 'rgba(252,252,252,0.7)' },
  fab: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 56,
    height: 56,
    marginLeft: -28,
    marginTop: -28,
    borderRadius: 28,
    backgroundColor: color.primary,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
});
