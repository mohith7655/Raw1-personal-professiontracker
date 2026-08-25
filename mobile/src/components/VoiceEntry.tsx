import { RecordingPresets, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import React from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { extractEntries, isApiConfigured, transcribe } from '../ai';
import { describe, restamp, spokenAs, type SpokenEntry } from '../lib/extract';
import { armFollowUp } from '../notify';
import { actions } from '../store';
import { color, hairline, radius, TRANSITION_MS, type } from '../theme';
import { TYPE_LABEL, type Domain, type EntryType } from '../types';
import { closeMic, MAX_STORY_SECONDS, openMic, readClip } from '../voice';
import { toast } from './Toast';

type Phase =
  | 'arming'
  | 'recording'
  | 'transcribing'
  | 'sorting'
  | 'saved'
  /** Mic refused or unavailable — the only state with nothing to show for it. */
  | 'blocked';

type Props = {
  onClose: () => void;
  /**
   * Escape hatch to the typed sheet, carrying whatever was already said.
   *
   * Used both by the "Type it instead" link and by every failure after the
   * words exist: a transcript the app could not sort is still a transcript,
   * and dropping it would lose the one thing the user actually did.
   */
  onType: (draft: string) => void;
  /**
   * The one kind this recording is for, when the dial opened it.
   *
   * Absent, this is the open microphone: say anything, and the splitter works
   * out what went where. Present, the user answered that question before they
   * started talking, and everything below treats it as settled.
   */
  intent?: {
    domain: Domain;
    type: EntryType;
    /**
     * The point on the day being answered, when it is not now — see
     * `spokenAs`. Absent for a live capture.
     */
    at?: { date: string; time: string };
  };
};

/**
 * Speak an entry — what the capture button opens.
 *
 * The recorder starts on mount, so pressing + and talking is the whole
 * interaction. One clip can hold a whole day ("I had a grain bowl, I'm
 * exhausted, I slept about six hours"); it is transcribed, split into separate
 * entries, and each is filed under its own type and its own day without
 * another tap.
 *
 * The list of what was filed is shown afterwards rather than before, because
 * the promise here is that speaking is enough. Nothing is confirmed; the
 * summary is a receipt, and the horizons are where a wrong one gets fixed.
 */
export function VoiceEntry({ onClose, onType, intent }: Props) {
  const insets = useSafeAreaInsets();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const status = useAudioRecorderState(recorder, 250);

  const [phase, setPhase] = React.useState<Phase>('arming');
  const [saved, setSaved] = React.useState<SpokenEntry[]>([]);
  const [transcript, setTranscript] = React.useState('');

  const seconds = Math.floor((status.durationMillis ?? 0) / 1000);
  const pulse = usePulse(phase === 'recording');

  const enter = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: TRANSITION_MS,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: true,
    }).start();
  }, [enter]);

  // Backing out mid-flight must not leave a hot mic or a setState on a screen
  // that is gone — but a save already in the post still lands, and says so.
  const alive = React.useRef(true);
  const live = React.useRef(false);
  React.useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (live.current) {
        live.current = false;
        // Leaving mid-sentence discards the clip; the mic must not outlive it.
        void Promise.resolve(recorder.stop()).catch(() => {});
      }
      void closeMic();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── record ────────────────────────────────────────────────────────────
  // Pressing + is the consent to speak; making it a second tap on a mic would
  // put a button between the user and the sentence they already have ready.
  React.useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!(await openMic())) {
        if (!cancelled && alive.current) setPhase('blocked');
        return;
      }
      try {
        await recorder.prepareToRecordAsync();
        if (cancelled || !alive.current) return;
        recorder.record();
        live.current = true;
        setPhase('recording');
      } catch {
        if (!cancelled && alive.current) setPhase('blocked');
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── stop, transcribe, split, file ─────────────────────────────────────
  const finish = React.useCallback(async () => {
    setPhase('transcribing');
    let words = '';
    let broke = false;

    try {
      live.current = false;
      await recorder.stop();
      const uri = recorder.uri;
      const clip = uri ? await readClip(uri) : null;
      words = (clip ? await transcribe(clip.base64, clip.mime) : null) ?? '';
    } catch {
      broke = true;
    } finally {
      await closeMic();
    }

    // Silence, breakage and a build with no server all read the same from
    // here, so say which it was. The third is the one worth naming: it is not
    // a failure of this recording but of how the app was built, and "Nothing
    // to transcribe" sent people looking at their microphone for it.
    if (!words) {
      if (alive.current) {
        toast(
          !isApiConfigured
            ? 'Voice needs a server — set EXPO_PUBLIC_API_URL'
            : broke
              ? 'Transcription failed'
              : 'Nothing to transcribe',
        );
        onClose();
      }
      return;
    }

    if (alive.current) {
      setTranscript(words);
      setPhase('sorting');
    }

    const extracted = await extractEntries(words);

    /**
     * A kind was picked, so a kind is what gets filed.
     *
     * The splitter still runs, because it is the part that finds the hours in
     * "about six", the sitting in "at lunch", the name in a sentence about a
     * person — structure no plain transcript carries. But only what it found
     * of the chosen kind is kept: someone who held the microphone and tapped
     * Meeting does not want two thirds of it filed as tasks.
     *
     * When it finds nothing of that kind — offline, or a sentence it could not
     * place — the words are filed whole as the thing that was asked for. The
     * one promise of this screen is that speaking is enough, and a recording
     * that ends in a typing form has broken it.
     */
    const entries = intent
      ? pick(extracted, words, intent.type, intent.at)
      : extracted;

    // Words but no entries: offline, or nothing in them the journal files.
    // Hand them to the typed sheet rather than making the user say it again.
    if (entries.length === 0) {
      if (alive.current) onType(words);
      else toast('Could not sort that — nothing saved');
      return;
    }

    const met = actions.saveSpoken(entries);
    for (const person of met) void armFollowUp(person);

    if (alive.current) {
      setSaved(entries);
      setPhase('saved');
    } else {
      toast(`${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} saved`);
    }
  }, [intent, onClose, onType, recorder]);

  // A clip that runs to the ceiling files itself rather than being lost.
  React.useEffect(() => {
    if (phase === 'recording' && seconds >= MAX_STORY_SECONDS) void finish();
  }, [finish, phase, seconds]);

  const working = phase === 'transcribing' || phase === 'sorting';

  return (
    <Animated.View
      style={[
        styles.root,
        {
          paddingTop: insets.top + 20,
          paddingBottom: insets.bottom + 24,
          opacity: enter,
          transform: [
            { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
          ],
        },
      ]}
    >
      <View style={styles.head}>
        <Text style={[type.label, styles.eyebrow]}>
          {phase === 'saved'
            ? 'Filed'
            : intent
              ? `Speak · ${TYPE_LABEL[intent.type]}`
              : 'Speak an entry'}
        </Text>
        {/* Nothing to dismiss once it is filed — the foot carries Done there. */}
        {!working && phase !== 'saved' && (
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close voice capture">
            <Text style={styles.dismiss}>Not now</Text>
          </Pressable>
        )}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {phase === 'blocked' ? (
          <>
            <Text style={styles.headline}>The microphone is not available.</Text>
            <Text style={styles.note}>
              Permission was refused, or this device has no recorder. Everything here can be typed.
            </Text>
          </>
        ) : phase === 'saved' ? (
          <>
            <Text style={styles.headline}>
              {saved.length === 1 ? 'One entry saved.' : `${saved.length} entries saved.`}
            </Text>
            <View style={styles.list}>
              {saved.map((entry, i) => (
                <Row key={`${entry.type}-${i}`} entry={entry} />
              ))}
            </View>
            <Text style={styles.transcript}>{transcript}</Text>
          </>
        ) : (
          <>
            <Text style={styles.headline}>
              {phase === 'arming'
                ? 'Opening the microphone…'
                : phase === 'transcribing'
                  ? 'Writing it down…'
                  : phase === 'sorting'
                    ? 'Sorting it into entries…'
                    : intent
                      ? PROMPT[intent.type]
                      : 'Tell me about your day.'}
            </Text>
            {/* The open microphone explains itself, because it has to say that
                one clip can hold a whole day. A picked kind does not: the
                question is already on the line above it. */}
            {!intent && (
              <Text style={styles.note}>
                Say it all in one go — what you ate, how you feel, how you slept, who you met, what
                needs doing. Each part is filed on its own.
              </Text>
            )}
            {phase === 'sorting' && !!transcript && (
              <Text style={styles.transcript}>{transcript}</Text>
            )}
          </>
        )}
      </ScrollView>

      <View style={styles.foot}>
        {phase === 'recording' && (
          <Pressable
            onPress={() => void finish()}
            accessibilityRole="button"
            accessibilityLabel="Stop and save"
            style={styles.stop}
          >
            <Animated.View style={{ opacity: pulse }}>
              <Svg width={12} height={12} viewBox="0 0 12 12">
                <Rect x={0} y={0} width={12} height={12} fill={color.textLight} />
              </Svg>
            </Animated.View>
            <Text style={styles.stopText}>{countdown(seconds)} · Stop and save</Text>
          </Pressable>
        )}

        {working && (
          <View style={styles.waitBar}>
            <Text style={styles.waitText}>
              {phase === 'transcribing' ? 'Transcribing' : 'Filing'}
            </Text>
          </View>
        )}

        {phase === 'saved' && (
          <Pressable onPress={onClose} style={styles.stop} accessibilityRole="button">
            <Text style={styles.stopText}>Done</Text>
          </Pressable>
        )}

        {(phase === 'arming' || phase === 'blocked' || phase === 'recording') && (
          <Pressable
            onPress={() => onType('')}
            hitSlop={10}
            accessibilityRole="button"
            style={styles.typeLink}
          >
            <Svg width={14} height={14} viewBox="0 0 24 24">
              <Path
                d="M4 20h16M6 16l10-10 2 2-10 10H6v-2z"
                stroke={color.textDark}
                strokeWidth={1.25}
                fill="none"
              />
            </Svg>
            <Text style={styles.typeLinkText}>Type it instead</Text>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

/** One filed entry: what it is, what it says, and which day it landed on. */
function Row({ entry }: { entry: SpokenEntry }) {
  const { label, detail, when } = describe(entry);
  return (
    <View style={styles.row}>
      <Text style={[type.label, styles.rowLabel]}>{label}</Text>
      <Text style={styles.rowDetail} numberOfLines={2}>
        {detail}
      </Text>
      <Text style={styles.rowWhen}>{when}</Text>
    </View>
  );
}

/** Counts down the ceiling rather than up, so the limit is never a surprise. */
function countdown(seconds: number): string {
  const left = Math.max(0, MAX_STORY_SECONDS - seconds);
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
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
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: color.background,
    paddingHorizontal: 24,
    zIndex: 60,
  },

  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { ...type.label, color: color.textMuted },
  dismiss: { ...type.label, color: color.textMuted },

  scroll: { flex: 1 },
  content: { paddingTop: 48, paddingBottom: 24 },
  headline: { ...type.h2 },
  note: {
    ...type.body,
    color: color.textMuted,
    marginTop: 18,
  },
  transcript: {
    ...type.dataXs,
    color: color.textMuted,
    marginTop: 24,
    borderLeftWidth: 1,
    borderLeftColor: color.muted,
    paddingLeft: 12,
  },

  list: { marginTop: 28, borderTopWidth: hairline.borderWidth, borderTopColor: color.muted },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  rowLabel: { ...type.label, width: 74, color: color.textMuted },
  rowDetail: { ...type.body, flex: 1 },
  rowWhen: { ...type.dataXs, color: color.textMuted },

  foot: { gap: 16, alignItems: 'center' },
  stop: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    paddingVertical: 18,
  },
  stopText: { ...type.button, color: color.textLight },

  waitBar: {
    alignSelf: 'stretch',
    alignItems: 'center',
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    borderRadius: radius.sm,
    paddingVertical: 18,
  },
  waitText: { ...type.label, color: color.textMuted },

  typeLink: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  typeLinkText: { ...type.label, color: color.textMuted },
});

/**
 * What the splitter found of the chosen kind, or the words themselves.
 *
 * See the note at the call site: the fallback is what keeps a picked kind a
 * promise rather than a preference.
 */
function pick(
  found: SpokenEntry[],
  words: string,
  type: EntryType,
  at?: { date: string; time: string },
): SpokenEntry[] {
  const mine = found.filter((entry) => entry.type === type);
  // Everything the splitter found is dated relative to today; a question taken
  // off a past day's rail has to be filed on that day instead.
  if (mine.length > 0) return at ? mine.map((entry) => restamp(entry, at.date)) : mine;
  const whole = spokenAs(words, type, at);
  return whole ? [whole] : [];
}

/** What the screen asks for, once the kind is already settled. */
const PROMPT: Record<EntryType, string> = {
  idea: 'What is the idea?',
  person: 'Who did you meet?',
  emotion: 'How are you feeling?',
  meal: 'What did you eat?',
  task: 'What needs doing?',
  meeting: 'What is the meeting?',
  sleep: 'How did you sleep?',
};

