import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isClockTime, isDayKey, shortDate } from '../lib/date';
import { dueTone, earlyLabel, owedLabel } from '../lib/deadline';
import {
  captureEntryLocation,
  placeAt,
  saveEntryLocation,
  type PendingEntryLocation,
} from '../lib/entryLocation';
import { chosenCategory, makeLabel, offeredTags, withCategory } from '../lib/filing';
import { sourceMark, type TimelineEvent } from '../lib/timeline';
import { uuid } from '../lib/uuid';
import { armDeadline, cancelDeadline, cancelFollowUp } from '../notify';
import { actions, getState, useStore } from '../store';
import { color, font, hairline, lift, radius, type } from '../theme';
import {
  ENERGY_FACES,
  ENERGY_WORDS,
  MOOD_FACES,
  MOOD_WORDS,
  PRIORITY_LABEL,
  repeatLabel,
  categoriesOf,
  tagsIn,
  type ChecklistItem,
  type Dated,
} from '../types';
import { joinDraft } from '../voice';
import { Checkbox } from './Checkbox';
import { DueSheet } from './DueSheet';
import { FeelScale } from './FeelScale';
import { FilingPicker } from './FilingPicker';
import { LocationGlyph } from './LocationGlyph';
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

const sameIds = (left: string[], right: string[]) =>
  left.length === right.length && left.every((id, index) => id === right[index]);

