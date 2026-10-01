import React from 'react';
import {
  Animated,
  Easing,
  Keyboard,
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
import { dayKey } from '../lib/date';
import { normaliseEmotion } from '../lib/emotion';
import { isFiled } from '../lib/filing';
import { sleepFiling } from '../lib/sleep';
import { actions, getState, useStore } from '../store';
import { color, hairline, layout, radius, space, type } from '../theme';
import { TYPE_LABEL } from '../types';
import { ActionPill } from './ActionPill';
import { AfterFiling } from './AfterFiling';
import { EntryFiling } from './EntryFiling';
import { VoiceField } from './VoiceField';
import { toast } from './Toast';
import { useKeyboardHeight } from './useKeyboardHeight';

const SHEET_RATIO = 0.6;
const DISMISS_AT = 90;

/** The two kinds this sheet takes — the ones that are not a sentence. */
export type SleepOrMood = 'sleep' | 'emotion';

export type SleepMoodIntent = {
  type: SleepOrMood;
  /** Words the sheet opens holding — a transcript the recorder could not
   *  sort arrives here rather than being thrown away. */
  draft?: string;
};

/**
 * A night's hours, or a word for how you feel, typed.
 *
 * This was Universal Capture: one sheet for every kind, with Personal and
 * Professional tabs across the top and a row of kind chips under the words — a
 * second set of pills that read like categories, on a sheet whose categories
 * were the row above them. The kinds that are words (an idea, a task, a
 * meeting, a meal, a person) are the composer's now, so there is one typed
 * sheet for words. What is left here are the two kinds a text field cannot
 * hold on its own: sleep, which is a pair of hours, and a mood, which is
 * a word matched against the day's feelings. The kind comes from whatever
 * opened the sheet; nothing on it asks again.
 */
export function SleepMoodCapture({
  intent,
  onClose,
}: {
  intent: SleepMoodIntent | null;
  onClose: () => void;
}) {
  const { height } = useWindowDimensions();
  const sheetHeight = Math.round(height * SHEET_RATIO);

  // Held apart from the intent so the sheet still knows what it is while it
  // animates away after the intent has been cleared.
  const [kind, setKind] = React.useState<SleepOrMood>('sleep');
  const [text, setText] = React.useState('');
  const [sleepTotal, setSleepTotal] = React.useState('');
  const [sleepDeep, setSleepDeep] = React.useState('');
  const state = useStore();
  const [tagIds, setTagIds] = React.useState<string[]>([]);

  const inputRef = React.useRef<TextInput>(null);
  const translateY = React.useRef(new Animated.Value(sheetHeight)).current;
  const overlay = React.useRef(new Animated.Value(0)).current;
  const keyboard = useKeyboardHeight();

  const open = intent !== null;

  // ── open / close ──────────────────────────────────────────────────────
  React.useEffect(() => {
    if (intent) {
      setKind(intent.type);
      setText(intent.draft ?? '');
      setTagIds(intent.type === 'sleep' ? sleepFiling(getState().tags) : []);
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
      setTagIds([]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sheetHeight]);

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
  const canSave = kind === 'sleep' ? Number.isFinite(total) && total > 0 : trimmed.length > 0;

  const save = () => {
    if (!canSave) return;
    const on = dayKey();

    if (kind === 'sleep') {
      actions.logSleep(total, Math.min(deep, total), on);
      // The words under the hours are the night's own note — the one thing a
      // night can be given that no number holds. They were typed here and
      // dropped on the floor before.
      if (trimmed) actions.setNightAside(on, trimmed);
      actions.setNightFeel(on, { tagIds });
      toast('Sleep logged');
    } else {
      actions.toggleEmotion(normaliseEmotion(trimmed), on);
      const had = getState().feels[on]?.tagIds;
      if (tagIds.length) actions.setFeel(on, { tagIds: joined(had, tagIds) });
      toast('Emotion logged');
    }

    Keyboard.dismiss();
    onClose();
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={open ? 'auto' : 'none'}>
      <Animated.View style={[styles.overlay, { opacity: overlay }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Close"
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
        </View>

        {/* Filing first, above even the kind, and the rest faded until it is
            filed — see `AfterFiling`. Outside the drag handle, so sliding
            along the tags never pulls the sheet down. */}
        <View style={styles.filing}>
          <EntryFiling tagIds={tagIds} onChange={setTagIds} editing={kind !== 'sleep'} />
        </View>

        <AfterFiling filed={kind === 'sleep' || isFiled(state, tagIds)} style={styles.afterFiling}>
        <Text style={styles.kind}>{TYPE_LABEL[kind]}</Text>

        <ScrollView
          style={styles.body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {kind === 'sleep' && (
            <View style={styles.numRow}>
              <NumField label="Hours" value={sleepTotal} onChange={setSleepTotal} placeholder="7.5" />
              <View style={styles.numDivider} />
              <NumField label="Deep" value={sleepDeep} onChange={setSleepDeep} placeholder="2.0" />
            </View>
          )}

          <VoiceField
            ref={inputRef}
            value={text}
            onChangeText={setText}
            placeholder={kind === 'sleep' ? 'How was the night?' : 'How are you feeling?'}
            placeholderTextColor={color.inkSoft}
            accessibilityLabel={kind === 'sleep' ? 'A note on the night' : 'How you feel'}
            multiline
            style={styles.input}
          />
        </ScrollView>

        <View style={styles.footer}>
          <ActionPill disabled={!canSave} onPress={save} accessibilityLabel="Save" />
        </View>
        </AfterFiling>
      </Animated.View>
    </View>
  );
}

/** What was already filed, plus what was picked here, once each. */
const joined = (had: string[] | undefined, picked: string[]) => [
  ...new Set([...(had ?? []), ...picked]),
];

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
        accessibilityLabel={label}
        style={styles.numInput}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: color.modalScrim },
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
  kind: { ...type.eyebrow, color: color.inkSoft, paddingHorizontal: 16 },
  filing: { paddingHorizontal: 16 },
  /** The kind, the fields and the footer: everything that waits on filing. */
  afterFiling: { flex: 1 },

  body: { flex: 1, paddingHorizontal: layout.pageGutter, paddingTop: layout.pageTop },
  input: {
    fontSize: 22,
    lineHeight: 30,
    color: color.ink,
    padding: 0,
    marginTop: layout.controlGap,
    minHeight: space(10),
    textAlignVertical: 'top',
  },

  numRow: {
    flexDirection: 'row',
    marginTop: layout.sectionGap,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  numDivider: { width: hairline.borderWidth, backgroundColor: color.line },
  numField: { flex: 1, paddingHorizontal: 16, paddingVertical: 12 },
  numLabel: { ...type.eyebrow, color: color.inkSoft },
  numInput: { ...type.metric, padding: 0, marginTop: 4 },

  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: layout.pageGutter,
    paddingTop: layout.sectionGap,
    paddingBottom: layout.pageGutter,
  },
});
