import { AfterFiling } from './AfterFiling';
import { EntryFiling } from './EntryFiling';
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
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheet } from './BottomSheet';
import { PullToClose } from './PullToClose';
import { sleepSaid } from '../lib/assistant';
import { useKeyboardHeight } from './useKeyboardHeight';
import { CHECK_IN_STATUS_ICON } from '../lib/checkInStatus';
import { dayAt, dayKey, minutesOfDay, rowDate, todayLabel } from '../lib/date';
import { NewPlace } from './NewPlace';
import { PLACES_SUPPORTED } from '../places';
import { Prompt, promptsFor, skippedId, SLOT_GREETING, slotOf } from '../lib/prompts';
import { cancelFollowUp } from '../notify';
import { actions, feelFor, useStore } from '../store';
import { color, font, hairline, layout, radius, space, TRANSITION_MS, type } from '../theme';
import { WhenWasThis, type Moment } from './WhenWasThis';
import {
  ENERGY_FACES,
  ENERGY_WORDS,
  MOOD_FACES,
  MOOD_WORDS,
  type DayFeel,
  type AskResponseFormat,
  type EntryType,
} from '../types';
import { ActionPill } from './ActionPill';
import { FeelScale } from './FeelScale';
import { ENERGY_ANSWER_FACES, energyAnswer } from '../lib/energy';
import { ConnectHealth } from './ConnectHealth';
import { fileEntry as file } from '../lib/fileEntry';
import { isFiled } from '../lib/filing';
import { PillRow } from './PillRow';
import { TickGlyph } from './TickGlyph';
import { VoiceField } from './VoiceField';

type Props = {
  prompts: Prompt[];
  /** Inbox row the reader chose, brought open above the rest. */
  focusPromptId?: string;
  /** Done: the answers are filed, and this slot's check-in has run. */
  onDone: () => void;
  /** Not now, and the hardware back button: nothing more today. */
  onDismiss: () => void;
  /**
   * Stop asking: no check-in opens on its own again until Account says so.
   * Absent where there is nothing to stop — a preview.
   */
  onStopAsking?: () => void;
  /**
   * Asks without keeping anything — the Questions screen's preview.
   *
   * The page itself, not a picture of it, so what the writer sees is what the
   * reader will be asked: the same answer shapes, the same follow-ups opening
   * on Yes, the same steps. Everything that would write is held on the page
   * instead — the scales move on a copy of the day's feel, Done files nothing,
   * and the day arrows go, since other days are the journal's real questions
   * rather than this one. The "save where I am" aside goes too: it would make a
   * real place, and a preview promises to leave the journal as it was.
   */
  preview?: boolean;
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
  mood?: number;
  energy?: number;
  rating?: number;
  yesno?: 'yes' | 'no';
  chosenOptions?: string[];
  /** When the answer is filed at, once the reader has said — see `missedAt`. */
  when?: Moment;
};

const EMPTY: Draft = { text: '', total: '', deep: '', tags: [], tagIds: [] };

/**
 * The moment a missed question was asked for, or null for one that is not.
 *
 * Missed the way the day rail means it: its minute has come and gone — any
 * minute on a day before today. That is the question somebody answers late,
 * and the one whose answer used to be stamped with the late hour instead of
 * the hour it is about: breakfast, answered at three, filed at three.
 *
 * Only an answer the question files as its own record. A night files on the
 * night, a mood on the day's feel, and a follow-up resolves a person — none of
 * them has a moment of its own to be asked about.
 */
function missedAt(prompt: Prompt, now: Date = new Date()): Moment | null {
  if (!prompt.due || filingOf(prompt) !== 'asked') return null;
  const today = dayKey(now);
  const gone =
    prompt.due.date < today ||
    (prompt.due.date === today &&
      minutesOfDay(prompt.due.time) <= now.getHours() * 60 + now.getMinutes());
  return gone ? prompt.due : null;
}

/** The moment an answer files at: the one chosen, or the one it was asked for. */
const momentOf = (prompt: Prompt, draft: Draft): Moment | null =>
  draft.when ?? missedAt(prompt);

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
 * The check-in — what the app asks when you open it.
 *
 * One question at a time, with the answer held as a draft while the reader
 * moves through the queue. The check advances; Previous returns to the last
 * question. Optional mood and energy follow-ups are separate steps too, so a
 * second question never appears under the first one.
 *
 * Answers are drafted and filed together by Done at the bottom. A blank stays
 * unanswered; Skip refuses the current question for the rest of the day. Not now
 * walks away and takes the rest of the day with it. Stop asking turns the
 * automatic check-in off entirely, for the user who does not want to be asked
 * at all; the dashboard button still opens it, so nothing is lost by tapping.
 *
 * Follow-ups are the exception to the drafting: their three outcomes are
 * decisions rather than drafts, so they resolve where they are tapped.
 */
