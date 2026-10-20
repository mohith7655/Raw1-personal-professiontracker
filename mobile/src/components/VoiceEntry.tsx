import { RecordingPresets, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import React from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { extractEntries, summariseMeeting, transcribe } from '../ai';
import { describe, MAX_MEETING_TEXT, restamp, spokenAs, type SpokenEntry } from '../lib/extract';
import { whyUnheard, type Unheard } from '../lib/heard';
import { dayKey } from '../lib/date';
import { earlyLabel, owedLabel } from '../lib/deadline';
import {
  headingOf,
  meetingOf,
  worthSummarising,
  type MeetingSummary,
  type Version,
} from '../lib/summary';
import { armDeadline, armFollowUp } from '../notify';
import { OWEABLE } from '../lib/fileEntry';
import { filingDone, makeLabel } from '../lib/filing';
import { actions, useStore } from '../store';
import { color, font, hairline, layout, radius, TRANSITION_MS, type } from '../theme';
import {
  categoriesOf,
  PRIORITY_LABEL,
  repeatLabel,
  ENERGY_FACES,
  ENERGY_WORDS,
  MOOD_FACES,
  MOOD_WORDS,
  tagsIn,
  TYPE_LABEL,
  type Dated,
  type Domain,
  type EntryType,
} from '../types';
import { closeMic, MAX_STORY_SECONDS, openMic, readClip } from '../voice';
import { ActionPill } from './ActionPill';
import { AfterFiling } from './AfterFiling';
import { DueSheet } from './DueSheet';
import { FeelScale } from './FeelScale';
import { FilingPicker } from './FilingPicker';
import { MicGlyph } from './MicGlyph';
import { toast } from './Toast';
import { WhenWasThis, type Moment } from './WhenWasThis';
import { VoiceField } from './VoiceField';

type Phase =
  /**
   * Open, with a field to type in and a microphone to press. Nothing is
   * listening.
   *
   * This is where the sheet starts now. It used to start at `arming` — the
   * recorder opening by itself on mount, on the reasoning that pressing the
   * capture button *was* the consent to speak. That reasoning held while the
   * only way here was a deliberate reach for the microphone; it stopped
   * holding the moment a kind could be picked from a dial, or a question
   * answered from the ring, and it was never true for somebody who simply
   * wanted to write a sentence. A screen that is already recording is a
   * screen you have to escape.
   */
  | 'idle'
  | 'arming'
  | 'recording'
  | 'transcribing'
  | 'sorting'
  /** A spoken meeting, being given a heading — see `lib/summary`. */
  | 'summarising'
  /** The two versions of that meeting, waiting to be chosen between. */
  | 'review'
  | 'saved'
  /** Mic refused or unavailable — the only state with nothing to show for it. */
  | 'blocked';

/** The meeting held back for a decision: both versions of it, and its slot. */
type Review = { summary: MeetingSummary; at: { date: string; time: string } };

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
    /** Labels chosen on the dial before speaking — see `DialSettings.holdTagIds`. */
    tagIds?: string[];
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

  const [phase, setPhase] = React.useState<Phase>('idle');
  /** What has been typed, and what a finished clip is appended to. */
  const [words, setWords] = React.useState('');
  const [saved, setSaved] = React.useState<SpokenEntry[]>([]);
  const [transcript, setTranscript] = React.useState('');
  const [review, setReview] = React.useState<Review | null>(null);
  /** Which version files. The summary leads, because it is why you are asked. */
  const [version, setVersion] = React.useState<Version>('summary');

  // ── where a reviewed meeting files ────────────────────────────────────
  // Only the review step asks. Everywhere else the dial has already answered
  // it, or nobody has been given a chance to — and a capture that promises
  // speaking is enough cannot end in a form for the sake of one.
  const store = useStore();
  const vocabulary = React.useMemo(() => tagsIn(store.tags, 'question'), [store.tags]);
  const categories = React.useMemo(() => categoriesOf(vocabulary), [vocabulary]);
  const offered = React.useMemo(() => {
    const heads = new Set(categories.map((tag) => tag.id));
    return vocabulary.filter((tag) => !heads.has(tag.id));
  }, [vocabulary, categories]);

  /**
   * Whatever was held down on the dial, split into the heading and its labels.
   *
   * The picker keeps the heading apart from the labels under it, and the dial
   * offers both in one list — so a capture that arrived already filed under
   * "Work" opens with Work chosen rather than with Work sitting in the tag row
   * as a label that is really a heading.
   */
  const [categoryId, setCategoryId] = React.useState<string | undefined>(() =>
    (intent?.tagIds ?? []).find((id) => categories.some((tag) => tag.id === id)),
  );
  const [tagIds, setTagIds] = React.useState<string[]>(() =>
    (intent?.tagIds ?? []).filter((id) => !categories.some((tag) => tag.id === id)),
  );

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
  /**
   * Opens the microphone, on a press and only on a press.
   *
   * It used to run itself on mount. The argument for that was that reaching
   * for the capture button is already the consent to speak — true of the one
   * door that existed then, and false of every door added since: a kind picked
   * off a dial, a question answered from the ring, a sheet opened to type a
   * sentence. A screen that is listening before you have decided to talk is a
   * screen you have to get out of.
   */
  const listen = React.useCallback(async () => {
    if (phase === 'recording') return;
    setPhase('arming');
    if (!(await openMic())) {
      if (alive.current) setPhase('blocked');
      return;
    }
    try {
      await recorder.prepareToRecordAsync();
      if (!alive.current) return;
      recorder.record();
      live.current = true;
      setPhase('recording');
    } catch {
      if (alive.current) setPhase('blocked');
    }
  }, [phase, recorder]);

  /**
   * Writes the entries and shows the receipt.
   *
   * Shared by the two ways out of a recording — filed straight through, or
   * filed after the meeting review — so both end on the same list of what
   * landed where. A save that outlives the screen still lands, and says so in
   * a toast: the words were spoken, and losing them to a back gesture is the
   * one outcome this screen must never have.
   */
  const file = React.useCallback((entries: SpokenEntry[], worn?: string[]) => {
    const { met, owed } = actions.saveSpoken(entries, worn?.length ? worn : undefined);
    for (const person of met) void armFollowUp(person);
    // Anything that came in with an hour on it gets its nudge armed, the same
    // as one written at the composer — see `armDeadline`.
    for (const record of owed) void armDeadline(record);

    if (alive.current) {
      setSaved(entries);
      setPhase('saved');
    } else {
      toast(`${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} saved`);
    }
  }, []);

  /**
   * Files what was typed, without the microphone ever opening.
   *
   * The same destination a spoken clip reaches, by the shorter road: the
   * splitter is what turns "about six hours, and a grain bowl at lunch" into
   * two entries, and somebody typing has already done that division themselves
   * by choosing when to stop typing.
   *
   * With no kind picked there is nothing to file it *as*, so the words go to
   * the typed sheet, which asks — see `onType`.
   */
  /** The heading and the labels under it, as one list — see `saveSpoken`. */
  const filing = React.useMemo(
    () => (categoryId ? [categoryId, ...tagIds] : tagIds),
    [categoryId, tagIds],
  );

  /**
   * A mood, as the two scales rather than as a sentence.
   *
   * The journal stopped holding a feeling as words a long time ago: it is a
   * position on each of two scales of five — see `DayFeel`. This sheet had not
   * caught up. It asked "How are you feeling?" over a text box, which is a
   * question you have to compose an answer to, and whatever you wrote could
   * not be compared with yesterday: three words on Monday and one on Tuesday
   * says nothing about which was the better day.
   *
   * Two scales rather than one because they come apart constantly — a good day
   * exhausted and a flat day full of energy are both ordinary, and one
   * question flattens them into the same middling answer.
   */
  const feeling = intent?.type === 'emotion';
  const [mood, setMood] = React.useState<number | undefined>(undefined);
  const [energy, setEnergy] = React.useState<number | undefined>(undefined);

  /**
   * When it is owed, for the kinds that can owe anything.
   *
   * A task spoken here is a task like any other, and every other way into the
   * journal lets one be dated on the way in — the composer, the edit sheet,
   * both of the assistant's loops, a template run. This was the last one that
   * could not, so a task said out loud landed undated and had to be found and
   * dated again afterwards.
   */
  const [owed, setOwed] = React.useState<Dated>({});
  const [asking, setAsking] = React.useState(false);
  const oweable = !!intent && OWEABLE.has(intent.type);

  /**
   * When the answer is filed at, for a question answered off the rail.
   *
   * It used to be filed at the point's own day and minute without a word on
   * screen, where the same question typed into the check-in asks "When was
   * this?" — see `WhenWasThis`. Asked here too, set to the same minute.
   * Not for a feeling or a night, which belong to a day and have no minute.
   *
   * Read through a ref at filing time: the words arrive after a transcription
   * and a sort, and a change made while they were on their way is the one meant.
   */
  const asksWhen = !!intent?.at && intent.type !== 'emotion' && intent.type !== 'sleep';
  const [when, setWhen] = React.useState<Moment | undefined>(intent?.at);
  const whenNow = React.useRef(when);
  whenNow.current = when;
  const momentFor = React.useCallback(
    () => (asksWhen ? whenNow.current : intent?.at),
    [asksWhen, intent],
  );

  /** Files the day's feeling, on the day the sheet was opened for. */
  const saveFeeling = React.useCallback(() => {
    if (mood === undefined && energy === undefined) return;
    actions.setFeel(intent?.at?.date ?? dayKey(), { mood, energy });
    toast('Feeling saved');
    onClose();
  }, [energy, intent, mood, onClose]);

  const saveTyped = React.useCallback(() => {
    const said = words.trim();
    if (!said) return;
    if (!intent) {
      onType(said);
      return;
    }
    const entry = spokenAs(said, intent.type, momentFor());
    if (!entry) {
      onType(said);
      return;
    }
    // The deadline rides along on the entry, which is the shape `saveSpoken`
    // takes it in — see `SpokenEntry`. Dropped by every kind that cannot owe
    // anything, because only a task and an idea carry a `Dated`.
    file([oweable ? { ...entry, ...owed } : entry], filing.length ? filing : intent.tagIds);
  }, [file, filing, intent, momentFor, onType, oweable, owed, words]);

  // ── stop, transcribe, split, file ─────────────────────────────────────
  const finish = React.useCallback(async () => {
    setPhase('transcribing');
    let words = '';
    /** Why there are no words, when there are none. */
    let unheard: Unheard | null = null;
    let broke = false;

    try {
      live.current = false;
      await recorder.stop();
      const got = await readClip(recorder.uri ?? '');
      if ('why' in got) {
        unheard = got.why;
      } else {
        const heard = await transcribe(got.clip.base64, got.clip.mime);
        if ('text' in heard) words = heard.text;
        else unheard = heard.why;
      }
    } catch {
      broke = true;
    } finally {
      await closeMic();
    }

    // Every way this ends without words used to read the same from here, and
    // "Nothing to transcribe" is only true of the last of them. A build with
    // no server, a clip that never got written, a request that never landed —
    // all of them sent people looking at a microphone that was working. See
    // `Unheard` for the whole list and what each one says.
    if (!words) {
      if (alive.current) {
        toast(broke ? 'Transcription failed' : whyUnheard(unheard ?? 'silent'));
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
      ? pick(extracted, words, intent.type, momentFor())
      : extracted;

    // Words but no entries: offline, or nothing in them the journal files.
    // Hand them to the typed sheet rather than making the user say it again.
    if (entries.length === 0) {
      if (alive.current) onType(words);
      else toast('Could not sort that — nothing saved');
      return;
    }

    /**
     * A meeting long enough to be unreadable is worth a heading first.
     *
     * The only capture that stops to ask. Everything else here is filed on the
     * way past, and that is the right trade for a sentence — but a meeting
     * spoken into the phone runs for a paragraph, and a paragraph filed whole
     * is a row of the day nobody reads back. So the model is asked for a
     * heading and a few lines, both versions are shown, and the choice is the
     * user's: see `lib/summary`.
     *
     * Only when the recording is one meeting and nothing else. A clip that
     * also held a meal and a mood is a day being filed, not a meeting being
     * written up, and stopping it to ask about one of its parts would put a
     * form in front of the fastest thing the app does.
     */
    const only = entries.length === 1 ? entries[0] : null;
    if (only?.type === 'meeting' && worthSummarising(words)) {
      if (alive.current) setPhase('summarising');
      const summary = await summariseMeeting(words);
      if (summary && alive.current) {
        setReview({ summary, at: { date: only.date, time: only.time } });
        setVersion('summary');
        setPhase('review');
        return;
      }
      // No summary — offline, unsure, or the screen is already gone. The words
      // file as spoken, which is exactly what happened before any of this.
    }

    file(entries, intent?.tagIds);
  }, [file, intent, momentFor, onClose, onType, recorder]);

  // A clip that runs to the ceiling files itself rather than being lost.
  React.useEffect(() => {
    if (phase === 'recording' && seconds >= MAX_STORY_SECONDS) void finish();
  }, [finish, phase, seconds]);

  /**
   * Whether the review has already been answered, one way or another.
   *
   * Read at call time by `abandon` below, because the two are racing: filing
   * the meeting and handing it to the typed sheet both unmount this screen,
   * and a render that would have disarmed the fallback is not guaranteed to
   * happen in between. A flag the closure checks when it runs cannot be stale.
   */
  const handled = React.useRef(false);

  /** Files the version that was chosen, filed where the picker says. */
  const keep = React.useCallback(() => {
    if (!review || handled.current) return;
    handled.current = true;
    file([meetingOf(version, review.summary, transcript, review.at)], filing);
  }, [file, filing, review, transcript, version]);

  /**
   * A review nobody answered still files, as spoken.
   *
   * Left over the recording itself, which is discarded when you back out of
   * it: a clip abandoned mid-sentence is a decision not to say the thing, but
   * by this point the words exist, the user waited through two calls for them,
   * and the only question left open is which of two versions to keep. Dropping
   * the record over an unanswered question would answer it the worst way
   * available. The transcript is what lands, because it is the one version the
   * user certainly said.
   *
   * Assigned during render rather than kept in state — the unmount below is
   * the only reader, and it runs exactly once.
   */
  const abandon = React.useRef<(() => void) | null>(null);
  abandon.current = review
    ? () => {
        if (handled.current) return;
        handled.current = true;
        actions.saveSpoken(
          [meetingOf('transcript', review.summary, transcript, review.at)],
          filing.length ? filing : undefined,
        );
        toast('Meeting filed as spoken');
      }
    : null;
  React.useEffect(() => () => abandon.current?.(), []);

  const working = phase === 'transcribing' || phase === 'sorting' || phase === 'summarising';
  /** Only while there is something still to file; a feeling files on its day. */
  const filingShown = (phase === 'idle' || phase === 'review') && !feeling;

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
      {/* Filing first, above even the title, and everything under it faded
          until it is filed — see `AfterFiling`. */}
      {filingShown && (
        <FilingPicker
          categories={categories}
          tags={offered}
          categoryId={categoryId}
          tagIds={tagIds}
          onCreateTag={(label) => makeLabel(label, categoryId)}
          onCategory={setCategoryId}
          onToggleTag={(tagId) =>
            setTagIds((current) =>
              current.includes(tagId)
                ? current.filter((id) => id !== tagId)
                : [...current, tagId],
            )
          }
          locked={false}
        />
      )}

      <AfterFiling
        filed={!filingShown || filingDone(categoryId, tagIds, offered)}
        style={styles.afterFiling}
      >
      <View style={styles.head}>
        <Text style={[type.eyebrow, styles.eyebrow]}>
          {phase === 'saved'
            ? 'Filed'
            : phase === 'review'
              ? 'Meeting · before it files'
              : intent
                ? `Speak · ${TYPE_LABEL[intent.type]}`
                : 'Speak an entry'}
        </Text>
        {/* Nothing to dismiss once it is filed — the foot carries Done there. */}
        {!working && phase !== 'saved' && phase !== 'review' && (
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
        ) : phase === 'review' && review ? (
          <>
            <Text style={styles.headline}>Keep which one?</Text>
            <Text style={styles.note}>
              The summary was written from what you said. As spoken is your words, unchanged.
              Whichever you pick is the meeting the day will show.
            </Text>

            <View style={styles.choices}>
              <Choice
                label="Summary"
                on={version === 'summary'}
                onPress={() => setVersion('summary')}
                heading={headingOf(review.summary, review.at.date)}
                body={review.summary.summary}
              />
              <Choice
                label="As spoken"
                on={version === 'transcript'}
                onPress={() => setVersion('transcript')}
                body={transcript}
              />
            </View>


          </>
        ) : (
          <>
            <Text style={styles.headline}>
              {phase === 'arming'
                ? 'Opening the microphone…'
                : phase === 'idle' && !intent
                  ? 'What happened?'
                : phase === 'transcribing'
                  ? 'Writing it down…'
                  : phase === 'sorting'
                    ? 'Sorting it into entries…'
                    : phase === 'summarising'
                      ? 'Reading the meeting back…'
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
            {(phase === 'sorting' || phase === 'summarising') && !!transcript && (
              <Text style={styles.transcript}>{transcript}</Text>
            )}

            {asksWhen && when && intent?.at && (phase === 'idle' || phase === 'recording') && (
              <WhenWasThis asked={intent.at} value={when} onChange={setWhen} />
            )}

            {/* Waiting, not listening.
                A field to write in and a microphone to press — and the screen
                does neither until it is asked to. Anything dictated lands in
                the same field, so a sentence half-typed and a sentence spoken
                end up in one place that can still be corrected. */}
            {/* A feeling is answered on the two scales, never in a box.
                It used to be a text field under "How are you feeling?" — a
                question you had to compose an answer to, whose answer could
                not be compared with yesterday's. Three words on Monday and one
                on Tuesday says nothing about which was the better day. See
                `DayFeel`, which the rest of the app has held this way since
                the eight mood words were dropped. */}
            {phase === 'idle' && feeling && (
              <View style={styles.feels}>
                <FeelScale
                  label="Mood"
                  faces={MOOD_FACES}
                  words={MOOD_WORDS}
                  value={mood}
                  onChange={setMood}
                />
                <FeelScale
                  label="Energy"
                  faces={ENERGY_FACES}
                  words={ENERGY_WORDS}
                  value={energy}
                  onChange={setEnergy}
                />
              </View>
            )}

            {phase === 'idle' && oweable && (
              <Pressable
                onPress={() => setAsking(true)}
                accessibilityRole="button"
                accessibilityLabel={
                  owed.due !== undefined
                    ? `Due ${owedLabel(owed)} — change it`
                    : 'Set when it is owed'
                }
                style={({ pressed }) => [styles.owed, pressed && { opacity: 0.7 }]}
              >
                <Text style={[styles.owedText, owed.due === undefined && styles.owedNone]}>
                  {owed.due !== undefined ? `Due ${owedLabel(owed)}` : 'No deadline'}
                </Text>
                {(!!owed.early || !!owed.repeat || !!owed.priority) && (
                  <Text style={styles.owedNote}>
                    {[
                      owed.early ? earlyLabel(owed.early) : '',
                      owed.repeat ? repeatLabel(owed.repeat) : '',
                      owed.priority ? `${PRIORITY_LABEL[owed.priority]} priority` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                )}
              </Pressable>
            )}

            {phase === 'idle' && !feeling && (
              <View style={styles.compose}>
                <VoiceField
                  value={words}
                  onChangeText={setWords}
                  placeholder="Or type it"
                  placeholderTextColor={color.inkFaint}
                  multiline
                  autoFocus={false}
                  accessibilityLabel="What you want to say"
                  showMicrophone={false}
                  boxed
                  rowStyle={styles.composeField}
                  style={styles.field}
                />
                <Pressable
                  onPress={() => void listen()}
                  accessibilityRole="button"
                  accessibilityLabel="Press to record"
                  style={({ pressed }) => [styles.mic, pressed && { opacity: 0.7 }]}
                >
                  <MicGlyph size={26} tint={color.onAccent} />
                </Pressable>
              </View>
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
                <Rect x={0} y={0} width={12} height={12} fill={color.onAccent} />
              </Svg>
            </Animated.View>
            <Text style={styles.stopText}>{countdown(seconds)} · Stop and save</Text>
          </Pressable>
        )}

        {phase === 'idle' && (() => {
          // A feeling is saved from the scales; everything else from the box.
          const nothing = feeling ? mood === undefined && energy === undefined : !words.trim();
          return (
            <ActionPill
              disabled={nothing}
              onPress={feeling ? saveFeeling : saveTyped}
              accessibilityLabel="Save it"
            />
          );
        })()}

        {working && (
          <View style={styles.waitBar}>
            <Text style={styles.waitText}>
              {phase === 'transcribing'
                ? 'Transcribing'
                : phase === 'summarising'
                  ? 'Summarising'
                  : 'Filing'}
            </Text>
          </View>
        )}

        {phase === 'review' && (
          <Pressable onPress={keep} style={styles.stop} accessibilityRole="button">
            <Text style={styles.stopText}>
              {version === 'summary' ? 'File the summary' : 'File it as spoken'}
            </Text>
          </Pressable>
        )}

        {phase === 'saved' && <ActionPill onPress={onClose} accessibilityLabel="Done" />}

        {(phase === 'blocked' || phase === 'recording' || phase === 'review') && (
          <Pressable
            // The words survive the way out. Before there are any it opens an
            // empty sheet; after the review it hands over the transcript, so
            // "neither of these, let me write it" costs nothing that was said.
            onPress={() => {
              // Answering the review by leaving it: the sheet now holds the
              // words, and the fallback filing them as well would make two
              // records of one meeting.
              if (phase === 'review') handled.current = true;
              onType(phase === 'review' ? transcript : '');
            }}
            hitSlop={10}
            accessibilityRole="button"
            style={styles.typeLink}
          >
            <Svg width={14} height={14} viewBox="0 0 24 24">
              <Path
                d="M4 20h16M6 16l10-10 2 2-10 10H6v-2z"
                stroke={color.ink}
                strokeWidth={1.25}
                fill="none"
              />
            </Svg>
            <Text style={styles.typeLinkText}>Type it instead</Text>
          </Pressable>
        )}
      </View>
      </AfterFiling>

      {/* The same sheet the composer opens. Staged: what it hands back is
          written by this screen's own Save. */}
      {asking && (
        <DueSheet value={owed} onChange={setOwed} onClose={() => setAsking(false)} />
      )}
    </Animated.View>
  );
}

/**
 * One of the two versions, shown as the record it would become.
 *
 * Not a label and a preview of it — the block *is* the entry, heading and all,
 * so choosing is reading the two days side by side rather than trusting a name
 * for what each one does. The transcript is given the same room as the summary
 * for the same reason: the choice is only real if the longer answer is legible.
 */
function Choice({
  label,
  on,
  onPress,
  heading,
  body,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  /** The line that becomes the title. Absent where the body is the whole of it. */
  heading?: string;
  body: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${label}: ${heading ? `${heading}. ` : ''}${body}`}
      style={[styles.choice, on && styles.choiceOn]}
    >
      <View style={styles.choiceHead}>
        <View style={[styles.pip, on && styles.pipOn]} />
        <Text style={[type.eyebrow, styles.choiceLabel, on && styles.choiceLabelOn]}>{label}</Text>
      </View>
      {!!heading && <Text style={styles.choiceHeading}>{heading}</Text>}
      {!!body && <Text style={styles.choiceBody}>{body}</Text>}
    </Pressable>
  );
}

/** One filed entry: what it is, what it says, and which day it landed on. */
function Row({ entry }: { entry: SpokenEntry }) {
  const { label, detail, when } = describe(entry);
  return (
    <View style={styles.row}>
      <Text style={[type.eyebrow, styles.rowLabel]}>{label}</Text>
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
    backgroundColor: color.surface,
    paddingHorizontal: 24,
    zIndex: 60,
  },

  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { ...type.eyebrow, color: color.inkSoft },
  dismiss: { ...type.eyebrow, color: color.inkSoft },

  /** The title, the page and the foot: everything that waits on filing. */
  afterFiling: { flex: 1 },
  scroll: { flex: 1 },
  content: { paddingTop: layout.pageTop, paddingBottom: layout.sectionGap },
  headline: { ...type.h2 },
  note: {
    ...type.body,
    color: color.inkSoft,
    marginTop: layout.sectionGap,
  },
  transcript: {
    ...type.small,
    color: color.inkSoft,
    marginTop: layout.sectionGap,
    borderLeftWidth: 1,
    borderLeftColor: color.line,
    paddingLeft: 12,
  },

  choices: { marginTop: layout.sectionGap, gap: layout.controlGap },
  choice: {
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    padding: 14,
    gap: 8,
  },
  choiceOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  choiceHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pip: {
    width: 14,
    height: 14,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: color.line,
  },
  pipOn: { borderColor: color.primary, borderWidth: 4.5 },
  choiceLabel: { ...type.eyebrow, color: color.inkSoft },
  choiceLabelOn: { color: color.primaryInk },
  choiceHeading: { ...type.body, fontFamily: font.semibold },
  choiceBody: { ...type.small, color: color.inkSoft },

  filingLabel: { ...type.eyebrow, color: color.inkSoft, marginTop: layout.sectionGap, marginBottom: layout.controlGap },

  list: { marginTop: layout.sectionGap, borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  rowLabel: { ...type.eyebrow, width: 74, color: color.inkSoft },
  rowDetail: { ...type.body, flex: 1 },
  rowWhen: { ...type.small, color: color.inkSoft },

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
  /** The waiting state: a field with a microphone sitting beside it. */
  /** The two scales, spaced so each reads as its own row of faces. */
  feels: { gap: 14, marginTop: 18 },
  /** Where it files, on the way in. */
  filingBlock: { gap: 6, marginTop: 18 },
  /** And when it is owed, as one line under it. */
  owed: {
    gap: 2,
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  owedText: { ...type.body, fontFamily: font.semibold, color: color.ink },
  owedNone: { fontFamily: font.regular, color: color.inkFaint },
  owedNote: { ...type.small, fontSize: 11, color: color.inkSoft },

  compose: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginTop: 18 },
  composeField: { flex: 1, minWidth: 0 },
  field: { ...type.body, minHeight: 44, textAlignVertical: 'top', color: color.ink },
  mic: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.primary,
  },
  stopText: { ...type.button, color: color.onAccent },

  waitBar: {
    alignSelf: 'stretch',
    alignItems: 'center',
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    paddingVertical: 18,
  },
  waitText: { ...type.eyebrow, color: color.inkSoft },

  typeLink: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  typeLinkText: { ...type.eyebrow, color: color.inkSoft },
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
  // off the rail files at the day and minute "When was this?" says instead.
  if (mine.length > 0) {
    const dated = at ? mine.map((entry) => restamp(entry, at.date, at.time)) : mine;
    // The extractor only needs to find the meeting's date and time. Its text is
    // a short excerpt, and saving that would discard the rest of the recording.
    if (type === 'meeting' && dated.length === 1) {
      return [{ ...dated[0], text: words.trim().slice(0, MAX_MEETING_TEXT) }];
    }
    return dated;
  }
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
