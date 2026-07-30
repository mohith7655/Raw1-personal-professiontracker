import React from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  KeyboardEvent,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { classify } from '../ai';
import { armFollowUp } from '../notify';
import { actions } from '../store';
import { color, hairline, radius, type } from '../theme';
import {
  Domain,
  EMOTIONS,
  EntryType,
  PERSONAL_TYPES,
  PROFESSIONAL_TYPES,
  TYPE_LABEL,
} from '../types';
import { joinDraft } from '../voice';
import { MicButton } from './MicButton';
import { toast } from './Toast';

const SHEET_RATIO = 0.6;
const DISMISS_AT = 90;
const AI_DEBOUNCE_MS = 650;

export type CaptureIntent = { domain: Domain; type?: EntryType };

type Props = {
  intent: CaptureIntent | null;
  onClose: () => void;
};

/**
 * Universal Capture — one sheet for every kind of entry.
 *
 * The AI here is a passenger, not a gate: classification runs in the
 * background and only surfaces when it adds something the user has not
 * already decided. Everything is fully usable with the network off.
 */
export function UniversalCapture({ intent, onClose }: Props) {
  const { height } = useWindowDimensions();
  const sheetHeight = Math.round(height * SHEET_RATIO);

  const [text, setText] = React.useState('');
  const [domain, setDomain] = React.useState<Domain>('personal');
  const [entryType, setEntryType] = React.useState<EntryType | null>(null);
  const [pickedByUser, setPickedByUser] = React.useState(false);
  const [aiType, setAiType] = React.useState<EntryType | null>(null);
  const [conflict, setConflict] = React.useState<EntryType | null>(null);
  const [sleepTotal, setSleepTotal] = React.useState('');
  const [sleepDeep, setSleepDeep] = React.useState('');

  const inputRef = React.useRef<TextInput>(null);
  const translateY = React.useRef(new Animated.Value(sheetHeight)).current;
  const overlay = React.useRef(new Animated.Value(0)).current;
  const keyboard = useKeyboardHeight();

  const open = intent !== null;

  // ── open / close ──────────────────────────────────────────────────────
  React.useEffect(() => {
    if (intent) {
      setDomain(intent.domain);
      setEntryType(intent.type ?? null);
      setPickedByUser(!!intent.type);
      setAiType(null);
      setConflict(null);
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: 0,
          duration: 260,
          easing: Easing.bezier(0.16, 1, 0.3, 1),
          useNativeDriver: true,
        }),
        Animated.timing(overlay, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
      const focus = setTimeout(() => inputRef.current?.focus(), 220);
      return () => clearTimeout(focus);
    }

    Animated.parallel([
      Animated.timing(translateY, {
        toValue: sheetHeight,
        duration: 200,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(overlay, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start(() => {
      setText('');
      setSleepTotal('');
      setSleepDeep('');
      setEntryType(null);
      setAiType(null);
      setConflict(null);
      setPickedByUser(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sheetHeight]);

  // Refs keep the debounced classifier reading current values without
  // re-arming the timer on every keystroke.
  const textRef = React.useRef(text);
  const entryTypeRef = React.useRef(entryType);
  const pickedByUserRef = React.useRef(pickedByUser);
  textRef.current = text;
  entryTypeRef.current = entryType;
  pickedByUserRef.current = pickedByUser;

  // ── smart tags ────────────────────────────────────────────────────────
  React.useEffect(() => {
    if (!open) return;
    const draft = text;
    if (draft.trim().length < 8) {
      setConflict(null);
      return;
    }

    const timer = setTimeout(async () => {
      const suggestion = await classify(draft);
      if (!suggestion) return;
      // Ignore a reply that lost the race against further typing.
      if (draft !== textRef.current) return;

      setAiType(suggestion.type);
      if (!pickedByUserRef.current) {
        setEntryType(suggestion.type);
        setDomain(suggestion.domain);
        setConflict(null);
      } else if (suggestion.type !== entryTypeRef.current) {
        setConflict(suggestion.type);
      } else {
        setConflict(null);
      }
    }, AI_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [text, open]);

  // ── swipe down to dismiss ─────────────────────────────────────────────
  const responder = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) translateY.setValue(g.dy);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > DISMISS_AT) {
            Keyboard.dismiss();
            onClose();
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              useNativeDriver: true,
              bounciness: 0,
            }).start();
          }
        },
      }),
    [onClose, translateY],
  );

  // ── save ──────────────────────────────────────────────────────────────
  const trimmed = text.trim();
  const total = Number(sleepTotal);
  const deep = Number(sleepDeep) || 0;
  const canSave =
    entryType === 'sleep' ? Number.isFinite(total) && total > 0 : trimmed.length > 0 && !!entryType;

  const save = () => {
    if (!canSave || !entryType) return;

    switch (entryType) {
      case 'sleep':
        actions.logSleep(total, Math.min(deep, total));
        toast('Sleep logged');
        break;
      case 'emotion':
        actions.toggleEmotion(normaliseEmotion(trimmed));
        toast('Emotion logged');
        break;
      case 'meal':
        actions.addMeal(trimmed);
        toast('Meal logged');
        break;
      case 'person': {
        const person = actions.addPerson(trimmed);
        void armFollowUp(person);
        toast(person.followUpAt ? `${person.name} saved · follow-up set` : `${person.name} saved`);
        break;
      }
      case 'idea':
        actions.addIdea(trimmed);
        toast('Idea saved to Professional');
        break;
      case 'task':
        actions.addTask(trimmed);
        toast('Task added');
        break;
      case 'meeting':
        actions.addMeeting(trimmed);
        toast('Meeting added');
        break;
    }

    Keyboard.dismiss();
    onClose();
  };

  const chips = domain === 'personal' ? PERSONAL_TYPES : PROFESSIONAL_TYPES;
  const accent = domain === 'personal' ? color.personal : color.professional;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={open ? 'auto' : 'none'}>
      <Animated.View style={[styles.overlay, { opacity: overlay }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            Keyboard.dismiss();
            onClose();
          }}
        />
      </Animated.View>

      <Animated.View
        style={[
          styles.sheet,
          {
            height: sheetHeight,
            bottom: Platform.OS === 'ios' ? keyboard : 0,
            transform: [{ translateY }],
          },
        ]}
      >
        <View {...responder.panHandlers}>
          <View style={styles.grip}>
            <View style={styles.gripBar} />
          </View>

          {/* Context tabs */}
          <View style={styles.tabs}>
            {(['personal', 'professional'] as Domain[]).map((d) => {
              const on = domain === d;
              return (
                <Pressable
                  key={d}
                  onPress={() => {
                    setDomain(d);
                    setEntryType(null);
                    setPickedByUser(false);
                    setConflict(null);
                  }}
                  style={[styles.tab, on && { borderBottomColor: color.textDark }]}
                >
                  <Text
                    style={[
                      type.label,
                      { color: d === 'personal' ? color.personal : color.professional },
                      !on && styles.tabIdle,
                    ]}
                  >
                    {d}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <ScrollView
          style={styles.body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TextInput
            ref={inputRef}
            value={text}
            onChangeText={setText}
            placeholder={PLACEHOLDER[entryType ?? 'default']}
            placeholderTextColor={color.muted}
            multiline
            style={styles.input}
          />

          {entryType === 'sleep' && (
            <View style={styles.numRow}>
              <NumField label="Hours" value={sleepTotal} onChange={setSleepTotal} placeholder="7.5" />
              <View style={styles.numDivider} />
              <NumField label="Deep" value={sleepDeep} onChange={setSleepDeep} placeholder="2.0" />
            </View>
          )}

          <View style={styles.chipRow}>
            {chips.map((t) => {
              const on = entryType === t;
              const fromAi = on && aiType === t && !pickedByUser;
              return (
                <Pressable
                  key={t}
                  onPress={() => {
                    setEntryType(t);
                    setPickedByUser(true);
                    setConflict(null);
                  }}
                  style={[styles.chip, on && { backgroundColor: accent, borderColor: accent }]}
                >
                  {fromAi && <View style={styles.aiDot} />}
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{TYPE_LABEL[t]}</Text>
                </Pressable>
              );
            })}
          </View>

          {/* Smart tag: only rendered when the model disagrees with a manual pick */}
          {conflict && (
            <View style={styles.smartRow}>
              <Text style={styles.smartLabel}>Reads more like</Text>
              <Pressable
                onPress={() => {
                  setEntryType(conflict);
                  setDomain(PERSONAL_TYPES.includes(conflict) ? 'personal' : 'professional');
                  setConflict(null);
                }}
                style={styles.smartBtn}
              >
                <Text style={styles.smartBtnText}>{TYPE_LABEL[conflict]}</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>

        <View style={styles.footer}>
          {/* Speaking and typing are the same lane: the transcript lands in the
              draft, where the chips and Smart Tags treat it as ordinary text. */}
          <MicButton onText={(spoken) => setText((prev) => joinDraft(prev, spoken))} />
          <Pressable
            onPress={save}
            disabled={!canSave}
            style={[styles.save, !canSave && styles.saveDisabled]}
          >
            <Text style={styles.saveText}>Save</Text>
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}

function NumField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <View style={styles.numField}>
      <Text style={styles.numLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.muted}
        keyboardType="decimal-pad"
        style={styles.numInput}
      />
    </View>
  );
}

/** The 32px line asks for the right thing once a type is known. */
const PLACEHOLDER: Record<EntryType | 'default', string> = {
  default: "What's on your mind?",
  emotion: 'How are you feeling?',
  meal: 'What did you eat?',
  sleep: 'How was the night?',
  person: 'Who did you meet?',
  idea: "What's the idea?",
  task: 'What needs doing?',
  meeting: 'What and when?',
};

/** Common phrasings that mean one of the eight canonical tags. */
const EMOTION_SYNONYMS: Record<string, string> = {
  HAPPY: 'JOY', GLAD: 'JOY', GREAT: 'JOY', GOOD: 'JOY',
  RELAXED: 'CALM', PEACEFUL: 'CALM', SETTLED: 'CALM', FINE: 'CALM',
  FOCUSED: 'FOCUS', SHARP: 'FOCUS', CLEAR: 'FOCUS',
  THANKFUL: 'GRATEFUL', GRATITUDE: 'GRATEFUL',
  ANXIOUS: 'ANXIETY', NERVOUS: 'ANXIETY', WORRIED: 'ANXIETY', STRESSED: 'ANXIETY',
  EXHAUSTED: 'TIRED', SLEEPY: 'TIRED', DRAINED: 'TIRED', KNACKERED: 'TIRED',
  WIRED: 'RESTLESS', ANTSY: 'RESTLESS', FIDGETY: 'RESTLESS',
  SAD: 'LOW', DOWN: 'LOW', FLAT: 'LOW', GLOOMY: 'LOW',
};

const FILLER = new Set([
  'FEELING', 'FEEL', 'BIT', 'REALLY', 'VERY', 'QUITE', 'SO', 'AM', 'WAS', 'THE', 'AND',
  'TODAY', 'MUCH', 'JUST', 'NOT', 'ABOUT', 'THIS', 'THAT', 'WITH', 'MORE', 'LESS',
]);

/**
 * Emotions are stored as short uppercase tags so the grid can render them.
 *
 * Prefers one of the canonical eight — matched directly or through a synonym —
 * and only mints a free tag when the text names something else. Picking the
 * last word, as this used to, turned "feeling a bit anxious today" into TODAY.
 */
function normaliseEmotion(raw: string): string {
  const words = raw
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const canonical: readonly string[] = EMOTIONS;
  for (const word of words) {
    if (canonical.includes(word)) return word;
    if (EMOTION_SYNONYMS[word]) return EMOTION_SYNONYMS[word];
  }

  const fallback = words
    .filter((w) => w.length > 2 && !FILLER.has(w))
    .sort((a, b) => b.length - a.length)[0];

  return (fallback ?? 'NOTED').slice(0, 12);
}

function useKeyboardHeight() {
  const [h, setH] = React.useState(0);
  React.useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', (e: KeyboardEvent) =>
      setH(e.endCoordinates.height),
    );
    const hide = Keyboard.addListener('keyboardWillHide', () => setH(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return h;
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: color.surface,
    borderRadius: radius.none,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.muted,
  },

  grip: { paddingTop: 12, paddingBottom: 8, alignItems: 'center' },
  gripBar: { width: 40, height: 1, backgroundColor: color.muted },

  tabs: { flexDirection: 'row', borderBottomWidth: hairline.borderWidth, borderBottomColor: color.muted },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
  },
  tabIdle: { opacity: 0.45 },

  body: { flex: 1, paddingHorizontal: 16, paddingTop: 20 },
  input: {
    fontFamily: 'Larken',
    fontSize: 32,
    lineHeight: 38,
    color: color.textDark,
    padding: 0,
    minHeight: 84,
    textAlignVertical: 'top',
  },

  numRow: {
    flexDirection: 'row',
    marginTop: 20,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
  },
  numDivider: { width: hairline.borderWidth, backgroundColor: color.muted },
  numField: { flex: 1, paddingHorizontal: 16, paddingVertical: 12 },
  numLabel: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.4)' },
  numInput: { ...type.data, padding: 0, marginTop: 4 },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 24 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
  },
  chipText: { ...type.label, color: 'rgba(26,29,32,0.6)' },
  chipTextOn: { color: color.textLight },
  aiDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: color.textLight },

  smartRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  smartLabel: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.35)' },
  smartBtn: {
    borderRadius: radius.sm,
    backgroundColor: color.primary,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  smartBtnText: { ...type.label, fontSize: 10, color: color.textLight },

  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20,
  },
  save: {
    flex: 1,
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
  },
  saveDisabled: { backgroundColor: color.muted },
  saveText: { ...type.button, color: color.textLight },
});
