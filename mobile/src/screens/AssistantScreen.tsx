import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DueSheet } from '../components/DueSheet';
import { FilingPicker } from '../components/FilingPicker';
import { Listener } from '../components/Listener';
import { MicGlyph } from '../components/MicGlyph';
import { ScreenHeader } from '../components/ScreenHeader';
import { SlashMenu } from '../components/SlashMenu';
import { TalkField } from '../components/Talk';
import { assistantTurn, isApiConfigured, segmentSaid } from '../ai';
import {
  applyAct,
  briefOf,
  localPlan,
  questionsToRun,
  type Exchange,
  type Plan,
} from '../lib/assistant';
import { matchCommands, slashOf, type Command, type Where } from '../lib/commands';
import { dayKey } from '../lib/date';
import { dueAt, owedLabel } from '../lib/deadline';
import { fileEntry } from '../lib/fileEntry';
import { makeLabel, offeredTags } from '../lib/filing';
import {
  INTAKE_KINDS,
  INTAKE_LABEL,
  advanced,
  blocking,
  choose,
  fileIntake,
  jumpTo,
  matchCategory,
  matchTags,
  saidNothing,
  skip,
  owedIn,
  peopleNamed as peopleInIntake,
  slotOf,
  slotsFor,
  startIntake,
  take,
  toggleTag,
  withCategory,
  withTags,
  type Intake,
} from '../lib/intake';
import type { Prompt } from '../lib/prompts';
import { SEGMENT_KINDS, SEGMENT_LABEL, sortLocally, type Segment } from '../lib/segment';
import {
  asKind,
  asking as askingOf,
  blocking as sortedBlocking,
  dueSpoken,
  fileSorted,
  filingSaid,
  nudge,
  owedAt,
  peopleNamed as peopleInSorted,
  question,
  refused,
  reviewed,
  sortedOf,
  toggleTag as toggleSortedTag,
  type Asking,
  type Sorted,
  withCategory as withCategoryOn,
  withFilingSaid,
  without,
  withTags as withTagsOn,
  worthSorting,
} from '../lib/sorted';
import { hush, say, type Said } from '../speech';
import { actions, getState, useStore } from '../store';
import { color, font, hairline, lift, radius, type } from '../theme';
import { DEFAULT_VOICE, TAG_COLORS, categoriesOf, hashed, tagsIn, type Dated, type Template } from '../types';
import { toast } from '../components/Toast';

/**
 * The journal, talked to.
 *
 * Everywhere else in the app the questions come from the app: a check-in is
 * due, a fence was crossed, a template was run. This is the one door the other
 * way round — you say what you want and it answers out loud. "What have I got
 * left today." "Ask me my questions." "Remind me to call the dentist."
 *
 * ── The four loops ──────────────────────────────────────────────────────
 * Talking is the outer loop: it listens, decides, speaks, and listens again,
 * until you say you are done. Three others hand off it and hand back, and one
 * screen holds all four because from where you are standing it is one
 * conversation.
 *
 * "Ask me my questions" runs the day's unanswered ones, each answer filed
 * exactly as the check-in sheet would have filed it. "Log a meeting" runs that
 * kind's own questions, ending at a category and a tag — see `lib/intake`. And
 * a whole paragraph runs the sorter: it is read in one go, split into the
 * records it holds, shown back as a list, and filed — see `lib/sorted`.
 *
 * ── Why a paragraph does not go through the questions ───────────────────
 * Because it has already answered them. Somebody who has just said four
 * sentences is telling you about their afternoon: who the meeting was with,
 * what it left them owing, when that is owed, and what to go and look at. Put
 * through the act matcher that becomes one task with none of it attached,
 * followed by a march of questions asking for the three things they had just
 * said out loud — which is the failure the sorter exists to end. So length
 * decides which loop takes it, and what is asked afterwards is only what is
 * genuinely missing.
 *
 * ── Why writing something down is a conversation at all ─────────────────
 * Because "remind me to call the dentist" used to become a task with no
 * heading, no label and no date — a line of text in a list nobody can filter,
 * which is the state a journal stops being worth keeping in. So nothing is
 * filed on the strength of one sentence any more. Whichever loop takes it, the
 * last two questions are always the same two, and they are the ones you cannot
 * decline.
 *
 * ── What it may actually do ─────────────────────────────────────────────
 * A closed list of acts, checked before anything is written — see
 * `lib/assistant`. The model never touches the journal; it names an act, the
 * app decides whether that act is well formed, and an act missing something
 * becomes a question back to you rather than a guess on your behalf. Not one
 * of the acts left writes an entry: every one of those is a `log`, which is
 * this screen asking about it first.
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
  /** Going through the questions about a thing being written down. */
  | 'logging'
  /** Looking over a whole update that has been sorted into its parts. */
  | 'sorting'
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

