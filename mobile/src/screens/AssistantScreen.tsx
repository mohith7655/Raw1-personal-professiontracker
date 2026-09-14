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
import { Listener } from '../components/Listener';
import { MicGlyph } from '../components/MicGlyph';
import { ScreenHeader } from '../components/ScreenHeader';
import { assistantTurn, isApiConfigured } from '../ai';
import {
  applyAct,
  briefOf,
  localPlan,
  questionsToRun,
  type Exchange,
  type Plan,
} from '../lib/assistant';
import { fileEntry } from '../lib/fileEntry';
import type { Prompt } from '../lib/prompts';
import { hush, say, type Said } from '../speech';
import { actions, getState } from '../store';
import { color, font, hairline, lift, radius, type } from '../theme';
import { DEFAULT_VOICE } from '../types';

/**
 * The journal, talked to.
 *
 * Everywhere else in the app the questions come from the app: a check-in is
 * due, a fence was crossed, a template was run. This is the one door the other
 * way round — you say what you want and it answers out loud. "What have I got
 * left today." "Ask me my questions." "Remind me to call the dentist."
 *
 * ── The two loops ───────────────────────────────────────────────────────
 * Talking is the outer loop: it listens, decides, speaks, and listens again,
 * until you say you are done. When what you asked for is "ask me my
 * questions", it hands over to the inner loop — the day's unanswered questions
 * read out one at a time, each answer filed exactly as the check-in sheet
 * would have filed it — and then hands back. One screen, because from where
 * you are standing it is one conversation.
 *
 * ── What it may actually do ─────────────────────────────────────────────
 * Six acts, checked before anything is written — see `lib/assistant`. The
 * model never touches the journal; it names an act, the app decides whether
 * that act is well formed, and an act missing something becomes a question
 * back to you rather than a guess on your behalf.
 *
 * ── Why it still works with no server ───────────────────────────────────
 * Because a voice assistant you cannot rely on in a car is one you stop
 * opening. `localPlan` handles what people actually say to it; the model is
 * what makes it good, not what makes it run.
 */

type Phase =
  /** Waiting on the model, or on the questions being worked out. */
  | 'thinking'
  /** Speaking, or listening — the microphone is open behind the words. */
  | 'talking'
  /** Going through the day's questions rather than the conversation. */
  | 'asking'
  | 'over';

/** One line of the conversation as it is drawn. */
type Line = {
  who: 'app' | 'you' | 'filed';
  text: string;
};

/**
 * How long a run may go on for.
 *
 * A model that keeps asking one more thing is a conversation with no way out
 * but the back button, and this one opens hands-free — the person may not be
 * looking at the screen at all. Generous, because a real conversation about a
 * day is a dozen turns, and hard, because nothing else stops it.
 */
const MAX_TURNS = 24;

const OPENING = 'What do you need?';

