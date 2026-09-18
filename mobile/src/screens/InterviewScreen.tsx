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
import { ConversationEntryTools } from '../components/ConversationEntryTools';
import { FilingPicker } from '../components/FilingPicker';
import { Listener } from '../components/Listener';
import { DueSheet } from '../components/DueSheet';
import { ScreenHeader } from '../components/ScreenHeader';
import { TalkField, TalkLine, talk } from '../components/Talk';
import { toast } from '../components/Toast';
import { composeEntry, isApiConfigured, nextQuestion, type Turn } from '../ai';
import {
  captureEntryLocation,
  placeAt,
  saveEntryLocation,
  type EntryPlace,
} from '../lib/entryLocation';
import { chosenCategory, makeLabel, offeredTags, withCategory } from '../lib/filing';
import { fileEntry, objectTimelineKindFor, OWEABLE } from '../lib/fileEntry';
import { earlyLabel, owedLabel, splitDue } from '../lib/deadline';
import { hush, say, type Said } from '../speech';
import { actions, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import {
  categoriesOf,
  PRIORITY_LABEL,
  repeatLabel,
  tagsIn,
  TYPE_LABEL,
  type Dated,
  type EntryType,
  type Template,
} from '../types';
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

/**
 * The interview as it was conducted: each question, then the answer it got.
 *
 * A blank line between pairs and a plain break inside one, so the two halves
 * read as a pair without any punctuation the reader never said. Unanswered
 * questions are already gone by the time this runs — see `finish` — so nothing
 * here is a heading over an empty space.
 */
export function asAsked(turns: Turn[]): string {
  return turns.map((turn) => `${turn.q.trim()}\n${turn.a.trim()}`).join('\n\n');
}

export function InterviewScreen({
  template,
  tagIds: filed,
  handsFree = false,
  onDone,
  onConversationDepthChange,
}: {
  template: Template;
  /**
   * What it is filed under before a word is said.
   *
   * A run started from a dial seat arrives with the seat's own labels on it,
   * the same ones a recording made from that seat would have carried. The
   * filing card still shows them and they can still be taken off — this is
   * where the entry starts, not where it is stuck.
   */
  tagIds?: string[];
  /**
   * Whether the run answers itself.
   *
   * Off, this is a conversation you drive: the question is read out, and you
   * type or press the microphone when you are ready. On, there is nothing to
   * press — each question is read out, the microphone opens behind it, and
   * five seconds of quiet is taken as the end of the answer. See `Listener`.
   *
   * It is a property of the door rather than of the template, because the two
   * doors are asking different things of you. A run started from the dial was
   * started by holding a button with one thumb, which is what someone does
   * when their hands are full and their eyes are elsewhere. A run started from
   * the Templates screen was started by somebody already reading the screen —
   * usually to see whether what they just wrote works — and taking the
   * keyboard away from them there would be taking away the way they test it.
  */
  handsFree?: boolean;
  onDone: () => void;
  /** Lets the shared host grow as answers join the interview. */
  onConversationDepthChange?: (depth: number) => void;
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
  /**
   * Whether the microphone is open for this question, and which question it is.
   *
   * A number rather than a flag, because it is the `key` on the listener: a new
   * question mounts a new one, which is what starts it. Null is a run that is
   * not listening — every run that is not hands-free, and the moments in a
   * hands-free one between an answer ending and the next question being read.
   */
  const [listeningTo, setListeningTo] = React.useState<number | null>(null);
  /** Whether it is being read out right now — see the speaker on the question. */
  const [speaking, setSpeaking] = React.useState(false);
  /**
   * Which turn the microphone is open for, or null for a closed one.
   *
   * A number rather than a flag, because it is also the listener's key: a new
   * turn has to mount a *new* recorder, and mounting is what opens the
   * microphone. The same shape the assistant uses — see `Listener`.
   */
  const [ear, setEar] = React.useState<number | null>(null);
  /**
   * When the entry is owed by, where it is a kind that can owe anything.
   *
   * A run of a template files a task or an idea like any other, and those
   * carry a deadline everywhere else in the app — the composer, the edit
   * sheet, both of the assistant's loops. This was the one way in that could
   * not, so a task spoken into a template landed undated and had to be found
   * and dated again afterwards. Asked here, beside the filing, because the two
   * are the same question: where does this go, and when is it owed.
   */
  const [owed, setOwed] = React.useState<Dated>({});
  /**
   * What it files as, which starts as the template's kind and need not stay.
   *
   * A template is written as one kind and run by somebody who has just thought
   * of something else: three sentences into an idea it turns out to be a thing
   * you have to do on Thursday. Held as state rather than read off the
   * template, so the row of tools under the microphone can move it — see
   * `ConversationEntryTools` — and so the deadline that only a task can carry appears the
   * moment it is a task.
   */
  const [kind, setKind] = React.useState<EntryType>(template.type);
  const [asking, setAsking] = React.useState(false);

  /** The tidied entry, once there is one to file. */
  const [title, setTitle] = React.useState('');
  const [text, setText] = React.useState('');
  /**
   * Anything that was not said out loud, added at the end.
   *
   * Its own box rather than more room in the one above, even though the one
   * above is editable and would take the words. The entry is the model's
   * write-up of the conversation — typing into it rewrites the record of what
   * was said, which is the wrong thing to do to a record. A note is something
   * added afterwards and knowing that later is worth the separate field: it
   * files on the end, marked, so the entry still reads as the interview and
   * the addition reads as an addition.
   *
   * It is stored as its own field on the record — `aside` — rather than
   * appended to the entry's words, so what was said and what was added stay
   * tellable apart for as long as the record lasts.
   */
  const [note, setNote] = React.useState('');
  const [tagIds, setTagIds] = React.useState<string[]>(filed ?? []);
  /** A location is staged with the interview and written only with its entry. */
  const [place, setPlace] = React.useState<EntryPlace | null>(null);
  const [locating, setLocating] = React.useState(false);

  const scroller = React.useRef<ScrollView>(null);

  // A completed exchange is a question plus its answer. The final filing form
  // needs the maximum available sheet height rather than a conversation slot.
  React.useEffect(() => {
    onConversationDepthChange?.(phase === 'filing' ? 6 : turns.length * 2);
  }, [onConversationDepthChange, phase, turns.length]);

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
      // A question that was cut short says nothing about whether the voice
      // works — it was interrupted, almost always by the answer starting. The
      // mark keeps whatever it last honestly knew rather than reporting a
      // silence the reader themselves caused.
      if (how !== 'cut') setSaid(how);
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
      const how = await speakOut(next);

      // The microphone opens once the question has finished being read, not
      // while it is being read: `say` resolves on the end of the clip for
      // exactly this. A question that could not be spoken at all still gets
      // listened for — it is on screen as text, and a run with no server is
      // meant to be worse rather than stuck. A question that was *cut* is the
      // one exception: something interrupted it, and that something is
      // already doing whatever it interrupted for.
      if (handsFree && how !== 'cut') setListeningTo((turn) => (turn ?? 0) + 1);
    },
    [handsFree, speakOut],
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
      setListeningTo(null);
      const answered = sofar.filter((turn) => turn.a.trim());
      if (answered.length === 0) {
        toast('Nothing was answered, so nothing was filed.');
        onDone();
        return;
      }

      setPhase('composing');
      const out = await composeEntry({ subject: kind, turns: answered });
      setTitle(out?.title ?? '');
      // Every question, with the answer it got, rather than the model's one
      // paragraph made out of them.
      //
      // The paragraph read better and said less. Three answers run together
      // lose which question each was answering, and a template *is* its
      // questions — somebody who wrote "What inspired it?" wants to know, six
      // months later, what the answer to that was, not to reverse-engineer it
      // out of a summary. The model is still asked, because the title it comes
      // back with is worth having and nothing else here names the entry.
      //
      // Still editable, so a run that would rather be prose is one edit away.
      setText(asAsked(answered));
      setPhase('filing');
    },
    [kind, onDone],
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
      // Shut between questions rather than left open across the gap: working
      // out what to ask next is a model call, and a microphone recording the
      // silence while it thinks is a microphone recording nothing.
      setListeningTo(null);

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

  /**
   * One spoken answer, and straight on to the next question.
   *
   * A turn is recorded either way, blank included. The blank ones are what
   * make an unanswered question visible: the model writing the next question
   * can see that this one was not answered, and `finish` drops them before
   * anything is filed — so nothing is invented and nothing is lost.
   */
  const heard = (spoken: string | null) => {
    const sofar = [...turns, { q: question, a: spoken?.trim() ?? '' }];
    setTurns(sofar);
    void advance(sofar, asked);
  };

  const locate = async () => {
    if (locating) return;
    setLocating(true);
    try {
      const at = await captureEntryLocation();
      if (!at) {
        toast('No location fix. Allow location, then try again outdoors.');
        return;
      }
      const known = placeAt(state.places, at);
      setPlace(
        known
          ? { id: known.id, label: known.name }
          : { pending: at, label: at.address ?? 'Current location' },
      );
    } finally {
      setLocating(false);
    }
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
    //
    // On its own line rather than joined by a dash, now the body under it is
    // a list of questions: "Idea — What inspired it?" reads as the name
    // running into the first question, which is one sentence made of two
    // different things.
    const named =
      title.trim() && !body.startsWith(title.trim()) ? `${title.trim()}\n\n${body}` : body;
    // Filed beside the entry rather than run into it — see `Idea.aside`. The
    // entry is the record of what was said; a line typed afterwards is an
    // annotation on that record, and a reader coming back in a month should be
    // able to tell which half they said out loud.
    const entryId = fileEntry(kind, named, {
      tagIds: tagIds.length > 0 ? tagIds : undefined,
      aside: note.trim() || undefined,
      // Dropped by the kinds that cannot owe anything — see `fileEntry`.
      owed,
      // Stamped on the day it is owed where there is one, which is what every
      // other way into the journal does with a deadline.
      on: owed.due !== undefined ? splitDue(owed.due).date : undefined,
      // An interview is answered out loud — see `EntrySource`. The typed note
      // beside it rides as `aside` and is already marked as the annotation it
      // is, so the record itself is honestly all transcript.
      source: 'voice',
    });
    const savedPlaceId =
      place && 'id' in place
        ? place.id
        : place
          ? saveEntryLocation(state.places, place.pending, title.trim() || named).id
          : undefined;
    if (savedPlaceId) {
      actions.setEntryPlace(objectTimelineKindFor(kind), entryId, savedPlaceId);
    }
    toast(`Filed as ${TYPE_LABEL[kind].toLowerCase()}.`);
    onDone();
  };

  /** Every question already answered, and the one being asked, as lines. */
  const spoken = (
    <>
      {turns.map((turn, i) => (
        <React.Fragment key={`turn:${i}`}>
          <TalkLine who="them" text={turn.q} />
          {!!turn.a && <TalkLine who="you" text={turn.a} />}
        </React.Fragment>
      ))}
    </>
  );

  return (
    <View style={talk.root}>
      <ScreenHeader
        title={template.label}
        onBack={onDone}
        compact
        /* How far through. The one thing a voice cannot say about itself, and
           the thing the old card left out entirely — see `logKind` on the
           assistant, which says the same for an entry being taken down. */
        right={
          phase === 'filing' ? (
            <Text style={styles.count}>Filing it</Text>
          ) : (
            <Text style={styles.count}>
              {`${Math.min(turns.length + 1, template.questions.length)} of ${
                template.questions.length
              }`}
            </Text>
          )
        }
      />

      <ScrollView
        ref={scroller}
        testID="interview-said"
        style={talk.body}
        contentContainerStyle={[
          styles.content,
          /* While there is a conversation, it sits on the footer and grows
             upward — see `rising`. The filing card is not a conversation: it
             is a form, and a form that starts halfway down the page and
             climbs as you fill it in is a page you cannot read. */
          phase !== 'filing' && styles.rising,
          { paddingBottom: insets.bottom + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
        showsVerticalScrollIndicator={false}
      >
        {/* Everything said so far, in the shape the assistant says it: the
            template's questions on the left, your answers on the right. It was
            a stack of grey pairs above a bordered card, so the question in hand
            looked like a different kind of object from the four before it —
            and the interview is the same act as the conversation, read off a
            script. See `Talk`. */}
        {spoken}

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

            {/* Under the entry rather than inside it — see `note`. Optional
                and silent when left alone: most runs said everything there
                was to say, and a box that files nothing when empty costs
                nothing to ignore. */}
            <Text style={styles.eyebrow}>ANYTHING YOU DIDN’T SAY</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              multiline
              placeholder="A note to add — left out of the entry if empty"
              placeholderTextColor={color.inkFaint}
              style={styles.noteInput}
            />

            {/* Asked here rather than on the template: where a thing files is
                a fact about the thing, and until now nobody knew what it was. */}
            <Text style={styles.eyebrow}>FILE IT UNDER</Text>
            <FilingPicker
              categories={categoriesOf(tagsIn(state.tags, 'question'))}
              tags={offeredTags(tagsIn(state.tags, 'question'))}
              categoryId={chosenCategory(state, tagIds)}
              tagIds={tagIds}
              onCreateTag={(label) => makeLabel(label, chosenCategory(state, tagIds))}
              locked={false}
              alwaysOpen
              onCategory={(categoryId) => setTagIds(withCategory(state, tagIds, categoryId))}
              onToggleTag={(tagId) =>
                setTagIds((on) =>
                  on.includes(tagId) ? on.filter((id) => id !== tagId) : [...on, tagId],
                )
              }
            />

            {/* And when it is owed, for the kinds that can owe anything. The
                same sheet the composer opens, so a deadline set at the end of
                a spoken run is the same object as one set by thumb. */}
            {OWEABLE.has(kind) && (
              <>
                <Text style={styles.eyebrow}>WHEN IT IS OWED</Text>
                <Pressable
                  onPress={() => setAsking(true)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    owed.due !== undefined
                      ? `Due ${owedLabel(owed)} — change it`
                      : 'Set when it is owed'
                  }
                  style={({ pressed }) => [styles.owed, pressed && styles.pressed]}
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
              </>
            )}

            <Pressable
              onPress={save}
              accessibilityRole="button"
              accessibilityLabel={`Save as ${TYPE_LABEL[kind]}`}
              style={styles.save}
            >
              <Text style={styles.saveText}>Save as {TYPE_LABEL[kind]}</Text>
            </Pressable>
          </View>
        ) : phase === 'composing' ? (
          <View style={talk.thinking}>
            <ActivityIndicator color={color.inkFaint} />
          </View>
        ) : (
          <>
            {/* The question in hand, drawn as one more line rather than as a
                bordered card. It is the same kind of thing as the four above
                it — something the app said — and boxing it made it read as a
                different object entirely. */}
            <TalkLine
              who="them"
              text={question || '…'}
              // Hearing a question again is the commonest thing to want of a
              // spoken run — the phone was in a pocket, somebody talked over
              // it — and it is also the way to find out whether the voice
              // works at all.
              onPress={question ? () => void speakOut(question) : undefined}
              label={speaking ? 'Reading it out' : 'Read this question out'}
            />

            {phase === 'asking' && (
              <View style={talk.thinking}>
                <ActivityIndicator color={color.inkFaint} />
              </View>
            )}
          </>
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

      {/* The footer the assistant has: the microphone as the page's control,
          the typed row under it for a room you cannot talk in, and one quiet
          way out. Only while there is a question standing — the filing card
          above carries its own Save. See `Talk`. */}
      {phase !== 'filing' && (
        <View style={[talk.foot, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {/* Why the voice is silent, where it is. Configuration rather than
              failure, and nothing the reader can do from in here — so it is
              said once, small, and the interview carries on unspoken. */}
          {said !== 'spoke' && !speaking && (
            <Text style={talk.aside}>
              {said === 'no-server'
                ? 'No voice on this build — it is all on screen, and typing works.'
                : 'The voice could not be reached. Reading on screen instead.'}
            </Text>
          )}

          {/* Filing stays visible while a question is answered, so the category
              and tags are always seen with the words they will file. The
              secondary actions follow the reply field below. */}
          <ConversationEntryTools
            section="filing"
            kind={kind}
            home={template.type}
            onKind={setKind}
            owed={owed}
            onOwed={setOwed}
            tagIds={tagIds}
            onTagIds={setTagIds}
            place={place}
            locating={locating}
            onLocate={locate}
            onClearPlace={() => setPlace(null)}
          />

          {/* Hands-free keeps the listener the run opened; tapping opens one
              of its own. Either way it is the same recorder answering into the
              same place, and either way the field below stays. Keyed on the
              turn — a new question mounts a new listener, and mounting is what
              starts it. */}
          {handsFree && listeningTo !== null ? (
            <Listener key={`turn:${listeningTo}`} onHeard={heard} />
          ) : ear !== null ? (
            <Listener
              key={`ear:${ear}`}
              onHeard={(spoken) => {
                setEar(null);
                // Quiet is a pause, not an answer: the field keeps what is in
                // it and the question stands.
                if (spoken?.trim()) setDraft((was) => joinDraft(was, spoken));
              }}
            />
          ) : null}

          {/* Always. A run begun by holding a button was begun by somebody
              whose hands were busy at that moment, which is not a promise that
              they will stay busy — and a page that is listening at you with
              nowhere to type is a page you cannot answer in a quiet room, on a
              bad line, or when the voice cannot be reached at all. Which is
              exactly the state this screen is in when it says so above. */}
          <TalkField
            value={draft}
            onChange={(next) => {
              setDraft(next);
              // Typing is an answer, so the recorder waiting for a spoken one
              // stands down: a listener that submitted on silence while
              // somebody was still typing would file half a sentence.
              if (next && listeningTo !== null) setListeningTo(null);
            }}
            onSend={answer}
            placeholder="Or type it"
            label="Answer this question"
            send="Next"
            // Both ways of answering on one row — see `TalkField`. The
            // microphone was a 64-point circle above this, which pushed the
            // questions and answers so far off the top of a phone.
            micLabel={speaking ? 'Stop reading it out and answer' : 'Answer out loud'}
            micDisabled={phase === 'asking'}
            hint={speaking ? 'Reading it out…' : phase === 'asking' ? 'Thinking…' : undefined}
            onMic={() => {
              // The question stops being read the moment the microphone
              // opens: somebody who already knows what to say should not
              // have to wait out the voice, or record it.
              hush();
              setSpeaking(false);
              setEar((open) => (open ?? 0) + 1);
            }}
          />

          {/* These choices concern the completed answer, rather than filing it:
              put them immediately beneath the type-and-mic row, in their own
              section, so they no longer break the response from its controls. */}
          <ConversationEntryTools
            section="actions"
            kind={kind}
            home={template.type}
            onKind={setKind}
            owed={owed}
            onOwed={setOwed}
            tagIds={tagIds}
            onTagIds={setTagIds}
            place={place}
            locating={locating}
            onLocate={locate}
            onClearPlace={() => setPlace(null)}
          />

          {/* A way out that keeps what was said. Leaving by the back arrow
              throws the interview away, and an idea three questions in is
              worth more than that. */}
          <Pressable
            onPress={() => void finish([...turns, { q: question, a: draft.trim() }])}
            accessibilityRole="button"
            accessibilityLabel="Stop here and file what has been said"
            style={({ pressed }) => [talk.quiet, pressed && styles.pressed]}
          >
            <Text style={talk.quietText}>Enough — file what I have said</Text>
          </Pressable>
        </View>
      )}

      {/* The same sheet the composer opens. Staged: what it hands back is
          written by this screen's own Save, beside the filing. */}
      {asking && (
        <DueSheet value={owed} onChange={setOwed} onClose={() => setAsking(false)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  /**
   * The conversation stands on the microphone and rises from it.
   *
   * It used to hang off the header: one question at the top of the screen and
   * four hundred empty pixels between it and the thing you answer it with,
   * which made a run that had barely started look like a page that had failed
   * to load. Bottom-aligned, the first question is a short block just above
   * the microphone — about half the screen with the footer under it — and
   * every answer pushes the stack up towards the header until it fills and
   * scrolls. The page gets bigger as the conversation does, which is the
   * shape every messaging app has and nobody has to be taught.
   */
  rising: { flexGrow: 1, justifyContent: 'flex-end' },

  /** The deadline, as one line under the filing it belongs beside. */
  owed: {
    gap: 2,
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

  /** How far through, in the header's corner. */
  count: { ...type.small, fontSize: 11, color: color.inkFaint },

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
  /** The same word on its own line, where there is no row for it to end. */
  stopRow: { alignSelf: 'flex-end' },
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
  /**
   * Smaller than the entry above it, and quieter.
   *
   * A note is an aside; a box the same size as the entry invites one the same
   * length, and reads as a second entry rather than as a line added to the
   * first.
   */
  noteInput: {
    ...type.body,
    fontSize: 14,
    minHeight: 56,
    textAlignVertical: 'top',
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
