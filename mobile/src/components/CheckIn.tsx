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
import { NewPlace } from './NewPlace';
import { PLACES_SUPPORTED } from '../places';
import { Prompt, promptsFor, skippedId, SLOT_GREETING, slotOf } from '../lib/prompts';
import { armFollowUp, cancelFollowUp } from '../notify';
import { actions, feelFor, getState, useStore } from '../store';
import { color, font, hairline, radius, TRANSITION_MS, type } from '../theme';
import {
  tagsIn,
  ENERGY_FACES,
  ENERGY_WORDS,
  MOOD_FACES,
  MOOD_WORDS,
  TAG_COLORS,
  categoriesOf,
  type DayFeel,
  type AskResponseFormat,
  type EntryType,
  type State,
  type Tag,
} from '../types';
import { joinDraft } from '../voice';
import { FeelScale } from './FeelScale';
import { FilingPicker } from './FilingPicker';
import { TagRow } from './TagRow';
import { chosenCategory, makeLabel, offeredTags, withCategory } from '../lib/filing';
import { ENERGY_ANSWER_FACES, energyAnswer } from '../lib/energy';
import { ConnectHealth } from './ConnectHealth';
import { fileEntry as file } from '../lib/fileEntry';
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
  /** Legacy mood words. Nothing writes these now â€” see `EMOTIONS`. */
  tags: string[];
  /** Ids from `state.tags`, chosen for this answer. */
  tagIds: string[];
  mood?: number;
  energy?: number;
  rating?: number;
  yesno?: 'yes' | 'no';
  chosenOptions?: string[];
};

const EMPTY: Draft = { text: '', total: '', deep: '', tags: [], tagIds: [] };

/**
 * A draft that opens on the filing the question already carries.
 *
 * The picker below used to start blank on every answer, so a question filed
 * under Health · #Tasks when it was written asked for both again at the moment
 * of answering it — work already done, presented as still to do. Its labels
 * were quietly merged back in on the way to the journal, which made the
 * question read as unfiled and file correctly anyway: the worst of both.
 *
 * A routine's or a trigger's own labels ride in on `prompt.tagIds` too, so
 * they are visible here rather than appearing on the record afterwards.
 */
const draftFor = (prompt: Prompt, drafts: Record<string, Draft>): Draft =>
  drafts[prompt.id] ?? { ...EMPTY, tagIds: prompt.tagIds ?? [] };

/**
 * The formats a question is answered in, however it stored them.
 *
 * `responseFormats` is the list a question carries once more than one shape is
 * asked for; `responseFormat` is the single one every question written before
 * that list existed still has. Read in one place rather than at each use, so
 * the page that draws the inputs and the pass that files the answer cannot
 * disagree about what was asked for.
 */
const formatsOf = (prompt: {
  responseFormats?: AskResponseFormat[];
  responseFormat?: AskResponseFormat;
}): AskResponseFormat[] =>
  prompt.responseFormats && prompt.responseFormats.length > 0
    ? prompt.responseFormats
    : [prompt.responseFormat ?? 'text'];

