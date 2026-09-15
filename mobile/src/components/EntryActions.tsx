import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shortDate } from '../lib/date';
import type { TimelineEvent } from '../lib/timeline';
import { cancelFollowUp } from '../notify';
import { actions, getState, useStore } from '../store';
import { color, font, hairline, lift, radius, type } from '../theme';
import { ENERGY_FACES, ENERGY_WORDS, MOOD_FACES, MOOD_WORDS } from '../types';
import { joinDraft } from '../voice';
import { FeelScale } from './FeelScale';
import { MicButton } from './MicButton';
import { toast } from './Toast';

/**
 * What you can do to one record, once it is written.
 *
 * The journal could be written into from six places and edited from none. A
 * meal typed with a typo, an idea worth sharpening, a transcript that came
 * back as a sentence nobody said — all of it was permanent the moment it
 * landed, and the rows on the timeline were plain `View`s that did not even
 * take a tap. A record you cannot correct is a record you stop trusting, and
 * a journal you stop trusting is one you stop writing in.
 *
 * A sheet rather than a popover menu, because the commonest action here is
 * editing the words and a popover has nowhere to put a text field. The words
 * are the first thing in it and everything else is underneath.
 */
/**
 * The kinds that can produce a task.
 *
 * A meeting and an idea are where work gets decided; the rest are records of
 * something that already happened. A task spawned from a meal is not a thing
 * anybody has ever wanted.
 */
const SPAWNS = new Set(['Idea', 'Meeting']);

