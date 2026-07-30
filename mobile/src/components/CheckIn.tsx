import React from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Prompt, SLOT_GREETING, slotOf } from '../lib/prompts';
import { armFollowUp, cancelFollowUp } from '../notify';
import { actions, useStore } from '../store';
import { color, hairline, radius, TRANSITION_MS, type } from '../theme';
import { EMOTIONS } from '../types';
import { joinDraft } from '../voice';
import { MicButton } from './MicButton';

type Props = {
  prompts: Prompt[];
  /**
   * Every exit runs through here, including the hardware back button, and the
   * host marks the slot seen — the app asked, which is the once-a-slot
   * contract whether or not every question got an answer.
   */
  onClose: () => void;
};

/**
 * The check-in — what the app asks when you open it.
 *
 * One question per screen, in the same 32px serif as Universal Capture, with
 * the input the answer actually needs: numbers for sleep, the emotion grid for
 * a mood, two buttons for a follow-up, a line of text for everything else.
 *
 * Skip is a first-class answer and sits at the same weight as Save. A skip is
 * remembered for the rest of the day, so refusing a question is respected
 * rather than re-asked at the next launch.
 */
export function CheckIn({ prompts, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const [index, setIndex] = React.useState(0);

  const enter = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: TRANSITION_MS,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: true,
    }).start();
  }, [enter]);

  // The queue is captured on open. Answering a question changes the state the
  // queue was derived from, and a list that reshuffled mid-check-in would move
  // the question out from under the answer being typed.
  const prompt = prompts[index];
  const slot = slotOf();

  const finish = React.useCallback(() => {
    Keyboard.dismiss();
    onClose();
  }, [onClose]);

  const advance = React.useCallback(() => {
    if (index + 1 < prompts.length) setIndex(index + 1);
    else finish();
  }, [finish, index, prompts.length]);

  const skip = React.useCallback(() => {
    if (prompt) actions.markAnswered(prompt.id);
    advance();
  }, [advance, prompt]);

  // Should the queue ever shrink under the cursor, close rather than render an
  // empty sheet the user cannot get out of.
  React.useEffect(() => {
    if (index >= prompts.length) finish();
  }, [finish, index, prompts.length]);

  if (!prompt) return null;

  return (
    <Animated.View
      style={[
        styles.root,
        {
          opacity: enter,
          transform: [
            { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
          ],
        },
      ]}
    >
      <View style={[styles.head, { paddingTop: insets.top + 20 }]}>
        <Text style={[type.label, styles.greeting]}>{SLOT_GREETING[slot]}</Text>
        <View style={styles.headRight}>
          <Dots count={prompts.length} active={index} />
          <Pressable onPress={finish} hitSlop={12} accessibilityLabel="Close check-in">
            <Text style={styles.dismiss}>Not now</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.question}>{prompt.question}</Text>
        {prompt.hint && (
          <Text style={styles.hint} numberOfLines={3}>
            {prompt.hint}
          </Text>
        )}

        {/* A fresh Answer per question: remounting clears the previous draft. */}
        <Answer key={prompt.id} prompt={prompt} state={state} onDone={advance} onSkip={skip} />
      </ScrollView>

      <View style={[styles.foot, { paddingBottom: insets.bottom + 20 }]}>
        <Text style={styles.footNote}>
          {index + 1} of {prompts.length}
        </Text>
      </View>
    </Animated.View>
  );
}

