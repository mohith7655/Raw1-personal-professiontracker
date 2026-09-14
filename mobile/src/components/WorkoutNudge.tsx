import React from 'react';
import {
  AppState,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayKey } from '../lib/date';
import { saidMinutes } from '../lib/visits';
import {
  answerWorkout,
  applyCrossings,
  clearReview,
  markVisitWorkout,
  pendingReviews,
  pendingWorkoutAsk,
  type WorkoutReview,
} from '../places';
import { actions, getState } from '../store';
import { MOOD_FACES, MOOD_WORDS } from '../types';
import { FeelScale } from './FeelScale';
import { color, font, hairline, lift, radius, type } from '../theme';
import { toast } from './Toast';

/**
 * The gym's two questions, where somebody can actually see them.
 *
 * Both are put on the lock screen first — that is where they are cheapest to
 * answer — and both are put again here, because a notification answered by
 * nobody is the ordinary outcome and opening the app is the other moment the
 * user is demonstrably standing in the gym.
 *
 * The first is a yes/no, so it is a bar: "are you training here?" is not worth
 * a screen. The second is a scale and a sentence, so it is a sheet, and it is
 * only ever raised by a tap.
 *
 * Neither interrupts. The bar sits above the tab bar like the check-in's, the
 * ✕ puts it away for this run of the app, and nothing here ever takes the
 * screen on its own.
 */