export function AssistantScreen({ onDone }: { onDone: () => void }) {
  const insets = useSafeAreaInsets();

  const [lines, setLines] = React.useState<Line[]>([]);
  const [turns, setTurns] = React.useState<Exchange[]>([]);
  const [phase, setPhase] = React.useState<Phase>('talking');
  /** What was last said by the app, and so what an answer is an answer to. */
  const [said, setSaid] = React.useState(OPENING);
  const [draft, setDraft] = React.useState('');
  /**
   * Which turn the microphone is open for, or null for a closed one.
   *
   * A number rather than a flag because it is the listener's `key`: a new turn
   * mounts a new listener, and mounting is what starts one. See `Listener`.
   */
  const [ear, setEar] = React.useState<number | null>(null);

  /** The questions still to be read out, when the inner loop is running. */
  const queue = React.useRef<Prompt[]>([]);
  const [asking, setAsking] = React.useState<Prompt | null>(null);
  /**
   * Whether the last thing said out loud was actually said out loud.
   *
   * A mute assistant and a broken one look identical from the sofa, and the
   * difference matters: a build with no server was never going to speak, and a
   * server answering everything except `/api/speak` has not been given that
   * endpoint yet. Both used to arrive as silence, which reads as the whole
   * feature being broken. Named the same as the interview's, which says the
   * same thing for the same reason.
   */
  const [said0, setSaid0] = React.useState<Said>('spoke');

  const scroller = React.useRef<ScrollView>(null);

  /** Nothing is left talking behind a screen that has gone. */
  React.useEffect(() => () => hush(), []);

  const add = React.useCallback((line: Line) => {
    setLines((sofar) => [...sofar, line]);
    // After the paint, so the new line is measured before it is scrolled to.
    requestAnimationFrame(() => scroller.current?.scrollToEnd({ animated: true }));
  }, []);

  /**
   * Says something and opens the microphone behind it.
   *
   * The microphone opens when the sentence has finished being read, never
   * during it — `say` resolves on the end of the clip for exactly this. A
   * sentence that could not be spoken at all is still listened for: it is on
   * screen as text, and a run with no voice should be worse rather than stuck.
   * One that was *cut* is the exception — something interrupted it, and that
   * something is already doing whatever it interrupted for.
   */
  const speak = React.useCallback(async (words: string, listen = true) => {
    setSaid(words);
    add({ who: 'app', text: words });
    setPhase('talking');
    const how = await say(words, DEFAULT_VOICE);
    // A sentence that was cut says nothing about whether the voice works — it
    // was interrupted, almost always by the answer starting.
    if (how !== 'cut') setSaid0(how);
    if (listen && how !== 'cut') setEar((open) => (open ?? 0) + 1);
    return how;
  }, [add]);

  const stop = React.useCallback(
    async (parting?: string) => {
      hush();
      setEar(null);
      setPhase('over');
      if (parting) add({ who: 'app', text: parting });
      onDone();
    },
    [add, onDone],
  );

  // ── the inner loop: the day's own questions ───────────────────────────

  /**
   * Reads out the next unanswered question, or hands back to the conversation.
   *
   * The questions are `pendingPrompts` — the same list the check-in sheet
   * works from — so answering one out loud here and answering it on the sheet
   * are the same act, and neither can leave the other still asking.
   */
  const nextQuestion = React.useCallback(async () => {
    const prompt = queue.current.shift();
    if (!prompt) {
      setAsking(null);
      setPhase('talking');
      await speak('That is all of them. Anything else?');
      return;
    }
    setAsking(prompt);
    setPhase('asking');
    setSaid(prompt.question);
    add({ who: 'app', text: prompt.question });
    const how = await say(prompt.question, DEFAULT_VOICE);
    if (how !== 'cut') setEar((open) => (open ?? 0) + 1);
  }, [add, speak]);

  /**
   * One answer to one of the day's questions, filed the way the sheet files it.
   *
   * Silence moves on to the next question rather than filing an empty answer.
   * A question nobody answered is a question still waiting — it is not marked,
   * so the check-in sheet still has it, which is the honest outcome.
   */
  const answered = React.useCallback(
    async (prompt: Prompt, spoken: string) => {
      const words = spoken.trim();
      if (words) {
        fileEntry(prompt.type, words, {
          tagIds: prompt.tagIds,
          routineId: prompt.routineId,
          mealKind: prompt.mealKind,
        });
        // Marked here and not only filed: a question answered out loud must
        // stop being asked, on the rail and in the sheet both.
        actions.markAnswered(prompt.id);
        add({ who: 'filed', text: words });
      }
      await nextQuestion();
    },
    [add, nextQuestion],
  );

  // ── the outer loop: the conversation ──────────────────────────────────

  /** Does what the plan said, and says what the plan said to say. */
  const carry = React.useCallback(
    async (plan: Plan, sofar: Exchange[]) => {
      if (plan.act.kind === 'done') {
        await speak(plan.say, false);
        void stop();
        return;
      }

      if (plan.act.kind === 'questions') {
        queue.current = questionsToRun(getState());
        if (queue.current.length === 0) {
          await speak('Nothing is waiting. You are up to date.');
          return;
        }
        // Said first, then handed over: the line is the app telling you what
        // is about to happen, and the first question follows it.
        await speak(plan.say, false);
        await nextQuestion();
        return;
      }

      const applied = applyAct(plan.act);
      // Trouble is spoken in place of the assistant's own sentence. "Ticking
      // that off" followed by silence, when there was no such task, is the
      // assistant claiming to have done something it did not do.
      if (applied && 'trouble' in applied) {
        await speak(applied.trouble);
        return;
      }
      if (applied) add({ who: 'filed', text: applied.receipt });

      if (sofar.length >= MAX_TURNS) {
        await speak('We have been at this a while. I will stop there.', false);
        void stop();
        return;
      }
      await speak(plan.say);
    },
    [add, nextQuestion, speak, stop],
  );

  /**
   * One thing the person said, turned into what happens next.
   *
   * The model decides, and `localPlan` decides when the model cannot. Falling
   * back rather than erroring is the difference between an assistant that is
   * worse without a signal and one that does not answer at all.
   */
  const heard = React.useCallback(
    async (spoken: string | null) => {
      const words = spoken?.trim();
      setEar(null);
      setDraft('');
      if (!words) {
        // Quiet is not an answer, and it is certainly not "goodbye".
        //
        // This used to close the screen outright, on the reasoning that a
        // hands-free run ends when the phone goes back in the pocket. What it
        // actually did was end the conversation five seconds after it opened,
        // every time somebody took a moment to think of what to ask — and from
        // the sofa that is indistinguishable from the assistant never having
        // worked. So the ear closes, the screen stays, and the two ways back
        // in are right there: the microphone, and the typed field beside it.
        setPhase('talking');
        return;
      }

      add({ who: 'you', text: words });
      setPhase('thinking');
      const sofar: Exchange[] = [...turns, { q: said, a: words }];
      setTurns(sofar);

      const brief = briefOf(getState());
      const plan = isApiConfigured
        ? (await assistantTurn({ said: words, turns: sofar, brief })) ?? localPlan(words, brief)
        : localPlan(words, brief);

      await carry(plan, sofar);
    },
    [add, carry, said, stop, turns],
  );

  /** An answer, from either loop — the microphone does not know which is running. */
  const took = React.useCallback(
    (spoken: string | null) => {
      const prompt = asking;
      if (prompt) {
        setEar(null);
        void answered(prompt, spoken ?? '');
        return;
      }
      void heard(spoken);
    },
    [answered, asking, heard],
  );

  /** The opening line, as soon as the screen is up. */
  React.useEffect(() => {
    void speak(OPENING);
    // Once. Re-running it would restart the conversation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = () => {
    const typed = draft.trim();
    if (!typed) return;
    hush();
    setEar(null);
    took(typed);
  };

  const waiting = phase === 'thinking';

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <ScreenHeader title="Assistant" onBack={() => void stop()} />

      <ScrollView
        ref={scroller}
        style={styles.body}
        contentContainerStyle={styles.bodyInner}
        keyboardShouldPersistTaps="handled"
      >
        {lines.map((line, index) => (
          <View
            key={`${index}:${line.who}`}
            style={[
              styles.line,
              line.who === 'you' && styles.mine,
              line.who === 'filed' && styles.filed,
            ]}
          >
            {line.who === 'filed' && <Text style={styles.filedMark}>Filed</Text>}
            <Text
              style={[
                styles.text,
                line.who === 'you' && styles.mineText,
                line.who === 'filed' && styles.filedText,
              ]}
            >
              {line.text}
            </Text>
          </View>
        ))}

        {waiting && (
          <View style={styles.thinking}>
            <ActivityIndicator color={color.inkFaint} />
          </View>
        )}
      </ScrollView>

      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {/* The microphone, mounted fresh for each turn — see `Listener`. It is
            the whole interaction: the screen is for reading back what was
            said, not for driving it. */}
        {/* Said out loud, or said it could not be.
            A mute assistant and a broken one look the same from the sofa. */}
        {said0 !== 'spoke' && (
          <Text style={styles.mute}>
            {said0 === 'no-server'
              ? 'No voice on this build — it is all on screen, and typing works.'
              : 'The voice could not be reached. Reading on screen instead.'}
          </Text>
        )}

        {ear !== null ? (
          <Listener key={ear} onHeard={took} />
        ) : (
          <>
            {/* The microphone, in the page and as the page's main control.
                Talking is the whole of this screen — the typed row under it is
                the way in for a quiet room, not the way in. It was a 42-point
                pill beside the text field, which read as an accessory to
                typing and is exactly backwards.

                It is also the way back in after a pause: quiet closes the ear
                and nothing else, see `heard`. */}
            <Pressable
              onPress={() => {
                hush();
                setEar((open) => (open ?? 0) + 1);
              }}
              disabled={waiting}
              accessibilityRole="button"
              accessibilityLabel="Talk to the assistant"
              style={({ pressed }) => [
                styles.talk,
                waiting && styles.talkOff,
                pressed && styles.pressed,
              ]}
            >
              <MicGlyph size={30} tint={color.onAccent} />
            </Pressable>
            <Text style={styles.talkHint}>{waiting ? 'Thinking…' : 'Tap to talk'}</Text>

            {/* The quiet room's way in, under the microphone rather than
                beside it: a train, a meeting, somebody asleep in the next
                room. Same turn, same acts — only the door differs. */}
            <View style={styles.typed}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Or type it"
                placeholderTextColor={color.inkFaint}
                onSubmitEditing={send}
                returnKeyType="send"
                accessibilityLabel="Say something to the assistant"
                style={styles.input}
              />
              <Pressable
                onPress={send}
                accessibilityRole="button"
                accessibilityLabel="Send"
                style={({ pressed }) => [styles.send, pressed && styles.pressed]}
              >
                <Text style={styles.sendText}>Send</Text>
              </Pressable>
            </View>
          </>
        )}

        <Pressable
          onPress={() => void stop()}
          accessibilityRole="button"
          accessibilityLabel="Finish talking"
          style={({ pressed }) => [styles.done, pressed && styles.pressed]}
        >
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  body: { flex: 1 },
  bodyInner: { padding: 20, gap: 10 },
  /** The app's own lines: plain, left, and the wider of the two. */
  line: {
    alignSelf: 'flex-start',
    maxWidth: '88%',
    backgroundColor: color.card,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  mine: { alignSelf: 'flex-end', backgroundColor: color.primary, borderColor: color.primary },
  text: { ...type.body, color: color.ink },
  mineText: { color: color.card },
  /**
   * What was written to the journal, marked as such.
   *
   * Its own kind of line rather than another sentence from the app: the
   * assistant saying "added that" and the journal actually holding it are two
   * different claims, and only one of them is a receipt.
   */
  filed: {
    alignSelf: 'stretch',
    maxWidth: '100%',
    backgroundColor: 'transparent',
    borderStyle: 'dashed',
    gap: 2,
  },
  filedMark: { ...type.small, fontSize: 10, fontFamily: font.bold, color: color.primaryInk },
  filedText: { ...type.small, color: color.inkSoft },
  thinking: { paddingVertical: 12, alignItems: 'flex-start' },
  foot: {
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 10,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
    backgroundColor: color.card,
  },
  typed: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  /**
   * The microphone this screen is for.
   *
   * Big, centred and in the accent, because it is the primary control rather
   * than one of three things in a row: everything else in this footer is the
   * fallback for a room you cannot talk in.
   */
  talk: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.primary,
    ...lift.raised,
  },
  talkOff: { backgroundColor: color.inkFaint },
  talkHint: { ...type.small, fontSize: 11, color: color.inkFaint, alignSelf: 'center' },
  mute: { ...type.small, fontSize: 11, color: color.inkFaint },
  input: {
    flex: 1,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    ...type.body,
    color: color.ink,
  },
  send: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: radius.lg,
    backgroundColor: color.primary,
  },
  sendText: { ...type.small, fontFamily: font.semibold, color: color.card },
  done: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 16 },
  doneText: { ...type.small, fontFamily: font.semibold, color: color.inkSoft },
  pressed: { opacity: 0.6 },
});