export function EntryActions({
  event,
  onClose,
  onSpawnTask,
}: {
  event: TimelineEvent;
  onClose: () => void;
  /**
   * Opens the composer on a new task, carrying these words.
   *
   * Handed up rather than filed here, because a task made from a meeting is
   * exactly the task that wants a deadline on it — and this sheet has no room
   * to ask for one. Optional, so a host with nowhere to put a composer simply
   * does not offer the action.
   */
  onSpawnTask?: (words: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const editable = EDITABLE.has(event.kind);
  const [draft, setDraft] = React.useState(event.title);
  const [confirming, setConfirming] = React.useState(false);
  /**
   * A line written about the record, which a night can have and a sentence
   * cannot need.
   *
   * Offered on sleep and nowhere else here, because sleep is the one kind with
   * no words of its own — the row is hours and two scales, and "why" has
   * nowhere to go. The other five are a sentence somebody wrote, and the way
   * to add to those is the box above, which is already theirs to edit.
   */
  const [aside, setAside] = React.useState(event.aside ?? '');
  const annotatable = event.kind === 'Sleep';

  /**
   * How the night left you, which is the half of it a watch cannot report.
   *
   * Editable here because this is where a night is opened to be corrected, and
   * the two scales were the one part of it that could not be. They are asked
   * at the check-in and answered again on the check-in timeline, so a night
   * rated in a hurry at eight in the morning — or not rated at all, because
   * the check-in was skipped — had nowhere to be revisited from the row that
   * shows it. The row prints both scales; every other thing it prints can be
   * changed from this sheet.
   *
   * Read off the night rather than off the row: the row draws them as faces
   * and a face cannot be read back as the number it stands for.
   */
  const night = useStore().nights.find((item) => item.date === event.rowId);
  const [mood, setMood] = React.useState<number | undefined>(night?.feel?.mood);
  const [energy, setEnergy] = React.useState<number | undefined>(night?.feel?.energy);

  const wordsChanged = editable && draft.trim().length > 0 && draft.trim() !== event.title;
  const asideChanged = annotatable && aside.trim() !== (event.aside ?? '').trim();
  /**
   * Staged like the words, not written as they are tapped.
   *
   * The check-in timeline writes a scale the instant it is touched, which is
   * right there — the page is the answer. This sheet has a Cancel, and a
   * Cancel that put back the note and kept the mood would be a button that
   * undoes some of what you did.
   */
  const feelChanged =
    annotatable && (mood !== night?.feel?.mood || energy !== night?.feel?.energy);
  const changed = wordsChanged || asideChanged || feelChanged;

  const save = () => {
    if (!changed) return onClose();
    if (wordsChanged) actions.editEntry(event.kind, event.rowId, draft);
    // `rowId` rather than `id` on purpose: a night has no record of its own and
    // is keyed by its date — see `TimelineEvent.rowId`.
    if (asideChanged) actions.setNightAside(event.rowId, aside);
    if (feelChanged) actions.setNightFeel(event.rowId, { mood, energy });
    toast(
      wordsChanged
        ? 'Entry updated'
        : feelChanged && !asideChanged
          ? 'Night updated'
          : aside.trim()
            ? 'Note saved'
            : 'Note removed',
    );
    onClose();
  };

  const remove = () => {
    // Asked twice, and the second press is a different word — a Delete that
    // deletes on the first tap on a row you may have opened by accident is
    // the one mistake here nothing can undo.
    if (!confirming) {
      setConfirming(true);
      return;
    }
    // The nudge goes with the person: a follow-up for a record that no longer
    // exists arrives days later naming somebody the journal cannot show you.
    if (event.kind === 'Person') {
      const person = getState().people.find((p) => p.id === event.rowId);
      void cancelFollowUp(person?.reminderId);
    }
    actions.removeEntry(event.kind, event.rowId);
    toast(`${event.kind} deleted`);
    onClose();
  };

  /**
   * The one state worth toggling on this kind of record, if it has one.
   *
   * Three of the seven are claims that get settled later — a task gets done, a
   * meeting is attended or missed, a person is followed up — and settling one
   * is the reason to open this sheet as often as editing is.
   */
  const settle = settlement(event);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.scrim}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />

        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.grip} />

          <View style={styles.head}>
            <Text style={styles.kind}>{event.kind}</Text>
            <Text style={styles.when}>
              {shortDate(event.date)}
              {event.time ? ` · ${event.time}` : ''}
            </Text>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {editable ? (
              <TextInput
                value={draft}
                onChangeText={setDraft}
                multiline
                accessibilityLabel="Entry wording"
                placeholder="What happened?"
                placeholderTextColor={color.inkFaint}
                style={styles.input}
              />
            ) : (
              /* A night is hours and a day's mood is a set of labels; neither
                 has a sentence to rewrite. Shown, so the sheet still says what
                 it is about, and removable like everything else. */
              <View style={styles.readOnly}>
                <Text style={type.body}>{event.title}</Text>
                {!!event.detail && <Text style={styles.detail}>{event.detail}</Text>}
              </View>
            )}

            {/* How the night left you, above the note, because the note is
                usually written to explain what the scales just said.

                The same control the check-in and the check-in timeline ask
                with, so a scale is answered the same way wherever it is met —
                and unanswered is a real state here, since a night the check-in
                was skipped on has neither. */}
            {annotatable && (
              <View style={styles.feelBlock}>
                <Text style={styles.noteLabel}>HOW THE NIGHT LEFT YOU</Text>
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

            {/* The one thing a night can be given that no scale holds. The
                hours came off a watch and the two scales are a number each;
                what is missing is why — the cat at four, the first night off
                the new pillow — and that is the half that explains a run of
                them later. */}
            {annotatable && (
              <View style={styles.noteBlock}>
                <Text style={styles.noteLabel}>A NOTE ON THIS NIGHT</Text>
                <TextInput
                  value={aside}
                  onChangeText={setAside}
                  multiline
                  accessibilityLabel="A note on this night"
                  placeholder="Woke at four, back to sleep by five…"
                  placeholderTextColor={color.inkFaint}
                  style={styles.noteInput}
                />
                {/* Spoken rather than typed, which is the point of it.
                    A note on a night is written at the two hours of the day
                    when typing is least likely — just awake, or about to not
                    be — and "the cat woke me at four" is a sentence said in
                    two seconds and thumbed in in twenty.

                    Appended to whatever is already in the box rather than
                    replacing it, so speaking twice adds a second sentence and
                    a note half-typed survives reaching for the microphone —
                    see `joinDraft`. It stays a draft either way: nothing here
                    is written to the night until Save. */}
                <View style={styles.noteVoice}>
                  <MicButton
                    label="Say it"
                    onText={(text) => setAside((current) => joinDraft(current, text))}
                  />
                </View>
              </View>
            )}

            {/* The thing this record turns into.
                A meeting and an idea are both places where work gets decided
                and neither could produce any: "I said I would send the deck"
                lived in a sentence, and the only way to make it a task was to
                type it a second time somewhere else. This opens the composer
                with the words already in it, so what is left to say is when. */}
            {SPAWNS.has(event.kind) && (
              <Pressable
                onPress={() => onSpawnTask?.(event.title)}
                accessibilityRole="button"
                accessibilityLabel="Make a task out of this"
                style={({ pressed }) => [styles.action, pressed && styles.pressed]}
              >
                <Text style={styles.actionGlyph}>☑</Text>
                <Text style={styles.actionText}>Make a task from this</Text>
              </Pressable>
            )}

            {settle && (
              <Pressable
                onPress={() => {
                  settle.run();
                  toast(settle.said);
                  onClose();
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.action, pressed && styles.pressed]}
              >
                <Text style={styles.actionGlyph}>{settle.glyph}</Text>
                <Text style={styles.actionText}>{settle.label}</Text>
              </Pressable>
            )}

            <Pressable
              onPress={remove}
              accessibilityRole="button"
              accessibilityLabel={confirming ? 'Confirm delete' : 'Delete this entry'}
              style={({ pressed }) => [
                styles.action,
                styles.danger,
                confirming && styles.dangerArmed,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.actionGlyph, styles.dangerText]}>🗑</Text>
              <Text style={[styles.actionText, styles.dangerText]}>
                {confirming ? 'Delete for good?' : 'Delete this entry'}
              </Text>
            </Pressable>
          </ScrollView>

          <View style={styles.foot}>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={save}
              disabled={(editable || annotatable) && !changed}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.primary,
                (editable || annotatable) && !changed && styles.primaryOff,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.primaryText}>{changed ? 'Save changes' : 'Done'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/**
 * The kinds whose record is words, and so can be rewritten here.
 *
 * Everything but sleep. A day's moods are a list of words and are edited as
 * one — see `editEntry` — where a night is hours off a watch with no sentence
 * in it. What can be changed about a night is changed on the night: its window
 * by hand, how it left you, and the note this sheet offers instead of a text
 * field.
 */
const EDITABLE = new Set(['Meal', 'Person', 'Idea', 'Task', 'Meeting', 'Emotion']);

type Settlement = { label: string; glyph: string; said: string; run: () => void };

/** The claim this record makes about the future, and how to close it. */
function settlement(event: TimelineEvent): Settlement | null {
  switch (event.kind) {
    case 'Task':
      return {
        label: event.closed ? 'Mark as not done' : 'Mark as done',
        glyph: event.closed ? '↺' : '✓',
        said: event.closed ? 'Task reopened' : 'Task done',
        run: () => actions.toggleTask(event.rowId),
      };
    case 'Meeting':
      return {
        label: event.closed ? 'Mark as not attended' : 'Mark as attended',
        glyph: event.closed ? '↺' : '✓',
        said: event.closed ? 'Meeting reopened' : 'Meeting attended',
        run: () => actions.toggleAttended(event.rowId),
      };
    case 'Person':
      return {
        label: event.closed ? 'Mark as not followed up' : 'Mark as followed up',
        glyph: event.closed ? '↺' : '✓',
        said: event.closed ? 'Follow-up reopened' : 'Followed up',
        run: () => {
          const person = getState().people.find((p) => p.id === event.rowId);
          // Closing it cancels the nudge that was still coming; reopening it
          // does not re-arm one, because the day it would have landed on has
          // very likely gone.
          if (!event.closed) void cancelFollowUp(person?.reminderId);
          actions.closeFollowUp(event.rowId, !event.closed);
        },
      };
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(17, 24, 39, 0.42)' },
  sheet: {
    backgroundColor: color.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 8,
    maxHeight: '82%',
    ...lift.float,
  },
  grip: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: color.line,
    marginBottom: 12,
  },

  head: { flexDirection: 'row', alignItems: 'baseline', gap: 10, paddingBottom: 12 },
  kind: { ...type.eyebrow, color: color.inkSoft },
  when: { ...type.small, fontSize: 11, color: color.inkFaint, marginLeft: 'auto' },

  body: { flexGrow: 0 },
  bodyContent: { gap: 10, paddingBottom: 12 },

  input: {
    ...type.body,
    minHeight: 74,
    textAlignVertical: 'top',
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  /** The two scales, spaced so each reads as its own row of faces. */
  feelBlock: { gap: 10 },
  noteBlock: { gap: 6 },
  /** The microphone under the box, sized to itself rather than to the row. */
  noteVoice: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  noteLabel: { ...type.eyebrow, fontSize: 10, color: color.inkSoft, letterSpacing: 0.8 },
  /**
   * Shorter than the entry box above it, and it is the only box on a night.
   *
   * A night's note is a sentence or two about why the hours were what they
   * were — not a record in its own right — and a field the size of the entry
   * box invites one the length of an entry.
   */
  noteInput: {
    ...type.body,
    fontSize: 14,
    minHeight: 56,
    textAlignVertical: 'top',
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  readOnly: {
    gap: 4,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  detail: { ...type.small, color: color.inkFaint },

  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  actionGlyph: { ...type.body, fontSize: 15, width: 18, textAlign: 'center' },
  actionText: { ...type.body, fontSize: 14, fontFamily: font.medium },
  danger: { borderColor: color.overdueFixed, backgroundColor: color.dangerSoft },
  /** Asked once already: the second press is the one that deletes. */
  dangerArmed: { borderColor: color.danger, backgroundColor: color.overdueFixed },
  dangerText: { color: color.dangerInk },

  foot: { flexDirection: 'row', gap: 10, paddingTop: 12 },
  secondary: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  secondaryText: { ...type.button, color: color.inkSoft },
  primary: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: radius.lg,
    backgroundColor: color.primary,
  },
  primaryOff: { backgroundColor: color.inkFaint, opacity: 0.5 },
  primaryText: { ...type.button, color: color.onAccent },

  pressed: { opacity: 0.75 },
});
