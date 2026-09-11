import { RecordingPresets, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import React from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { transcribe } from '../ai';
import { whyUnheard } from '../lib/heard';
import { color, radius, type } from '../theme';
import { toast } from './Toast';
import {
  closeMic,
  isQuiet,
  LISTEN_POLL_MS,
  MAX_SECONDS,
  openMic,
  readClip,
  SILENCE_MS,
} from '../voice';

/**
 * One turn of listening, with nothing to press.
 *
 * The microphone opens by itself, stays open while you are talking, and closes
 * when you have been quiet for `SILENCE_MS`. That is the whole of it, and it is
 * deliberately not a smaller `MicButton`: the button is a control you press
 * twice, and a conversation where every answer is bracketed by two taps is a
 * form being read aloud rather than a conversation.
 *
 * ── One turn, one instance ──────────────────────────────────────────────
 * There is no "start the next one" here. The screen mounts a fresh Listener
 * per question — `key` on the question index — so this only ever has to know
 * how to begin at birth and finish once. A machine that could be re-armed
 * would have to defend against being re-armed mid-flight, mid-transcription,
 * and after the screen had moved on; a new instance cannot be in any of those
 * states because it has not existed long enough.
 *
 * ── What counts as an answer ────────────────────────────────────────────
 * The transcript, never the level. `SILENCE_DB` decides when to *stop*
 * listening, and it is a guess about two different platforms' idea of loudness
 * — so it is not allowed to decide whether anything was said. A clip that came
 * back wordless reports `null` and the screen moves on; a clip with words in it
 * is the answer no matter how quietly they arrived.
 */
export function Listener({
  onHeard,
  /** How long a pause runs before the turn is over. Given, for the tests. */
  silenceMs = SILENCE_MS,
}: {
  /** The words, or null when the room said nothing worth keeping. */
  onHeard: (text: string | null) => void;
  silenceMs?: number;
}) {
  // Metered, unlike everywhere else the recorder is used: the level is how
  // this knows the answer is over, and `HIGH_QUALITY` does not report one.
  const options = React.useMemo(
    () => ({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true }),
    [],
  );
  const recorder = useAudioRecorder(options);
  const status = useAudioRecorderState(recorder, LISTEN_POLL_MS);

  const [phase, setPhase] = React.useState<'opening' | 'listening' | 'thinking'>('opening');

  // The screen re-renders under this on every question; the callback must not
  // go stale, and it must not re-run the turn either.
  const sink = React.useRef(onHeard);
  sink.current = onHeard;

  /** When the room was last not silent. The pause is measured from here. */
  const spokeAt = React.useRef(Date.now());
  /** Whether this turn has already been handed over. Once only, from anywhere. */
  const done = React.useRef(false);

  const seconds = Math.floor((status.durationMillis ?? 0) / 1000);
  const pulse = usePulse(phase === 'listening');

  /**
   * Stops listening and says what was heard.
   *
   * Everything that can end a turn comes through here — the pause, the
   * ceiling, a deliberate tap, the screen going away — so the microphone is
   * handed back exactly once however the turn ended.
   */
  const finish = React.useCallback(
    async (keep: boolean) => {
      if (done.current) return;
      done.current = true;
      setPhase('thinking');

      try {
        await recorder.stop();
        if (!keep) return;

        const got = await readClip(recorder.uri ?? '');
        if ('why' in got) {
          // Said quietly, and not as a failure: in a run with no button, the
          // answer to a question nobody answered is the next question.
          if (got.why !== 'empty-clip') toast(whyUnheard(got.why));
          sink.current(null);
          return;
        }

        const heard = await transcribe(got.clip.base64, got.clip.mime);
        if ('text' in heard) {
          sink.current(heard.text);
          return;
        }
        // A server that could not be reached is worth saying once; a clip that
        // held no words is the ordinary case and says itself by moving on.
        if (heard.why !== 'silent') toast(whyUnheard(heard.why));
        sink.current(null);
      } catch {
        sink.current(null);
      } finally {
        await closeMic();
      }
    },
    [recorder],
  );

  // Open at birth. The screen has already finished reading the question out by
  // the time this mounts — `say` resolves on the end of the clip — so there is
  // nothing to talk over.
  React.useEffect(() => {
    let gone = false;
    void (async () => {
      if (!(await openMic())) {
        toast('Microphone permission denied');
        if (!gone) sink.current(null);
        return;
      }
      try {
        await recorder.prepareToRecordAsync();
        recorder.record();
        spokeAt.current = Date.now();
        if (!gone) setPhase('listening');
      } catch {
        await closeMic();
        toast('Could not start listening');
        if (!gone) sink.current(null);
      }
    })();

    return () => {
      gone = true;
      // Leaving mid-answer throws the clip away rather than transcribing it
      // into a screen that has gone: the run was abandoned, not answered.
      void finish(false);
    };
    // Once, for this turn: see the note about `key` above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * The pause, watched.
   *
   * Measured from the last time the room was loud rather than counted down
   * from the last one, so a single tick of noise in the middle of a long think
   * restarts the whole five seconds — which is what "you are still talking"
   * means.
   */
  React.useEffect(() => {
    if (phase !== 'listening') return;
    if (!isQuiet(status.metering)) {
      spokeAt.current = Date.now();
      return;
    }
    if (Date.now() - spokeAt.current >= silenceMs) void finish(true);
  }, [finish, phase, silenceMs, status.metering, status.durationMillis]);

  // The ceiling, which is the same one every recording here has. An answer
  // this long has stopped being an answer, and losing it would be worse.
  React.useEffect(() => {
    if (phase === 'listening' && seconds >= MAX_SECONDS) void finish(true);
  }, [finish, phase, seconds]);

  const left = Math.max(0, Math.ceil((silenceMs - (Date.now() - spokeAt.current)) / 1000));

  return (
    <View style={styles.root}>
      <Animated.View
        style={[styles.dot, phase === 'listening' && styles.dotLive, { opacity: pulse }]}
      />
      <View style={styles.words}>
        <Text style={styles.state}>
          {phase === 'thinking'
            ? 'Writing down what you said…'
            : phase === 'opening'
              ? 'Opening the microphone…'
              : 'Listening'}
        </Text>
        {/* What ends the turn, said while it is happening — otherwise the
            microphone closing on its own reads as the app losing interest. */}
        {phase === 'listening' && (
          <Text style={styles.hint}>
            {left <= 3 ? `Moving on in ${left}s` : 'Stops when you do'}
          </Text>
        )}
      </View>

      {/* A way to end the turn now. Nothing here needs pressing, but an answer
          you have finished giving should not have to be waited out. */}
      {phase === 'listening' && (
        <Pressable
          onPress={() => void finish(true)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Done answering"
          style={({ pressed }) => [styles.done, pressed && styles.pressed]}
        >
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      )}
    </View>
  );
}

function usePulse(active: boolean) {
  const value = React.useRef(new Animated.Value(1)).current;

  React.useEffect(() => {
    if (!active) {
      value.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, {
          toValue: 0.25,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(value, {
          toValue: 1,
          duration: 700,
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
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    backgroundColor: color.sunken,
  },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: color.inkFaint },
  dotLive: { backgroundColor: color.primary },
  words: { flex: 1, gap: 2 },
  state: { ...type.body, fontSize: 14, color: color.ink },
  hint: { ...type.small, fontSize: 11, color: color.inkSoft },
  done: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.lg,
    backgroundColor: color.primary,
  },
  doneText: { ...type.button, fontSize: 12, color: color.onAccent },
  pressed: { opacity: 0.7 },
});