/** The input for one question, plus its own Skip / Save pair. */
function Answer({
  prompt,
  state,
  onDone,
  onSkip,
}: {
  prompt: Prompt;
  state: ReturnType<typeof useStore>;
  onDone: () => void;
  onSkip: () => void;
}) {
  const [text, setText] = React.useState('');
  const [total, setTotal] = React.useState('');
  const [deep, setDeep] = React.useState('');
  const [tags, setTags] = React.useState<string[]>([]);

  const speak = (spoken: string) => setText((prev) => joinDraft(prev, spoken));
  const toggleTag = (tag: string) =>
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));

  // ── a due follow-up: three plain outcomes, no text required ──
  if (prompt.type === 'person' && prompt.personId) {
    const person = state.people.find((p) => p.id === prompt.personId);
    const close = (followedUp: boolean) => {
      if (person) {
        void cancelFollowUp(person.reminderId);
        actions.closeFollowUp(person.id, followedUp);
      }
      onDone();
    };

    return (
      <View style={styles.answer}>
        <Pressable style={styles.primary} onPress={() => close(true)}>
          <Text style={styles.primaryText}>Yes, followed up</Text>
        </Pressable>
        <View style={styles.pairRow}>
          <Pressable
            style={styles.ghost}
            onPress={() => {
              if (person) {
                void cancelFollowUp(person.reminderId);
                actions.snoozeFollowUp(person.id);
              }
              onDone();
            }}
          >
            <Text style={styles.ghostText}>Remind me later</Text>
          </Pressable>
          <Pressable style={styles.ghost} onPress={() => close(false)}>
            <Text style={styles.ghostText}>Let it go</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // ── sleep: two numbers, the same fields the capture sheet uses ──
  if (prompt.type === 'sleep') {
    const hours = Number(total);
    const canSave = Number.isFinite(hours) && hours > 0;
    return (
      <View style={styles.answer}>
        <View style={styles.numRow}>
          <NumField label="Hours" value={total} onChange={setTotal} placeholder="7.5" />
          <View style={styles.numDivider} />
          <NumField label="Deep" value={deep} onChange={setDeep} placeholder="2.0" />
        </View>
        {prompt.withEmotion && (
          <Aside label="And how rested?">
            <EmotionGrid tags={tags} onToggle={toggleTag} />
          </Aside>
        )}
        <Actions
          canSave={canSave}
          onSkip={onSkip}
          onSave={() => {
            actions.logSleep(hours, Math.min(Number(deep) || 0, hours));
            actions.addEmotions(tags);
            actions.markAnswered(prompt.id);
            onDone();
          }}
        />
      </View>
    );
  }

  // ── mood: the canonical grid, multi-select ──
  if (prompt.type === 'emotion') {
    return (
      <View style={styles.answer}>
        <EmotionGrid tags={tags} onToggle={toggleTag} />
        <Actions
          canSave={tags.length > 0}
          onSkip={onSkip}
          onSave={() => {
            actions.addEmotions(tags);
            actions.markAnswered(prompt.id);
            onDone();
          }}
        />
      </View>
    );
  }

  // ── everything else: one line, spoken or typed ──
  //
  // A meal question carries the grid too: what you ate and how you felt eating
  // it are one moment, and splitting them into two screens gets the second one
  // skipped. Either half alone is still a saveable answer.
  const trimmed = text.trim();
  const canSave = trimmed.length > 0 || (prompt.withEmotion === true && tags.length > 0);
  return (
    <View style={styles.answer}>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="…"
        placeholderTextColor={color.muted}
        multiline
        autoFocus
        style={styles.input}
      />
      <View style={styles.micRow}>
        <MicButton onText={speak} />
      </View>
      {prompt.withEmotion && (
        <Aside label="And how did it sit?">
          <EmotionGrid tags={tags} onToggle={toggleTag} />
        </Aside>
      )}
      <Actions
        canSave={canSave}
        onSkip={onSkip}
        onSave={() => {
          if (trimmed) fileEntry(prompt, trimmed);
          actions.addEmotions(tags);
          actions.markAnswered(prompt.id);
          onDone();
        }}
      />
    </View>
  );
}

/** Routes a free-text answer to the horizon the question came from. */
function fileEntry(prompt: Prompt, text: string) {
  switch (prompt.type) {
    case 'meal':
      return actions.addMeal(text, prompt.mealKind);
    case 'person': {
      // The same two steps Universal Capture takes: file the name, then arm
      // the nudge that makes it worth having filed.
      const person = actions.addPerson(text);
      void armFollowUp(person);
      return;
    }
    case 'idea':
      return actions.addIdea(text);
    case 'task':
      return actions.addTask(text);
    case 'meeting':
      return actions.addMeeting(text);
    default:
      return actions.addIdea(text);
  }
}

/** The eight canonical tags, multi-select. */
function EmotionGrid({ tags, onToggle }: { tags: string[]; onToggle: (tag: string) => void }) {
  return (
    <View style={styles.grid}>
      {EMOTIONS.map((tag) => {
        const on = tags.includes(tag);
        return (
          <Pressable
            key={tag}
            onPress={() => onToggle(tag)}
            style={[styles.tag, on && styles.tagOn]}
          >
            <Text style={[styles.tagText, on && styles.tagTextOn]}>{tag}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A second, optional input under the question's main one. */
function Aside({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.aside}>
      <Text style={styles.asideLabel}>{label}</Text>
      {children}
    </View>
  );
}

function Actions({
  canSave,
  onSave,
  onSkip,
}: {
  canSave: boolean;
  onSave: () => void;
  onSkip: () => void;
}) {
  return (
    <View style={styles.pairRow}>
      <Pressable style={styles.ghost} onPress={onSkip}>
        <Text style={styles.ghostText}>Skip</Text>
      </Pressable>
      <Pressable
        style={[styles.primary, styles.primaryHalf, !canSave && styles.primaryOff]}
        disabled={!canSave}
        onPress={onSave}
      >
        <Text style={styles.primaryText}>Save</Text>
      </Pressable>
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

/** Progress as filled squares — sharp corners, like everything else. */
function Dots({ count, active }: { count: number; active: number }) {
  return (
    <View style={styles.dots}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.dot, i <= active && styles.dotOn]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: color.background,
    zIndex: 60,
  },

  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  greeting: { fontSize: 10, color: 'rgba(26,29,32,0.45)' },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  dismiss: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.45)' },
  dots: { flexDirection: 'row', gap: 4 },
  dot: { width: 6, height: 6, borderWidth: 1, borderColor: color.muted },
  dotOn: { backgroundColor: color.primary, borderColor: color.primary },

  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 40 },
  question: { ...type.h2, fontSize: 32, lineHeight: 38 },
  hint: { ...type.body, fontSize: 14, lineHeight: 21, color: 'rgba(26,29,32,0.55)', marginTop: 12 },

  answer: { marginTop: 32 },
  input: {
    fontFamily: 'Larken',
    fontSize: 24,
    lineHeight: 32,
    color: color.textDark,
    padding: 0,
    minHeight: 64,
    textAlignVertical: 'top',
  },
  micRow: { flexDirection: 'row', marginTop: 20 },

  aside: { marginTop: 28 },
  asideLabel: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.4)', marginBottom: 12 },

  numRow: { flexDirection: 'row', borderWidth: hairline.borderWidth, borderColor: color.muted },
  numDivider: { width: hairline.borderWidth, backgroundColor: color.muted },
  numField: { flex: 1, paddingHorizontal: 16, paddingVertical: 12 },
  numLabel: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.4)' },
  numInput: { ...type.data, padding: 0, marginTop: 4 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
  },
  tagOn: { backgroundColor: color.personal, borderColor: color.personal },
  tagText: { ...type.label, color: 'rgba(26,29,32,0.6)' },
  tagTextOn: { color: color.textLight },

  pairRow: { flexDirection: 'row', gap: 10, marginTop: 28 },
  primary: {
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryHalf: { flex: 1 },
  primaryOff: { backgroundColor: color.muted },
  primaryText: { ...type.button, color: color.textLight },
  ghost: {
    flex: 1,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
  },
  ghostText: { ...type.button, color: color.textDark },

  foot: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.muted,
  },
  footNote: { ...type.dataXs, fontSize: 11, color: 'rgba(26,29,32,0.35)' },
});