export function WorkoutNudge({
  /** Hidden while something else already has the screen — a sheet, a capture. */
  hidden,
}: {
  hidden?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [ask, setAsk] = React.useState<{
    placeId: string;
    placeName: string;
    minutes: number;
  } | null>(null);
  const [review, setReview] = React.useState<WorkoutReview | null>(null);
  /** The review sheet, which is only ever opened by a tap on the bar. */
  const [sheet, setSheet] = React.useState(false);
  const [feel, setFeel] = React.useState<number | undefined>(undefined);
  const [note, setNote] = React.useState('');
  /**
   * Waved away, as `placeId:minutes-bucket` and `placeId:at`.
   *
   * Held here rather than in the store: it is a "not just now", not an answer,
   * and it should not survive the app being reopened an hour later. A "no" is
   * an answer and goes to `answerWorkout`, which remembers it properly.
   */
  const [waved, setWaved] = React.useState<string | null>(null);

  /**
   * The check, run on a ticker.
   *
   * A minute is the right beat for this: it is what promotes a visit that has
   * settled while the app sat open, and the question it may raise is about an
   * hour, so a minute late costs nothing. `settleVisits` is the same call the
   * app makes when it opens — see `applyCrossings`.
   */
  const look = React.useCallback(async () => {
    // `applyCrossings` settles first and then drains, so this one call both
    // opens a visit that has now lasted and writes it into the journal.
    await applyCrossings(getState());
    setAsk(await pendingWorkoutAsk());
    const queued = await pendingReviews();
    setReview(queued[0] ?? null);
  }, []);

  React.useEffect(() => {
    let live = true;
    const run = () => {
      if (live) void look();
    };
    run();
    const every = setInterval(run, 60_000);
    // Coming back to the app is the same moment as a tick, and the one most
    // likely to be standing in a gym: the phone was in a pocket until now.
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') run();
    });
    return () => {
      live = false;
      clearInterval(every);
      sub.remove();
    };
  }, [look]);

  const say = React.useCallback(
    async (yes: boolean) => {
      if (!ask) return;
      setAsk(null);
      await answerWorkout(ask.placeId, yes);
      if (yes) {
        // The visit the answer just settled, and the flag on it. In that order:
        // there is nothing to mark until the crossing has been applied.
        await applyCrossings(getState());
        markVisitWorkout(getState(), ask.placeId);
        toast(`Timing your workout at ${ask.placeName}.`);
      }
      void look();
    },
    [ask, look],
  );

  const file = React.useCallback(async () => {
    if (!review) return;
    actions.reviewWorkout(review.placeId, {
      minutes: review.minutes,
      feel,
      note,
      on: dayKey(new Date(review.at)),
    });
    await clearReview(review.placeId, review.at);
    setSheet(false);
    setFeel(undefined);
    setNote('');
    setReview(null);
    toast('Workout filed.');
  }, [review, feel, note]);

  const drop = React.useCallback(async () => {
    if (!review) return;
    await clearReview(review.placeId, review.at);
    setSheet(false);
    setFeel(undefined);
    setNote('');
    setReview(null);
  }, [review]);

  // The review comes first: it is about something that has finished, where the
  // ask is about something still running and will still be true in a minute.
  const showing = review ? 'review' : ask ? 'ask' : null;
  const key = review ? `${review.placeId}:${review.at}` : ask ? `ask:${ask.placeId}` : '';
  const bar = !hidden && showing !== null && waved !== key;

  return (
    <>
      {bar && (
        <View
          style={[
            styles.bar,
            WEB_PIN,
            // Above the tab bar and clear of the microphone, like the
            // check-in's bar — the two must never reach for the same pixels.
            { bottom: Math.max(insets.bottom, 10) + 62 + 14 },
          ]}
          accessibilityRole="summary"
        >
          {showing === 'ask' && ask ? (
            <>
              <View style={styles.text}>
                <Text style={styles.title} numberOfLines={1}>
                  Working out at {ask.placeName}?
                </Text>
                <Text style={styles.hint} numberOfLines={1}>
                  Here {saidMinutes(ask.minutes)} · yes starts the clock
                </Text>
              </View>
              <Pressable
                onPress={() => void say(false)}
                accessibilityRole="button"
                accessibilityLabel={`Not working out at ${ask.placeName}`}
                style={({ pressed }) => [styles.no, pressed && styles.pressed]}
              >
                <Text style={styles.noText}>No</Text>
              </Pressable>
              <Pressable
                onPress={() => void say(true)}
                accessibilityRole="button"
                accessibilityLabel={`Yes, working out at ${ask.placeName}`}
                style={({ pressed }) => [styles.yes, pressed && styles.pressed]}
              >
                <Text style={styles.yesText}>Yes</Text>
              </Pressable>
            </>
          ) : review ? (
            <>
              <Pressable
                onPress={() => setSheet(true)}
                accessibilityRole="button"
                accessibilityLabel={`Say how the workout at ${review.placeName} went`}
                style={({ pressed }) => [styles.main, pressed && styles.pressed]}
              >
                <View style={styles.text}>
                  <Text style={styles.title} numberOfLines={1}>
                    How was the workout?
                  </Text>
                  <Text style={styles.hint} numberOfLines={1}>
                    {saidMinutes(review.minutes)} at {review.placeName}
                  </Text>
                </View>
                <Text style={styles.answer}>Say →</Text>
              </Pressable>
              <Pressable
                onPress={() => setWaved(key)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Not just now"
                style={({ pressed }) => [styles.close, pressed && styles.pressed]}
              >
                <Text style={styles.closeMark}>✕</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      )}

      {/* The sheet, for the half of the question that is not a yes or a no. */}
      <Modal
        visible={sheet && !!review}
        transparent
        animationType="slide"
        onRequestClose={() => setSheet(false)}
      >
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
            <Text style={type.eyebrow}>The workout</Text>
            <Text style={styles.sheetTitle}>
              {saidMinutes(review?.minutes ?? 0)} at {review?.placeName}
            </Text>

            <FeelScale
              label="How was it"
              faces={MOOD_FACES}
              words={MOOD_WORDS}
              value={feel}
              onChange={setFeel}
            />

            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="What you did, how it felt — optional"
              placeholderTextColor={color.inkFaint}
              multiline
              accessibilityLabel="A note about the workout"
              style={styles.note}
            />

            <View style={styles.sheetRow}>
              <Pressable
                onPress={() => void drop()}
                accessibilityRole="button"
                accessibilityLabel="Do not file this workout"
                style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
              >
                <Text style={styles.skipText}>Skip</Text>
              </Pressable>
              <Pressable
                onPress={() => void file()}
                accessibilityRole="button"
                accessibilityLabel="File the workout"
                style={({ pressed }) => [styles.save, pressed && styles.pressed]}
              >
                <Text style={styles.saveText}>File it</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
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
    gap: 8,
    backgroundColor: color.card,
    borderRadius: radius.xl,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 8,
    ...lift.raised,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
  text: { flex: 1, minWidth: 0 },
  title: { ...type.small, fontSize: 13, fontFamily: font.semibold, color: color.ink },
  hint: { ...type.small, fontSize: 11, color: color.inkFaint },
  answer: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.primaryInk },
  /**
   * Two buttons rather than one and a ✕.
   *
   * "No" is an answer and is remembered as one — it stops the second ask and
   * settles the visit as an ordinary stop. Waving the bar away is not an
   * answer, which is why the yes/no pair has no ✕: there is nothing here that
   * putting it away would resolve.
   */
  yes: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.lg,
    backgroundColor: color.primary,
  },
  yesText: { ...type.small, fontSize: 12.5, fontFamily: font.semibold, color: color.card },
  no: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  noText: { ...type.small, fontSize: 12.5, fontFamily: font.semibold, color: color.inkSoft },
  close: { paddingHorizontal: 8, paddingVertical: 6 },
  closeMark: { ...type.small, fontSize: 13, color: color.inkFaint },
  pressed: { opacity: 0.6 },

  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(17,24,39,0.35)' },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 14,
  },
  sheetTitle: { ...type.body, fontFamily: font.semibold, color: color.ink },
  note: {
    minHeight: 84,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    padding: 12,
    textAlignVertical: 'top',
    ...type.body,
    color: color.ink,
  },
  sheetRow: { flexDirection: 'row', gap: 10 },
  skip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  skipText: { ...type.small, fontFamily: font.semibold, color: color.inkSoft },
  save: {
    flex: 2,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: radius.lg,
    backgroundColor: color.primary,
  },
  saveText: { ...type.small, fontFamily: font.semibold, color: color.card },
});
