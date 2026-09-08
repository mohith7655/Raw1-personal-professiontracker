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
import { normaliseEmotion } from '../lib/emotion';
import { armFollowUp } from '../notify';
import { actions, useStore } from '../store';
import { color, hairline, radius, type } from '../theme';
import {
  tagsIn,
  Domain,
  EntryType,
  PERSONAL_TYPES,
  PROFESSIONAL_TYPES,
  TYPE_LABEL,
} from '../types';
import { joinDraft } from '../voice';
import { MicButton } from './MicButton';
import { TagRow } from './TagRow';
import { toast } from './Toast';

const SHEET_RATIO = 0.6;
const DISMISS_AT = 90;
const AI_DEBOUNCE_MS = 650;

export type CaptureIntent = {
  domain: Domain;
  type?: EntryType;
  /** Words the sheet opens holding — how a transcript the splitter could not
   *  file arrives here rather than being thrown away. */
  draft?: string;
};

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
  const state = useStore();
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
  const [tagIds, setTagIds] = React.useState<string[]>([]);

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
      setText(intent.draft ?? '');
      setAiType(null);
      setConflict(null);
      setTagIds([]);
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
      setTagIds([]);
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
        actions.addMeal(trimmed, undefined, undefined, tagIds);
        toast('Meal logged');
        break;
      case 'person': {
        const person = actions.addPerson(trimmed, undefined, undefined, tagIds);
        void armFollowUp(person);
        toast(person.followUpAt ? `${person.name} saved · follow-up set` : `${person.name} saved`);
        break;
      }
      case 'idea':
        actions.addIdea(trimmed, undefined, tagIds);
        toast('Idea saved to Professional');
        break;
      case 'task':
        actions.addTask(trimmed, undefined, tagIds);
        toast('Task added');
        break;
      case 'meeting':
        actions.addMeeting(trimmed, undefined, tagIds);
        toast('Meeting added');
        break;
    }

    Keyboard.dismiss();
    onClose();
  };

  const chips = domain === 'personal' ? PERSONAL_TYPES : PROFESSIONAL_TYPES;
  const accent = domain === 'personal' ? color.primary : color.secondary;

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
                  style={[styles.tab, on && { borderBottomColor: color.ink }]}
                >
                  <Text
                    style={[
                      type.eyebrow,
                      { color: d === 'personal' ? color.primary : color.secondary },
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
            placeholderTextColor={color.inkSoft}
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

          {state.tags.length > 0 && entryType && entryType !== 'sleep' && entryType !== 'emotion' && (
            <View style={styles.captureTags}>
              <TagRow
                tags={tagsIn(state.tags, 'question')}
                chosen={tagIds}
                onToggle={(tagId) =>
                  setTagIds((current) =>
                    current.includes(tagId)
                      ? current.filter((id) => id !== tagId)
                      : [...current, tagId],
                  )
                }
              />
            </View>
          )}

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
        placeholderTextColor={color.inkSoft}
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
    borderTopColor: color.line,
  },

  grip: { paddingTop: 12, paddingBottom: 8, alignItems: 'center' },
  gripBar: { width: 40, height: 1, backgroundColor: color.line },

  tabs: { flexDirection: 'row', borderBottomWidth: hairline.borderWidth, borderBottomColor: color.line },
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
    fontSize: 32,
    lineHeight: 38,
    color: color.ink,
    padding: 0,
    minHeight: 84,
    textAlignVertical: 'top',
  },

  numRow: {
    flexDirection: 'row',
    marginTop: 20,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  numDivider: { width: hairline.borderWidth, backgroundColor: color.line },
  numField: { flex: 1, paddingHorizontal: 16, paddingVertical: 12 },
  numLabel: { ...type.eyebrow, color: color.inkSoft },
  numInput: { ...type.metric, padding: 0, marginTop: 4 },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 24 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  chipText: { ...type.eyebrow, color: color.inkSoft },
  chipTextOn: { color: color.onAccent },
  aiDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: color.onAccent },

  captureTags: { marginTop: 18 },

  smartRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  smartLabel: { ...type.eyebrow, color: color.inkSoft },
  smartBtn: {
    borderRadius: radius.sm,
    backgroundColor: color.primary,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  smartBtnText: { ...type.eyebrow, color: color.onAccent },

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
  saveDisabled: { backgroundColor: color.inkFaint },
  saveText: { ...type.button, color: color.onAccent },
});