export function AssistantScreen({
  onDone,
  onRunTemplate,
  onConversationDepthChange,
}: {
  onDone: () => void;
  /**
   * Hands over to a template's own run — see `InterviewScreen`.
   *
   * A template is a short interview: a fixed list of questions, read out in
   * order, whose answers become one entry. That is the same act this screen is
   * for, written down in advance — and it lived on a settings page two taps
   * off the dashboard, which made the flows somebody had actually built the
   * hardest way in to the thing they were built for.
   *
   * Handed up rather than run here, because the interview holds the microphone
   * and the speaker for as long as it lasts, and two voices asking questions
   * of one room is not a thing this screen can sort out from the inside. The
   * host closes this and opens that.
   *
   * Optional, so a host with nowhere to put an interview simply does not offer
   * the row.
   */
  onRunTemplate?: (template: Template) => void;
  /** Lets the shared host grow as this conversation gains exchanges. */
  onConversationDepthChange?: (depth: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();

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
  /** The thing being written down, while it is being asked about. */
  const [intake, setIntake] = React.useState<Intake | null>(null);
  /**
   * A whole update, sorted into its parts and waiting to be filed.
   *
   * Apart from `intake` rather than folded into it, because the two are asked
   * completely different questions. An intake is one thing with a fixed list
   * of questions about it; this is several things with almost none, because
   * the paragraph they came out of already answered them.
   */
  const [sorted, setSorted] = React.useState<Sorted | null>(null);
  /**
   * Labels that were said and are not in the vocabulary.
   *
   * Offered as chips to make rather than made on the spot. A misheard word
   * becoming a permanent tag that nobody ever saw is how a filing system fills
   * with things called "sprint planning meeting yeah" — so the making of one
   * is always a tap, even when the saying of it was not.
   */
  const [unmade, setUnmade] = React.useState<string[]>([]);
  /**
   * Which row the deadline sheet is open on, if any.
   *
   * A `Segment` id while a sorted batch is being reviewed, and the string
   * `'intake'` while one thing is being taken down question by question — the
   * intake has exactly one deadline, so it needs no id of its own. Null is
   * closed, which is nearly always.
   *
   * One piece of state for both, because the sheet is one sheet: what a task
   * is owed by should not be asked two different ways depending on whether it
   * arrived in a paragraph or a conversation. See `DueSheet`.
   */
  const [dueOn, setDueOn] = React.useState<string | null>(null);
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

  // A filing flow needs nearly a full sheet for its controls. Ordinary talk
  // grows by a question and an answer per completed turn.
  React.useEffect(() => {
    onConversationDepthChange?.(sorted || intake ? 6 : turns.length * 2);
  }, [intake, onConversationDepthChange, sorted, turns.length]);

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

  /**
   * Leaving with something half taken down, said out loud on the way.
   *
   * Nothing half-answered is ever written — that is the rule — but a screen
   * that closes in silence over an abandoned entry reads as one that saved it.
   * The toast is the difference between losing something and being told.
   */
  const leave = React.useCallback(() => {
    // Either loop can be holding something unwritten, and both were silent
    // about it. A screen that closes over an abandoned entry reads as one that
    // saved it.
    const trouble = (intake ? blocking(intake) : null) ?? (sorted ? sortedBlocking(sorted) : null);
    if (trouble) toast(`Not filed — ${trouble[0].toLowerCase()}${trouble.slice(1)}`);
    void stop();
  }, [intake, sorted, stop]);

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
        add({ who: 'you', text: words });
        fileEntry(prompt.type, words, {
          tagIds: prompt.tagIds,
          routineId: prompt.routineId,
          mealKind: prompt.mealKind,
          // Said to the assistant, not typed into the sheet — see
          // `EntrySource`. The same question answered on the check-in files
          // the identical words by hand, and the row should not pretend the
          // two arrived the same way.
          source: 'voice',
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

  // ── the third loop: taking one thing down ─────────────────────────────

  const vocabulary = React.useMemo(() => tagsIn(state.tags, 'question'), [state.tags]);
  const categories = React.useMemo(() => categoriesOf(vocabulary), [vocabulary]);
  const labels = React.useMemo(() => offeredTags(vocabulary), [vocabulary]);

  /**
   * Reads out the question the intake is on, or files it when there are none.
   *
   * `again` is a question being asked a second time, which is a different
   * sentence: reading "Which category does it go under?" back verbatim after
   * somebody has just tried to answer it sounds like the app did not hear
   * them, when in fact it heard them and did not recognise the word.
   */
  const askIntake = React.useCallback(
    async (next: Intake, again = false) => {
      setIntake(next);
      const slot = slotOf(next);

      if (!slot) {
        // Everything answered. The guard runs once more here rather than being
        // trusted from the questions, because the picker can take a category
        // back off after the question about it has been answered.
        const receipt = fileIntake(next);
        setIntake(null);
        setUnmade([]);
        if (receipt) add({ who: 'filed', text: receipt });
        await speak(receipt ? 'Filed. Anything else?' : 'I could not file that one.');
        return;
      }

      setPhase('logging');
      const words = again ? (slot.nudge ?? slot.ask) : slot.ask;
      setSaid(words);
      add({ who: 'app', text: words });
      const how = await say(words, DEFAULT_VOICE);
      if (how !== 'cut') setEar((open) => (open ?? 0) + 1);
    },
    [add, speak],
  );

  /** Puts it down unwritten. Nothing half-answered is ever filed. */
  const dropIntake = React.useCallback(async () => {
    setIntake(null);
    setUnmade([]);
    setPhase('talking');
    await speak('Dropped it. Anything else?');
  }, [speak]);

  /**
   * One answer to one of the intake's questions.
   *
   * The filing questions are the two that cannot be answered by simply keeping
   * what was said: a category is one of yours or it is not, and a word that is
   * not any of them is a label somebody wants and has not got. So those two
   * are matched against the vocabulary here, and what did not match is handed
   * to the chips under the picker rather than invented.
   */
  const logged = React.useCallback(
    async (current: Intake, spoken: string) => {
      const words = spoken.trim();
      const slot = slotOf(current);
      if (!slot) return;
      // On screen before it is acted on. It was missing here, and the result
      // read as the app filing things nobody had answered: a category asked
      // for, then a receipt, with the answer between them invisible.
      add({ who: 'you', text: words });

      // The way out, at any question. An abandoned intake writes nothing —
      // half an entry filed under nothing is worse than no entry at all.
      if (/^(cancel|forget it|never ?mind|drop it|drop that|stop that|leave it)[.!]*$/i.test(words)) {
        await dropIntake();
        return;
      }

      if (slot.take === 'category') {
        const hit = matchCategory(categories, words);
        if (!hit) {
          await askIntake(current, true);
          return;
        }
        await askIntake(advanced(withCategory(current, hit.id)));
        return;
      }

      if (slot.take === 'tags') {
        const { hit, missed } = matchTags(labels, words);
        setUnmade(missed);
        if (hit.length === 0) {
          // Nothing recognised. The question comes round again with whatever
          // was said waiting on the chips to be made, if that is what it was.
          await askIntake(withTags(current, []), true);
          return;
        }
        await askIntake(advanced(withTags(current, hit.map((tag) => tag.id))));
        return;
      }

      const next = take(current, words);
      // Unmoved means the question was required and nothing usable came back.
      await askIntake(next, next.at === current.at);
    },
    [add, askIntake, categories, dropIntake, labels],
  );

  // ── the fourth loop: a whole update, sorted ───────────────────────────

  /**
   * Reads out what is being asked about the batch, or files it when nothing is.
   *
   * The same shape as `askIntake` and deliberately so — one question spoken,
   * the ear opened behind it, the panel below showing the other way to answer.
   * What differs is how few questions there are: everything the paragraph
   * already said is already answered, so this is usually a look at the list
   * and then the filing.
   */
  const askSorted = React.useCallback(
    async (next: Sorted, again = false) => {
      setSorted(next);
      const ask = askingOf(next);

      if (!ask) {
        const done = fileSorted(next);
        if (!done) {
          // Why, rather than "I could not file that" — the two reasons are a
          // list somebody emptied and filing that is still missing, and a
          // sentence that does not say which leaves nothing to do about it.
          const why = sortedBlocking(next) ?? 'There was nothing left to file.';
          setSorted(null);
          setUnmade([]);
          await speak(why);
          return;
        }
        setSorted(null);
        setUnmade([]);
        add({ who: 'filed', text: done.receipt });
        await speak('Filed. Anything else?');
        return;
      }

      setPhase('sorting');
      const words = again ? nudge(ask) : question(next, ask);
      setSaid(words);
      add({ who: 'app', text: words });
      const how = await say(words, DEFAULT_VOICE);
      if (how !== 'cut') setEar((open) => (open ?? 0) + 1);
    },
    [add, speak],
  );

  /** Puts the whole batch down unwritten. */
  const dropSorted = React.useCallback(
    async (parting = 'Dropped it. Anything else?') => {
      setSorted(null);
      setUnmade([]);
      setPhase('talking');
      await speak(parting);
    },
    [speak],
  );

  /**
   * One answer to one of the batch's questions.
   *
   * Only four kinds of question exist here, and three of them are the same
   * three the intake asks — so the matching is the same matching, imported
   * rather than written again. A category said out loud has to mean the same
   * thing whichever door it was said at.
   */
  const tookSorted = React.useCallback(
    async (current: Sorted, spoken: string) => {
      const words = spoken.trim();
      const ask = askingOf(current);
      if (!ask) return;
      add({ who: 'you', text: words });

      if (refused(words) && ask.of === 'review') {
        await dropSorted();
        return;
      }
      if (/^(cancel|forget it|never ?mind|drop it|drop that|stop that|leave it)[.!]*$/i.test(words)) {
        await dropSorted();
        return;
      }

      if (ask.of === 'review') {
        // Anything that is not a refusal moves on. The list is on screen with
        // a ✕ on every row and the kinds one tap apart — arguing with it out
        // loud is slower than fixing it, and a "no, the second one is an idea"
        // parsed by regex is how the wrong record gets filed confidently.
        await askSorted(reviewed(current));
        return;
      }

      if (ask.of === 'due') {
        const when = dueSpoken(words);
        if (when === undefined && !saidNothing(words)) {
          await askSorted(current, true);
          return;
        }
        // Undefined here is "no deadline", which `saidNothing` has already
        // vouched for — an empty `Dated` is how that is written down.
        await askSorted(owedAt(current, ask.item.id, when ?? {}));
        return;
      }

      if (ask.of === 'category') {
        const hit = matchCategory(categories, words);
        if (!hit) {
          await askSorted(current, true);
          return;
        }
        await askSorted(withCategoryOn(current, hit.id));
        return;
      }

      const { hit, missed } = matchTags(labels, words);
      setUnmade(missed);
      if (hit.length === 0) {
        await askSorted(current, true);
        return;
      }
      await askSorted(withTagsOn(current, hit.map((tag) => tag.id)));
    },
    [add, askSorted, categories, dropSorted, labels],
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

      if (plan.act.kind === 'log') {
        // Said first, then handed over — the same shape as the questions
        // below it: the line is the app telling you what is about to happen,
        // and the first question follows it.
        await speak(plan.say, false);
        await askIntake(
          startIntake(plan.act.type, {
            ...(plan.act.text ? { text: plan.act.text } : {}),
            ...(plan.act.when ? { on: plan.act.when } : {}),
          }),
        );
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
    [add, askIntake, nextQuestion, speak, stop],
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

      // ── an update, rather than an instruction ────────────────────────
      //
      // Somebody who has just said four sentences is telling you about their
      // afternoon, not asking for one thing. Running that through the act
      // matcher gets one act out of four facts — a task with no deadline, no
      // attendees and no reference, followed by a march of questions asking
      // for the three things they had already said. So a paragraph goes to
      // the sorter first and is answered with what is in it.
      //
      // Only a paragraph. One line is an instruction and belongs to the acts
      // below, where "tick that off" and "how many steps" live — and a sorter
      // handed "what have I got left today" would cheerfully file it as an
      // idea.
      if (worthSorting(words)) {
        // The model first, and the device when the model cannot be reached.
        // Never the conversation below: handed a paragraph, it asks for the
        // first task's name, then its deadline, then the second task's name,
        // and asks several of them twice. That loop is what the sorter exists
        // to end, and leaving it one dropped request away means it is still
        // there — which is exactly how it came back.
        const found = isApiConfigured ? await segmentSaid(words) : [];
        const items = found.length > 0 ? found : sortLocally(words);
        if (items.length > 0) {
          // What the paragraph already said about where it goes. Asking for a
          // category somebody has just named is the same failure as asking for
          // a deadline they just gave.
          await askSorted(
            withFilingSaid(sortedOf(items), filingSaid(words, categories, labels)),
          );
          return;
        }
        // Not one clause in it was worth filing, which is a different thing
        // from the sorter being unreachable. The acts below are the floor.
      }

      const brief = briefOf(getState());
      const plan = isApiConfigured
        ? (await assistantTurn({ said: words, turns: sofar, brief })) ?? localPlan(words, brief)
        : localPlan(words, brief);

      await carry(plan, sofar);
    },
    [add, askSorted, carry, categories, labels, said, stop, turns],
  );

  /** An answer, from any loop — the microphone does not know which is running. */
  const took = React.useCallback(
    (spoken: string | null) => {
      if (sorted) {
        setEar(null);
        if (!spoken?.trim()) {
          setPhase('sorting');
          return;
        }
        void tookSorted(sorted, spoken);
        return;
      }
      if (intake) {
        setEar(null);
        // Silence at one of these is not an answer and not a refusal either.
        // The question comes round again rather than being waved away on
        // somebody's behalf — see `askIntake`.
        if (!spoken?.trim()) {
          setPhase('logging');
          return;
        }
        void logged(intake, spoken);
        return;
      }
      const prompt = asking;
      if (prompt) {
        setEar(null);
        void answered(prompt, spoken ?? '');
        return;
      }
      void heard(spoken);
    },
    [answered, asking, heard, intake, logged, sorted, tookSorted],
  );

  /** The opening line, as soon as the screen is up. */
  React.useEffect(() => {
    void speak(OPENING);
    // Once. Re-running it would restart the conversation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const waiting = phase === 'thinking';

  // ── the slash menu ────────────────────────────────────────────────────

  /** What is happening, in the terms the command table is written in. */
  const where: Where = sorted ? 'sorted' : intake ? 'intake' : 'talking';
  /** The query being typed after the slash, or null for ordinary prose. */
  const query = slashOf(draft);
  /**
   * The questions this run actually has.
   *
   * `/deadline` belongs to a task and to nothing else — a meeting has no slot
   * for one — so the row is filtered out rather than offered and then refused.
   * A command that appears and does nothing is worse than one that is missing.
   */
  const slots = React.useMemo(() => {
    if (sorted) return ['category', 'tags'];
    return intake ? slotsFor(intake.kind).map((s) => s.id) : [];
  }, [intake, sorted]);
  const offered = React.useMemo(
    () => (query === null ? [] : matchCommands(query, where, slots)),
    [query, slots, where],
  );

  /** Does what a command says, in whatever is running when it was picked. */
  const run = (command: Command) => {
    setDraft('');
    hush();
    setEar(null);
    const doing = command.doing;

    switch (doing.do) {
      case 'log':
        void askIntake(startIntake(doing.type));
        return;
      case 'questions':
        queue.current = questionsToRun(getState());
        if (queue.current.length === 0) {
          void speak('Nothing is waiting. You are up to date.');
          return;
        }
        void nextQuestion();
        return;
      case 'done':
        void stop();
        return;
      case 'drop':
        void (sorted ? dropSorted() : dropIntake());
        return;
      case 'file':
        // Only offered on a sorted batch, where moving on with nothing left to
        // ask is what files it.
        if (sorted) void askSorted(reviewed(sorted));
        return;
      case 'skip':
        if (intake) void askIntake(skip(intake));
        return;
      case 'jump':
        if (sorted) {
          // The filing is drawn from the review onwards, so getting to it is
          // getting past the review.
          void askSorted(reviewed(sorted));
          return;
        }
        if (intake) {
          const want = doing.to === 'deadline' ? 'when' : doing.to;
          void askIntake(jumpTo(intake, want));
        }
        return;
    }
  };

  const send = () => {
    // A slash line is a command being confirmed rather than a sentence being
    // sent: return takes the first row, which is the one the menu marks. A
    // query matching nothing is left in the field rather than filed as prose.
    if (query !== null) {
      if (offered.length > 0) run(offered[0]);
      return;
    }
    const typed = draft.trim();
    if (!typed) return;
    hush();
    setEar(null);
    took(typed);
  };

  // ── the controls under a question being asked about an entry ──────────

  /** The question the intake is on, when one is running. */
  const slot = intake ? slotOf(intake) : null;
  /** And the one the sorted batch is on. */
  const ask: Asking = sorted ? askingOf(sorted) : null;

  /**
   * Which part of the batch the panel is showing.
   *
   * `asking` works the question out from the content, which means it goes
   * quiet the instant the content is complete — and the panel used to be drawn
   * only while it had something to ask. So tapping the last tag answered the
   * last question, the question vanished, and the panel took the File it
   * button down with it before anybody could press it: the batch sat there
   * fully answered and unwritten, and the screen looked like it had simply
   * forgotten. `ready` is that state, named, so it can be drawn.
   */
  const step: NonNullable<Asking>['of'] | 'ready' = ask?.of ?? 'ready';
  /** Whether the panel is at the filing, by either of the two names for it. */
  const onFiling = step === 'category' || step === 'tags' || step === 'ready';

  /** Moves the batch on by hand, for the questions answered by tapping. */
  const onwardSorted = () => {
    if (!sorted) return;
    hush();
    setEar(null);
    // At `ready` this hands `askSorted` a batch with nothing left to ask,
    // which is exactly how it knows to file.
    void askSorted(step === 'review' ? reviewed(sorted) : sorted);
  };

  /**
   * The templates that can actually be run.
   *
   * A template with no questions in it is a draft, and the Templates screen
   * greys its Run out for exactly that reason. A shortcut rail is the wrong
   * place to put a button that does nothing, so those are left off entirely
   * rather than drawn dead.
   */
  const flows = React.useMemo(
    () => (onRunTemplate ? state.templates.filter((t) => t.questions.length > 0) : []),
    [onRunTemplate, state.templates],
  );

  /** The heading whichever loop is filing against, for a label made under it. */
  const filedUnder = sorted ? sorted.categoryId : intake?.answers.categoryId;

  /**
   * Everybody this run has named, minus the ones that are already labels.
   *
   * The app is *told* who was there — "Who was it with?" is a question with a
   * list of people for an answer, and a spoken paragraph says it just as
   * plainly — and until now the only thing it did with them was write them
   * into a line of prose. Nothing in the journal could be filtered by a name,
   * so finding everything involving Mohith meant reading a month of meetings.
   *
   * Offered beside the filing, one tap each, exactly like the words said at
   * the tags question. Offered rather than minted, for the same reason: a name
   * off a transcript is a name that might be misheard, and a misheard word in
   * the vocabulary is a tag nobody chose and nobody can find.
   *
   * Ones that are already labels are left out — putting an existing tag on is
   * what the picker above is for, and a second control that did it would be
   * the same word in two places doing two different things.
   */
  const named = React.useMemo(() => {
    const names = sorted ? peopleInSorted(sorted) : intake ? peopleInIntake(intake) : [];
    const on = new Set(
      (sorted ? sorted.tagIds : (intake?.answers.tagIds ?? [])).map((id) =>
        vocabulary.find((tag) => tag.id === id)?.label.toLowerCase(),
      ),
    );
    return names.filter((name) => !on.has(name.toLowerCase()));
  }, [intake, sorted, vocabulary]);

  /**
   * A label made on the spot for whichever loop asked for one.
   *
   * The rule about what a new label looks like — the heading's colour, the
   * heading as its parent, and the word that already exists where one does —
   * is `makeLabel`, which the filing picker on every other screen now makes
   * labels through as well. This was that rule's second copy.
   */
  const makeTag = (label: string) => {
    const tag = makeLabel(label, filedUnder);
    if (!tag) return null;
    if (sorted) setSorted((on) => (on ? withTagsOn(on, [tag.id]) : on));
    else setIntake((on) => (on ? withTags(on, [tag.id]) : on));
    setUnmade((rest) => rest.filter((word) => word !== label));
    return tag;
  };

  /**
   * Moves on by hand, for the two questions that are answered by tapping.
   *
   * It cannot move past a question that is not answered — `advanced` only
   * moves when the slot has what it wants — so the button under the picker is
   * both the way on and the statement that there is nothing more to do here.
   */
  const onward = () => {
    if (!intake) return;
    const next = advanced(intake);
    if (next.at === intake.at) return;
    hush();
    setEar(null);
    void askIntake(next);
  };

  /** One of the named answers, tapped rather than said. */
  const pick = (value: string) => {
    if (!intake) return;
    hush();
    setEar(null);
    void askIntake(choose(intake, value));
  };

  /** Past a question there is no answer to. Never the filing — see `skip`. */
  const pass = () => {
    if (!intake) return;
    hush();
    setEar(null);
    void askIntake(skip(intake));
  };

  const filing = slot?.take === 'category' || slot?.take === 'tags';
  const last = !!intake && advanced(intake).at >= slotsFor(intake.kind).length;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <ScreenHeader title="Assistant" onBack={leave} />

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

      {/* ── a whole update, sorted ──────────────────────────────────────
          What was heard in a paragraph, shown back as the records it will
          become. This is the review the voice cannot give you: "one meeting,
          two tasks and a reference" is a sentence, and the four rows below
          are the thing you can actually check and correct. */}
      {sorted && (
        <View style={styles.log}>
          <Text style={styles.logKind}>
            {step === 'review' ? 'What I heard' : `Filing ${sorted.items.length}`}
          </Text>

          <ScrollView style={styles.sortedList} keyboardShouldPersistTaps="handled">
            {sorted.items.map((item) => (
              <SortedRow
                key={item.id}
                item={item}
                asking={ask?.of === 'due' && ask.item.id === item.id}
                onKind={(type) => setSorted((on) => (on ? asKind(on, item.id, type) : on))}
                onDue={() => {
                  hush();
                  setEar(null);
                  setDueOn(item.id);
                }}
                onDrop={() => {
                  // Taking the last one out ends the batch rather than
                  // leaving an empty panel with a dead File it button on it:
                  // a list nobody wants any of is a list that is finished.
                  const left = without(sorted, item.id);
                  if (left.items.length === 0) {
                    hush();
                    setEar(null);
                    void dropSorted('Nothing left to file. Anything else?');
                    return;
                  }
                  setSorted(left);
                }}
              />
            ))}
          </ScrollView>

          {/* The one deadline the sorter could not pin down. Three chips for
              the answers people give when they have not decided, and a way
              into the sheet for the one who has — "by the end of the week" is
              what somebody says instead of choosing, and the whole point of
              asking is to get them to choose. */}
          {ask?.of === 'due' && (
            <View style={styles.chips}>
              {[
                ['Today', 0],
                ['Tomorrow', 1],
                ['Next week', 7],
                ['No deadline', -1],
              ].map(([label, days]) => (
                <Pressable
                  key={label as string}
                  onPress={() => {
                    hush();
                    setEar(null);
                    const at = new Date();
                    at.setDate(at.getDate() + (days as number));
                    void askSorted(
                      owedAt(
                        sorted,
                        ask.item.id,
                        // A day and no hour: the chip named one and no more.
                        (days as number) < 0 ? {} : { due: dueAt(dayKey(at)), timed: false },
                      ),
                    );
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={label as string}
                  style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
                >
                  <Text style={styles.chipText}>{label as string}</Text>
                </Pressable>
              ))}
              <Pressable
                onPress={() => {
                  hush();
                  setEar(null);
                  setDueOn(ask.item.id);
                }}
                accessibilityRole="button"
                accessibilityLabel="Set an hour, an alert and a repeat"
                style={({ pressed }) => [styles.chip, styles.chipMake, pressed && styles.pressed]}
              >
                <Text style={styles.chipMakeText}>Set it properly…</Text>
              </Pressable>
            </View>
          )}

          {onFiling && (
            <FilingPicker
              categories={categories}
              tags={labels}
              categoryId={sorted.categoryId}
              tagIds={sorted.tagIds}
              // Made, not attached: the picker puts it on through
              // `onToggleTag` like any other label, and `makeTag` beside this
              // would attach it as well — which the picker's own toggle would
              // then take straight back off.
              onCreateTag={(label) => makeLabel(label, sorted.categoryId)}
              locked={false}
              requireCategoryForTags
              onCategory={(categoryId) =>
                setSorted((on) => (on ? withCategoryOn(on, categoryId) : on))
              }
              onToggleTag={(tagId) => setSorted((on) => (on ? toggleSortedTag(on, tagId) : on))}
            />
          )}

          {/* Who this run named, as labels to put on with one tap.
              The app was told these — at the question that asks, or in the
              paragraph itself — and could do nothing with them but write them
              into a line of prose. See `named`. */}
          {onFiling && named.length > 0 && (
            <View style={styles.chips}>
              <Text style={styles.chipsLead}>Named here</Text>
              {named.map((name) => (
                <Pressable
                  key={name}
                  onPress={() => makeTag(name)}
                  accessibilityRole="button"
                  accessibilityLabel={`Tag it with ${name}`}
                  style={({ pressed }) => [styles.chip, styles.chipWho, pressed && styles.pressed]}
                >
                  <Text style={styles.chipWhoText}>＋ {name}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {onFiling && unmade.length > 0 && (
            <View style={styles.chips}>
              {unmade.map((word) => (
                <Pressable
                  key={word}
                  onPress={() => makeTag(word)}
                  accessibilityRole="button"
                  accessibilityLabel={`Make the tag ${word} and add it`}
                  style={({ pressed }) => [styles.chip, styles.chipMake, pressed && styles.pressed]}
                >
                  <Text style={styles.chipMakeText}>＋ {hashed(word)}</Text>
                </Pressable>
              ))}
            </View>
          )}

          <View style={styles.logTools}>
            <Pressable
              onPress={() => {
                hush();
                setEar(null);
                void dropSorted();
              }}
              accessibilityRole="button"
              accessibilityLabel="Drop all of this"
              style={({ pressed }) => [styles.logQuiet, pressed && styles.pressed]}
            >
              <Text style={styles.logQuietText}>Drop it</Text>
            </Pressable>

            <View style={styles.spacer} />

            {step !== 'due' && (() => {
              // Dead until there is nothing left to ask, which is how the rule
              // that the filing is not optional reads on screen.
              const held = step !== 'review' && !!sortedBlocking(sorted);
              return (
                <Pressable
                  onPress={onwardSorted}
                  disabled={held}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: held }}
                  accessibilityLabel={step === 'review' ? 'That is right' : 'File all of it'}
                  style={({ pressed }) => [
                    styles.logOn,
                    held && styles.logOff,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.logOnText}>
                    {step === 'review' ? "That's right" : 'File it'}
                  </Text>
                </Pressable>
              );
            })()}
          </View>
        </View>
      )}

      {/* ── the entry being taken down ──────────────────────────────────
          Everything here is the other way of answering the question that was
          just read out. The microphone below is the first way and this is not
          a fallback to it: a category is a word out of a list you wrote, and
          picking one off the list is frequently faster and always surer than
          saying it and hoping it was heard. Both doors, one question. */}
      {intake && slot && (
        <View style={styles.log}>
          {/* What is being taken down and how far through it is — not the
              question again. The question is the line directly above this, in
              the conversation where it was asked, and a panel that repeats it
              reads as a second question rather than as the way to answer the
              first. How many are left is the one thing the conversation
              cannot say: a voice has no progress bar. */}
          <Text style={styles.logKind}>
            {INTAKE_LABEL[intake.kind]} · {intake.at + 1} of {slotsFor(intake.kind).length}
          </Text>
          {slot.hint && <Text style={styles.logHint}>{slot.hint}</Text>}

          {/* The named answers, where the question has them. */}
          {slot.take === 'choice' && (
            <View style={styles.chips}>
              {(slot.options ?? []).map((option) => (
                <Pressable
                  key={option.value || 'none'}
                  onPress={() => pick(option.value)}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
                >
                  <Text style={styles.chipText}>{option.label}</Text>
                </Pressable>
              ))}

              {/* The deadline question, and only that one, opens onto the whole
                  sheet. "Today / Tomorrow / Next week / No deadline" are the
                  four answers somebody says out loud, and they were also the
                  only four the app could hold — so an entry taken down by
                  conversation could never be given an hour, an early alert or
                  a repeat. It can now, by the same control the composer uses.
                  See `owedIn`. */}
              {slot.id === 'when' && (
                <Pressable
                  onPress={() => {
                    hush();
                    setEar(null);
                    setDueOn('intake');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Set an hour, an alert and a repeat"
                  style={({ pressed }) => [styles.chip, styles.chipMake, pressed && styles.pressed]}
                >
                  <Text style={styles.chipMakeText}>Set it properly…</Text>
                </Pressable>
              )}
            </View>
          )}

          {/* The heading and its labels — the app's own filing control, so
              that filing an entry here and filing one anywhere else is the
              same act performed on the same thing. */}
          {filing && (
            <FilingPicker
              categories={categories}
              tags={labels}
              categoryId={intake.answers.categoryId}
              tagIds={intake.answers.tagIds}
              onCreateTag={(label) => makeLabel(label, intake.answers.categoryId)}
              locked={false}
              requireCategoryForTags
              onCategory={(categoryId) =>
                setIntake((on) => (on ? withCategory(on, categoryId) : on))
              }
              onToggleTag={(tagId) => setIntake((on) => (on ? toggleTag(on, tagId) : on))}
            />
          )}

          {/* Who this run named, as labels to put on with one tap.
              The app was told these — at the question that asks, or in the
              paragraph itself — and could do nothing with them but write them
              into a line of prose. See `named`. */}
          {filing && named.length > 0 && (
            <View style={styles.chips}>
              <Text style={styles.chipsLead}>Named here</Text>
              {named.map((name) => (
                <Pressable
                  key={name}
                  onPress={() => makeTag(name)}
                  accessibilityRole="button"
                  accessibilityLabel={`Tag it with ${name}`}
                  style={({ pressed }) => [styles.chip, styles.chipWho, pressed && styles.pressed]}
                >
                  <Text style={styles.chipWhoText}>＋ {name}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {/* Words that were said at the labels question and are not labels
              yet. Offered rather than made: a misheard word becoming a
              permanent tag nobody saw is how a vocabulary fills with rubbish. */}
          {slot.take === 'tags' && unmade.length > 0 && (
            <View style={styles.chips}>
              {unmade.map((word) => (
                <Pressable
                  key={word}
                  onPress={() => makeTag(word)}
                  accessibilityRole="button"
                  accessibilityLabel={`Make the tag ${word} and add it`}
                  style={({ pressed }) => [styles.chip, styles.chipMake, pressed && styles.pressed]}
                >
                  <Text style={styles.chipMakeText}>＋ {hashed(word)}</Text>
                </Pressable>
              ))}
            </View>
          )}

          <View style={styles.logTools}>
            {/* Out of it, writing nothing. The alternative — a half-answered
                entry filed under whatever it had so far — is the thing this
                whole loop exists to prevent. */}
            <Pressable
              onPress={() => {
                hush();
                setEar(null);
                void dropIntake();
              }}
              accessibilityRole="button"
              accessibilityLabel="Drop this entry"
              style={({ pressed }) => [styles.logQuiet, pressed && styles.pressed]}
            >
              <Text style={styles.logQuietText}>Drop it</Text>
            </Pressable>

            {/* Only where there is something to skip. The last two questions
                are not among them — see `lib/intake`. */}
            {!slot.required && !filing && (
              <Pressable
                onPress={pass}
                accessibilityRole="button"
                accessibilityLabel="Skip this question"
                style={({ pressed }) => [styles.logQuiet, pressed && styles.pressed]}
              >
                <Text style={styles.logQuietText}>Skip</Text>
              </Pressable>
            )}

            <View style={styles.spacer} />

            {/* The way on, for the questions answered by tapping. Dead until
                the question has been answered, which is how the rule that the
                filing is not optional reads on screen. */}
            {filing && (
              <Pressable
                onPress={onward}
                disabled={advanced(intake).at === intake.at}
                accessibilityRole="button"
                accessibilityState={{ disabled: advanced(intake).at === intake.at }}
                accessibilityLabel={last ? 'File it' : 'Next question'}
                style={({ pressed }) => [
                  styles.logOn,
                  advanced(intake).at === intake.at && styles.logOff,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.logOnText}>{last ? 'File it' : 'Next'}</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}

      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {/* What there is to log, as a row of taps.
            Talking is the way in and it is not the only one anybody has. The
            kinds were reachable by saying "log a meeting", or by typing
            `/meeting` into a menu you have to know exists — which made the
            one decision the assistant never has to guess at the one you could
            not simply point at. Every chip here does exactly what the word
            does: `startIntake`, and the first question follows.

            Only with nothing in progress. Starting a meeting halfway through a
            meal throws the meal away, which is the same rule the slash menu
            follows — see `Where` in `lib/commands`. */}
        {/* The flows somebody has already written, above the kinds.
            A template is a short interview — a fixed list of questions, read
            out in order, whose answers become one entry — which is this screen
            with the improvisation taken out. It lived on a settings page two
            taps off the dashboard, so the flows a person had actually built
            were the hardest way in to the thing they were built for.

            Above rather than among the kinds, and led by a word, because they
            are a different offer: a kind starts a conversation the assistant
            drives, and a flow runs a script you wrote. Reading them as one rail
            would make "Meeting" mean two things on one line. */}
        {!intake && !sorted && flows.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.kinds}
          >
            <Text style={styles.railLead}>Flows</Text>
            {flows.map((template) => (
              <Pressable
                key={template.id}
                onPress={() => {
                  // The interview takes the microphone and the speaker from
                  // here, so this stops talking before it hands over.
                  hush();
                  setEar(null);
                  onRunTemplate?.(template);
                }}
                disabled={waiting}
                accessibilityRole="button"
                accessibilityState={{ disabled: waiting }}
                accessibilityLabel={`Run ${template.label}, ${template.questions.length} ${
                  template.questions.length === 1 ? 'question' : 'questions'
                }`}
                style={({ pressed }) => [
                  styles.kind,
                  styles.flow,
                  waiting && styles.kindOff,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.flowMark}>🎙</Text>
                <Text style={styles.kindText} numberOfLines={1}>{template.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        {!intake && !sorted && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.kinds}
          >
            {flows.length > 0 && <Text style={styles.railLead}>Log</Text>}
            {INTAKE_KINDS.map((kind) => (
              <Pressable
                key={kind}
                onPress={() => {
                  hush();
                  setEar(null);
                  void askIntake(startIntake(kind));
                }}
                disabled={waiting}
                accessibilityRole="button"
                accessibilityState={{ disabled: waiting }}
                accessibilityLabel={`Log ${article(INTAKE_LABEL[kind])}`}
                style={({ pressed }) => [
                  styles.kind,
                  waiting && styles.kindOff,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.kindText}>{INTAKE_LABEL[kind]}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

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

          </>
        )}

        {/* The quiet room's way in, and the only way to the slash menu — so it
            stays put whether or not the microphone is open. It used to swap
            out for the listener, which meant the commands that only exist
            mid-run (`/category`, `/deadline`, `/skip`) were unreachable at
            exactly the moment they apply: the ear opens behind every question,
            so the field was gone for all of them. Typing takes the microphone
            back; see `send` and `run`, which both hush it. */}
        {query !== null && <SlashMenu commands={offered} onPick={run} />}

        {/* The same field the interview has — one control, so a quiet room is
            answered the same way whichever conversation you are in. Never
            withheld: the microphone being open is not a reason to take away
            the way to answer without it. See `TalkField`. */}
        <TalkField
          value={draft}
          onChange={setDraft}
          onSend={send}
          placeholder={ear !== null ? 'Or type it — / for commands' : 'Or type it'}
          label="Say something to the assistant"
        />

        <Pressable
          onPress={leave}
          accessibilityRole="button"
          accessibilityLabel="Finish talking"
          style={({ pressed }) => [styles.done, pressed && styles.pressed]}
        >
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      {/* The same deadline sheet the composer opens, over whichever of the two
          loops asked for it. Everything the app knows how to promise about an
          hour is set in one place, whether the entry was typed, spoken in a
          paragraph or taken down a question at a time. See `DueSheet`. */}
      {dueOn !== null && (
        <DueSheet
          value={
            dueOn === 'intake'
              ? (intake?.answers.owed ?? {})
              : (sorted?.items.find((item) => item.id === dueOn) ?? {})
          }
          onChange={(next: Dated) => {
            if (dueOn === 'intake') {
              setIntake((on) => (on ? owedIn(on, next) : on));
              return;
            }
            setSorted((on) => (on ? owedAt(on, dueOn, next) : on));
          }}
          onClose={() => setDueOn(null)}
        />
      )}
    </View>
  );
}

/**
 * "Idea" -> "an idea", "Meeting" -> "a meeting".
 *
 * A vowel test rather than a list of exceptions: `Idea` and `Entry` are both
 * kinds and both take "an", so a special case for one of them is a special
 * case somebody adds a third kind without noticing.
 */
const article = (label: string) =>
  `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label.toLowerCase()}`;

/**
 * One thing the sorter found, as a row you can correct.
 *
 * The kind is a strip of words rather than a dropdown, because the whole point
 * of showing this is that the one mistake worth catching — a reference filed as
 * a task you now believe you owe — should be one tap to fix and impossible to
 * miss. A menu hides exactly the thing the review exists to reveal.
 */
function SortedRow({
  item,
  asking,
  onKind,
  onDue,
  onDrop,
}: {
  item: Segment;
  /** Whether this is the row the deadline question is about. */
  asking: boolean;
  onKind: (type: Segment['type']) => void;
  /**
   * Opens the deadline sheet on this row.
   *
   * The review is the one moment somebody is looking straight at a task and
   * thinking about when it is owed, and until now all it could offer was four
   * chips on the one row the sorter had failed to date. Everything the
   * composer can set is set here too, on any task, said or not. See `DueSheet`.
   */
  onDue: () => void;
  onDrop: () => void;
}) {
  const owed = item.due !== undefined ? owedLabel(item) : item.dueSaid ? 'when?' : null;
  return (
    <View style={[styles.sortedRow, asking && styles.sortedRowOn]}>
      <View style={styles.sortedHead}>
        <Text style={styles.sortedText}>{item.text}</Text>
        <Pressable
          onPress={onDrop}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Drop ${item.text}`}
          style={({ pressed }) => [styles.logQuiet, pressed && styles.pressed]}
        >
          <Text style={styles.logQuietText}>✕</Text>
        </Pressable>
      </View>

      <View style={styles.sortedKinds}>
        {SEGMENT_KINDS.map((kind) => {
          const on = kind === item.type;
          return (
            <Pressable
              key={kind}
              onPress={() => onKind(kind)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${item.text} as ${SEGMENT_LABEL[kind]}`}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <Text style={[styles.sortedKind, on && styles.sortedKindOn]}>
                {SEGMENT_LABEL[kind]}
              </Text>
            </Pressable>
          );
        })}
        {/* What it already knows about when it is owed, and the way to change
            it. A deadline the sorter read out of the sentence is the thing most
            worth seeing back, and "when?" is what it looks like when one was
            meant and not given.

            On tasks only: an idea can carry a deadline in the journal, but a
            reference and a meal cannot, and a row that offered one to all six
            kinds would be offering something four of them would drop on the
            way to being filed. See `asKind`. */}
        {item.type === 'task' && (
          <Pressable
            onPress={onDue}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={
              owed ? `${item.text} is due ${owed} — change it` : `Set when ${item.text} is owed`
            }
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <Text style={[styles.sortedDue, !owed && styles.sortedDueOff]}>
              {owed ?? '＋ deadline'}
            </Text>
          </Pressable>
        )}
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

  /**
   * The entry being taken down, between the conversation and the microphone.
   *
   * Above the footer rather than inside it, because the footer is how you
   * answer *anything* and this is about one question in particular. It sits on
   * its own ground so that the question, the chips and the way on read as one
   * card belonging to one entry.
   */
  log: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 6,
    gap: 10,
    backgroundColor: color.card,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  logKind: { ...type.eyebrow, color: color.primaryInk },
  logHint: { ...type.small, fontSize: 11, color: color.inkFaint },
  /**
   * The kinds, as a row above the microphone.
   *
   * Quiet — outlined words rather than filled buttons. They are a shortcut
   * past a sentence, not the thing the screen is for: the microphone below
   * them is still the way in, and a row of solid buttons over it would read as
   * a menu the talking was an alternative to.
   */
  kinds: { flexDirection: 'row', gap: 8, paddingBottom: 12, paddingHorizontal: 2 },
  kind: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  kindOff: { opacity: 0.5 },
  /** Names the rail beside it, so two rows of chips are two different offers. */
  railLead: { ...type.eyebrow, fontSize: 10, color: color.inkFaint, alignSelf: 'center' },
  /**
   * A saved flow, told apart from a kind by the microphone it wears.
   *
   * The same badge the Templates screen puts on every row, so a flow is
   * recognisably the same object in both places — and the glyph rather than a
   * second colour, because the colour on this page already means "the thing in
   * progress".
   */
  flow: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 190 },
  flowMark: { fontSize: 12 },
  kindText: { ...type.small, fontSize: 12.5, fontFamily: font.medium, color: color.ink },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
  chipText: { ...type.small, fontSize: 12.5, fontFamily: font.semibold, color: color.inkSoft },
  /** A label that does not exist yet: dashed, because it is an offer. */
  chipMake: { borderStyle: 'dashed', borderColor: color.primary, backgroundColor: 'transparent' },
  chipMakeText: { ...type.small, fontSize: 12.5, fontFamily: font.semibold, color: color.primaryInk },
  /**
   * A person the run named, offered as a label.
   *
   * Solid where a word to be made is dashed, and in the other accent: these
   * were not guessed at from a stray capital, they were *said* in answer to a
   * question about people — a stronger claim, and one worth looking different.
   */
  chipsLead: { ...type.eyebrow, fontSize: 10, color: color.inkFaint, alignSelf: 'center' },
  chipWho: { borderColor: color.secondary, backgroundColor: color.secondaryFixed },
  chipWhoText: { ...type.small, fontSize: 12.5, fontFamily: font.semibold, color: color.secondaryInk },
  /** The rows a sorted paragraph became, before any of them is written. */
  sortedList: { maxHeight: 210 },
  sortedRow: {
    gap: 6,
    paddingVertical: 8,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  sortedRowOn: { backgroundColor: color.surface, borderRadius: radius.md, paddingHorizontal: 8 },
  sortedHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  sortedText: { flex: 1, ...type.body, color: color.ink },
  sortedKinds: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  sortedKind: { ...type.small, fontSize: 11, color: color.inkFaint },
  sortedKindOn: { fontFamily: font.bold, color: color.primaryInk },
  sortedDue: { ...type.small, fontSize: 11, fontFamily: font.semibold, color: color.primary },
  /** Nothing set yet: an offer rather than a fact, so it reads as one. */
  sortedDueOff: { color: color.inkFaint, fontFamily: font.regular },
  logTools: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  spacer: { flex: 1 },
  logQuiet: { paddingHorizontal: 8, paddingVertical: 8 },
  logQuietText: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.inkFaint },
  logOn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: radius.full,
    backgroundColor: color.primary,
  },
  logOff: { backgroundColor: color.inkFaint },
  logOnText: { ...type.small, fontFamily: font.semibold, color: color.onAccent },

  foot: {
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 10,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
    backgroundColor: color.card,
  },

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
  done: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 16 },
  doneText: { ...type.small, fontFamily: font.semibold, color: color.inkSoft },
  pressed: { opacity: 0.6 },
});
