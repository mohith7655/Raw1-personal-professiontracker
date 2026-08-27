import React from 'react';
import {
  Animated,
  PanResponder,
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
import { dayAt, dayKey, rowDate, todayLabel } from '../lib/date';
import { Prompt, promptsFor, SLOT_GREETING, slotOf } from '../lib/prompts';
import { armFollowUp, cancelFollowUp } from '../notify';
import { actions, feelFor, getState, useStore } from '../store';
import { color, hairline, radius, TRANSITION_MS, type } from '../theme';
import {
  ENERGY_FACES,
  ENERGY_WORDS,
  MOOD_FACES,
  MOOD_WORDS,
  type DayFeel,
  type EntryType,
} from '../types';
import { joinDraft } from '../voice';
import { FeelScale } from './FeelScale';
import { TagRow } from './TagRow';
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
type Draft = {
  text: string;
  total: string;
  deep: string;
  /** Legacy mood words. Nothing writes these now — see `EMOTIONS`. */
  tags: string[];
  /** Ids from `state.tags`, chosen for this answer. */
  tagIds: string[];
};

const EMPTY: Draft = { text: '', total: '', deep: '', tags: [], tagIds: [] };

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
  /**
   * Which question is open for answering. The first one, to begin with.
   *
   * The page used to show every question with its whole apparatus underneath —
   * a text field, a microphone, and for most of them a grid of ten moods. Four
   * questions like that is a wall, and the thing being asked gets lost among
   * the controls for answering it. Now the page is the questions; the controls
   * belong to whichever one you are actually on.
   */
  const [openId, setOpenId] = React.useState<string | null>(prompts[0]?.id ?? null);
  /**
   * How many days back the sheet is showing. 0 is today.
   *
   * A day away from the app used to be a day lost: its questions were never
   * asked again, because every one of them is derived from "is this missing
   * today". Swiping back re-opens yesterday and files what you write there
   * under yesterday, which is the only version of this feature worth having —
   * a back-filled answer landing on today would be a wrong record, not a
   * missing one.
   */
  const [back, setBack] = React.useState(0);
  const date = back === 0 ? dayKey() : dayAt(-back);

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
  // Today's queue was frozen by the caller when the sheet opened, so it does
  // not shift under a half-typed answer. A past day is derived here instead:
  // there is no queue to preserve, and it should reflect the journal as it is.
  const shown = back === 0 ? prompts : promptsFor(state, date);

  /** Only as far back as `markAnswered` keeps its record — see the store. */
  const canGoBack = back < 6;

  const step = React.useCallback((by: number) => {
    setBack((current) => {
      const next = Math.min(6, Math.max(0, current + by));
      return next;
    });
    setOpenId(null);
  }, []);

  // Horizontal drag moves between days. Claimed only once the gesture is
  // clearly sideways, so it never steals a scroll or a drag inside a field.
  const swipe = React.useMemo(
    () =>
      PanResponder.create({
        // Capture, not the plain variant: the ScrollView underneath claims the
        // responder first otherwise, and a sideways drag inside a scroller
        // never reaches this. The threshold is what keeps a vertical scroll
        // from being read as a day change.
        onMoveShouldSetPanResponderCapture: (_e, g) =>
          Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onMoveShouldSetPanResponder: (_e, g) =>
          Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderRelease: (_e, g) => {
          if (g.dx < -40) step(1);
          else if (g.dx > 40) step(-1);
        },
      }),
    [step],
  );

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
  /** Undefined on today, so every existing call site keeps its old behaviour. */
  const on = back === 0 ? undefined : date;

  const commit = React.useCallback(() => {
    for (const prompt of shown) {
      if (prompt.personId) continue;

      const draft = drafts[prompt.id] ?? EMPTY;

      if (prompt.type === 'sleep') {
        const hours = Number(draft.total);
        if (Number.isFinite(hours) && hours > 0) {
          actions.logSleep(hours, Math.min(Number(draft.deep) || 0, hours), on);
        }
      } else {
        const trimmed = draft.text.trim();
        // Whatever the Questions screen attached to this question, plus
        // anything picked here. A built-in has no record of its own to carry a
        // category, so its filing is applied to each answer instead — which is
        // the only place a label on one of the app's questions can land.
        if (trimmed) fileEntry(prompt, trimmed, on, withAttached(prompt, draft.tagIds));
      }

      if (draft.tags.length) actions.addEmotions(draft.tags, on);
      actions.markAnsweredOn(date, prompt.id);
    }
    leave(onDone);
  }, [date, drafts, leave, on, onDone, shown]);

  if (prompts.length === 0) return null;

  /**
   * Questions waved past on purpose.
   *
   * A blank left at Done was already read as a skip, but only once the whole
   * page was submitted, and only if you knew that. This is the same decision
   * made deliberately and one question at a time: it collapses the block so
   * the page stops asking, and `commit` marks it like any other — a skip is
   * respected for the rest of the day rather than raised again at the next
   * opening.
   */
  const feel = feelFor(state, date);
  const [skipped, setSkipped] = React.useState<Set<string>>(() => new Set());
  const skip = React.useCallback((id: string) => {
    setSkipped((prev) => new Set(prev).add(id));
    setOpenId((current) => (current === id ? null : current));
  }, []);

  const answeredIds = new Set(
    shown
      .filter((p) =>
        p.personId
          ? resolved[p.id] !== undefined
          : // The scales write to the day rather than to a draft, so a mood
            // question is answered when the day has an answer — not when this
            // page is holding one.
            p.type === 'emotion'
            ? feel.mood !== undefined || feel.energy !== undefined
            : hasAnswer(p, drafts[p.id] ?? EMPTY),
      )
      .map((p) => p.id),
  );
  const answered = answeredIds.size;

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
        <View style={styles.when}>
          <Pressable
            onPress={() => step(1)}
            disabled={!canGoBack}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="The day before"
          >
            <Text style={[styles.stepArrow, !canGoBack && styles.stepArrowOff]}>‹</Text>
          </Pressable>
          <Text style={[type.label, styles.greeting]}>
            {back === 0 ? `${SLOT_GREETING[slot]} · ${todayLabel()}` : `Filling in · ${rowDate(date)}`}
          </Text>
          <Pressable
            onPress={() => step(-1)}
            disabled={back === 0}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="The day after"
          >
            <Text style={[styles.stepArrow, back === 0 && styles.stepArrowOff]}>›</Text>
          </Pressable>
        </View>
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
        {...swipe.panHandlers}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {shown.length === 0 && (
          <Text style={styles.caughtUp}>Nothing left unanswered on this day.</Text>
        )}

        {shown.map((prompt, i) => {
          const open = prompt.id === openId;
          return (
            <View key={prompt.id} style={[styles.block, i > 0 && styles.blockRule]}>
              <Pressable
                onPress={() => setOpenId(open ? null : prompt.id)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityHint={open ? undefined : 'Opens this question to answer it'}
              >
                <Text style={[styles.question, !open && styles.questionClosed]}>
                  {prompt.question}
                </Text>
              </Pressable>

              {open && (
                <>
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
                    onSkip={() => skip(prompt.id)}
                    date={date}
                    feel={feel}
                  />
                </>
              )}

              {/* A closed question that already has something in it still has to
                  show that it does, or the page reads as untouched. */}
              {!open && skipped.has(prompt.id) ? (
                <Text style={styles.blockSkipped}>Skipped</Text>
              ) : !open && answeredIds.has(prompt.id) ? (
                <Text style={styles.blockAnswered}>Answered</Text>
              ) : null}
            </View>
          );
        })}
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
  onSkip,
  date,
  feel,
}: {
  prompt: Prompt;
  state: ReturnType<typeof useStore>;
  draft: Draft;
  onChange: (part: Partial<Draft>) => void;
  resolution?: string;
  onResolve: (label: string) => void;
  onSkip: () => void;
  /** The day being filled in — the scales write straight to it. */
  date: string;
  feel: DayFeel;
}) {
  const speak = (spoken: string) => onChange({ text: joinDraft(draft.text, spoken) });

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
            <FeelScale
              label="Energy"
              faces={ENERGY_FACES}
              words={ENERGY_WORDS}
              value={feel.energy}
              onChange={(energy) => actions.setFeel(date, { energy })}
            />
          </Aside>
        )}
      </View>
    );
  }

  // ── mood: two scales of five ──
  if (prompt.type === 'emotion') {
    return (
      <View style={[styles.answer, styles.scales]}>
        <FeelScale
          label="Mood"
          faces={MOOD_FACES}
          words={MOOD_WORDS}
          value={feel.mood}
          onChange={(mood) => actions.setFeel(date, { mood })}
        />
        <FeelScale
          label="Energy"
          faces={ENERGY_FACES}
          words={ENERGY_WORDS}
          value={feel.energy}
          onChange={(energy) => actions.setFeel(date, { energy })}
        />
        {/* What the day was about, beside how it scored. A 2 out of 5 is a
            fact with no cause attached; the tag beside it is the part worth
            reading back. */}
        <TagRow
          tags={state.tags}
          chosen={feel.tagIds ?? []}
          onToggle={(tagId) => actions.toggleFeelTag(date, tagId)}
        />
      </View>
    );
  }

  /**
   * The commonest answer, as one tap.
   *
   * "Did you meet someone today?" is a yes/no question with a text field under
   * it, and on most days the answer is no — which cost a keyboard, a word, and
   * a save. The word here is the answer, not a refusal: Skip beside it means
   * "I am not saying", and these mean "nothing to report", which are different
   * things to have decided even when they leave the same amount behind.
   *
   * Nothing is filed either way, deliberately. A Person record called "Nobody"
   * or a meal called "Nothing" is worse than no record — it is a fact the
   * journal will show back to you as though you had written it.
   */
  const none = NO_ANSWER[prompt.type];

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
      <TagRow
        tags={state.tags}
        chosen={draft.tagIds}
        onToggle={(tagId) =>
          onChange({
            tagIds: draft.tagIds.includes(tagId)
              ? draft.tagIds.filter((id) => id !== tagId)
              : [...draft.tagIds, tagId],
          })
        }
      />

      <View style={styles.micRow}>
        <MicButton onText={speak} />

        {/* Only while the field is empty. Once there are words in it, a button
            offering to answer "Nothing" is offering to throw them away. */}
        {none && draft.text.trim().length === 0 && (
          <Pressable
            onPress={onSkip}
            accessibilityRole="button"
            accessibilityLabel={`Answer: ${none}`}
            hitSlop={8}
            style={({ pressed }) => [styles.none, pressed && styles.skipPressed]}
          >
            <Text style={styles.noneText}>{none}</Text>
          </Pressable>
        )}

        <Pressable
          onPress={onSkip}
          accessibilityRole="button"
          accessibilityLabel="Skip this question for today"
          hitSlop={8}
          style={({ pressed }) => [styles.skip, pressed && styles.skipPressed]}
        >
          <Text style={styles.skipText}>Skip</Text>
        </Pressable>
      </View>
      {prompt.withEmotion && (
        <Aside label="And how did it sit?">
          <FeelScale
            label="Mood"
            faces={MOOD_FACES}
            words={MOOD_WORDS}
            value={feel.mood}
            onChange={(mood) => actions.setFeel(date, { mood })}
          />
        </Aside>
      )}
    </View>
  );
}

