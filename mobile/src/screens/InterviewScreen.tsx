import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FilingPicker } from '../components/FilingPicker';
import { MicButton } from '../components/MicButton';
import { ScreenHeader } from '../components/ScreenHeader';
import { toast } from '../components/Toast';
import { composeEntry, isApiConfigured, nextQuestion, type Turn } from '../ai';
import { chosenCategory, offeredTags, withCategory } from '../lib/filing';
import { fileEntry } from '../lib/fileEntry';
import { hush, say, type Said } from '../speech';
import { useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import { categoriesOf, tagsIn, TYPE_LABEL, type Template } from '../types';
import { joinDraft } from '../voice';

/**
 * A template, run as a conversation.
 *
 * The template's questions are the spine: asked in order, never reworded.
 * Between them the model may put one more question when an answer was thin,
 * which is the whole reason this is not a form with four boxes on it. See
 * `INTERVIEW_SYSTEM`.
 *
 * Everything the model does here is optional. It is asked what to say next and
 * asked to tidy the answers at the end, and when either fails the interview
 * carries on: the spine is the fallback for the first, the raw answers for the
 * second. A run has to be finishable on a phone with no signal, because that is
 * where ideas happen.
 */

/**
 * How far past its own spine one run may go.
 *
 * The model is told to add at most three follow-ups; this is what makes that
 * true rather than requested. Without it, a model that keeps rewording the same
 * question is an interview with no end, and the person holding the phone has no
 * way out but to force-quit.
 */
const EXTRA_QUESTIONS = 3;

type Phase = 'asking' | 'answering' | 'composing' | 'filing';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function InterviewScreen({
  template,
  onDone,
}: {
  template: Template;
  onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const [turns, setTurns] = React.useState<Turn[]>([]);
  const [question, setQuestion] = React.useState('');
  /** How many of the template's own questions have been asked. */
  const [asked, setAsked] = React.useState(0);
  const [draft, setDraft] = React.useState('');
  const [phase, setPhase] = React.useState<Phase>('asking');
  /**
   * Whether the question on screen was read out, and why not when it was not.
   *
   * A mute question used to look identical to one the phone read with the
   * volume down, and both looked like the feature being broken. It is not: a
   * build with no server was never going to speak, and a server that answers
   * everything else and not this has not been given the endpoint yet.
   */
  const [said, setSaid] = React.useState<Said>('spoke');
  /** Whether it is being read out right now — see the speaker on the question. */
  const [speaking, setSpeaking] = React.useState(false);

  /** The tidied entry, once there is one to file. */
  const [title, setTitle] = React.useState('');
  const [text, setText] = React.useState('');
  const [tagIds, setTagIds] = React.useState<string[]>([]);

  const scroller = React.useRef<ScrollView>(null);

  /**
   * Nothing is left talking behind a screen that has gone.
   *
   * A question is several seconds of audio, and leaving is a decision made
   * during it — the voice would otherwise carry on into whatever was opened
   * next.
   */
  React.useEffect(() => () => hush(), []);

  /** Reads something out, and remembers how that went. */
  const speakOut = React.useCallback(
    async (words: string) => {
      setSpeaking(true);
      const how = await say(words, template.voice);
      setSaid(how);
      setSpeaking(false);
      return how;
    },
    [template.voice],
  );

  /**
   * Puts a question on screen and reads it out.
   *
   * Shown first and spoken second: the audio is a model call and a download,
   * and a question that arrives a second after it was asked has already been
   * read off the screen by then.
   */
  const ask = React.useCallback(
    async (next: string) => {
      setQuestion(next);
      setDraft('');
      setPhase('answering');
      await speakOut(next);
    },
    [speakOut],
  );

  /**
   * The end of the conversation, and the beginning of filing it.
   *
   * The tidy-up is the model's; the fallback is the answers exactly as they
   * were given, questions and all. A compose that fails costs the tidying,
   * never the interview — the words were still said.
   */
  const finish = React.useCallback(
    async (sofar: Turn[]) => {
      hush();
      const answered = sofar.filter((turn) => turn.a.trim());
      if (answered.length === 0) {
        toast('Nothing was answered, so nothing was filed.');
        onDone();
        return;
      }

      setPhase('composing');
      const out = await composeEntry({ subject: template.type, turns: answered });
      setTitle(out?.title ?? '');
      setText(out?.text ?? answered.map((turn) => `${turn.q}\n${turn.a}`).join('\n\n'));
      setPhase('filing');
    },
    [onDone, template.type],
  );

  /**
   * What to ask now.
   *
   * The model decides, and the template decides when the model cannot. Falling
   * back to the spine rather than to an error is the difference between an
   * interview that is worse without a signal and one that does not run at all.
   */
  const advance = React.useCallback(
    async (sofar: Turn[], consumed: number) => {
      setPhase('asking');

      const spine = template.questions;
      const capped = sofar.length >= spine.length + EXTRA_QUESTIONS;
      const out = capped
        ? null
        : await nextQuestion({ subject: template.type, spine, asked: consumed, turns: sofar });

      // The model's answer, where there is one and it is not one already
      // asked. A repeat is how a loop begins, and ending is the safe reading
      // of it — the spine has been through once by then either way.
      const offered = out && !out.done ? out.question : '';
      const fresh = offered && !sofar.some((turn) => same(turn.q, offered)) ? offered : '';

      if (fresh) {
        if (consumed < spine.length && same(fresh, spine[consumed])) setAsked(consumed + 1);
        await ask(fresh);
        return;
      }

      // No model at all, and the template still has questions: ask the next of
      // its own. This is the whole interview when there is no proxy.
      if (!out && consumed < spine.length) {
        setAsked(consumed + 1);
        await ask(spine[consumed]);
        return;
      }

      await finish(sofar);
    },
    [ask, finish, template.questions, template.type],
  );

  /** The first question, as soon as the screen is up. */
  React.useEffect(() => {
    const spine = template.questions;
    if (spine.length === 0) {
      toast(`${template.label} has no questions in it yet.`);
      onDone();
      return;
    }
    setAsked(1);
    void ask(spine[0]);
    // Once, for this template: re-running it would restart the interview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const answer = () => {
    const given = draft.trim();
    if (!given) return;
    const sofar = [...turns, { q: question, a: given }];
    setTurns(sofar);
    void advance(sofar, asked);
  };

  const save = () => {
    const body = text.trim();
    if (!body) {
      toast('Nothing to file.');
      return;
    }
    // The name rides on the front of the entry rather than in a field of its
    // own: the journal keeps one line of text per record, and a name the
    // person gave the thing is the most useful start to it.
    const named = title.trim() && !body.startsWith(title.trim()) ? `${title.trim()} — ${body}` : body;
    fileEntry(template.type, named, { tagIds: tagIds.length > 0 ? tagIds : undefined });
    toast(`Filed as ${TYPE_LABEL[template.type].toLowerCase()}.`);
    onDone();
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title={template.label} onBack={onDone} compact />

      <ScrollView
        ref={scroller}
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
        showsVerticalScrollIndicator={false}
      >
        {/* What has been said, so the next answer can be given in the light of
            it. Quiet, because it is context rather than the thing in hand. */}
        {turns.map((turn, i) => (
          <View key={`turn:${i}`} style={styles.turn}>
            <Text style={styles.said} numberOfLines={3}>
              {turn.q}
            </Text>
            <Text style={styles.heard}>{turn.a}</Text>
          </View>
        ))}

        {phase === 'filing' ? (
          <View style={styles.filingCard}>
            <Text style={styles.eyebrow}>WHAT YOU SAID, AS ONE ENTRY</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Name it"
              placeholderTextColor={color.inkFaint}
              style={styles.titleInput}
            />
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              placeholder="What it was about"
              placeholderTextColor={color.inkFaint}
              style={styles.bodyInput}
            />

            {/* Asked here rather than on the template: where a thing files is
                a fact about the thing, and until now nobody knew what it was. */}
            <Text style={styles.eyebrow}>FILE IT UNDER</Text>
            <FilingPicker
              categories={categoriesOf(tagsIn(state.tags, 'question'))}
              tags={offeredTags(tagsIn(state.tags, 'question'))}
              categoryId={chosenCategory(state, tagIds)}
              tagIds={tagIds}
              locked={false}
              onCategory={(categoryId) => setTagIds(withCategory(state, tagIds, categoryId))}
              onToggleTag={(tagId) =>
                setTagIds((on) =>
                  on.includes(tagId) ? on.filter((id) => id !== tagId) : [...on, tagId],
                )
              }
            />

            <Pressable
              onPress={save}
              accessibilityRole="button"
              accessibilityLabel={`Save as ${TYPE_LABEL[template.type]}`}
              style={styles.save}
            >
              <Text style={styles.saveText}>Save as {TYPE_LABEL[template.type]}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.askCard}>
            {phase === 'composing' ? (
              <View style={styles.thinking}>
                <ActivityIndicator color={color.primary} />
                <Text style={styles.thinkingText}>Writing it up…</Text>
              </View>
            ) : (
              <>
                <View style={styles.questionHead}>
                  {/* The speaker is the control, not a badge. Hearing a
                      question again is the commonest thing to want of a
                      spoken interview — the phone was in a pocket, someone
                      talked over it — and it is also the way to find out
                      whether the voice works at all. */}
                  <Pressable
                    onPress={() => void speakOut(question)}
                    disabled={speaking || !question}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={speaking ? 'Reading it out' : 'Read this question out'}
                    style={({ pressed }) => [pressed && styles.pressed]}
                  >
                    <Text style={styles.voiceMark}>
                      {speaking ? '🔉' : said === 'spoke' ? '🔊' : '🔇'}
                    </Text>
                  </Pressable>
                  <Text style={styles.question}>{question || '…'}</Text>
                </View>

                {/* Why it is quiet, where it is quiet. Both of these are
                    configuration rather than failure, and neither is anything
                    the reader can do from in here — so it is said once, small,
                    and the interview carries on unspoken. */}
                {said !== 'spoke' && !speaking && (
                  <Text style={styles.mute}>
                    {said === 'no-server'
                      ? 'No server set for this build, so nothing can be read out.'
                      : 'The server has no voice endpoint yet — deploy it and this will speak.'}
                  </Text>
                )}

                {phase === 'asking' ? (
                  <View style={styles.thinking}>
                    <ActivityIndicator color={color.primary} />
                    <Text style={styles.thinkingText}>Thinking of the next one…</Text>
                  </View>
                ) : (
                  <>
                    <TextInput
                      value={draft}
                      onChangeText={setDraft}
                      multiline
                      placeholder="Say it or type it"
                      placeholderTextColor={color.inkFaint}
                      style={styles.answerInput}
                    />
                    <View style={styles.answerRow}>
                      <MicButton onText={(said) => setDraft((was) => joinDraft(was, said))} />
                      {/* A way out that keeps what was said. Leaving by the
                          back arrow throws the interview away, and an idea
                          three questions in is worth more than that. */}
                      <Pressable
                        onPress={() => void finish([...turns, { q: question, a: draft.trim() }])}
                        accessibilityRole="button"
                        accessibilityLabel="Stop here and file what has been said"
                        hitSlop={8}
                        style={({ pressed }) => [pressed && styles.pressed]}
                      >
                        <Text style={styles.stop}>Enough</Text>
                      </Pressable>
                      <Pressable
                        onPress={answer}
                        disabled={!draft.trim()}
                        accessibilityRole="button"
                        accessibilityLabel="Answer, and hear the next question"
                        style={[styles.next, !draft.trim() && styles.nextOff]}
                      >
                        <Text style={styles.nextText}>Next →</Text>
                      </Pressable>
                    </View>
                  </>
                )}
              </>
            )}
          </View>
        )}

        {/* Said once, at the foot, rather than as a banner over the question:
            an interview without a server is worse, not broken — it asks the
            template's own questions and files them unaided. */}
        {!isApiConfigured && phase !== 'filing' && (
          <Text style={styles.offline}>
            No server, so nothing is spoken and nothing is added — this is your template, asked
            plainly.
          </Text>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },

  /** One exchange: context for the question being answered now, so it is quiet. */
  turn: { gap: 2, paddingVertical: 6 },
  said: { ...type.small, fontSize: 12, color: color.inkSoft, fontFamily: font.semibold },
  heard: { ...type.body, fontSize: 14, color: color.ink },

  askCard: {
    padding: 16,
    gap: 12,
    borderRadius: radius.xl,
    backgroundColor: color.card,
    borderWidth: 1.5,
    borderColor: color.primary,
  },
  questionHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  voiceMark: { fontSize: 15, marginTop: 1 },
  question: {
    ...type.body,
    fontSize: 17,
    fontFamily: font.semibold,
    color: color.ink,
    flex: 1,
    lineHeight: 24,
  },

  answerInput: {
    ...type.body,
    minHeight: 84,
    textAlignVertical: 'top',
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: color.surface,
    color: color.ink,
  },
  answerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stop: { ...type.small, fontSize: 12, color: color.inkSoft, flex: 1, textAlign: 'right' },
  next: {
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  nextOff: { backgroundColor: color.inkFaint },
  nextText: { ...type.button, fontSize: 13, color: color.onAccent },

  thinking: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  thinkingText: { ...type.small, fontSize: 12, color: color.inkSoft },

  filingCard: { padding: 16, gap: 12, borderRadius: radius.xl, backgroundColor: color.card },
  eyebrow: { ...type.eyebrow, fontSize: 10, color: color.inkSoft, letterSpacing: 0.8 },
  titleInput: {
    ...type.body,
    fontFamily: font.semibold,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: color.surface,
    color: color.ink,
  },
  bodyInput: {
    ...type.body,
    minHeight: 120,
    textAlignVertical: 'top',
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: color.surface,
    color: color.ink,
  },
  save: {
    marginTop: 4,
    alignItems: 'center',
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingVertical: 13,
  },
  saveText: { ...type.button, fontSize: 14, color: color.onAccent },

  mute: { ...type.small, fontSize: 11, color: color.inkFaint, marginTop: -4 },
  offline: { ...type.small, fontSize: 11, color: color.inkFaint, textAlign: 'center', marginTop: 4 },
  pressed: { opacity: 0.7 },
});