export function CheckIn({
  prompts,
  focusPromptId,
  onDone,
  onDismiss,
  onStopAsking,
  preview = false,
}: Props) {
  const insets = useSafeAreaInsets();
  /**
   * The tallest the sheet may grow: the screen, less the status bar, less
   * what it sits above — the keyboard when it is up, the gesture bar when not.
   *
   * The owner's call, made more than once: a small popup first, growing as
   * the answer fills in, and full screen only when what is in it needs the
   * room. It was a full-screen page from the first question, which put one
   * line of question and one line of answer at the top of an empty screen.
   * Past this the sheet stops and its middle scrolls.
   */
  const { height: viewportHeight } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  const below = keyboard || insets.bottom;
  const tallest = Math.max(viewportHeight - below - insets.top - space(1.5), 240);
  const state = useStore();
  const [drafts, setDrafts] = React.useState<Record<string, Draft>>({});
  /** The day's feel as a preview moves it — never the journal's. See `preview`. */
  const [previewFeel, setPreviewFeel] = React.useState<DayFeel>({});
  // Follow-ups act on tap. Their id lands here and the row collapses to what
  // was chosen, so the page shows the decision rather than re-offering it.
  const [resolved, setResolved] = React.useState<Record<string, string>>({});
  /**
   * Which one question the page is asking now. The first one, to begin with;
   * the rest wait off-screen until this answer is finished or skipped.
   */
  const [openId, setOpenId] = React.useState<string | null>(() =>
    focusPromptId && prompts.some((prompt) => prompt.id === focusPromptId)
      ? focusPromptId
      : prompts[0]?.id ?? null,
  );
  const [subQuestion, setSubQuestion] = React.useState<string | null>(null);
  /** The nil answer on offer ("Nothing", "Nobody"), drawn on the nav row — see `Answer`'s `onNothing`. */
  const [nothing, setNothing] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (focusPromptId && prompts.some((prompt) => prompt.id === focusPromptId)) {
      setOpenId(focusPromptId);
      setSubQuestion(null);
    }
  }, [focusPromptId, prompts]);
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

  const slot = slotOf(new Date(), state);
  // Today's queue was frozen by the caller when the sheet opened, so it does
  // not shift under a half-typed answer. A past day is derived here instead:
  // there is no queue to preserve, and it should reflect the journal as it is.
  const shown = back === 0 ? prompts : promptsFor(state, date);

  /** Only as far back as `markAnswered` keeps its record — see the store. */
  const canGoBack = !preview && back < 6;

  const step = React.useCallback((by: number) => {
    setBack((current) => {
      const next = Math.min(6, Math.max(0, current + by));
      return next;
    });
    setOpenId(null);
    setSubQuestion(null);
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
   * Skip is an explicit refusal, distinct from a blank answer. It advances
   * immediately; `commit` records the refusal so an `ALWAYS` question stays
   * down for the day instead of returning later.
   *
   * Declared here rather than beside its first use further down, where it sat
   * behind `if (prompts.length === 0) return null` — a hook after an early
   * return, which React counts and would have thrown over the first time the
   * queue went from empty to not.
   */
  const [skipped, setSkipped] = React.useState<Set<string>>(() => new Set());
  const skip = React.useCallback((id: string) => {
    Keyboard.dismiss();
    setSkipped((prev) => new Set(prev).add(id));
    setSubQuestion(null);
    const index = shown.findIndex((prompt) => prompt.id === id);
    const next = shown[index + 1];
    if (next) setOpenId(next.id);
  }, [shown]);

  const unskip = React.useCallback((id: string) => {
    setSkipped((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  /**
   * Files every drafted answer, then closes.
   *
   * A question is marked answered when it produced something, or when it was
   * refused with Skip. Not otherwise.
   *
   * A blank is not a refusal: it stays waiting. Skip is how the reader says
   * no for today.
   * Follow-ups are skipped here — tapping one already committed
   * it, and leaving one untouched should let it come due again.
   */
  /** Undefined on today, so every existing call site keeps its old behaviour. */
  const on = back === 0 ? undefined : date;

  const commit = React.useCallback(() => {
    if (preview) {
      leave(onDone);
      return;
    }
    for (const prompt of shown) {
      if (prompt.personId) continue;

      const draft = draftFor(prompt, drafts);
      /** Whether this question got an answer, rather than merely being shown. */
      let answered = false;

      if (prompt.type === 'sleep') {
        const hours = Number(draft.total);
        if (Number.isFinite(hours) && hours > 0) {
          actions.logSleep(hours, Math.min(Number(draft.deep) || 0, hours), on);
          // Whatever was typed or said about it, kept on the night itself.
          if (draft.text.trim()) actions.setNightAside(on ?? dayKey(), draft.text.trim());
          answered = true;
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

        const finalContent = parts.join(' · ');
        if (finalContent || draft.mood !== undefined || draft.energy !== undefined) {
          answered = true;
          // A late answer files at the moment it is about — see `missedAt`.
          const at = momentOf(prompt, draft);
          fileEntry(
            prompt,
            finalContent || (draft.mood !== undefined ? `Mood: ${draft.mood}/5` : 'Answered'),
            at ? `${at.date}T${at.time}` : on,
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
        answered = true;
      }

      if (draft.tags.length) {
        actions.addEmotions(draft.tags, on);
        answered = true;
      }

      /*
       * The mood question answers itself into the day, not into a draft.
       *
       * Its scales and its labels write straight to the day's feel the moment
       * they are touched — see `toggleFeelTag` — so there is nothing in the
       * draft to prove it was answered, and reading only the draft would
       * leave it outstanding however many times it was filled in.
       */
      if (prompt.type === 'emotion') {
        const felt = feelFor(state, date);
        if (
          felt.mood !== undefined ||
          felt.energy !== undefined ||
          (felt.tagIds?.length ?? 0) > 0
        ) {
          answered = true;
        }
      }

      // A question nobody answered and nobody refused is still waiting.
      const refused = skipped.has(prompt.id);
      if (!answered && !refused) continue;
      // Both marks, not one: the plain id is what everything asking "was this
      // dealt with" reads, and the skip mark is the extra thing `ALWAYS` needs
      // to tell a refusal from an answer. See `skippedId`.
      //
      // On the question's own day. Yesterday's breakfast opened from the rail
      // and answered this morning was marked on today, and yesterday went on
      // saying it was never answered.
      actions.markAnsweredOn(
        prompt.due?.date ?? date,
        prompt.id,
        ...(refused ? [skippedId(prompt.id)] : []),
      );
    }
    leave(onDone);
  }, [date, drafts, leave, on, onDone, preview, shown, skipped, state]);

  /** One question is on screen; the check keeps its draft and opens the next. */
  const advance = React.useCallback((id: string) => {
    Keyboard.dismiss();
    const index = shown.findIndex((prompt) => prompt.id === id);
    const next = shown[index + 1];
    setSubQuestion(null);
    if (next) setOpenId(next.id);
    else commit();
  }, [commit, shown]);

  if (prompts.length === 0) return null;

  const feel = preview ? previewFeel : feelFor(state, date);
  /** Where a scale's answer goes: onto the day, or in a preview onto the page's copy. */
  const setFeel = (part: DayFeel) =>
    preview ? setPreviewFeel((had) => ({ ...had, ...part })) : actions.setFeel(date, part);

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
            : hasAnswer(p, draftFor(p, drafts)),
      )
      .map((p) => p.id),
  );
  const answered = answeredIds.size;
  const activeIndex = Math.max(0, shown.findIndex((prompt) => prompt.id === openId));
  const activePrompt = shown[activeIndex];
  /**
   * The day the question on screen files on, where "When was this?" put it
   * somewhere other than the page's own day — yesterday's breakfast, opened
   * from the rail this morning. The header names the day answers land on, and
   * was naming today over an answer about to be filed on yesterday.
   */
  const landsOn = activePrompt ? momentOf(activePrompt, draftFor(activePrompt, drafts))?.date : undefined;
  const elsewhere = landsOn && landsOn !== date ? landsOn : undefined;

  return (
    <BottomSheet
      embedded
      showScrim
      layer={60}
      // A pull on the grip or a tap outside closes it, as Not now does — the
      // owner's call, 30 Sep: a sheet that looks pullable has to be.
      onClose={() => leave(onDismiss)}
      sheetStyle={{
        maxHeight: tallest,
        marginBottom: below,
        opacity: enter,
        transform: [
          { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
        ],
      }}
    >
      {/* The header pulls the sheet away too, not only the grip above it:
          a thumb reaching to swipe down lands on this strip. */}
      <PullToClose onClose={() => leave(onDismiss)}>
      <View style={styles.head}>
        {/* The greeting says when you are being asked; the date says which day
            the answers land on. Without it "How did you sleep?" at 00:30 and
            the same question at 08:00 are indistinguishable, and both file to
            a day the sheet never named. */}
        <View style={styles.when}>
          {!preview && (
            <Pressable
              onPress={() => step(1)}
              disabled={!canGoBack}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="The day before"
            >
              <Text style={[styles.stepArrow, !canGoBack && styles.stepArrowOff]}>‹</Text>
            </Pressable>
          )}
          <Text style={[type.eyebrow, styles.greeting]}>
            {preview
              ? 'Preview · nothing is kept'
              : elsewhere
                ? `Filling in · ${rowDate(elsewhere)}`
                : back === 0
                  ? `${SLOT_GREETING[slot]} · ${todayLabel()}`
                  : `Filling in · ${rowDate(date)}`}
          </Text>
          {!preview && (
            <Pressable
              onPress={() => step(-1)}
              disabled={back === 0}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="The day after"
            >
              <Text style={[styles.stepArrow, back === 0 && styles.stepArrowOff]}>›</Text>
            </Pressable>
          )}
        </View>
        {/* In a preview this is only a way out: "Not now" also means nothing
            more today, which a preview has no business deciding. */}
        <Pressable
          onPress={() => leave(onDismiss)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={preview ? 'Close the preview' : 'Not now'}
          accessibilityHint={
            preview ? undefined : 'Closes the check-in and stops it opening again today'
          }
        >
          <Text style={styles.dismiss}>{preview ? 'Close' : 'Not now'}</Text>
        </Pressable>
      </View>
      </PullToClose>

      <ScrollView
        {...(preview ? {} : swipe.panHandlers)}
        testID="check-in-body"
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {shown.length === 0 && (
          <Text style={styles.caughtUp}>Nothing left unanswered on this day.</Text>
        )}

        {activePrompt && (() => {
          const prompt = activePrompt;
          const filing = filingOf(prompt);
          const advanceLabel = activeIndex < shown.length - 1 ? 'Next question' : 'Save answer';
          return (
            <View key={prompt.id} style={styles.block}>
              {/* The open question's filing, above the question itself. A mood
                  is filed here, on the day; anything else arrives filed the way
                  its question is, and is shown rather than chosen. */}
              {filing === 'feel' && (
                <EntryFiling tagIds={feel.tagIds ?? []} onChange={(tagIds) => setFeel({ tagIds })} />
              )}
              {filing === 'asked' && (
                <EntryFiling
                  tagIds={draftFor(prompt, drafts).tagIds}
                  editing={false}
                  onChange={(tagIds) => patch(prompt, { tagIds })}
                />
              )}

              {/* Faded until it is filed — only where there is filing to do. */}
              <AfterFiling filed={filing !== 'feel' || isFiled(state, feel.tagIds ?? [])}>
              <Text style={styles.question}>{subQuestion ?? prompt.question}</Text>

              {prompt.hint && (
                <Text style={styles.hint} numberOfLines={3}>
                  {prompt.hint}
                </Text>
              )}

              {!skipped.has(prompt.id) && (() => {
                const asked = missedAt(prompt);
                return asked ? (
                  <WhenWasThis
                    asked={asked}
                    value={momentOf(prompt, draftFor(prompt, drafts)) ?? asked}
                    onChange={(when) => patch(prompt, { when })}
                  />
                ) : null;
              })()}

              {!skipped.has(prompt.id) ? (
                <Answer
                  prompt={prompt}
                  state={state}
                  draft={draftFor(prompt, drafts)}
                  onChange={(part) => patch(prompt, part)}
                  resolution={resolved[prompt.id]}
                  onResolve={(label) => setResolved((prev) => ({ ...prev, [prompt.id]: label }))}
                  onAdvance={() => advance(prompt.id)}
                  advanceLabel={advanceLabel}
                  onStageChange={setSubQuestion}
                  onNothing={setNothing}
                  feel={feel}
                  onFeel={setFeel}
                  preview={preview}
                />
              ) : (
                <Text style={styles.blockSkipped}>Skipped for today</Text>
              )}
              <View style={styles.questionNav}>
                {activeIndex > 0 ? (
                  <Pressable
                    onPress={() => {
                      Keyboard.dismiss();
                      setSubQuestion(null);
                      setOpenId(shown[activeIndex - 1].id);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Previous question"
                    style={({ pressed }) => [styles.navTextButton, pressed && styles.skipPressed]}
                  >
                    <Text style={styles.navText}>Previous</Text>
                  </Pressable>
                ) : <View style={styles.navSpacer} />}
                <View style={styles.navEnd}>
                  {/* An answer, not a skip. It writes the word into the draft,
                      which is what makes it count in the footer and get filed
                      at Done — wired to onSkip it was a second Skip button
                      wearing the word Nothing. On this line rather than one of
                      its own: three rows of small controls under one answer
                      was the owner's "too much space", 30 Sep. */}
                  {nothing && !skipped.has(prompt.id) && (
                    <Pressable
                      onPress={() => patch(prompt, { text: nothing })}
                      accessibilityRole="button"
                      accessibilityLabel={`Answer: ${nothing}`}
                      hitSlop={8}
                      style={({ pressed }) => [styles.none, pressed && styles.skipPressed]}
                    >
                      <Text style={styles.noneText}>{nothing}</Text>
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => skipped.has(prompt.id) ? unskip(prompt.id) : skip(prompt.id)}
                    accessibilityRole="button"
                    accessibilityLabel={skipped.has(prompt.id) ? 'Return to this question' : 'Skip this question for today'}
                    style={({ pressed }) => [styles.navTextButton, pressed && styles.skipPressed]}
                  >
                    <Text style={styles.navText}>{skipped.has(prompt.id) ? 'Answer' : 'Skip'}</Text>
                  </Pressable>
                </View>
              </View>
              </AfterFiling>
            </View>
          );
        })()}
      </ScrollView>

      <View style={styles.foot}>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="Check-in progress"
          accessibilityValue={{ min: 0, max: shown.length, now: answered }}
          style={styles.progressTrack}
        >
          <View
            style={[
              styles.progressFill,
              { width: `${shown.length ? Math.round((answered / shown.length) * 100) : 0}%` },
            ]}
          />
        </View>
        <Text style={styles.footNote}>
          {CHECK_IN_STATUS_ICON.answered} {activePrompt ? activeIndex + 1 : 0} of {shown.length} · {answered} answered
        </Text>
        {/* The same solid tick every sheet finishes on — see `ActionPill`. */}
        <PillRow style={styles.footPills}>
          <ActionPill onPress={commit} accessibilityLabel="Done" />
        </PillRow>
        {/* The way out for someone who does not want a check-in at all, rather
            than not this one. Plainly labelled and plainly reversible — the
            toast on the way out says where it lives now. */}
        {onStopAsking && (
          <Pressable
            style={styles.stop}
            onPress={() => leave(onStopAsking)}
            accessibilityRole="button"
            accessibilityLabel="Stop asking me these questions"
            accessibilityHint="Turns off the automatic check-in. You can turn it back on in Account"
          >
            <Text style={styles.stopText}>Stop asking me these</Text>
          </Pressable>
        )}
      </View>
    </BottomSheet>
  );
}

/**
 * What filing an open question shows above itself.
 *
 * `feel` is a mood, filed on the day and chosen here; `asked` is any other
 * answer, which files the way its question does and only shows it. A due
 * follow-up and a night file nothing of their own, so they show none.
 */
function filingOf(prompt: Prompt): 'feel' | 'asked' | null {
  if (prompt.type === 'emotion') return 'feel';
  if (prompt.type === 'sleep' || (prompt.type === 'person' && prompt.personId)) return null;
  return 'asked';
}

/** Whether a draft holds anything worth filing — drives the footer count. */
function hasAnswer(prompt: Prompt, draft: Draft): boolean {
  if (draft.tags.length > 0) return true;
  if (prompt.type === 'sleep') return Number(draft.total) > 0;
  if (draft.mood !== undefined || draft.energy !== undefined) return true;
  if (draft.rating !== undefined) return true;
  if (draft.yesno !== undefined) return true;
  if (draft.chosenOptions && draft.chosenOptions.length > 0) return true;
  return draft.text.trim().length > 0;
}

/**
 * The answer in words: a status circle, the field with its microphone, and
 * the check that keeps it and moves on — typed and said at once (RULES §2,
 * "Ask one question at a time"). Every question that takes words uses it,
 * the sleep question included.
 */
function WordsRow({
  value,
  answered,
  placeholder,
  onChange,
  advanceLabel,
  onAdvance,
}: {
  value: string;
  /** Whether the question has an answer yet, for the circle. */
  answered: boolean;
  placeholder: string;
  onChange: (text: string) => void;
  advanceLabel: string;
  onAdvance: () => void;
}) {
  return (
    <View style={styles.inputRow}>
      <View style={[styles.inputMarker, answered && styles.inputMarkerOn]}>
        {answered && <TickGlyph size={14} tint={color.onAccent} weight={2.5} />}
      </View>
      <VoiceField
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.inkSoft}
        multiline
        style={[styles.input, styles.inputField]}
        rowStyle={styles.answerVoiceField}
      />
      <AdvanceButton label={advanceLabel} onPress={onAdvance} />
    </View>
  );
}

/** A compact keep-and-continue control, beside the answer it belongs to. */
function AdvanceButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.advanceButton, pressed && styles.skipPressed]}
    >
      <TickGlyph tint={color.onAccent} />
    </Pressable>
  );
}

/** The answer to the one question currently on screen. */
function Answer({
  prompt,
  state,
  draft,
  onChange,
  resolution,
  onResolve,
  onAdvance,
  advanceLabel,
  onStageChange,
  onNothing,
  feel,
  onFeel,
  preview,
}: {
  prompt: Prompt;
  state: ReturnType<typeof useStore>;
  draft: Draft;
  onChange: (part: Partial<Draft>) => void;
  resolution?: string;
  onResolve: (label: string) => void;
  onAdvance: () => void;
  advanceLabel: string;
  onStageChange: (question: string | null) => void;
  /**
   * The nil answer this question offers while its words are still empty, or
   * null — for the page to draw on its nav row beside Skip.
   */
  onNothing: (word: string | null) => void;
  feel: DayFeel;
  /** The scales write straight to the day being filled in — or a preview's copy. */
  onFeel: (part: DayFeel) => void;
  /** Asking without keeping — see `CheckIn`'s `preview`. */
  preview: boolean;
}) {
  /** Which step of a question flow is being answered now. */
  const [activeFlowIdx, setActiveFlowIdx] = React.useState(0);
  type AnswerStage = 'answer' | 'mood' | 'energy' | 'rested';
  const stages: AnswerStage[] = prompt.type === 'emotion'
    ? ['mood', 'energy']
    : prompt.type === 'sleep'
      ? ['answer', ...(prompt.withEmotion ? ['rested' as const] : [])]
      : ['answer', ...(prompt.withEmotion ? ['mood' as const] : []), ...(prompt.withEnergy ? ['energy' as const] : [])];
  const [activeStageIndex, setActiveStageIndex] = React.useState(0);
  const activeStage = stages[activeStageIndex] ?? stages[0];
  const stageTitle = activeStage === 'mood'
    ? prompt.type === 'emotion' ? null : 'And how did it sit?'
    : activeStage === 'energy' ? 'Energy level'
      : activeStage === 'rested' ? 'And how rested?'
        : null;
  React.useEffect(() => onStageChange(stageTitle), [onStageChange, stageTitle]);
  const continueAnswer = () => {
    Keyboard.dismiss();
    if (activeStageIndex < stages.length - 1) setActiveStageIndex((index) => index + 1);
    else onAdvance();
  };
  const stepLabel = activeStageIndex < stages.length - 1 ? 'Next question' : advanceLabel;

  // Offered only on the words step of an ordinary question: a due follow-up
  // answers with its three outcomes, and a scale step with its faces.
  const nothing =
    activeStage === 'answer' && !(prompt.type === 'person' && prompt.personId) && !draft.text.trim()
      ? NO_ANSWER[prompt.type] ?? null
      : null;
  React.useEffect(() => {
    onNothing(nothing);
    return () => onNothing(null);
  }, [onNothing, nothing]);

  // â”€â”€ a due follow-up: three plain outcomes, committed on tap â”€â”€
  if (prompt.type === 'person' && prompt.personId) {
    if (resolution) {
      return (
        <View style={styles.answer}>
          <Text style={styles.resolved}>{resolution}</Text>
          <View style={styles.answerAdvance}><AdvanceButton label={advanceLabel} onPress={onAdvance} /></View>
        </View>
      );
    }

    const person = state.people.find((p) => p.id === prompt.personId);
    // A preview shows the outcome and keeps it on the page, like every other answer.
    const close = (followedUp: boolean, label: string) => {
      if (!preview) {
        if (person) {
          void cancelFollowUp(person.reminderId);
          actions.closeFollowUp(person.id, followedUp);
        }
        actions.markAnswered(prompt.id);
      }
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
              if (!preview) {
                if (person) {
                  void cancelFollowUp(person.reminderId);
                  actions.snoozeFollowUp(person.id);
                }
                actions.markAnswered(prompt.id);
              }
              onResolve('Reminding you later');
            }}
          >
            <Text style={styles.ghostText}>Remind me later</Text>
          </Pressable>
          <Pressable style={styles.ghost} onPress={() => close(false, 'Let go')}>
            <Text style={styles.ghostText}>Let it go</Text>
          </Pressable>
        </View>
        <View style={styles.answerAdvance}><AdvanceButton label={advanceLabel} onPress={onAdvance} /></View>
      </View>
    );
  }

  // â”€â”€ sleep: two numbers, the same fields the capture sheet uses â”€â”€
  if (prompt.type === 'sleep') {
    if (activeStage === 'rested') {
      return (
        <View style={styles.answer}>
          <FeelScale
            label="Energy"
            faces={ENERGY_FACES}
            words={ENERGY_WORDS}
            value={draft.energy ?? feel.energy}
            onChange={(energy) => {
              onChange({ energy });
              onFeel({ energy });
            }}
          />
          <View style={styles.answerAdvance}><AdvanceButton label={stepLabel} onPress={continueAnswer} /></View>
        </View>
      );
    }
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
          <NumField
            label="Deep"
            value={draft.deep}
            onChange={(deep) => onChange({ deep })}
            placeholder="2.0"
          />
        </View>
        {/* Typed or said, both at once: the words row has its microphone, and
            a night said in words — "seven and a half hours, two deep" — fills
            whichever box is still empty. A number typed in a box is never
            overwritten by what was said. */}
        <WordsRow
          value={draft.text}
          answered={hasAnswer(prompt, draft)}
          placeholder="Or say it: 7½ hours, 2 deep…"
          onChange={(text) => {
            const said = sleepSaid(text);
            onChange({
              text,
              ...(!draft.total.trim() && said.total !== undefined ? { total: String(said.total) } : {}),
              ...(!draft.deep.trim() && said.deep !== undefined ? { deep: String(said.deep) } : {}),
            });
          }}
          advanceLabel={stepLabel}
          onAdvance={continueAnswer}
        />
      </View>
    );
  }

  // â”€â”€ mood: two scales of five â”€â”€
  if (prompt.type === 'emotion') {
    return (
      <View style={styles.answer}>
        {activeStage === 'mood' ? (
          <FeelScale
            label="Mood"
            faces={MOOD_FACES}
            words={MOOD_WORDS}
            value={draft.mood ?? feel.mood}
            onChange={(mood) => {
              onChange({ mood });
              onFeel({ mood });
            }}
          />
        ) : (
          <FeelScale
            label="Energy"
            faces={ENERGY_FACES}
            words={ENERGY_WORDS}
            value={draft.energy ?? feel.energy}
            onChange={(energy) => {
              onChange({ energy });
              onFeel({ energy });
            }}
          />
        )}
        <View style={styles.answerAdvance}><AdvanceButton label={stepLabel} onPress={continueAnswer} /></View>
      </View>
    );
  }

  if (activeStage === 'mood') {
    return (
      <View style={styles.answer}>
        <FeelScale
          label="Mood"
          faces={MOOD_FACES}
          words={MOOD_WORDS}
          value={draft.mood ?? feel.mood}
          onChange={(mood) => {
            onChange({ mood });
            onFeel({ mood });
          }}
        />
        <View style={styles.answerAdvance}><AdvanceButton label={stepLabel} onPress={continueAnswer} /></View>
      </View>
    );
  }
  if (activeStage === 'energy') {
    return (
      <View style={styles.answer}>
        <FeelScale
          label="Energy"
          faces={ENERGY_FACES}
          words={ENERGY_WORDS}
          value={draft.energy ?? feel.energy}
          onChange={(energy) => {
            onChange({ energy });
            onFeel({ energy });
          }}
        />
        <View style={styles.answerAdvance}><AdvanceButton label={stepLabel} onPress={continueAnswer} /></View>
      </View>
    );
  }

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
  const flowSteps = prompt.flowMode === 'flow' ? prompt.flowSteps ?? [] : [];
  const visibleFlowIndices = flowSteps.flatMap((step, index) => {
    const condition = step.condition ?? 'always';
    const visible = condition === 'always'
      || (condition === 'if_yes' && draft.yesno === 'yes')
      || (condition === 'if_no' && draft.yesno === 'no')
      || !!draft.chosenOptions?.includes(condition);
    return visible && step.question.trim() ? [index] : [];
  });
  const flowPosition = Math.min(activeFlowIdx, Math.max(0, visibleFlowIndices.length - 1));
  const currentFlowIndex = visibleFlowIndices[flowPosition];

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
              onFeel({ energy });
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

      {/* One visible follow-up at a time; other steps stay out of the way. */}
      {flowSteps.length > 0 && visibleFlowIndices.length > 0 && (
        <View style={{ gap: 10, marginBottom: 12 }}>
          {flowSteps.map((step, idx) => {
            const cond = step.condition ?? 'always';
            let shouldShow = false;
            if (cond === 'always') shouldShow = true;
            else if (cond === 'if_yes' && draft.yesno === 'yes') shouldShow = true;
            else if (cond === 'if_no' && draft.yesno === 'no') shouldShow = true;
            else if (draft.chosenOptions?.includes(cond)) shouldShow = true;

            if (!shouldShow || !step.question.trim() || idx !== currentFlowIndex) return null;

            const isCurrent = true;

            return (
              <Pressable
                key={step.id || String(idx)}
                onPress={() => setActiveFlowIdx(flowPosition)}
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
                        setActiveFlowIdx(flowPosition);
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
                        setActiveFlowIdx(flowPosition);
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
                          setActiveFlowIdx(flowPosition);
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
                          setActiveFlowIdx(flowPosition);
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
          {visibleFlowIndices.length > 1 && (
            <View style={styles.flowNav}>
              <Pressable
                onPress={() => setActiveFlowIdx(Math.max(0, flowPosition - 1))}
                disabled={flowPosition === 0}
                accessibilityRole="button"
                accessibilityLabel="Previous follow-up"
                style={({ pressed }) => [styles.navTextButton, pressed && styles.skipPressed]}
              >
                <Text style={[styles.navText, flowPosition === 0 && styles.flowNavOff]}>Previous</Text>
              </Pressable>
              <Text style={styles.flowCount}>{flowPosition + 1} of {visibleFlowIndices.length}</Text>
              <Pressable
                onPress={() => setActiveFlowIdx(Math.min(visibleFlowIndices.length - 1, flowPosition + 1))}
                disabled={flowPosition >= visibleFlowIndices.length - 1}
                accessibilityRole="button"
                accessibilityLabel="Next follow-up"
                style={({ pressed }) => [styles.navTextButton, pressed && styles.skipPressed]}
              >
                <Text style={[styles.navText, flowPosition >= visibleFlowIndices.length - 1 && styles.flowNavOff]}>Next</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}

      {/* Freeform text input */}
      <WordsRow
        value={draft.text}
        answered={hasAnswer(prompt, draft)}
        placeholder={
          hasYesNo
            ? 'Add details (optional)...'
            : hasRating
              ? 'Notes about this rating...'
              : 'Write or speak your answer...'
        }
        onChange={(text) => onChange({ text })}
        advanceLabel={stepLabel}
        onAdvance={continueAnswer}
      />

      {!preview && <PlaceAside />}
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
 * that was already going to be applied — and a record wearing the same label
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
        // Faint, so the example cannot be read as a value already entered.
        placeholderTextColor={color.inkFaint}
        keyboardType="decimal-pad"
        accessibilityLabel={`${label}, in hours`}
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
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.pageGutter,
    paddingBottom: layout.controlGap,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  greeting: { color: color.inkSoft },
  dismiss: { ...type.eyebrow, color: color.inkSoft },

  /**
   * As tall as the question and its answer, and no taller — the sheet grows
   * with it, and only once it reaches `tallest` does this give way and scroll.
   */
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { paddingHorizontal: layout.pageGutter, paddingBottom: layout.sectionGap },

  block: { paddingTop: layout.sectionGap, paddingBottom: space(1) },

  when: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  stepArrow: { ...type.body, fontSize: 22, lineHeight: 24, color: color.inkSoft },
  stepArrowOff: { color: color.line },
  caughtUp: { ...type.small, color: color.inkFaint, paddingVertical: 24 },
  blockSkipped: {
    ...type.small,
    fontSize: 12,
    color: color.inkFaint,
    fontFamily: font.semibold,
  },
  question: { ...type.h2 },
  hint: { ...type.body, color: color.inkSoft, marginTop: layout.controlGap },

  answer: { marginTop: layout.sectionGap },
  resolved: { ...type.eyebrow, color: color.inkSoft },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  input: {
    ...type.body,
    color: color.ink,
    padding: 0,
    minHeight: 40,
    textAlignVertical: 'center',
  },
  inputField: { flex: 1, minWidth: 0 },
  answerVoiceField: { flex: 1, minWidth: 0 },
  inputMarker: {
    width: 20,
    height: 20,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.inkFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputMarkerOn: { backgroundColor: color.primary, borderColor: color.primary },
  advanceButton: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: color.primaryStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  answerAdvance: { alignItems: 'flex-end', marginTop: 16 },
  questionNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space(1),
  },
  /** Nothing and Skip, together at the end of the nav row. */
  navEnd: { flexDirection: 'row', alignItems: 'center', gap: layout.controlGap },
  flowNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  flowCount: { ...type.small, color: color.inkFaint },
  flowNavOff: { color: color.inkFaint },
  navTextButton: { paddingVertical: 8, paddingHorizontal: 4 },
  navText: { ...type.small, fontFamily: font.semibold, color: color.primaryInk },
  navSpacer: { width: 52 },
  // An answer, so it gets ink rather than the faintest grey on screen.
  none: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  noneText: { ...type.small, fontFamily: font.semibold, color: color.inkSoft },
  // Kept quiet: saving a place is secondary to the answer being written.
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

  skipPressed: { opacity: 0.6 },

  asideLabel: { ...type.eyebrow, color: color.inkSoft, marginBottom: 12 },

  numRow: { flexDirection: 'row', gap: layout.controlGap, marginBottom: layout.controlGap },
  /**
   * Each number in a box of its own, on the sunken ground a field wears, so
   * it reads as somewhere to type. They were two cells of one bordered table
   * with the example in the ink of a value, and read as a night already
   * filled in (30 Sep).
   */
  numField: {
    flex: 1,
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    borderRadius: radius.lg,
    ...hairline,
    backgroundColor: color.sunken,
  },
  numLabel: { ...type.eyebrow, color: color.inkSoft },
  numInput: { ...type.metricSm, padding: 0, marginTop: space(1), color: color.ink },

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

  /** The pills sit in the footer's own column, which already spaces them. */
  footPills: { paddingTop: 0 },
  stop: { alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 12 },
  // Quieter than Done: a way out that is easy to find and hard to hit by
  // accident, which is the whole difference between the two.
  stopText: { ...type.small, color: color.inkSoft },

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
    paddingHorizontal: layout.pageGutter,
    paddingTop: layout.controlGap,
    paddingBottom: layout.pageTop,
    gap: layout.controlGap,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  progressTrack: {
    height: space(1),
    overflow: 'hidden',
    borderRadius: radius.full,
    backgroundColor: color.sunken,
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.full,
    backgroundColor: color.primary,
  },
  footNote: { ...type.small, color: color.inkSoft },
});