/**
 * The check-in â€” what the app asks when you open it.
 *
 * Every question on one page, stacked and scrollable, rather than a stack of
 * sheets to tap through. The check-in asks for four things at most, which fits
 * a page; paging them one at a time turned four questions into four dismissals
 * and hid how much was left.
 *
 * Answers are drafted on the page and filed together by Done at the bottom.
 * There are three ways out, and they differ in how long they last. Done files
 * the answers and counts a blank as a skip â€” refusing a question is respected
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
   * The page used to show every question with its whole apparatus underneath â€”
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
   * under yesterday, which is the only version of this feature worth having â€”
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

  const slot = slotOf(new Date(), state);
  // Today's queue was frozen by the caller when the sheet opened, so it does
  // not shift under a half-typed answer. A past day is derived here instead:
  // there is no queue to preserve, and it should reflect the journal as it is.
  const shown = back === 0 ? prompts : promptsFor(state, date);

  /** Only as far back as `markAnswered` keeps its record â€” see the store. */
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

  /**
   * The prompt as well as the id, so the first edit starts from the question's
   * own filing rather than from blank — see `draftFor`. Without it, touching
   * anything at all silently dropped the labels the picker was showing.
   */
  const patch = React.useCallback((prompt: Prompt, part: Partial<Draft>) => {
    setDrafts((prev) => ({
      ...prev,
      [prompt.id]: { ...draftFor(prompt, prev), ...part },
    }));
  }, []);

  // Leaving by any door drops the keyboard first, so the page is not animating
  // out from under a raised keyboard.
  const leave = React.useCallback((exit: () => void) => {
    Keyboard.dismiss();
    exit();
  }, []);

  /**
   * Questions waved past on purpose.
   *
   * A blank left at Done was already read as a skip, but only once the whole
   * page was submitted, and only if you knew that. This is the same decision
   * made deliberately and one question at a time: it collapses the block so
   * the page stops asking, and `commit` records it â€” as a refusal rather than
   * as an answer, which is the difference between the two questions in
   * `ALWAYS` coming round again this afternoon and staying down for the day.
   *
   * Declared here rather than beside its first use further down, where it sat
   * behind `if (prompts.length === 0) return null` â€” a hook after an early
   * return, which React counts and would have thrown over the first time the
   * queue went from empty to not.
   */
  const [skipped, setSkipped] = React.useState<Set<string>>(() => new Set());
  const skip = React.useCallback((id: string) => {
    setSkipped((prev) => new Set(prev).add(id));
    setOpenId((current) => (current === id ? null : current));
  }, []);

  /**
   * Files every drafted answer, then closes.
   *
   * Each question is marked answered whether or not it was filled in: the page
   * asked it, and a blank left behind is the same refusal the old per-question
   * Skip recorded. Follow-ups are skipped here â€” tapping one already committed
   * it, and leaving one untouched should let it come due again.
   */
  /** Undefined on today, so every existing call site keeps its old behaviour. */
  const on = back === 0 ? undefined : date;

  const commit = React.useCallback(() => {
    for (const prompt of shown) {
      if (prompt.personId) continue;

      const draft = draftFor(prompt, drafts);

      if (prompt.type === 'sleep') {
        const hours = Number(draft.total);
        if (Number.isFinite(hours) && hours > 0) {
          actions.logSleep(hours, Math.min(Number(draft.deep) || 0, hours), on);
        }
      } else {
        const parts: string[] = [];
        if (draft.yesno) {
          parts.push(draft.yesno === 'yes' ? 'Yes' : 'No');
        }
        if (draft.rating !== undefined) {
          parts.push(`Rating: ${draft.rating}/5`);
        }
        /**
         * Energy, on the record as well as on the day.
         *
         * Only where it is the answer. A question carrying the pinned scale —
         * `withEnergy` — is asked about energy *alongside* whatever it really
         * asks, and that answer belongs to the day rather than to this entry;
         * writing it here too would put "Energy: 🙂 High" on the end of every
         * meal and every workout note. Answered as the format, it is the
         * whole of what was asked, so it is the whole of what is filed.
         */
        if (draft.energy !== undefined && formatsOf(prompt).includes('energy')) {
          parts.push(`Energy: ${energyAnswer(draft.energy)}`);
        }
        if (draft.chosenOptions && draft.chosenOptions.length > 0) {
          parts.push(draft.chosenOptions.join(', '));
        }
        const trimmedText = draft.text.trim();
        if (trimmedText) {
          parts.push(trimmedText);
        }

        const finalContent = parts.join(' Â· ');
        if (finalContent || draft.mood !== undefined || draft.energy !== undefined) {
          fileEntry(
            prompt,
            finalContent || (draft.mood !== undefined ? `Mood: ${draft.mood}/5` : 'Answered'),
            on,
            // What the picker shows, and only that. It opens on the
            // question's own labels, so merging them in again here would mean
            // a label taken off on screen came back on the record.
            draft.tagIds,
          );
        }
      }

      if (draft.mood !== undefined || draft.energy !== undefined) {
        actions.setFeel(date, {
          ...(draft.mood !== undefined ? { mood: draft.mood } : {}),
          ...(draft.energy !== undefined ? { energy: draft.energy } : {}),
        });
      }

      if (draft.tags.length) actions.addEmotions(draft.tags, on);
      // Both marks, not one: the plain id is what everything asking "was this
      // dealt with" reads, and the skip mark is the extra thing `ALWAYS` needs
      // to tell a refusal from an answer. See `skippedId`.
      actions.markAnsweredOn(
        date,
        prompt.id,
        ...(skipped.has(prompt.id) ? [skippedId(prompt.id)] : []),
      );
    }
    leave(onDone);
  }, [date, drafts, leave, on, onDone, shown, skipped]);

  if (prompts.length === 0) return null;

  const feel = feelFor(state, date);

  const answeredIds = new Set(
    shown
      .filter((p) =>
        p.personId
          ? resolved[p.id] !== undefined
          : // The scales write to the day rather than to a draft, so a mood
            // question is answered when the day has an answer â€” not when this
            // page is holding one.
            p.type === 'emotion'
            ? feel.mood !== undefined || feel.energy !== undefined
            : hasAnswer(p, draftFor(p, drafts)),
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
            <Text style={[styles.stepArrow, !canGoBack && styles.stepArrowOff]}>â€¹</Text>
          </Pressable>
          <Text style={[type.eyebrow, styles.greeting]}>
            {back === 0 ? `${SLOT_GREETING[slot]} Â· ${todayLabel()}` : `Filling in Â· ${rowDate(date)}`}
          </Text>
          <Pressable
            onPress={() => step(-1)}
            disabled={back === 0}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="The day after"
          >
            <Text style={[styles.stepArrow, back === 0 && styles.stepArrowOff]}>â€º</Text>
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
                    draft={draftFor(prompt, drafts)}
                    onChange={(part) => patch(prompt, part)}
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
            than not this one. Plainly labelled and plainly reversible â€” the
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

/** Whether a draft holds anything worth filing â€” drives the footer count. */
function hasAnswer(prompt: Prompt, draft: Draft): boolean {
  if (draft.tags.length > 0) return true;
  if (prompt.type === 'sleep') return Number(draft.total) > 0;
  if (draft.mood !== undefined || draft.energy !== undefined) return true;
  if (draft.rating !== undefined) return true;
  if (draft.yesno !== undefined) return true;
  if (draft.chosenOptions && draft.chosenOptions.length > 0) return true;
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
  /** The day being filled in â€” the scales write straight to it. */
  date: string;
  feel: DayFeel;
}) {
  const speak = (spoken: string) => onChange({ text: joinDraft(draft.text, spoken) });
  /** Which step of a question flow is being answered now. */
  const [activeFlowIdx, setActiveFlowIdx] = React.useState(0);

  // â”€â”€ a due follow-up: three plain outcomes, committed on tap â”€â”€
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

  // â”€â”€ sleep: two numbers, the same fields the capture sheet uses â”€â”€
  if (prompt.type === 'sleep') {
    return (
      <View style={styles.answer}>
        {/* Offered here because this is the question the watch already
            answers. Typing last night's hours in by hand, on a phone holding
            a record of them, is the moment the connection is worth most and
            the moment nothing was saying it existed. Draws nothing once the
            watch is connected or the offer has been waved away. */}
        <ConnectHealth compact missing="You may not have to fill this in." />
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
              value={draft.energy ?? feel.energy}
              onChange={(energy) => {
                onChange({ energy });
                actions.setFeel(date, { energy });
              }}
            />
          </Aside>
        )}
      </View>
    );
  }

  // â”€â”€ mood: two scales of five â”€â”€
  if (prompt.type === 'emotion') {
    return (
      <View style={[styles.answer, styles.scales]}>
        <FeelScale
          label="Mood"
          faces={MOOD_FACES}
          words={MOOD_WORDS}
          value={draft.mood ?? feel.mood}
          onChange={(mood) => {
            onChange({ mood });
            actions.setFeel(date, { mood });
          }}
        />
        <FeelScale
          label="Energy"
          faces={ENERGY_FACES}
          words={ENERGY_WORDS}
          value={draft.energy ?? feel.energy}
          onChange={(energy) => {
            onChange({ energy });
            actions.setFeel(date, { energy });
          }}
        />
        <TagRow
          tags={tagsIn(state.tags, 'question')}
          chosen={feel.tagIds ?? []}
          onToggle={(tagId) => actions.toggleFeelTag(date, tagId)}
        />
      </View>
    );
  }

  const none = NO_ANSWER[prompt.type];
  const formats = formatsOf(prompt);
  const customOptions = prompt.options ?? [];

  const hasYesNo = formats.includes('yesno');
  const hasRating = formats.includes('rating');
  const hasEnergy = formats.includes('energy');
  const hasChoice = formats.includes('choice') || customOptions.length > 0;
  /**
   * Whether the answer may carry only one of the choices.
   *
   * Absent is `many`, which is what choices have always done — see
   * `Ask.choiceMode`. Reading it any other way would silently narrow every
   * question written before the setting existed.
   */
  const onlyOne = prompt.choiceMode === 'one';

  return (
    <View style={styles.answer}>
      {/* 1. Yes / No Format */}
      {hasYesNo && (
        <View style={{ marginBottom: 12 }}>
          <View style={styles.yesNoRow}>
            <Pressable
              onPress={() => onChange({ yesno: draft.yesno === 'yes' ? undefined : 'yes' })}
              style={[
                styles.yesNoBtn,
                draft.yesno === 'yes' && styles.yesNoBtnSelected,
              ]}
            >
              <Text
                style={[
                  styles.yesNoBtnText,
                  draft.yesno === 'yes' && styles.yesNoBtnTextSelected,
                ]}
              >
                ✓ Yes
              </Text>
            </Pressable>
            <Pressable
              onPress={() => onChange({ yesno: draft.yesno === 'no' ? undefined : 'no' })}
              style={[
                styles.yesNoBtn,
                draft.yesno === 'no' && styles.yesNoBtnSelected,
              ]}
            >
              <Text
                style={[
                  styles.yesNoBtnText,
                  draft.yesno === 'no' && styles.yesNoBtnTextSelected,
                ]}
              >
                ✕ No
              </Text>
            </Pressable>
          </View>

          {/* Follow-up question if YES */}
          {draft.yesno === 'yes' && prompt.followUpYes ? (
            <View style={{ marginTop: 8, padding: 10, borderRadius: radius.sm, backgroundColor: color.surface }}>
              <Text style={styles.asideLabel}>{prompt.followUpYes}</Text>
            </View>
          ) : null}

          {/* Follow-up question if NO */}
          {draft.yesno === 'no' && prompt.followUpNo ? (
            <View style={{ marginTop: 8, padding: 10, borderRadius: radius.sm, backgroundColor: color.surface }}>
              <Text style={styles.asideLabel}>{prompt.followUpNo}</Text>
            </View>
          ) : null}
        </View>
      )}

      {/* 2. Rating Format (1–5) */}
      {hasRating && (
        <View style={styles.ratingSection}>
          <Text style={styles.asideLabel}>Rating (1 to 5)</Text>
          <View style={styles.ratingRow}>
            {[1, 2, 3, 4, 5].map((star) => {
              const active = draft.rating === star;
              return (
                <Pressable
                  key={star}
                  onPress={() => onChange({ rating: active ? undefined : star })}
                  style={[styles.ratingBtn, active && styles.ratingBtnActive]}
                >
                  <Text style={[styles.ratingBtnText, active && styles.ratingBtnTextActive]}>
                    {star}★
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {/* 3. Energy, on the scale rather than out of five.

          The same control the pinned energy scale uses, and deliberately so:
          the reader has answered this shape before, at the bottom of every
          question carrying `withEnergy`. The difference is where the answer
          goes. Pinned, it is a note about the day and lands on `feel`; asked
          as the format, it is the answer itself and goes onto the record —
          see `commit`. It does both here, because a day's energy is a day's
          energy however it was asked for. */}
      {hasEnergy && (
        <View style={styles.ratingSection}>
          <FeelScale
            label="Energy"
            faces={ENERGY_ANSWER_FACES}
            words={ENERGY_WORDS}
            value={draft.energy ?? feel.energy}
            onChange={(energy) => {
              onChange({ energy });
              actions.setFeel(date, { energy });
            }}
          />
        </View>
      )}

      {/* 4. Choice Options (e.g., Ate Out vs Home, Healthy vs Unhealthy) */}
      {hasChoice && customOptions.length > 0 && (
        <View style={styles.optionsSection}>
          {/* How many may be taken, said rather than left to be discovered by
              tapping a second one and watching what happens. It was "Select
              Options" either way, which answers neither question. */}
          <Text style={styles.asideLabel}>
            {onlyOne ? 'Pick one' : 'Select any that apply'}
          </Text>
          <View style={styles.optionsGrid}>
            {customOptions.map((opt) => {
              const chosen = draft.chosenOptions?.includes(opt) ?? false;
              const glyph = prompt.optionEmoji?.[opt];
              return (
                <Pressable
                  key={opt}
                  onPress={() => {
                    const current = draft.chosenOptions ?? [];
                    /**
                     * One replaces; many toggles.
                     *
                     * Tapping the one already on still clears it either way —
                     * an answer given by accident needs a way back that is not
                     * picking a different lie, and on a single-pick row there
                     * is no other way to un-answer it.
                     */
                    const next = current.includes(opt)
                      ? current.filter((o) => o !== opt)
                      : onlyOne
                        ? [opt]
                        : [...current, opt];
                    onChange({ chosenOptions: next });
                  }}
                  accessibilityRole={onlyOne ? 'radio' : 'checkbox'}
                  accessibilityState={{ checked: chosen }}
                  accessibilityLabel={opt}
                  style={[styles.optionChip, chosen && styles.optionChipActive]}
                >
                  {/* The glyph outside the label, so the tick can join it
                      without the two colliding into one run of symbols. */}
                  {!!glyph && <Text style={styles.optionChipGlyph}>{glyph}</Text>}
                  <Text style={[styles.optionChipText, chosen && styles.optionChipTextActive]}>
                    {chosen ? '✓ ' : ''}{opt}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Follow-up question per choice */}
          {draft.chosenOptions?.map((opt) => {
            const followUp = prompt.followUpMap?.[opt];
            if (!followUp) return null;
            return (
              <View key={opt} style={{ marginTop: 8, padding: 8, borderRadius: radius.sm, backgroundColor: color.surface }}>
                <Text style={styles.asideLabel}>{opt}: {followUp}</Text>
              </View>
            );
          })}
        </View>
      )}

      {/* 4. Question Flow Stacked Sub-Questions (Condition-Based) */}
      {prompt.flowMode === 'flow' && prompt.flowSteps && prompt.flowSteps.length > 0 && (
        <View style={{ gap: 10, marginBottom: 12 }}>
          {prompt.flowSteps.map((step, idx) => {
            const cond = step.condition ?? 'always';
            let shouldShow = false;
            if (cond === 'always') shouldShow = true;
            else if (cond === 'if_yes' && draft.yesno === 'yes') shouldShow = true;
            else if (cond === 'if_no' && draft.yesno === 'no') shouldShow = true;
            else if (draft.chosenOptions?.includes(cond)) shouldShow = true;

            if (!shouldShow || !step.question.trim()) return null;

            const isCurrent = activeFlowIdx === idx;

            return (
              <Pressable
                key={step.id || String(idx)}
                onPress={() => setActiveFlowIdx(idx)}
                style={{
                  padding: 12,
                  borderRadius: radius.md,
                  backgroundColor: color.surface,
                  borderWidth: isCurrent ? 1.5 : hairline.borderWidth,
                  borderColor: isCurrent ? color.primary : color.line,
                  opacity: isCurrent ? 1 : 0.45,
                  gap: 6,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {isCurrent && <Text style={{ ...type.small, fontSize: 12, fontFamily: font.bold, color: color.primary }}>▶ </Text>}
                  <Text style={{ ...type.small, fontSize: 12, fontFamily: isCurrent ? font.bold : font.semibold, color: isCurrent ? color.primary : color.primaryInk }}>
                    {step.question}
                  </Text>
                </View>

                {/* Sub-step format inputs if yes/no or rating */}
                {step.responseFormat === 'yesno' && (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    <Pressable
                      onPress={() => {
                        setActiveFlowIdx(idx);
                        const prev = draft.text ? draft.text + '\n' : '';
                        if (!draft.text.includes(step.question)) {
                          onChange({ text: `${prev}${step.question}: Yes` });
                        }
                      }}
                      style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.sm, backgroundColor: color.card, borderWidth: hairline.borderWidth, borderColor: color.line }}
                    >
                      <Text style={{ ...type.small, fontSize: 12, color: color.ink }}>✓ Yes</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setActiveFlowIdx(idx);
                        const prev = draft.text ? draft.text + '\n' : '';
                        if (!draft.text.includes(step.question)) {
                          onChange({ text: `${prev}${step.question}: No` });
                        }
                      }}
                      style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.sm, backgroundColor: color.card, borderWidth: hairline.borderWidth, borderColor: color.line }}
                    >
                      <Text style={{ ...type.small, fontSize: 12, color: color.ink }}>✕ No</Text>
                    </Pressable>
                  </View>
                )}

                {step.responseFormat === 'rating' && (
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Pressable
                        key={star}
                        onPress={() => {
                          setActiveFlowIdx(idx);
                          const prev = draft.text ? draft.text + '\n' : '';
                          onChange({ text: `${prev}${step.question}: ${star}★` });
                        }}
                        style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: radius.sm, backgroundColor: color.card, borderWidth: hairline.borderWidth, borderColor: color.line }}
                      >
                        <Text style={{ ...type.small, fontSize: 12, color: color.ink }}>{star}★</Text>
                      </Pressable>
                    ))}
                  </View>
                )}

                {/* A step answered on the energy scale writes the level, not a
                    count of stars. Five faces rather than the `FeelScale` the
                    top of the page uses: a step's answer is a line of the
                    record's text and has no number of its own to hold, so the
                    tap writes the sentence the way the rating step above does. */}
                {step.responseFormat === 'energy' && (
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                    {ENERGY_ANSWER_FACES.map((face, level) => (
                      <Pressable
                        key={face}
                        onPress={() => {
                          setActiveFlowIdx(idx);
                          const prev = draft.text ? draft.text + '\n' : '';
                          onChange({ text: `${prev}${step.question}: ${energyAnswer(level + 1)}` });
                        }}
                        accessibilityRole="radio"
                        accessibilityLabel={`${step.question}: ${ENERGY_WORDS[level]}`}
                        style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: radius.sm, backgroundColor: color.card, borderWidth: hairline.borderWidth, borderColor: color.line }}
                      >
                        <Text style={{ ...type.small, fontSize: 12, color: color.ink }}>{face}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Freeform text input */}
      <TextInput
        value={draft.text}
        onChangeText={(text) => onChange({ text })}
        placeholder={
          hasYesNo
            ? 'Add details (optional)...'
            : hasRating
              ? 'Notes about this rating...'
              : 'Write or speak your answer...'
        }
        placeholderTextColor={color.inkSoft}
        multiline
        style={styles.input}
      />

      {/* Where the answer files — shown, and settled.

          It was live here: the whole rail of headings and every label under
          them, open, under a question you are in the middle of answering. But
          the filing is not a decision this page is making. It arrives already
          made — from the question, from the trigger that raised it and from
          the routine that trigger is in — and the one thing a live row adds is
          the chance to undo that by brushing past it while reaching for the
          answer box, silently, because the word your finger covers is the word
          that moved.

          So the two lines are read here rather than written. Where a question
          files is a decision about the question, and it is made where the
          question is — see `FilingPicker`, which already draws exactly this
          when it is not being edited.

          `editing` rather than `locked`: locked grows a lock of its own, which
          is a way back in, and there is not meant to be one on this page. */}
      <FilingPicker
        categories={categoriesOf(tagsIn(state.tags, 'question'))}
        tags={offeredTags(tagsIn(state.tags, 'question'))}
        categoryId={chosenCategory(state, draft.tagIds)}
        tagIds={draft.tagIds}
        onCreateTag={(label) => makeLabel(label, chosenCategory(state, draft.tagIds))}
        editing={false}
        onCategory={(categoryId) =>
          onChange({ tagIds: withCategory(state, draft.tagIds, categoryId) })
        }
        onToggleTag={(tagId) =>
          onChange({
            tagIds: draft.tagIds.includes(tagId)
              ? draft.tagIds.filter((id) => id !== tagId)
              : [...draft.tagIds, tagId],
          })
        }
      />

      <View style={styles.micRow}>
        <MicButton onText={speak} />

        {/* An answer, not a skip. It writes the word into the draft, which is
            what makes it count in the footer and get filed at Done â€” wired to
            onSkip it was a second Skip button wearing the word Nothing, and
            saying "nothing happened today" left the page still counting the
            question as unanswered. */}
        {none && draft.text.trim().length === 0 && (
          <Pressable
            onPress={() => onChange({ text: none })}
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

      {/* Attached Mood Scale */}
      {prompt.withEmotion && (
        <Aside label="And how did it sit?">
          <FeelScale
            label="Mood"
            faces={MOOD_FACES}
            words={MOOD_WORDS}
            value={draft.mood ?? feel.mood}
            onChange={(mood) => {
              onChange({ mood });
              actions.setFeel(date, { mood });
            }}
          />
        </Aside>
      )}

      {/* Attached Energy Scale */}
      {prompt.withEnergy && (
        <Aside label="Energy level">
          <FeelScale
            label="Energy"
            faces={ENERGY_FACES}
            words={ENERGY_WORDS}
            value={draft.energy ?? feel.energy}
            onChange={(energy) => {
              onChange({ energy });
              actions.setFeel(date, { energy });
            }}
          />
        </Aside>
      )}

      <PlaceAside />
    </View>
  );
}

/*
 * The tag and category manager used to open from here, on the reasoning that
 * filing is decided while writing the thing being filed. That is true of
 * *choosing* a label and not of making one: renaming or deleting a heading
 * from inside an answer changes every other entry wearing it, silently, in the
 * middle of a page whose whole job is one question. It is done on the Tags
 * screen now — see `TagsScreen` — and the row above picks from what is there.
 */

/**
 * Naming the place you are standing in, from inside the question.
 *
 * The same card the Triggers screen shows under ADD NEW PLACE — name, sort and
 * the address search — because this is where the knowledge actually is. How
 * close counts is not among them: that is asked on the question that fires at
 * the place, which is the only screen that asks for it. Somewhere worth recognising is somewhere you are
 * usually *at*, and being sent to a settings tab to describe it means doing it
 * later from memory, with the coordinates of the sofa.
 *
 * Folded shut to a single line, because a check-in is four questions and this
 * belongs to none of them in particular: it is offered under every one, and
 * would be a wall under every one if it were open by default. A place saved
 * here is a place like any other — the triggers built on it fire the same way.
 */
function PlaceAside() {
  const [open, setOpen] = React.useState(false);
  // Nothing to offer where the platform cannot find you, and a form that
  // cannot work is worse than no form.
  if (!PLACES_SUPPORTED) return null;
  return (
    <View style={styles.placeAside}>
      <Pressable
        onPress={() => setOpen((was) => !was)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={open ? 'Close saving this place' : 'Save where I am as a place'}
        hitSlop={8}
        style={({ pressed }) => [styles.placeToggle, pressed && styles.skipPressed]}
      >
        <Text style={styles.placeToggleText}>
          {open ? 'Close' : 'Save where I am'}
        </Text>
      </Pressable>
      {open && (
        <View style={styles.placeBody}>
          <NewPlace compact onSaved={() => setOpen(false)} />
        </View>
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
 * that was already going to be applied â€” and a record wearing the same label
 * twice is a record that reads wrong everywhere it is counted.
 */
/**
 * Which of a draft's tags is the heading, if any.
 *
 * A draft carries one flat list of tag ids, and a category is a top-level tag
 * — see `isCategory` — so the heading is not stored apart from the labels, it
 * is found among them. That keeps a check-in answer filed exactly the way a
 * question is, with no second field to disagree with the first.
 */
// All three live in `lib/filing` now — the night on the timeline card files
// the same way, and a third copy of the rule is a third way to disagree.

/**
 * Files the answer as whatever kind of record the question asked for.
 *
 * `prompt.routineId` rides along to every one of them: the record keeps which
 * routine produced it, so a day can be read back by the part of it each answer
 * came out of rather than only by what the answer was about.
 */
function fileEntry(prompt: Prompt, text: string, on?: string, tagIds?: string[]) {
  // The rule itself lives in `lib/fileEntry` — a template run as an interview
  // files its answer the same way, and what a kind becomes is a fact about the
  // journal rather than about this sheet.
  file(prompt.type, text, {
    on,
    tagIds,
    routineId: prompt.routineId,
    mealKind: prompt.mealKind,
  });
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
        placeholderTextColor={color.inkSoft}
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
    backgroundColor: color.surface,
    zIndex: 60,
  },

  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  greeting: { color: color.inkSoft },
  dismiss: { ...type.eyebrow, color: color.inkSoft },

  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 24 },

  // One question and its answer. The rule sits on top of every block but the
  // first, so the page reads as a list rather than a run of boxes.
  block: { paddingTop: 32, paddingBottom: 8 },
  blockRule: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },

  when: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  stepArrow: { ...type.body, fontSize: 22, lineHeight: 24, color: color.inkSoft },
  stepArrowOff: { color: color.line },
  caughtUp: { ...type.small, color: color.inkFaint, paddingVertical: 24 },
  questionClosed: { color: color.inkSoft },
  blockAnswered: {
    ...type.small,
    fontSize: 12,
    color: color.secondary,
    fontFamily: font.semibold,
  },
  scales: { gap: 18 },
  blockSkipped: {
    ...type.small,
    fontSize: 12,
    color: color.inkFaint,
    fontFamily: font.semibold,
  },
  question: { ...type.h2 },
  hint: { ...type.body, color: color.inkSoft, marginTop: 10 },

  answer: { marginTop: 20 },
  resolved: { ...type.eyebrow, color: color.inkSoft },
  input: {
    fontSize: 20,
    lineHeight: 28,
    color: color.ink,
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
  noneText: { ...type.small, fontFamily: font.semibold, color: color.inkSoft },
  // Kept quiet on purpose: it is offered under every question, and anything
  // louder would read as part of the question rather than as a way out to one
  // side of it.
  placeAside: { marginTop: 4 },
  placeToggle: { alignSelf: 'flex-start', paddingVertical: 6 },
  placeToggleText: { ...type.small, fontFamily: font.semibold, color: color.inkFaint },
  placeBody: {
    marginTop: 8,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
  },

  skip: { paddingHorizontal: 10, paddingVertical: 6 },
  skipPressed: { opacity: 0.6 },
  skipText: { ...type.small, fontFamily: font.semibold, color: color.inkFaint },

  aside: { marginTop: 24 },
  asideLabel: { ...type.eyebrow, color: color.inkSoft, marginBottom: 12 },

  numRow: { flexDirection: 'row', borderWidth: hairline.borderWidth, borderColor: color.line },
  numDivider: { width: hairline.borderWidth, backgroundColor: color.line },
  numField: { flex: 1, paddingHorizontal: 16, paddingVertical: 12 },
  numLabel: { ...type.eyebrow, color: color.inkSoft },
  numInput: { ...type.metric, padding: 0, marginTop: 4 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  tagOn: { backgroundColor: color.primary, borderColor: color.primary },
  tagText: { ...type.eyebrow, color: color.inkSoft },
  tagTextOn: { color: color.onAccent },

  pairRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  primary: {
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryText: { ...type.button, color: color.onAccent },
  // `ghost` is half of the follow-up's two-up row, hence the flex; the footer's
  // way out is full width in a column, where that flex would fight the layout.
  ghost: {
    flex: 1,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
  },
  ghostText: { ...type.button, color: color.ink },

  stop: {
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    paddingVertical: 14,
    alignItems: 'center',
  },
  // Quieter than Done: a way out that is easy to find and hard to hit by
  // accident, which is the whole difference between the two.
  stopText: { ...type.button, color: color.inkSoft },

  yesNoRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  yesNoBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surface,
  },
  yesNoBtnSelected: {
    borderColor: color.primary,
    backgroundColor: color.primaryFixed,
    borderWidth: 2,
  },
  yesNoBtnText: { ...type.button, fontSize: 15, color: color.ink },
  yesNoBtnTextSelected: { color: color.primaryInk, fontFamily: font.bold },

  ratingSection: { marginBottom: 14 },
  ratingRow: { flexDirection: 'row', gap: 8 },
  ratingBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surface,
  },
  ratingBtnActive: {
    borderColor: color.primary,
    backgroundColor: color.primaryFixed,
    borderWidth: 2,
  },
  ratingBtnText: { ...type.button, fontSize: 14, color: color.ink },
  ratingBtnTextActive: { color: color.primaryInk, fontFamily: font.bold },

  optionsSection: { marginBottom: 14 },
  optionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionChip: {
    // A row, now that a choice can carry a glyph as well as its words: the
    // default column would stack the face above the label.
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
  optionChipActive: {
    borderColor: color.primary,
    backgroundColor: color.primaryFixed,
    borderWidth: 1.5,
  },
  /** The glyph on a choice — see `Ask.optionEmoji`. */
  optionChipGlyph: { fontSize: 14, marginRight: 5 },
  optionChipText: { ...type.small, fontSize: 13, color: color.ink },
  optionChipTextActive: { color: color.primaryInk, fontFamily: font.semibold },

  foot: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 12,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  footNote: { ...type.small, color: color.inkSoft },
});
