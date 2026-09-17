import { RecordingPresets, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import React from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { transcribe } from '../ai';
import { whyUnheard } from '../lib/heard';
import { color, hairline, radius, type } from '../theme';
import { closeMic, MAX_SECONDS, openMic, readClip } from '../voice';
import { toast } from './Toast';

type Phase = 'idle' | 'recording' | 'transcribing';

/**
 * Voice to entry.
 *
 * Unlike Smart Tags, this is not an optional passenger — the user pressed a
 * microphone and is owed either words or a plain refusal, so it is the one
 * place in the app that shows a wait. It never blocks typing: the transcript
 * is appended to the draft, which stays fully editable.
 */
export function MicButton({
  onText,
  onOpen,
  onLive,
  disabled,
  label = 'Speak',
}: {
  onText: (text: string) => void;
  /**
   * Called the moment before the microphone opens.
   *
   * For screens with something of their own to quieten first. The interview
   * reads its questions out loud, and a recorder started over the top of one
   * records the phone asking the question — so it hushes here rather than
   * making the reader wait for the voice to finish before they may answer.
   */
  onOpen?: () => void;
  /**
   * Whether the microphone is open, for a host with something to do about it.
   *
   * The composer puts the filing on screen while somebody is talking: you say
   * a paragraph and you know what it is about *as you say it*, and a category
   * hidden behind a round button is one you go looking for a minute later when
   * you no longer remember. Nothing here depends on it — a host that does not
   * pass one records exactly as before.
   */
  onLive?: (live: boolean) => void;
  disabled?: boolean;
  /** Suppressed while recording, where the elapsed count matters more. */
  label?: string;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const status = useAudioRecorderState(recorder, 250);
  const [phase, setPhase] = React.useState<Phase>('idle');

  // The sheet re-renders on every keystroke; the callback must not go stale.
  const sink = React.useRef(onText);
  sink.current = onText;

  const seconds = Math.floor((status.durationMillis ?? 0) / 1000);
  const pulse = usePulse(phase === 'recording');

  /** Whether this take was ever seen recording. Reset when the next one starts. */
  const wentLive = React.useRef(false);
  if (phase === 'recording' && (status.isRecording || (status.durationMillis ?? 0) > 0)) {
    wentLive.current = true;
  }

  // Same reason as the sink: the screen re-renders under this callback.
  const hushFirst = React.useRef(onOpen);
  hushFirst.current = onOpen;

  const told = React.useRef(onLive);
  told.current = onLive;

  /**
   * Said once per crossing, from an effect rather than from the two places
   * that move the phase.
   *
   * There are three ways out of `recording` — Stop, the ceiling running out,
   * and a throw on the way to the transcript — and a host told by only two of
   * them is a host left showing a recording that ended.
   */
  React.useEffect(() => {
    told.current?.(phase === 'recording');
  }, [phase]);

  const start = React.useCallback(async () => {
    hushFirst.current?.();
    if (!(await openMic())) {
      toast('Microphone permission denied');
      return;
    }
    try {
      // Cleared before the recorder is touched, not after it is running: a
      // `prepareToRecordAsync` that throws would otherwise leave the last
      // take's verdict standing over the next one.
      wentLive.current = false;
      await recorder.prepareToRecordAsync();
      recorder.record();
      setPhase('recording');
    } catch {
      await closeMic();
      toast('Could not start recording');
    }
  }, [recorder]);

  const finish = React.useCallback(async () => {
    setPhase('transcribing');
    try {
      await recorder.stop();

      // A take the recorder never once reported as live is a microphone that
      // never opened, not a room that was quiet. `record()` is a silent no-op
      // on Android when the recorder is not prepared — it throws nothing, and
      // the countdown runs on regardless — so this is the only place that
      // shows up, and it is worth telling apart from a clip that held no words.
      const got = wentLive.current
        ? await readClip(recorder.uri ?? '')
        : ({ why: 'no-clip' } as const);
      if ('why' in got) {
        toast(whyUnheard(got.why));
        return;
      }

      const heard = await transcribe(got.clip.base64, got.clip.mime);
      if ('text' in heard) sink.current(heard.text);
      else toast(whyUnheard(heard.why));
    } catch {
      toast('Transcription failed');
    } finally {
      await closeMic();
      setPhase('idle');
    }
  }, [recorder]);

  // A clip long enough to hit the ceiling stops itself rather than being lost.
  React.useEffect(() => {
    if (phase === 'recording' && seconds >= MAX_SECONDS) void finish();
  }, [finish, phase, seconds]);

  const press = () => {
    if (phase === 'recording') void finish();
    else if (phase === 'idle') void start();
  };

  const busy = phase === 'transcribing';

  return (
    <Pressable
      onPress={press}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={
        phase === 'recording' ? 'Stop recording' : busy ? 'Transcribing' : 'Record an entry'
      }
      style={[
        styles.btn,
        phase === 'recording' && styles.btnLive,
        (disabled || busy) && styles.btnDim,
      ]}
    >
      {phase === 'recording' ? (
        <Animated.View style={{ opacity: pulse }}>
          <Svg width={12} height={12} viewBox="0 0 12 12">
            <Rect x={0} y={0} width={12} height={12} fill={color.onAccent} />
          </Svg>
        </Animated.View>
      ) : (
        <Svg width={14} height={14} viewBox="0 0 24 24">
          <Path
            d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3"
            stroke={color.ink}
            strokeWidth={1.25}
            fill="none"
          />
        </Svg>
      )}

      <Text style={[styles.label, phase === 'recording' && styles.labelLive]}>
        {phase === 'recording'
          ? `${countdown(seconds)} · Stop`
          : busy
            ? 'Transcribing'
            : label}
      </Text>
    </Pressable>
  );
}

/** Counts down the ceiling rather than up, so the limit is never a surprise. */
function countdown(seconds: number): string {
  const left = Math.max(0, MAX_SECONDS - seconds);
  return `0:${String(left).padStart(2, '0')}`;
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
          duration: 600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(value, {
          toValue: 1,
          duration: 600,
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

/** Sits under an input as a full-width alternative to typing. */
export function MicRow({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  return (
    <View style={styles.row}>
      <MicButton onText={onText} disabled={disabled} />
      <Text style={styles.hint}>or type it</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
  },
  btnLive: { backgroundColor: color.primary, borderColor: color.primary },
  btnDim: { opacity: 0.55 },
  label: { ...type.eyebrow, color: color.inkSoft },
  labelLive: { color: color.onAccent },

  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hint: { ...type.small, color: color.inkSoft },
});
