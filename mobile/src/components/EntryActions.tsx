import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isClockTime, isDayKey, shortDate } from '../lib/date';
import { owedLabel } from '../lib/deadline';
import { isFiled } from '../lib/filing';
import { saveEntryLocation, type EntryPlace } from '../lib/entryLocation';
import { sourceMark, type TimelineEvent } from '../lib/timeline';
import { armDeadline, cancelDeadline, cancelFollowUp } from '../notify';
import { actions, getState, useStore } from '../store';
import { color, hairline, layout, radius, space, type } from '../theme';
import {
  ENERGY_FACES,
  ENERGY_WORDS,
  MOOD_FACES,
  MOOD_WORDS,
  type ChecklistItem,
  type Dated,
} from '../types';
import { ChecklistField } from './ChecklistField';
import { BottomSheet } from './BottomSheet';
import { ActionPill } from './ActionPill';
import { DueSheet } from './DueSheet';
import { AfterFiling } from './AfterFiling';
import { EntryFiling } from './EntryFiling';
import { FeelScale } from './FeelScale';
import { CalendarIcon } from './MonthPicker';
import { ClockGlyph } from './ClockGlyph';
import { LocationGlyph } from './LocationGlyph';
import { TaskGlyph } from './TaskGlyph';
import { PillRow } from './PillRow';
import { PlaceField } from './PlaceField';
import { PullToClose } from './PullToClose';
import { toast } from './Toast';
import { VoiceField } from './VoiceField';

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
 * A sheet as tall as what it holds, up to most of the screen. It was
 * full-screen for a while, on the argument that the words, the note and the
 * checklist need room together — and they do, once they are long, but most
 * entries are one line, and full-screen left a one-line task floating over
 * half a display of nothing with Done at the far end of it.
 */
/**
 * The kinds that can produce a task.
 *
 * Every kind, now. It was meetings and ideas only, on the argument that those
 * are where work gets decided and the rest are records of something that
 * already happened — which is true, and not the point: the task is a *new*
 * record made from these words, not a claim about this one. "Stir fry with
 * tofu" is where somebody remembers they are out of tofu, and the alternative
 * was typing the sentence again somewhere else.
 *
 * It is also how the kinds that cannot carry a deadline reach one. A meal has
 * nowhere to keep an hour it is owed by — see `OWEABLE` — but the task this
 * makes does, and the composer it opens asks for it.
 */

/**
 * The kinds that can be owed by an hour.
 *
 * The two the journal keeps a `Dated` on — see `Task` and `Idea`. Everything
 * else here is a record of something that already happened: a meal, a night, a
 * mood and a meeting are not owed, they occurred, and a deadline on one would
 * be a promise about the past.
 *
 * This was the hole the whole feature had. A deadline could be set exactly
 * once, at the moment an entry was written, and after that there was no way to
 * move it, no way to add one to something that had not had one, and no way to
 * take one off — `setDue` existed in the store and nothing in the app called
 * it. A deadline you cannot change is a deadline you stop setting.
 */
const OWEABLE = new Set(['Task', 'Idea']);

/**
 * The deadline fields off a record, and nothing else.
 *
 * What the sheet takes and what it hands back — see `DueSheet`, whose contract
 * is a `Dated` in and a `Dated` out. Picked out by name so that comparing the
 * draft against the record is a comparison of five fields rather than of two
 * whole rows that differ in their words.
 */
const owedOf = (record?: Dated): Dated => ({
  ...(record?.due !== undefined ? { due: record.due } : {}),
  ...(record?.timed !== undefined ? { timed: record.timed } : {}),
  ...(record?.priority ? { priority: record.priority } : {}),
  ...(record?.early ? { early: record.early } : {}),
  ...(record?.repeat ? { repeat: record.repeat } : {}),
});

const sameChecklist = (left: ChecklistItem[], right: ChecklistItem[]) =>
  left.length === right.length &&
  left.every(
    (item, index) =>
      item.id === right[index].id &&
      item.text === right[index].text &&
      item.checked === right[index].checked,
  );

