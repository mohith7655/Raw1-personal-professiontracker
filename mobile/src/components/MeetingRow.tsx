import React from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { color, hairline, type } from '../theme';
import type { Meeting } from '../types';

const THRESHOLD = -64;
const MAX_PULL = -104;

type Props = {
  meeting: Meeting;
  /** The next unattended meeting is rendered in Deep Slate. */
  isNext: boolean;
  onAttend: (id: string) => void;
};

/** Chronological meeting row. Swipe left to mark attended. */
export function MeetingRow({ meeting, isNext, onAttend }: Props) {
  const x = React.useRef(new Animated.Value(0)).current;
  const attended = meeting.attended;

  const responder = React.useMemo(
    () =>
      PanResponder.create({
        // Only claim the gesture once it is clearly a horizontal left drag,
        // so the parent list keeps vertical scrolling.
        onMoveShouldSetPanResponder: (_, g) =>
          !attended && g.dx < -6 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderMove: (_, g) => {
          if (g.dx < 0) x.setValue(Math.max(MAX_PULL, g.dx));
        },
        onPanResponderRelease: (_, g) => {
          const commit = g.dx < THRESHOLD;
          Animated.timing(x, {
            toValue: 0,
            duration: 220,
            useNativeDriver: true,
          }).start(() => {
            if (commit) onAttend(meeting.id);
          });
        },
        onPanResponderTerminate: () => {
          Animated.timing(x, { toValue: 0, duration: 180, useNativeDriver: true }).start();
        },
      }),
    [attended, meeting.id, onAttend, x],
  );

  const revealOpacity = x.interpolate({
    inputRange: [MAX_PULL, THRESHOLD, 0],
    outputRange: [1, 0.6, 0],
    extrapolate: 'clamp',
  });

  const highlight = isNext && !attended;

  return (
    <View style={styles.row}>
      <Animated.View style={[styles.reveal, { opacity: revealOpacity }]}>
        <Text style={styles.revealText}>Attended</Text>
      </Animated.View>

      <Animated.View
        {...responder.panHandlers}
        style={[
          styles.slide,
          highlight && styles.slideNext,
          { transform: [{ translateX: x }] },
        ]}
      >
        <Text
          style={[
            styles.time,
            highlight && styles.textLight,
            attended && styles.textFaded,
          ]}
        >
          {meeting.time}
        </Text>
        <Text
          style={[
            styles.title,
            highlight && styles.textLight,
            attended && styles.textFaded,
          ]}
          numberOfLines={1}
        >
          {meeting.title}
        </Text>
        {attended && <Text style={styles.check}>✓</Text>}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    overflow: 'hidden',
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  reveal: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: 16,
  },
  revealText: { ...type.label, color: 'rgba(26,29,32,0.5)' },
  slide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 16,
    paddingHorizontal: 12,
    backgroundColor: color.background,
  },
  slideNext: { backgroundColor: color.primary },
  time: { ...type.dataXs, color: 'rgba(26,29,32,0.55)', width: 44 },
  title: { ...type.body, flex: 1 },
  textLight: { color: color.textLight },
  textFaded: { color: 'rgba(26,29,32,0.35)' },
  check: { ...type.dataXs, color: 'rgba(26,29,32,0.35)' },
});
