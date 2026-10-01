import { RecordingPresets, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import React from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { transcribe } from '../ai';
import { whyUnheard } from '../lib/heard';
import { color, font, hairline, radius, type } from '../theme';
import { closeMic, MAX_SECONDS, openMic, readClip } from '../voice';
import { MicGlyph } from './MicGlyph';
import { StopGlyph } from './StopGlyph';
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
/** The `iconOnly` microphone's target, across and high — see `VoiceField`'s box. */
export const MIC_TARGET = 36;

export function MicButton({
  onText,
  onOpen,
  onLive,
  disabled,
  label = 'Speak',
  iconOnly = false,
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
  /**
   * Just the microphone, quiet: the glyph in the accent's ink on no ground,
   * for the side of a text field — see `VoiceField`, which puts one beside
   * every field a sentence can go in, or inside its box where it is one.
   *
   * Quiet because there are many of them. A filled circle is right where the
   * microphone is the page's one verb (`TalkField`); beside every field of a
   * form it would be a column of blue discs louder than the form. The word
   * goes on the accessibility label — a button reading "Say it" under a box
   * you would say it into was the widest thing on the night sheet. The
   * countdown still shows while recording, on the state colour, because the
   * ceiling is the one thing the glyph cannot tell you.
   */
  iconOnly?: boolean;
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
  const live = phase === 'recording';

  if (iconOnly) {
    return (
      <Pressable
        onPress={press}
        disabled={disabled || busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!(disabled || busy), busy }}
        accessibilityLabel={live ? 'Stop recording' : busy ? 'Transcribing' : label}
        style={({ pressed }) => [
          styles.round,
          live && styles.roundLive,
          (disabled || busy) && styles.btnDim,
          pressed && styles.pressed,
        ]}
      >
        {live ? (
          <>
            <Animated.View style={{ opacity: pulse }}>
              <StopGlyph size={17} tint={color.onAccent} />
            </Animated.View>
            <Text style={styles.roundCount}>{countdown(seconds)}</Text>
          </>
        ) : (
          <MicGlyph size={19} tint={color.primaryInk} weight={1.9} />
        )}
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={press}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={live ? 'Stop recording' : busy ? 'Transcribing' : 'Record an entry'}
      style={[styles.btn, live && styles.btnLive, (disabled || busy) && styles.btnDim]}
    >
      {live ? (
        <Animated.View style={{ opacity: pulse }}>
          <StopGlyph size={16} tint={color.onAccent} />
        </Animated.View>
      ) : (
        <MicGlyph size={15} tint={color.ink} weight={1.7} />
      )}

      <Text style={[styles.label, live && styles.labelLive]}>
        {live ? `${countdown(seconds)} · Stop` : busy ? 'Transcribing' : label}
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

  /** `iconOnly`: a 36-point target with nothing drawn but the glyph. */
  round: {
    minWidth: MIC_TARGET,
    height: MIC_TARGET,
    borderRadius: MIC_TARGET / 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  /** Listening: the circle in the state colour, widened for the countdown. */
  roundLive: { backgroundColor: color.overdue, paddingHorizontal: 12 },
  roundCount: { ...type.small, fontFamily: font.semibold, color: color.onAccent },
  /** Nothing to fade on a bare glyph, so the press sinks a well under it. */
  pressed: { backgroundColor: color.sunken },
  label: { ...type.eyebrow, color: color.inkSoft },
  labelLive: { color: color.onAccent },
});