/** The same filing, whatever order the ids were picked in. */
const sameIds = (left: string[], right: string[]) =>
  left.length === right.length && left.every((id) => right.includes(id));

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
  const objectKind =
    event.kind === 'Sleep' || event.kind === 'Emotion' ? undefined : event.kind;
  /**
   * Which property is open under the row of icons, or null for none.
   *
   * This was a pair of tabs — Content and Properties — which is two pages for
   * one short record: the words on one, where and when it happened on the
   * other, and no way to see both at once. The properties are four glyphs on
   * one line now, and the one you press opens under it. Nothing is a page
   * away from anything.
   */
  const [openProp, setOpenProp] = React.useState<'when' | 'where' | null>(null);
  const [draft, setDraft] = React.useState(event.title);
  const [date, setDate] = React.useState(event.date);
  const [time, setTime] = React.useState(event.time);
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
  const [tagIds, setTagIds] = React.useState(event.tagIds ?? []);
  const [checklist, setChecklist] = React.useState<ChecklistItem[]>(event.checklist ?? []);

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
  const state = useStore();
  /**
   * The place as the sheet opened on it, and as it stands now.
   *
   * Compared by identity: every choice in `PlaceField` is a fresh object, so
   * an untouched place is the one it opened with, and a record whose place
   * was deleted elsewhere is not "changed" by being looked at.
   */
  const [openedPlace] = React.useState<EntryPlace | null>(() => {
    const linked = state.places.find((place) => place.id === event.placeId);
    return linked ? { id: linked.id, label: linked.name } : null;
  });
  const [place, setPlace] = React.useState(openedPlace);
  const night = state.nights.find((item) => item.date === event.rowId);
  const [mood, setMood] = React.useState<number | undefined>(night?.feel?.mood);
  const [energy, setEnergy] = React.useState<number | undefined>(night?.feel?.energy);
  // The full five-face choices need their own width; settled answers fit side by side.
  const scalesInline = mood !== undefined && energy !== undefined;

  /**
   * What this record is owed by, where it is the kind that can owe anything.
   *
   * Read off the live record rather than off the row: `TimelineEvent` carries
   * what a row draws, and a deadline is four fields and two notification ids —
   * none of which a row prints, and all of which the sheet has to hand back
   * unchanged if it is not touching them.
   */
  const oweable = OWEABLE.has(event.kind);
  const record = oweable
    ? [...state.tasks, ...state.ideas].find((row) => row.id === event.rowId)
    : undefined;
  /**
   * Staged like the words, and written by the same Save.
   *
   * The sheet hands back a whole `Dated` the moment it is confirmed, and
   * writing it there and then would make the deadline the one thing on this
   * sheet that Cancel does not undo.
   */
  const [owed, setOwed] = React.useState<Dated>(() => owedOf(record));
  const [asking, setAsking] = React.useState(false);

  const wordsChanged = editable && draft.trim().length > 0 && draft.trim() !== event.title;
  const asideChanged =
    (annotatable || !!objectKind) && aside.trim() !== (event.aside ?? '').trim();
  const tagsChanged = !!objectKind && !sameIds(tagIds, event.tagIds ?? []);
  const placeChanged = !!objectKind && place !== openedPlace;
  const checklistChanged = !!objectKind && !sameChecklist(checklist, event.checklist ?? []);
  const whenChanged =
    !!objectKind && isDayKey(date) && isClockTime(time) && (date !== event.date || time !== event.time);
  /**
   * Staged like the words, not written as they are tapped.
   *
   * The check-in timeline writes a scale the instant it is touched, which is
   * right there — the page is the answer. This sheet stages its edits until
   * Done, so a changed scale can be saved with the rest of the record.
   */
  const feelChanged =
    annotatable && (mood !== night?.feel?.mood || energy !== night?.feel?.energy);
  const owedChanged =
    !!record &&
    (owed.due !== record.due ||
      owed.timed !== record.timed ||
      owed.priority !== record.priority ||
      owed.early !== record.early ||
      owed.repeat !== record.repeat);
  const changed =
    wordsChanged ||
    asideChanged ||
    tagsChanged ||
    placeChanged ||
    checklistChanged ||
    whenChanged ||
    feelChanged ||
    owedChanged;

  const save = () => {
    if (!changed) return onClose();
    if (wordsChanged) actions.editEntry(event.kind, event.rowId, draft);
    // `rowId` rather than `id` on purpose: a night has no record of its own and
    // is keyed by its date — see `TimelineEvent.rowId`.
    if (asideChanged && annotatable) actions.setNightAside(event.rowId, aside);
    if (asideChanged && objectKind) actions.setEntryAside(objectKind, event.rowId, aside);
    if (whenChanged && objectKind) actions.setEntryWhen(objectKind, event.rowId, date, time);
    if (tagsChanged && objectKind) actions.setEntryTagIds(objectKind, event.rowId, tagIds);
    if (placeChanged && objectKind) {
      const nextPlaceId = !place
        ? undefined
        : 'id' in place
          ? place.id
          : saveEntryLocation(state.places, place.pending, draft.trim() || event.title).id;
      actions.setEntryPlace(objectKind, event.rowId, nextPlaceId);
    }
    if (checklistChanged && objectKind) actions.setEntryChecklist(objectKind, event.rowId, checklist);
    if (feelChanged) actions.setNightFeel(event.rowId, { mood, energy });
    if (owedChanged && record) {
      // The old nudges go before the new ones are written: a deadline moved
      // from Tuesday to Friday with the Tuesday notification still queued is
      // the phone announcing an hour the journal no longer believes in.
      void cancelDeadline(record.remindId, record.earlyId);
      actions.setDue(record.id, owed);
      // Built from the words and the new deadline rather than spread over the
      // old record: a spread would leave behind exactly the fields that were
      // just taken off, and arm an early alert somebody had removed.
      void armDeadline({ id: record.id, text: record.text, ...owed });
    }
    toast(
      wordsChanged
        ? 'Entry updated'
        : tagsChanged
          ? 'Filing updated'
          : checklistChanged
          ? 'Checklist saved'
          : placeChanged
            ? 'Location saved'
            : whenChanged
              ? 'Date and time updated'
              : owedChanged && !asideChanged && !feelChanged
                ? owed.due === undefined
                  ? 'Deadline cleared'
                  : `Due ${owedLabel(owed)}`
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
    if (event.kind === 'Task' || event.kind === 'Idea') {
      const journal = getState();
      const owed = [...journal.tasks, ...journal.ideas].find((row) => row.id === event.rowId);
      void cancelDeadline(owed?.remindId, owed?.earlyId);
    }
    actions.removeEntry(event.kind, event.rowId);
    toast(`${event.kind} deleted`);
    onClose();
  };

  /*
   * Settling a claim is not here any more — it is the box on the row.
   *
   * "Mark as done" was a row in this sheet, which meant ticking a task off was
   * press the row, press Edit, press the action, and the sheet closed itself
   * on the way out. Three taps and a dismissed sheet for the single most
   * frequent thing anybody does to a task, and the timeline had a coloured dot
   * beside every one of them doing nothing at all. The dot is the checkbox
   * now. See `settlementOf` and the spine in `TimelineScreen`.
   */

  /**
   * Who wrote the record this sheet is about — see `sourceMark`.
   *
   * The same helper the timeline row calls, so the glyph on the row and the
   * sentence here can never say two different things about one entry.
   */
  const mark = sourceMark(event);

  return (
    <BottomSheet
      onClose={onClose}
      closeLabel="Close without saving"
      sheetStyle={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}
    >
          {/* Where it files, before anything else — above even the kind and
              the date, the same control in the same place as every other form
              that writes an entry. Outside the scroll, so a long entry never
              pushes its filing off the sheet. Staged like the words: written
              by the tick, dropped by closing. Sleep and a day's moods file on
              their check-in pages, so there is nothing here to wait on.

              The filing and the heading both pull the sheet closed: together
              they are its top edge, where a thumb swipes it away. */}
          {objectKind && (
            <PullToClose onClose={onClose}>
              <EntryFiling tagIds={tagIds} onChange={setTagIds} />
            </PullToClose>
          )}

          <AfterFiling filed={!objectKind || isFiled(state, tagIds)} style={styles.afterFiling}>
          <PullToClose onClose={onClose}>
            <View style={styles.head}>
              <Text style={styles.kind}>{event.kind}</Text>
              <Text style={styles.when}>
                {shortDate(event.date)}
                {event.time ? ` · ${event.time}` : ''}
              </Text>
            </View>
          </PullToClose>

          {/* Who put it there, spelled out — see `EntrySource`.

              The row has room for the glyph and nothing more; this sheet is
              opened to decide what to do about a record, and that decision
              turns on where the words came from. Rewriting a sentence you
              typed is correcting yourself. Rewriting one the extractor sorted
              out of a paragraph is correcting a machine that heard you, and
              deleting one an automation filed is turning off something that
              will file it again tomorrow — three different acts behind the one
              text box below.

              Under the heading rather than beside it, because the heading line
              is the kind and the date, and this is a third claim of a
              different sort. */}
          {mark && (
            <View style={styles.source}>
              <Text style={styles.sourceGlyph}>{mark.glyph}</Text>
              <Text style={styles.sourceText}>{mark.label}</Text>
            </View>
          )}

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {editable ? (
              <VoiceField
                value={draft}
                onChangeText={setDraft}
                multiline
                accessibilityLabel="Entry wording"
                placeholder="What happened?"
                placeholderTextColor={color.inkFaint}
                boxed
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
                <View style={[styles.feelScales, scalesInline && styles.feelScalesInline]}>
                  <FeelScale
                    label="Mood"
                    faces={MOOD_FACES}
                    words={MOOD_WORDS}
                    value={mood}
                    onChange={setMood}
                    inline={scalesInline}
                  />
                  <FeelScale
                    label="Energy"
                    faces={ENERGY_FACES}
                    words={ENERGY_WORDS}
                    value={energy}
                    onChange={setEnergy}
                    inline={scalesInline}
                  />
                </View>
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
                {/* Spoken rather than typed, which is the point of it. A note on a
                    night is written at the two hours of the day when typing is least
                    likely — just awake, or about to not be — and "the cat woke me at
                    four" is a sentence said in two seconds and thumbed in in twenty.
                    The microphone floats inside the box, as it does in every boxed
                    field — see `VoiceField` — and adds to what is typed rather than
                    replacing it. It stays a draft: nothing is written until Save. */}
                <VoiceField
                  value={aside}
                  onChangeText={setAside}
                  multiline
                  accessibilityLabel="A note on this night"
                  speakLabel="Say the note out loud"
                  placeholder="Woke at four, back to sleep by five…"
                  placeholderTextColor={color.inkFaint}
                  boxed
                  style={styles.input}
                />
              </View>
            )}

            {objectKind && (
              <View style={styles.noteBlock}>
                <Text style={styles.noteLabel}>ADDITIONAL NOTE</Text>
                <VoiceField
                  value={aside}
                  onChangeText={setAside}
                  multiline
                  accessibilityLabel="Additional note"
                  placeholder="Context, decisions, or details…"
                  placeholderTextColor={color.inkFaint}
                  boxed
                  style={styles.input}
                />
              </View>
            )}

            {objectKind && (
              <View style={styles.checklistBlock}>
                <View style={styles.checklistHead}>
                  <Text style={styles.noteLabel}>CHECKLIST</Text>
                  <Text style={styles.checklistCount}>
                    {checklist.filter((item) => item.checked).length}/{checklist.length}
                  </Text>
                </View>
                <ChecklistField items={checklist} onChange={setChecklist} />
              </View>
            )}

            {objectKind && openProp === 'when' && (
              <View style={styles.propertiesBlock}>
                <View style={styles.whenFields}>
                  <TextInput
                    value={date}
                    onChangeText={setDate}
                    accessibilityLabel="Entry date"
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={color.inkFaint}
                    autoCapitalize="none"
                    style={styles.whenInput}
                  />
                  <TextInput
                    value={time}
                    onChangeText={setTime}
                    accessibilityLabel="Entry time"
                    placeholder="HH:MM"
                    placeholderTextColor={color.inkFaint}
                    autoCapitalize="none"
                    style={styles.whenInput}
                  />
                </View>
              </View>
            )}

            {/* Said back whenever the record has a place, and its saved
                places offered while the pin below is open. */}
            {objectKind && (
              <PlaceField
                value={place}
                onChange={setPlace}
                choosing={openProp === 'where'}
                onChoosing={(open) => setOpenProp(open ? 'where' : null)}
              />
            )}

          </ScrollView>

          <View style={objectKind ? styles.footWithTools : undefined}>
          {/* What the record *is*, as four glyphs on one line.

              These were two labelled sections on a second tab — DATE & TIME
              above two boxes, LOCATION above a button — which is four lines
              of chrome for two facts that are usually already right. A
              calendar, a pin, a clock and a tick say the same, and the one
              pressed opens its field above them. A glyph that is *set* wears
              the accent, so the row doubles as a summary of what this record
              already carries.

              At the foot of the sheet rather than under the filing: these
              are the controls of the thing, and the thing itself — where it
              files, what it says, the note and the list — reads top to
              bottom without a row of buttons cutting across it two lines
              in.

              The bin and the tick end this line at its right — the owner's
              call — rather than standing centred on a row of their own under
              it: one line of controls at the foot, the thing's own on the left
              and the way out on the right. On a phone too narrow for both
              the line wraps, and the two keep to the right. */}
          {objectKind && (
            <View style={[styles.props, styles.propsBeside]}>
              <PropIcon
                draw={(tint) => <CalendarIcon tint={tint} />}
                label={`Date and time: ${date} ${time}`}
                on={openProp === 'when'}
                onPress={() => setOpenProp((open) => (open === 'when' ? null : 'when'))}
              />
              <PropIcon
                draw={(tint) => <LocationGlyph size={20} tint={tint} />}
                label={place ? `Location ${place.label} — change it` : 'Add a location'}
                set={!!place}
                on={openProp === 'where'}
                onPress={() => setOpenProp((open) => (open === 'where' ? null : 'where'))}
              />
              {oweable && (
                <PropIcon
                  draw={(tint) => <ClockGlyph tint={tint} />}
                  label={
                    owed.due !== undefined
                      ? `Due ${owedLabel(owed)} — change when it is owed`
                      : 'Set when it is owed'
                  }
                  set={owed.due !== undefined}
                  onPress={() => setAsking(true)}
                />
              )}
              <PropIcon
                draw={(tint) => <TaskGlyph tint={tint} />}
                label="Make a task out of this"
                onPress={() => onSpawnTask?.(event.title)}
              />
            </View>
          )}
          <PillRow style={objectKind ? styles.pillsBeside : undefined}>
            <ActionPill
              kind="delete"
              compact={!!objectKind}
              armed={confirming}
              onPress={remove}
              accessibilityLabel={confirming ? 'Delete for good?' : 'Delete this entry'}
            />
            {/* It was a full-width "Done" that sat greyed out and disabled until
                something changed — the widest thing on the sheet, and the one
                you could not press. It always does something now: saves what
                changed, or closes if nothing did. */}
            <ActionPill
              compact={!!objectKind}
              onPress={save}
              accessibilityLabel={changed ? 'Save changes' : 'Done'}
            />
          </PillRow>
          </View>
          </AfterFiling>
      {/* The same sheet the composer and the assistant open. Staged: what it
          hands back is written by this sheet's own Save. */}
      {asking && (
        <DueSheet
          value={owed}
          onChange={setOwed}
          onClose={() => setAsking(false)}
        />
      )}
    </BottomSheet>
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

/**
 * One property, as a glyph you can aim at.
 *
 * The word that used to sit beside each of these named the glyph — "Date &
 * time" over a calendar — and the row is four of them on a sheet that is
 * mostly somebody's sentence. The sentence for a screen reader is on the
 * button, where it costs no room at all.
 */
function PropIcon({
  draw,
  label,
  /** The record already carries this one: the glyph wears the accent. */
  set = false,
  /** Its field is open underneath right now. */
  on = false,
  /** The one that does not come back. */
  danger = false,
  onPress,
}: {
  /** Given the tint the state calls for, so one glyph serves every state. */
  draw: (tint: string) => React.ReactNode;
  label: string;
  set?: boolean;
  on?: boolean;
  danger?: boolean;
  onPress: () => void;
}) {
  const lit = set || on;
  const tint = danger ? color.dangerInk : lit ? color.primaryInk : color.inkSoft;
  return (
    <Pressable
      onPress={onPress}
      // Drawn at 36 so four of them, the bin and the tick fit one line; the
      // target stays a thumb's width.
      hitSlop={4}
      accessibilityRole="button"
      accessibilityState={{ expanded: on, selected: set }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.prop,
        lit && styles.propOn,
        danger && styles.propDanger,
        danger && lit && styles.propDangerArmed,
        pressed && styles.pressed,
      ]}
    >
      {draw(tint)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  /** Sized to its content; past this it stops growing and the body scrolls. */
  sheet: {
    backgroundColor: color.surface,
    paddingHorizontal: 16,
    maxHeight: '88%',
  },

  head: { flexDirection: 'row', alignItems: 'baseline', gap: 10, paddingBottom: 12 },
  kind: { ...type.eyebrow, color: color.inkSoft },
  when: { ...type.small, fontSize: 11, color: color.inkFaint, marginLeft: 'auto' },

  /**
   * The authorship line, drawn as a note rather than as one of the actions.
   *
   * Nothing about it is tappable and it must not read as though it were: the
   * rows below are a uniform card with a border, so this one deliberately is
   * not — no background, no border, tighter type, sat directly under the
   * heading it qualifies.
   */
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 10 },
  sourceGlyph: { ...type.small, fontSize: 12, color: color.inkFaint },
  sourceText: { ...type.small, fontSize: 11.5, color: color.inkFaint },

  /** The property row: glyphs, centred, at a thumb's size — see `PropIcon`. */
  props: { flexDirection: 'row', justifyContent: 'center', gap: 12, paddingVertical: 4 },
  /** In the footer, beside the bin and the tick: from the left, closer together. */
  propsBeside: { justifyContent: 'flex-start', gap: space(1.5) },
  /** With the record's own controls: those left, the way out right, wrapping if it must. */
  footWithTools: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    rowGap: space(2),
    columnGap: space(2),
    paddingTop: space(2.5),
  },
  pillsBeside: { paddingTop: 0, marginLeft: 'auto', gap: space(1.5) },
  /**
   * 36 across, with a hit slop making up the rest of a thumb: four of these,
   * the bin and the tick on one line — the owner's call, 30 Sep.
   */
  prop: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  propOn: { backgroundColor: color.primarySoft, borderColor: color.primary },
  propDanger: { borderColor: color.overdueFixed },
  /** Armed: the next press deletes, and the button says so without a word. */
  propDangerArmed: { backgroundColor: color.dangerSoft, borderColor: color.danger },

  /**
   * Grows to what it holds rather than to the sheet — `flex: 1` here is what
   * stretched a one-line entry down the whole display. It still shrinks, so a
   * long one scrolls inside the sheet's cap.
   */
  body: { flexGrow: 0, flexShrink: 1 },
  /** Shrinks with the scroll inside it, so a long entry still scrolls. */
  afterFiling: { flexShrink: 1 },
  bodyContent: { gap: layout.controlGap, paddingBottom: layout.sectionGap },

  input: {
    ...type.body,
    /** Starts as a compact line; `VoiceField` grows with the saved wording. */
    minHeight: space(10),
    textAlignVertical: 'top',
  },
  /** The two scales sit together under their one heading. */
  feelBlock: { gap: space(1) },
  feelScales: { gap: space(1) },
  feelScalesInline: { flexDirection: 'row', gap: space(1) },
  noteBlock: { gap: 6 },
  noteLabel: { ...type.eyebrow, fontSize: 10, color: color.inkSoft, letterSpacing: 0.8 },
  /**
   * Shorter than the entry box above it, and it is the only box on a night.
   *
   * A night's note is a sentence or two about why the hours were what they
   * were — not a record in its own right — and a field the size of the entry
   * box invites one the length of an entry.
   */
  propertiesBlock: { gap: 8 },
  whenFields: { flexDirection: 'row', gap: 8 },
  whenInput: {
    ...type.body,
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  checklistBlock: {
    gap: 8,
    padding: 12,
    borderRadius: radius.lg,
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  checklistHead: { flexDirection: 'row', alignItems: 'center' },
  checklistCount: { ...type.small, marginLeft: 'auto', color: color.inkFaint },
  readOnly: {
    gap: 4,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  detail: { ...type.small, color: color.inkFaint },



  pressed: { opacity: 0.75 },
});