/** Routes a free-text answer to the horizon the question came from. */
/** `on` is the day being filled in, or undefined for today. */
/**
 * The labels an answer files with: the ones attached to the question, then the
 * ones chosen while answering it.
 *
 * Deduplicated, because the two lists overlap the moment someone ticks a tag
 * that was already going to be applied — and a record wearing the same label
 * twice is a record that reads wrong everywhere it is counted.
 */
function withAttached(prompt: Prompt, chosen: string[]): string[] {
  const attached = getState().builtIns[prompt.id];
  const all = [
    ...(prompt.tagIds ?? []),
    ...(attached?.categoryId ? [attached.categoryId] : []),
    ...(attached?.tagIds ?? []),
    ...chosen,
  ];
  return [...new Set(all)];
}

function fileEntry(prompt: Prompt, text: string, on?: string, tagIds?: string[]) {
  switch (prompt.type) {
    case 'meal':
      return actions.addMeal(text, prompt.mealKind, on, tagIds);
    case 'person': {
      // The same two steps Universal Capture takes: file the name, then arm
      // the nudge that makes it worth having filed.
      const person = actions.addPerson(text, undefined, on, tagIds);
      void armFollowUp(person);
      return;
    }
    case 'idea':
      return actions.addIdea(text, on, tagIds);
    case 'task':
      return actions.addTask(text, on, tagIds);
    case 'meeting':
      return actions.addMeeting(text, on, tagIds);
    default:
      return actions.addIdea(text, on, tagIds);
  }
}

