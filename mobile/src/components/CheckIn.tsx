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
import { todayLabel } from '../lib/date';
import { emotionLabel } from '../lib/emotion';
import { Prompt, SLOT_GREETING, slotOf } from '../lib/prompts';
import { armFollowUp, cancelFollowUp } from '../notify';
import { actions, useStore } from '../store';
import { color, hairline, radius, TRANSITION_MS, type } from '../theme';
import { EMOTIONS } from '../types';
import { joinDraft } from '../voice';
import { MicButton } from './MicButton';

type Props = {
  prompts: Prompt[];
  /** Done: the answers are filed, and this slot's check-in has run. */
  onDone: () => void;
  /** Not now, and the hardware back button: nothing more today. */
  onDismiss: () => void;
  /** Stop asking: no check-in opens on its own again until Account says so. */
  onStopAsking: () => void;
};

/** One question's working answer, held by the page until it is filed. */
type Draft = { text: string; total: string; deep: string; tags: string[] };

const EMPTY: Draft = { text: '', total: '', deep: '', tags: [] };

/**
 * The check-in — what the app asks when you open it.
 *
 * Every question on one page, stacked and scrollable, rather than a stack of
 * sheets to tap through. The check-in asks for four things at most, which fits
 * a page; paging them one at a time turned four questions into four dismissals
 * and hid how much was left.
 *
 * Answers are drafted on the page and filed together by Done at the bottom.
 * There are three ways out, and they differ in how long they last. Done files
 * the answers and counts a blank as a skip — refusing a question is respected
 * for the rest of the day rather than re-asked at the next launch. Not now
 * walks away and takes the rest of the day with it. Stop asking turns the
 * automatic check-in off entirely, for the user who does not want to be asked
 * at all; the dashboard button still opens it, so nothing is lost by tapping.
 *
 * Follow-ups are the exception to the drafting: their three outcomes are
 * decisions rather than drafts, so they resolve where they are tapped.
 */
