import React from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { accentOf, color, radius, type } from '../theme';
import { PERSONAL_TYPES, TYPE_LABEL, type Domain, type EntryType } from '../types';

/**
 * Every kind of entry, on an arc around the microphone.
 *
 * Speaking stays the short press, because it is the thing worth reaching for
 * without thinking. Holding is for when you already know what you are filing —
 * an idea, someone you met, how you feel — and would rather land in that sheet
 * than say a sentence and hope the splitter agrees with you.
 *
 * ── Why an arc rather than a list ───────────────────────────────────────
 * The options belong to the button that opened them, and a sheet sliding up
 * from the bottom would break that: it covers the thumb that is still holding
 * the button, and it reads as a new place rather than the same one opened up.
 * Laid on an arc, everything stays within a thumb's sweep of where the press
 * started, and the corner the app is anchored to is still the corner in use.
 */

/** In the order asked for: what gets filed most, nearest the thumb. */
const DIAL: EntryType[] = ['idea', 'person', 'emotion', 'meal', 'sleep', 'task', 'meeting'];

/**
 * Shorter than `TYPE_LABEL`, because a bubble is not a row.
 *
 * "Emotion" and "Meeting" both wrap inside 46 points, and a word broken across
 * two lines in a circle reads as damage. These are the same seven things said
 * in one line each; the sheet that opens still names them in full.
 */
const SHORT: Record<EntryType, string> = {
  idea: 'Idea',
  person: 'Person',
  emotion: 'Mood',
  meal: 'Meal',
  sleep: 'Sleep',
  task: 'Task',
  meeting: 'Meet',
};

/** The arc, in degrees: 180° is due left of the microphone, 90° straight up. */
const FROM = 184;
const TO = 92;
/** Far enough out that seven bubbles do not touch, near enough to stay reachable. */
const RADIUS = 190;
const BUBBLE = 46;

export function CaptureDial({
  open,
  pending,
  onPick,
  onClose,
}: {
  open: boolean;
  /** Kinds the day is still waiting on — marked, not reordered. */
  pending?: Set<EntryType>;
  onPick: (type: EntryType, domain: Domain) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const anim = React.useRef(new Animated.Value(0)).current;
  /**
   * Kept mounted for the fade out, so the bubbles do not vanish mid-animation.
   * Cleared once the closing run has finished rather than when `open` flips.
   */
  const [shown, setShown] = React.useState(open);

  React.useEffect(() => {
    if (open) setShown(true);
    Animated.timing(anim, {
      toValue: open ? 1 : 0,
      duration: open ? 190 : 130,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !open) setShown(false);
    });
  }, [anim, open]);

  if (!shown) return null;

  // The microphone's centre, in the same right/bottom terms the button uses.
  const fabBottom = 20 + Math.max(insets.bottom, 10) + 62;
  const centreRight = 18 + 29;
  const centreBottom = fabBottom + 29;

  return (
    <View style={[StyleSheet.absoluteFill, WEB_PIN]} pointerEvents="box-none">
      {/* Anywhere else closes it. A dial you can only leave by choosing is a
          dial that has to be chosen from. */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: anim }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close capture options"
        />
      </Animated.View>

      {DIAL.map((entry, index) => {
        const step = DIAL.length > 1 ? (TO - FROM) / (DIAL.length - 1) : 0;
        const angle = ((FROM + step * index) * Math.PI) / 180;
        // `right` grows leftwards and `bottom` grows upwards, which is why the
        // x term is subtracted and the y term added.
        const right = centreRight - RADIUS * Math.cos(angle) - BUBBLE / 2;
        const bottom = centreBottom + RADIUS * Math.sin(angle) - BUBBLE / 2;
        const domain: Domain = PERSONAL_TYPES.includes(entry) ? 'personal' : 'professional';
        const due = pending?.has(entry) === true;
        /**
         * Outstanding beats which half of the app it belongs to.
         *
         * The accent says where a record files, which is a fact you already
         * know by the time you are holding the button — you picked the word.
         * What you cannot know by looking is which of them the day has asked
         * for and not been given, and a dot in the corner of a blue circle is
         * not an answer to that: the circle still reads as blue. So a kind
         * that is waiting takes the overdue tone outright, and the two states
         * are told apart at the distance the dial is actually read from.
         */
        const tone = due
          ? { base: color.overdue, fixed: color.overdueFixed, ink: color.overdue }
          : accentOf(domain === 'personal' ? 'primary' : 'secondary');

        return (
          <Animated.View
            key={entry}
            style={[
              styles.seat,
              { right, bottom },
              {
                opacity: anim,
                transform: [
                  {
                    // Out of the button rather than into place: the bubbles
                    // read as the microphone opening, not as a menu arriving.
                    scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
                  },
                ],
              },
            ]}
          >
            <Pressable
              onPress={() => onPick(entry, domain)}
              accessibilityRole="button"
              accessibilityLabel={`Record ${TYPE_LABEL[entry].toLowerCase()}${due ? ', still to answer today' : ''}`}
              style={({ pressed }) => [
                styles.bubble,
                { backgroundColor: tone.fixed, borderColor: tone.base },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.label, { color: tone.ink }]} numberOfLines={1}>
                {SHORT[entry]}
              </Text>
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

/** Same reason as the microphone's own pin — see `VoiceFab`. */
const WEB_PIN: ViewStyle | null =
  Platform.OS === 'web' ? ({ position: 'fixed' } as unknown as ViewStyle) : null;

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(15,23,42,0.28)' },
  seat: { position: 'absolute', width: BUBBLE, height: BUBBLE },
  bubble: {
    width: BUBBLE,
    height: BUBBLE,
    borderRadius: radius.full,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    shadowColor: '#0f172a',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
    backgroundColor: color.card,
  },
  label: { ...type.small, fontFamily: 'InterSemiBold', fontSize: 10, textAlign: 'center' },
  pressed: { opacity: 0.75 },
});