const sameChecklist = (left: ChecklistItem[], right: ChecklistItem[]) =>
  left.length === right.length &&
  left.every(
    (item, index) =>
      item.id === right[index].id &&
      item.text === right[index].text &&
      item.checked === right[index].checked,
  );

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
  const [tab, setTab] = React.useState<'content' | 'properties'>('content');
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
  const [placeId, setPlaceId] = React.useState(event.placeId);
  const [pendingPlace, setPendingPlace] = React.useState<PendingEntryLocation | null>(null);
  const [locating, setLocating] = React.useState(false);
  const linkedPlace = placeId ? state.places.find((place) => place.id === placeId) : undefined;
  const night = state.nights.find((item) => item.date === event.rowId);
  const [mood, setMood] = React.useState<number | undefined>(night?.feel?.mood);
  const [energy, setEnergy] = React.useState<number | undefined>(night?.feel?.energy);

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
  const placeChanged =
    !!objectKind && (pendingPlace !== null || placeId !== event.placeId);
  const checklistChanged = !!objectKind && !sameChecklist(checklist, event.checklist ?? []);
  const whenChanged =
    !!objectKind && isDayKey(date) && isClockTime(time) && (date !== event.date || time !== event.time);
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
  const owedChanged =
    !!record &&
    (owed.due !== record.due ||
      owed.timed !== record.timed ||
      owed.priority !== record.priority ||
      owed.early !== record.early ||
      owed.repeat !== record.repeat);
  const changed =
    wordsChanged || asideChanged || tagsChanged || placeChanged || checklistChanged || whenChanged || feelChanged || owedChanged;

  const locate = async () => {
    if (locating) return;
    setLocating(true);
    const at = await captureEntryLocation();
    setLocating(false);
    if (!at) {
      toast('No location fix. Allow location, then try again outdoors.');
      return;
    }
    const known = placeAt(state.places, at);
    setPendingPlace(known ? null : at);
    setPlaceId(known?.id);
  };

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
      const nextPlaceId = pendingPlace
        ? saveEntryLocation(state.places, pendingPlace, draft.trim() || event.title).id
        : placeId;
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
        : checklistChanged
          ? 'Checklist saved'
          : tagsChanged
            ? 'Properties saved'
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
  const vocabulary = tagsIn(state.tags, 'question');
  const categories = categoriesOf(vocabulary);

  const changeChecklist = (id: string, patch: Partial<ChecklistItem>) => {
    setChecklist((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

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

          {objectKind && (
            <View style={styles.tabs} accessibilityRole="tablist">
              <Pressable
                onPress={() => setTab('content')}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === 'content' }}
                style={[styles.tab, tab === 'content' && styles.tabOn]}
              >
                <Text style={[styles.tabText, tab === 'content' && styles.tabTextOn]}>Content</Text>
              </Pressable>
              <Pressable
                onPress={() => setTab('properties')}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === 'properties' }}
                style={[styles.tab, tab === 'properties' && styles.tabOn]}
              >
                <Text style={[styles.tabText, tab === 'properties' && styles.tabTextOn]}>Properties</Text>
              </Pressable>
            </View>
          )}

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {(!objectKind || tab === 'content') && (editable ? (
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
            ))}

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

            {objectKind && tab === 'content' && (
              <View style={styles.noteBlock}>
                <Text style={styles.noteLabel}>ADDITIONAL NOTE</Text>
                <TextInput
                  value={aside}
                  onChangeText={setAside}
                  multiline
                  accessibilityLabel="Additional note"
                  placeholder="Context, decisions, or detailsâ€¦"
                  placeholderTextColor={color.inkFaint}
                  style={styles.noteInput}
                />
              </View>
            )}

            {objectKind && tab === 'content' && (
              <View style={styles.checklistBlock}>
                <View style={styles.checklistHead}>
                  <Text style={styles.noteLabel}>CHECKLIST</Text>
                  <Text style={styles.checklistCount}>
                    {checklist.filter((item) => item.checked).length}/{checklist.length}
                  </Text>
                </View>
                {checklist.map((item) => (
                  <View key={item.id} style={styles.checklistItem}>
                    <Pressable
                      onPress={() => changeChecklist(item.id, { checked: !item.checked })}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: item.checked }}
                      accessibilityLabel={`${item.checked ? 'Uncheck' : 'Check'} ${item.text || 'checklist item'}`}
                      hitSlop={8}
                    >
                      <Checkbox on={item.checked} tint={color.primary} size={20} />
                    </Pressable>
                    <TextInput
                      value={item.text}
                      onChangeText={(text) => changeChecklist(item.id, { text })}
                      accessibilityLabel="Checklist item"
                      placeholder="List item"
                      placeholderTextColor={color.inkFaint}
                      style={[styles.checklistInput, item.checked && styles.checklistInputChecked]}
                    />
                    <Pressable
                      onPress={() => setChecklist((items) => items.filter((current) => current.id !== item.id))}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${item.text || 'checklist item'}`}
                      hitSlop={8}
                    >
                      <Text style={styles.removeChecklist}>×</Text>
                    </Pressable>
                  </View>
                ))}
                <Pressable
                  onPress={() =>
                    setChecklist((items) => [...items, { id: uuid(), text: '', checked: false }])
                  }
                  accessibilityRole="button"
                  accessibilityLabel="Add checklist item"
                  style={({ pressed }) => [styles.addChecklist, pressed && styles.pressed]}
                >
                  <Text style={styles.addChecklistText}>+ Add checklist item</Text>
                </Pressable>
              </View>
            )}

            {objectKind && tab === 'properties' && (
              <View style={styles.propertiesBlock}>
                <Text style={styles.noteLabel}>DATE & TIME</Text>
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
                <Text style={styles.noteLabel}>LOCATION</Text>
                {(linkedPlace || pendingPlace) && (
                  <View style={styles.savedLocation}>
                    <LocationGlyph tint={color.primaryInk} />
                    <Text numberOfLines={1} style={styles.savedLocationText}>
                      {linkedPlace?.name ?? pendingPlace?.address ?? 'Current location'}
                    </Text>
                    <Pressable
                      onPress={() => {
                        setPlaceId(undefined);
                        setPendingPlace(null);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Clear saved location"
                    >
                      <Text style={styles.clearLocation}>Clear</Text>
                    </Pressable>
                  </View>
                )}
                <Pressable
                  onPress={() => void locate()}
                  accessibilityRole="button"
                  accessibilityLabel="Save current location"
                  style={({ pressed }) => [styles.locationAction, pressed && styles.pressed]}
                >
                  <LocationGlyph tint={color.primaryInk} />
                  <Text style={styles.locationActionText}>
                    {locating ? 'Finding current location…' : 'Use current location'}
                  </Text>
                </Pressable>
                <Text style={styles.noteLabel}>FILED UNDER</Text>
                <FilingPicker
                  categories={categories}
                  tags={offeredTags(vocabulary)}
                  categoryId={chosenCategory(state, tagIds)}
                  tagIds={tagIds}
                  locked={false}
                  requireCategoryForTags
                  onCategory={(categoryId) => setTagIds(withCategory(state, tagIds, categoryId))}
                  onToggleTag={(tagId) =>
                    setTagIds((ids) =>
                      ids.includes(tagId)
                        ? ids.filter((current) => current !== tagId)
                        : [...ids, tagId],
                    )
                  }
                  onCreateTag={(label) => makeLabel(label, chosenCategory(state, tagIds))}
                />
              </View>
            )}

            {/* When it is owed, and everything that hangs off that hour.
                The one thing about a record that could be set and never
                changed: a deadline was fixed at the moment of writing, and a
                task you meant for Tuesday and now need by Friday had to be
                deleted and typed again. The same sheet the composer opens, so
                a deadline moved reads exactly like a deadline set. */}
            {oweable && (
              <Pressable
                onPress={() => setAsking(true)}
                accessibilityRole="button"
                accessibilityLabel={
                  owed.due !== undefined
                    ? `Due ${owedLabel(owed)} — change when it is owed`
                    : 'Set when it is owed'
                }
                style={({ pressed }) => [styles.action, pressed && styles.pressed]}
              >
                <Text style={styles.actionGlyph}>🕒</Text>
                <View style={styles.owedBody}>
                  <Text
                    style={[
                      styles.actionText,
                      owed.due !== undefined && styles[`owed_${dueTone(owed.due)}`],
                    ]}
                  >
                    {owed.due !== undefined ? `Due ${owedLabel(owed)}` : 'Set when it is owed'}
                  </Text>
                  {/* The promises underneath the hour, where there are any.
                      A bell and a repeat are the difference between a note to
                      yourself and something the phone will say out loud, and
                      neither is visible from the hour alone. */}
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
                </View>
              </Pressable>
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
              disabled={!changed}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.primary,
                !changed && styles.primaryOff,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.primaryText}>{changed ? 'Save changes' : 'Done'}</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* The same sheet the composer and the assistant open. Staged: what it
          hands back is written by this sheet's own Save. */}
      {asking && (
        <DueSheet
          value={owed}
          onChange={setOwed}
          onClose={() => setAsking(false)}
        />
      )}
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

  tabs: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    marginBottom: 10,
    borderRadius: radius.lg,
    backgroundColor: color.card,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.md },
  tabOn: { backgroundColor: color.surface, borderWidth: hairline.borderWidth, borderColor: color.line },
  tabText: { ...type.small, color: color.inkSoft, fontFamily: font.medium },
  tabTextOn: { color: color.ink },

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
  /** The deadline row's two lines: the hour, and what hangs off it. */
  owedBody: { flex: 1, gap: 2 },
  owedNote: { ...type.small, fontSize: 11, color: color.inkSoft },
  owed_overdue: { color: color.overdue },
  owed_today: { color: color.late },
  owed_soon: { color: color.ink },
  owed_later: { color: color.ink },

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
  propertiesBlock: { gap: 8 },
  savedLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: color.sunken,
  },
  savedLocationText: { ...type.small, flex: 1, color: color.inkSoft },
  clearLocation: { ...type.small, color: color.primaryInk, fontFamily: font.semibold },
  locationAction: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
  locationActionText: { ...type.small, color: color.primaryInk, fontFamily: font.semibold },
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
  checklistItem: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 34 },
  checklistInput: { ...type.body, flex: 1, paddingVertical: 5, color: color.ink },
  checklistInputChecked: { color: color.inkSoft, textDecorationLine: 'line-through' },
  removeChecklist: { ...type.body, width: 20, textAlign: 'center', color: color.inkFaint },
  addChecklist: { alignSelf: 'flex-start', paddingTop: 4, paddingBottom: 2 },
  addChecklistText: { ...type.small, color: color.primary, fontFamily: font.medium },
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