export function CheckIn({ prompts, onDone, onDismiss, onStopAsking }: Props) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const [drafts, setDrafts] = React.useState<Record<string, Draft>>({});
  // Follow-ups act on tap. Their id lands here and the row collapses to what
  // was chosen, so the page shows the decision rather than re-offering it.
  const [resolved, setResolved] = React.useState<Record<string, string>>({});

  const enter = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: TRANSITION_MS,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: true,
    }).start();
  }, [enter]);

  const slot = slotOf();

  const patch = React.useCallback((id: string, part: Partial<Draft>) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] ?? EMPTY), ...part } }));
  }, []);

  // Leaving by any door drops the keyboard first, so the page is not animating
  // out from under a raised keyboard.
  const leave = React.useCallback((exit: () => void) => {
    Keyboard.dismiss();
    exit();
  }, []);

  /**
   * Files every drafted answer, then closes.
   *
   * Each question is marked answered whether or not it was filled in: the page
   * asked it, and a blank left behind is the same refusal the old per-question
   * Skip recorded. Follow-ups are skipped here — tapping one already committed
   * it, and leaving one untouched should let it come due again.
   */
  const commit = React.useCallback(() => {
    for (const prompt of prompts) {
      if (prompt.personId) continue;

      const draft = drafts[prompt.id] ?? EMPTY;

      if (prompt.type === 'sleep') {
        const hours = Number(draft.total);
        if (Number.isFinite(hours) && hours > 0) {
          actions.logSleep(hours, Math.min(Number(draft.deep) || 0, hours));
        }
      } else {
        const trimmed = draft.text.trim();
        if (trimmed) fileEntry(prompt, trimmed);
      }

      if (draft.tags.length) actions.addEmotions(draft.tags);
      actions.markAnswered(prompt.id);
    }
    leave(onDone);
  }, [drafts, leave, onDone, prompts]);

  if (prompts.length === 0) return null;

  const answered = prompts.filter((p) =>
    p.personId ? resolved[p.id] !== undefined : hasAnswer(p, drafts[p.id] ?? EMPTY),
  ).length;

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
        {/* The greeting says when you are being asked; the date says which day
            the answers land on. Without it "How did you sleep?" at 00:30 and
            the same question at 08:00 are indistinguishable, and both file to
            a day the sheet never named. */}
        <Text style={[type.label, styles.greeting]}>
          {SLOT_GREETING[slot]} · {todayLabel()}
        </Text>
        <Pressable
          onPress={() => leave(onDismiss)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Not now"
          accessibilityHint="Closes the check-in and stops it opening again today"
        >
          <Text style={styles.dismiss}>Not now</Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {prompts.map((prompt, i) => (
          <View key={prompt.id} style={[styles.block, i > 0 && styles.blockRule]}>
            <Text style={styles.question}>{prompt.question}</Text>
            {prompt.hint && (
              <Text style={styles.hint} numberOfLines={3}>
                {prompt.hint}
              </Text>
            )}
            <Answer
              prompt={prompt}
              state={state}
              draft={drafts[prompt.id] ?? EMPTY}
              onChange={(part) => patch(prompt.id, part)}
              resolution={resolved[prompt.id]}
              onResolve={(label) => setResolved((prev) => ({ ...prev, [prompt.id]: label }))}
            />
          </View>
        ))}
      </ScrollView>

      <View style={[styles.foot, { paddingBottom: insets.bottom + 20 }]}>
        <Text style={styles.footNote}>
          {answered} of {prompts.length} answered
        </Text>
        <Pressable style={styles.primary} onPress={commit}>
          <Text style={styles.primaryText}>Done</Text>
        </Pressable>
        {/* The way out for someone who does not want a check-in at all, rather
            than not this one. Plainly labelled and plainly reversible — the
            toast on the way out says where it lives now. */}
        <Pressable
          style={styles.stop}
          onPress={() => leave(onStopAsking)}
          accessibilityRole="button"
          accessibilityLabel="Stop asking me these questions"
          accessibilityHint="Turns off the automatic check-in. You can turn it back on in Account"
        >
          <Text style={styles.stopText}>Stop asking me these</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

/** Whether a draft holds anything worth filing — drives the footer count. */
function hasAnswer(prompt: Prompt, draft: Draft): boolean {
  if (draft.tags.length > 0) return true;
  if (prompt.type === 'sleep') return Number(draft.total) > 0;
  return draft.text.trim().length > 0;
}

/** The input for one question. Everything it collects lives in the page's draft. */
function Answer({
  prompt,
  state,
  draft,
  onChange,
  resolution,
  onResolve,
}: {
  prompt: Prompt;
  state: ReturnType<typeof useStore>;
  draft: Draft;
  onChange: (part: Partial<Draft>) => void;
  resolution?: string;
  onResolve: (label: string) => void;
}) {
  const speak = (spoken: string) => onChange({ text: joinDraft(draft.text, spoken) });
  const toggleTag = (tag: string) =>
    onChange({
      tags: draft.tags.includes(tag)
        ? draft.tags.filter((t) => t !== tag)
        : [...draft.tags, tag],
    });

  // ── a due follow-up: three plain outcomes, committed on tap ──
  if (prompt.type === 'person' && prompt.personId) {
    if (resolution) {
      return (
        <View style={styles.answer}>
          <Text style={styles.resolved}>{resolution}</Text>
        </View>
      );
    }

    const person = state.people.find((p) => p.id === prompt.personId);
    const close = (followedUp: boolean, label: string) => {
      if (person) {
        void cancelFollowUp(person.reminderId);
        actions.closeFollowUp(person.id, followedUp);
      }
      actions.markAnswered(prompt.id);
      onResolve(label);
    };

    return (
      <View style={styles.answer}>
        <Pressable style={styles.primary} onPress={() => close(true, 'Followed up')}>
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
              actions.markAnswered(prompt.id);
              onResolve('Reminding you later');
            }}
          >
            <Text style={styles.ghostText}>Remind me later</Text>
          </Pressable>
          <Pressable style={styles.ghost} onPress={() => close(false, 'Let go')}>
            <Text style={styles.ghostText}>Let it go</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // ── sleep: two numbers, the same fields the capture sheet uses ──
  if (prompt.type === 'sleep') {
    return (
      <View style={styles.answer}>
        <View style={styles.numRow}>
          <NumField
            label="Hours"
            value={draft.total}
            onChange={(total) => onChange({ total })}
            placeholder="7.5"
          />
          <View style={styles.numDivider} />
          <NumField
            label="Deep"
            value={draft.deep}
            onChange={(deep) => onChange({ deep })}
            placeholder="2.0"
          />
        </View>
        {prompt.withEmotion && (
          <Aside label="And how rested?">
            <EmotionGrid tags={draft.tags} onToggle={toggleTag} />
          </Aside>
        )}
      </View>
    );
  }

  // ── mood: the canonical grid, multi-select ──
  if (prompt.type === 'emotion') {
    return (
      <View style={styles.answer}>
        <EmotionGrid tags={draft.tags} onToggle={toggleTag} />
      </View>
    );
  }

  // ── everything else: one line, spoken or typed ──
  //
  // A meal question carries the grid too: what you ate and how you felt eating
  // it are one moment. Either half alone is still a saveable answer.
  return (
    <View style={styles.answer}>
      <TextInput
        value={draft.text}
        onChangeText={(text) => onChange({ text })}
        placeholder="…"
        placeholderTextColor={color.textMuted}
        multiline
        style={styles.input}
      />
      <View style={styles.micRow}>
        <MicButton onText={speak} />
      </View>
      {prompt.withEmotion && (
        <Aside label="And how did it sit?">
          <EmotionGrid tags={draft.tags} onToggle={toggleTag} />
        </Aside>
      )}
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
            <Text style={[styles.tagText, on && styles.tagTextOn]}>{emotionLabel(tag)}</Text>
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
        placeholderTextColor={color.textMuted}
        keyboardType="decimal-pad"
        style={styles.numInput}
      />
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
  greeting: { color: color.textMuted },
  dismiss: { ...type.label, color: color.textMuted },

  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 24 },

  // One question and its answer. The rule sits on top of every block but the
  // first, so the page reads as a list rather than a run of boxes.
  block: { paddingTop: 32, paddingBottom: 8 },
  blockRule: { borderTopWidth: hairline.borderWidth, borderTopColor: color.muted },

  question: { ...type.h2 },
  hint: { ...type.body, color: color.textMuted, marginTop: 10 },

  answer: { marginTop: 20 },
  resolved: { ...type.label, color: color.textMuted },
  input: {
    fontSize: 20,
    lineHeight: 28,
    color: color.textDark,
    padding: 0,
    minHeight: 32,
    textAlignVertical: 'top',
  },
  micRow: { flexDirection: 'row', marginTop: 16 },

  aside: { marginTop: 24 },
  asideLabel: { ...type.label, color: color.textMuted, marginBottom: 12 },

  numRow: { flexDirection: 'row', borderWidth: hairline.borderWidth, borderColor: color.muted },
  numDivider: { width: hairline.borderWidth, backgroundColor: color.muted },
  numField: { flex: 1, paddingHorizontal: 16, paddingVertical: 12 },
  numLabel: { ...type.label, color: color.textMuted },
  numInput: { ...type.data, padding: 0, marginTop: 4 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
  },
  tagOn: { backgroundColor: color.personal, borderColor: color.personal },
  tagText: { ...type.label, color: color.textMuted },
  tagTextOn: { color: color.textLight },

  pairRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  primary: {
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryText: { ...type.button, color: color.textLight },
  // `ghost` is half of the follow-up's two-up row, hence the flex; the footer's
  // way out is full width in a column, where that flex would fight the layout.
  ghost: {
    flex: 1,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
  },
  ghostText: { ...type.button, color: color.textDark },

  stop: {
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    borderRadius: radius.sm,
    paddingVertical: 14,
    alignItems: 'center',
  },
  // Quieter than Done: a way out that is easy to find and hard to hit by
  // accident, which is the whole difference between the two.
  stopText: { ...type.button, color: color.textMuted },

  foot: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 12,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.muted,
  },
  footNote: { ...type.dataXs, color: color.textMuted },
});
