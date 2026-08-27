import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayKey } from '../lib/date';
import { SLOT_LABEL, pendingPrompts, shouldAutoOpen, slotOf } from '../lib/prompts';
import { useStore } from '../store';
import { color, hairline, radius, type } from '../theme';

/**
 * A line saying the check-in is waiting, instead of the check-in itself.
 *
 * Opening the app used to raise the questions over whatever you had come to
 * look at, and so did coming back to it after a minute in another app — five
 * slots a day, each one a full sheet you had to answer or refuse before you
 * could reach your own journal. The questions are worth asking; taking the
 * screen to ask them is what made a journal feel like a form with a deadline.
 *
 * So the app says what it has and waits. Tapping opens exactly the check-in
 * that would have opened by itself; the ✕ puts it away until the next slot,
 * without writing the day's refusal — that marker belongs to the sheet's own
 * "Not now", which is a bigger no than closing a bar you did not ask for.
 *
 * Nothing here decides what is due: `shouldAutoOpen` still does, unchanged, so
 * the bar and the sheet can never disagree about whether there is anything to
 * ask. What changed is only who moves first.
 */
export function CheckInNudge({
  onAnswer,
  /** Hidden while something else already has the screen — a sheet, a capture. */
  hidden,
}: {
  onAnswer: () => void;
  hidden?: boolean;
}) {
  const state = useStore();
  const insets = useSafeAreaInsets();
  /**
   * The slot this was last waved away in, as `date:slot`.
   *
   * Held here rather than in the store: it is a "not this hour", not a
   * decision about the day, and it should not survive the app being reopened
   * hours later. Keyed by the slot so the evening's questions still get to
   * announce themselves after the morning's were dismissed.
   */
  const [waved, setWaved] = React.useState<string | null>(null);

  const now = new Date();
  const slot = slotOf(now);
  const here = `${dayKey(now)}:${slot}`;
  const due = shouldAutoOpen(state, now) ? pendingPrompts(state, now).length : 0;

  if (hidden || due === 0 || waved === here) return null;

  return (
    <View
      style={[
        styles.bar,
        WEB_PIN,
        // Above the tab bar, and clear of the microphone's corner — the two
        // must never be reaching for the same pixels.
        { bottom: Math.max(insets.bottom, 10) + 62 + 14 },
      ]}
      accessibilityRole="summary"
    >
      <Pressable
        onPress={onAnswer}
        accessibilityRole="button"
        accessibilityLabel={`Answer ${due} waiting ${due === 1 ? 'question' : 'questions'}`}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
      >
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>
            {due} {due === 1 ? 'question' : 'questions'} waiting
          </Text>
          <Text style={styles.hint} numberOfLines={1}>
            {SLOT_LABEL[slot]} check-in
          </Text>
        </View>
        <Text style={styles.answer}>Answer →</Text>
      </Pressable>

      <Pressable
        onPress={() => setWaved(here)}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Not just now"
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
      >
        <Text style={styles.closeMark}>✕</Text>
      </Pressable>
    </View>
  );
}

/** Measured against the viewport on web — same reason as the tab bar and fab. */
const WEB_PIN: ViewStyle | null =
  Platform.OS === 'web' ? ({ position: 'fixed' } as unknown as ViewStyle) : null;

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 16,
    // Stops short of the microphone rather than running under it.
    right: 88,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: color.card,
    borderRadius: radius.xl,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 8,
    // The same lift the microphone has: both float over the page rather than
    // sitting in it.
    shadowColor: '#0f172a',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
  text: { flex: 1, minWidth: 0 },
  title: { ...type.small, fontSize: 13, fontFamily: 'InterSemiBold', color: color.ink },
  hint: { ...type.small, fontSize: 11, color: color.inkFaint },
  answer: { ...type.small, fontSize: 12, fontFamily: 'InterSemiBold', color: color.primary },
  close: { paddingHorizontal: 10, paddingVertical: 6 },
  closeMark: { ...type.small, fontSize: 13, color: color.inkFaint },
  pressed: { opacity: 0.7 },
});
