import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fromMinutes, minutesOfDay } from '../lib/date';
import { color, font, hairline, lift, radius, type } from '../theme';

/**
 * The hour, on wheels you scroll.
 *
 * This was a clock dial face, drawn by hand, and it could not do the job. The
 * only things on it you could touch were the twelve printed numbers, so the
 * minutes went 00, 05, 10 and stopped — a quarter past five was reachable and
 * seventeen minutes past was not. Worse, there was no AM and no PM anywhere on
 * it: which half of the day you got depended on which half the field already
 * held, so a deadline at nine in the morning could not be moved to nine at
 * night at all.
 *
 * Wheels instead, which is what the platform's own alarm clock uses and what
 * `TimePicker` now asks Android for — `display: 'spinner'`. Every minute is
 * reachable, the halves of the day are a column of their own, and scrolling
 * past your answer costs a flick rather than a re-aimed drag.
 *
 * Web resolves this file in place of `TimePicker.tsx`; the two share a
 * contract — `value` and `onConfirm` speak 24-hour `HH:MM`, whatever the
 * wheels are showing.
 */
export function TimePicker({
  title,
  value,
  hour12 = false,
  onCancel,
  onConfirm,
}: {
  title: string;
  /** HH:MM */
  value: string;
  /** Whether the wheels carry an AM/PM column — see `TimePicker`. */
  hour12?: boolean;
  onCancel: () => void;
  onConfirm: (time: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const start = minutesOfDay(value);

  const [hour, setHour] = React.useState(Math.floor(start / 60));
  const [minute, setMinute] = React.useState(start % 60);

  /**
   * The two halves of the day, held apart from the hour.
   *
   * On a 12-hour face the hour column runs 1–12 and says nothing about which
   * half it means, so the half has to be its own answer. Derived from the hour
   * at the start and independent afterwards: moving from 11 to 12 should not
   * silently change the afternoon into the morning.
   */
  const [pm, setPm] = React.useState(hour >= 12);

  /** The hours on the wheel: 1–12 on a clock face, 0–23 otherwise. */
  const hours = React.useMemo(
    () => (hour12 ? Array.from({ length: 12 }, (_, i) => i + 1) : Array.from({ length: 24 }, (_, i) => i)),
    [hour12],
  );
  const minutes = React.useMemo(() => Array.from({ length: 60 }, (_, i) => i), []);

  /** Where the hour column sits, in its own numbering. */
  const shown = hour12 ? (hour % 12 === 0 ? 12 : hour % 12) : hour;

  /** Back to the one number this component exists to produce. */
  const settle = (nextShown: number, nextPm: boolean) => {
    if (!hour12) return nextShown;
    if (nextShown === 12) return nextPm ? 12 : 0;
    return nextPm ? nextShown + 12 : nextShown;
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.root}>
        <Pressable
          style={styles.scrim}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Close without setting a time"
        />

        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
          <View style={styles.grip} />
          <Text style={styles.title}>{title}</Text>

          {/* What the wheels are pointing at, read back big. The wheels
              themselves are a column of numbers with one of them centred, and
              a line of the answer above them is what makes it unambiguous
              which one that is. */}
          <Text
            style={styles.readout}
            accessibilityLabel={`${shown}:${String(minute).padStart(2, '0')}${
              hour12 ? (pm ? ' PM' : ' AM') : ''
            }`}
          >
            {hour12 ? shown : String(shown).padStart(2, '0')}:{String(minute).padStart(2, '0')}
            {hour12 ? (pm ? ' PM' : ' AM') : ''}
          </Text>

          <View style={styles.wheels}>
            {/* The band across the middle, behind the columns: the wheels have
                no edges of their own, so without it "which one is chosen" is a
                question of whether a number looks vertically centred. */}
            <View style={styles.window} pointerEvents="none" />

            <Wheel
              label="Hour"
              items={hours}
              value={shown}
              format={(n) => (hour12 ? String(n) : String(n).padStart(2, '0'))}
              onChange={(next) => setHour(settle(next, pm))}
            />
            <Text style={styles.colon}>:</Text>
            <Wheel
              label="Minute"
              items={minutes}
              value={minute}
              format={(n) => String(n).padStart(2, '0')}
              onChange={setMinute}
            />
            {hour12 && (
              <Wheel
                label="Morning or afternoon"
                items={[0, 1]}
                value={pm ? 1 : 0}
                format={(n) => (n === 1 ? 'PM' : 'AM')}
                onChange={(next) => {
                  const nextPm = next === 1;
                  setPm(nextPm);
                  setHour(settle(shown, nextPm));
                }}
              />
            )}
          </View>

          <View style={styles.foot}>
            <Pressable
              onPress={onCancel}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => onConfirm(fromMinutes(hour * 60 + minute))}
              accessibilityRole="button"
              accessibilityLabel="Set time"
              style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            >
              <Text style={styles.primaryText}>Set time</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** How tall one number is. The window and the padding are both built from it. */
const ITEM = 40;
/** Rows of empty space above and below, so the ends can reach the middle. */
const PAD = ITEM * 2;

/**
 * One column of numbers, snapped to whichever is in the middle.
 *
 * `onMomentumScrollEnd` rather than `onScroll`: a column reporting every value
 * it slides past would set the hour forty times on the way to the one you
 * meant, and each of those is a re-render under the thumb doing the scrolling.
 * `onScrollEndDrag` covers the slow drag that never gets momentum, which
 * otherwise ends with the wheel showing one number and the readout another.
 */
function Wheel({
  label,
  items,
  value,
  format,
  onChange,
}: {
  label: string;
  items: number[];
  value: number;
  format: (n: number) => string;
  onChange: (next: number) => void;
}) {
  const list = React.useRef<ScrollView>(null);
  const at = Math.max(0, items.indexOf(value));

  // Put the current value under the window on the way in, and whenever it is
  // changed from outside — picking PM moves the hour, and the hour column has
  // to follow it rather than sit on a number nothing agrees with.
  React.useEffect(() => {
    list.current?.scrollTo({ y: at * ITEM, animated: false });
  }, [at]);

  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(e.nativeEvent.contentOffset.y / ITEM);
    const next = items[Math.min(items.length - 1, Math.max(0, index))];
    if (next !== undefined && next !== value) onChange(next);
  };

  return (
    <ScrollView
      ref={list}
      accessibilityLabel={label}
      showsVerticalScrollIndicator={false}
      snapToInterval={ITEM}
      decelerationRate="fast"
      onMomentumScrollEnd={settle}
      onScrollEndDrag={settle}
      style={styles.wheel}
      contentContainerStyle={{ paddingVertical: PAD }}
    >
      {items.map((n) => (
        <Pressable
          key={n}
          // Tappable as well as scrollable: the number two above the middle is
          // a thing people aim at directly, and a column that only answers to
          // a flick makes them flick until it lands.
          onPress={() => onChange(n)}
          accessibilityRole="button"
          accessibilityLabel={`${label} ${format(n)}`}
          style={styles.item}
        >
          <Text style={[styles.itemText, n === value && styles.itemTextOn]}>{format(n)}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(17,24,39,0.42)' },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 8,
    ...lift.float,
  },
  grip: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: color.line,
    marginBottom: 10,
  },
  title: { ...type.body, fontFamily: font.semibold, color: color.ink, textAlign: 'center' },
  readout: {
    ...type.h2,
    color: color.primary,
    textAlign: 'center',
    paddingTop: 6,
    paddingBottom: 10,
  },

  wheels: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    height: ITEM * 5,
  },
  /** The band the chosen number sits in — see the note where it is drawn. */
  window: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: ITEM * 2,
    height: ITEM,
    borderRadius: radius.md,
    backgroundColor: color.sunken,
  },
  wheel: { height: ITEM * 5 },
  colon: { ...type.h2, color: color.inkFaint, paddingBottom: 4 },
  item: { height: ITEM, minWidth: 56, alignItems: 'center', justifyContent: 'center' },
  itemText: { ...type.body, fontSize: 19, color: color.inkFaint },
  itemTextOn: { color: color.ink, fontFamily: font.semibold },

  foot: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 14,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  secondary: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 13,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  secondaryText: { ...type.body, fontFamily: font.medium, color: color.inkSoft },
  primary: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 13,
    borderRadius: radius.lg,
    backgroundColor: color.primary,
  },
  primaryText: { ...type.body, fontFamily: font.semibold, color: color.onAccent },

  pressed: { opacity: 0.6 },
});