/** The eight canonical tags, multi-select. */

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

/**
 * What "nothing happened" sounds like for each kind of question.
 *
 * Absent for sleep and emotion: both are answered with a number or a face
 * rather than words, and neither has a nil answer worth a button.
 */
const NO_ANSWER: Partial<Record<EntryType, string>> = {
  person: 'Nobody',
  idea: 'Nothing',
  task: 'Nothing',
  meal: 'Nothing',
  meeting: 'None',
};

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

  when: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  stepArrow: { ...type.body, fontSize: 22, lineHeight: 24, color: color.inkSoft },
  stepArrowOff: { color: color.line },
  caughtUp: { ...type.small, color: color.inkFaint, paddingVertical: 24 },
  questionClosed: { color: color.inkSoft },
  blockAnswered: {
    ...type.small,
    fontSize: 12,
    color: color.secondary,
    fontFamily: 'InterSemiBold',
  },
  scales: { gap: 18 },
  blockSkipped: {
    ...type.small,
    fontSize: 12,
    color: color.inkFaint,
    fontFamily: 'InterSemiBold',
  },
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
  micRow: { flexDirection: 'row', alignItems: 'center', marginTop: 16 },
  // Pushed to the right with Skip, and reading as the firmer of the two: this
  // one is an answer, so it gets ink rather than the faintest grey on screen.
  none: {
    marginLeft: 'auto',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  noneText: { ...type.small, fontFamily: 'InterSemiBold', color: color.inkSoft },
  skip: { paddingHorizontal: 10, paddingVertical: 6 },
  skipPressed: { opacity: 0.6 },
  skipText: { ...type.small, fontFamily: 'InterSemiBold', color: color.inkFaint },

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
