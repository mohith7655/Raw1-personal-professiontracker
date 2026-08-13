import { RecordingPresets, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import React from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { isApiConfigured, transcribe } from '../ai';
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
  disabled,
  label = 'Speak',
}: {
  onText: (text: string) => void;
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

  const start = React.useCallback(async () => {
    if (!(await openMic())) {
      toast('Microphone permission denied');
      return;
    }
    try {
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
      const uri = recorder.uri;
      const clip = uri ? await readClip(uri) : null;
      const text = clip ? await transcribe(clip.base64, clip.mime) : null;
      if (text) sink.current(text);
      // A build with no proxy is not a recording that picked up nothing.
      else toast(isApiConfigured ? 'Nothing to transcribe' : 'Voice needs a server');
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
            <Rect x={0} y={0} width={12} height={12} fill={color.textLight} />
          </Svg>
        </Animated.View>
      ) : (
        <Svg width={14} height={14} viewBox="0 0 24 24">
          <Path
            d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3"
            stroke={color.textDark}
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
    borderColor: color.muted,
    borderRadius: radius.sm,
  },
  btnLive: { backgroundColor: color.primary, borderColor: color.primary },
  btnDim: { opacity: 0.55 },
  label: { ...type.label, color: color.textMuted },
  labelLive: { color: color.textLight },

  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hint: { ...type.dataXs, color: color.textMuted },
});
