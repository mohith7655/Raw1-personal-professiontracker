import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { dueTone, owedLabel, splitDue } from '../lib/deadline';
import {
  captureEntryLocation,
  placeAt,
  saveEntryLocation,
  type EntryPlace,
} from '../lib/entryLocation';
import { fileEntry, objectTimelineKindFor } from '../lib/fileEntry';
import { chosenCategory, makeLabel, offeredTags, withCategory } from '../lib/filing';
import { uuid } from '../lib/uuid';
import { armDeadline } from '../notify';
import { actions, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import {
  PRIORITY_LABEL,
  categoriesOf,
  tagsIn,
  type Dated,
  type EntryType,
} from '../types';
import { DueSheet } from './DueSheet';
import { FilingPicker } from './FilingPicker';
import { Listener } from './Listener';
import { LocationGlyph } from './LocationGlyph';
import { MicGlyph } from './MicGlyph';
import { toast } from './Toast';
import { ConversationSheet } from './ConversationSheet';
import { joinDraft } from '../voice';

/**
 * One sheet for writing an entry down, with everything it might carry.
 *
 * A title, a body, and — behind four round buttons under them — a day, an
 * hour, how much it matters, and what it is filed under. Nothing is opened
 * until it is asked for: a sheet that shows a date picker, a time picker, a
 * priority scale and a tag list at once is a form, and the thing being written
 * down is usually a sentence.
 *
 * ── Why one sheet for three kinds ───────────────────────────────────────
 * An idea, a task and a meeting are the same act of writing something down —
 * words, and when. Three sheets would be three places to fix the same bug, and
 * would make "actually this is a task" a decision you have to get right before
 * you start typing rather than one you make with a chip at the top.
 *
 * ── The microphone ──────────────────────────────────────────────────────
 * Beside the body and not instead of it. Speaking is the fastest way to get a
 * paragraph down and the worst way to correct one, so what it does is append
 * to a field that stays editable. It uses the same hands-free listener as the
 * assistant, including its five-second pause before it stops.
 */

/**
 * The kinds this sheet can file.
 *
 * Every bucket in the journal that is *words*. Sleep and mood are the two that
 * are not — they are hours off a watch and a row of faces — and they are
 * logged where they are asked, which is the check-in and the horizons.
 */
const KINDS: { value: EntryType; label: string }[] = [
  { value: 'idea', label: 'Idea' },
  { value: 'task', label: 'Task' },
  { value: 'meeting', label: 'Meeting' },
  { value: 'meal', label: 'Meal' },
  { value: 'person', label: 'Person' },
];

/**
 * The panels this sheet opens inside itself.
 *
 * Three, where there were five. The day, the hour and the priority were three
 * separate drawers with a round button each, which is how a deadline came to
 * be a thing you assembled out of parts — and none of the parts could say
 * "warn me an hour before" or "every weekday". They are one sheet now, and it
 * is the same sheet the assistant and the edit sheet open. See `DueSheet`.
 */
type Panel = 'tasks' | null;

/**
 * Something to do about the thing being written down.
 *
 * A meeting leaves you owing two calls; an idea leaves you owing a draft. They
 * were a second trip through this sheet each — write the meeting, save, open
 * the sheet again, switch it to Task, type the call, and do it all again for
 * the second one — by which point the two calls have nothing to say they came
 * out of that meeting, because the only thing they would have shared is a
 * category you had to remember to set twice.
 *
 * So they are written here, beside it, and they inherit its filing. That is
 * the whole of the link between them: there is no field on a task naming the
 * meeting it came out of, and inventing one would be a column the cloud has
 * never heard of. The same category and the same labels is what the rest of
 * the app already uses to mean "these belong together" — it is what the spoken
 * intake does with the tasks a meeting raises, and it is what makes them come
 * back together under a filter.
 *
 * ── Why each one carries its own day ────────────────────────────────────
 * Because the entry's day is not theirs. A meeting that happened on Tuesday
 * can leave you owing something by Friday, and a sheet that could only stamp
 * them all with the meeting's own date would be a deadline that is always
 * wrong. Held as its own `Dated`, exactly as the entry's own is.
 */
type Todo = {
  /** For the list's key and for aiming a picker at one row. Never stored. */
  id: string;
  text: string;
  /**
   * What it is owed by, in the same shape the entry above carries.
   *
   * It used to be a day and an hour held apart, which was everything the two
   * chips on the row could ask for. One `Dated` instead, because these rows
   * open the same sheet the entry's own deadline does — a task a meeting left
   * you owing is as likely to want an early alert as any other, and a shape
   * that could not hold one made this the one place in the app where a task
   * was second class.
   */
  owed: Dated;
};

/**
 * The kinds that can carry them.
 *
 * Not a task, and the omission is the point: a task's own deadline is the two
 * buttons already in the row below, and a task holding a list of other tasks
 * is a project — a different thing, which this sheet is not for.
 */
const CARRIES_TASKS: EntryType[] = ['idea', 'meeting', 'meal', 'person'];

/** The editor opens tighter than a conversation, then grows when it has work to show. */
const COMPOSER_IDLE_RATIO = 0.42;

export function EntryComposer({
  kind: opening = 'idea',
  /** Prefilled from whatever raised the sheet — see "make a task from this". */
  seed,
  onClose,
  onSpeakAll,
}: {
  kind?: EntryType;
  seed?: { title?: string; body?: string; tagIds?: string[]; from?: string };
  onClose: () => void;
  /**
   * Hands over to the open microphone — see `VoiceEntry`.
   *
   * The mic beside the memo dictates into one field. That is a different thing
   * from saying a whole day out loud and having it split into a meal, a mood
   * and two ideas, which is what the recorder does, and there would be nowhere
   * left to reach it from if this sheet did not offer it.
   */
  onSpeakAll?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const [kind, setKind] = React.useState<EntryType>(opening);
  const [title, setTitle] = React.useState(seed?.title ?? '');
  const [body, setBody] = React.useState(seed?.body ?? '');
  const [panel, setPanel] = React.useState<Panel>(null);

  /**
   * What the entry is owed by, whole.
   *
   * A day, an hour, a head start, a repeat and a priority, all set in one
   * sheet and held as one object — see `DueSheet`. It was four pieces of state
   * and three drawers, which is how an entry came to be something you
   * assembled rather than something you described.
   */
  const [owed, setOwed] = React.useState<Dated>({});
  const [tagIds, setTagIds] = React.useState<string[]>(seed?.tagIds ?? []);
  /** A saved place, or a fresh coordinate that will become one with this entry. */
  const [place, setPlace] = React.useState<EntryPlace | null>(null);
  const [locating, setLocating] = React.useState(false);
  /** What this entry leaves you owing — see `Todo`. */
  const [todos, setTodos] = React.useState<Todo[]>([]);
  /**
   * Whose deadline the sheet is open on: the entry's own, or one task's.
   *
   * One sheet, aimed — two of them that differed only in what they wrote back
   * would be two places to get a leap year wrong. `'entry'` is the entry
   * itself; anything else is a `Todo` id.
   */
  const [asking, setAsking] = React.useState<string | null>(null);
  /** A fresh assistant-style listener opens for each microphone press. */
  const [ear, setEar] = React.useState<number | null>(null);

  const carries = CARRIES_TASKS.includes(kind);

  /** Rows with nothing typed in them are drafts, not tasks. */
  const written = React.useMemo(() => todos.filter((todo) => todo.text.trim()), [todos]);

  const editTodo = (id: string, patch: Partial<Omit<Todo, 'id'>>) =>
    setTodos((had) => had.map((todo) => (todo.id === id ? { ...todo, ...patch } : todo)));

  const vocabulary = React.useMemo(() => tagsIn(state.tags, 'question'), [state.tags]);
  const categories = React.useMemo(() => categoriesOf(vocabulary), [vocabulary]);
  const labels = React.useMemo(() => offeredTags(vocabulary), [vocabulary]);

  /** The day the entry files under: the one it is owed on, where there is one. */
  const on = owed.due !== undefined ? splitDue(owed.due).date : undefined;

  /**
   * Which of the summary chips have anything left to say.
   *
   * A chip is the shut form of a control, and it goes quiet while that control
   * is open — the panel below is already showing the same words, in full and
   * with its own way to change them. Two views of one heading on one sheet is
   * two ✕s that do the same thing, and nothing saying which is which.
   *
   * The deadline's is the sheet rather than a panel, so `asking` is what
   * closes it; the task list is a panel in this sheet. Filing stays open so
   * tags are always visible and never compete with a collapsed control.
   */
  const shutDue = asking !== 'entry' && (owed.due !== undefined || !!owed.priority);
  const shutTasks = panel !== 'tasks' && written.length > 0;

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
    setPlace(
      known
        ? { id: known.id, label: known.name }
        : { pending: at, label: at.address ?? 'Current location' },
    );
  };

  const save = async () => {
    const words = title.trim();
    const memo = body.trim();
    if (!words && !memo) {
      toast('Nothing to file yet.');
      return;
    }
    // The title is the entry; the memo is what was added under it. One of them
    // on its own is still an entry, so whichever exists leads.
    const text = words || memo;
    const aside = words && memo ? memo : undefined;
    /** The record the tasks below will name as where they came from. */
    let parent: string | undefined;
    if (kind === 'task') {
      const task = actions.addTask(text, on, tagIds, undefined, aside, owed);
      void armDeadline(task);
      parent = task.id;
    } else if (kind === 'meeting') {
      parent = actions.addMeeting(
        // A meeting's own clock is the hour chosen in the due sheet, which is
        // what `addMeeting` would otherwise go looking for inside the words.
        // Only where one was actually chosen: the end-of-day hour a bare date
        // resolves to is not a time anybody said the meeting happened at.
        owed.due !== undefined && owed.timed ? `${splitDue(owed.due).time} ${text}` : text,
        on,
        tagIds,
        undefined,
        aside,
      ).id;
    } else if (kind === 'idea') {
      const idea = actions.addIdea(text, on, tagIds, undefined, aside, owed);
      void armDeadline(idea);
      parent = idea.id;
    } else {
      // Meals and people, which have their own homes in the journal and no
      // deadline to carry — a meal is a thing that happened, and a person's
      // own nudge is the follow-up `fileEntry` arms.
      parent = fileEntry(kind, text, { on, tagIds, aside });
    }

    const savedPlaceId =
      place && 'id' in place
        ? place.id
        : place
          ? saveEntryLocation(state.places, place.pending, text).id
          : undefined;
    if (parent && savedPlaceId) {
      actions.setEntryPlace(objectTimelineKindFor(kind), parent, savedPlaceId);
    }

    // What it leaves you owing, wearing the entry's filing. Written after it
    // rather than with it, because each is a task in its own right from here
    // on: it is ticked off, chased and reminded about like any other, and the
    // only thing saying where it came from is the category and the labels it
    // shares with the thing above. See `Todo`.
    for (const todo of written) {
      const task = actions.addTask(
        todo.text.trim(),
        // Stamped on the day it is owed where there is one, which is what the
        // sheet does with a task written on its own — a thing due Friday
        // belongs to Friday, not to the Tuesday you thought of it.
        todo.owed.due !== undefined ? splitDue(todo.owed.due).date : on,
        tagIds,
        undefined,
        undefined,
        {
          ...todo.owed,
          // Named as having come out of the entry above, so the day can draw
          // them together rather than leaving a reader to infer it from a
          // shared category. See `Task.fromId`.
          ...(parent ? { fromId: parent } : {}),
        },
      );
      void armDeadline(task);
    }

    const owing = written.length;
    toast(
      `${KINDS.find((k) => k.value === kind)?.label ?? 'Entry'} saved${
        owing > 0 ? ` with ${owing} ${owing === 1 ? 'task' : 'tasks'}` : ''
      }.`,
    );
    onClose();
  };

  const toggle = (next: Panel) => setPanel((open) => (open === next ? null : next));

  const composerDepth =
    ear !== null || panel === 'tasks' || !!title.trim() || !!body.trim() || tagIds.length > 0 ? 1 : 0;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss capture"
          style={styles.scrim}
        />
        <ConversationSheet depth={composerDepth} compactRatio={COMPOSER_IDLE_RATIO}>
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
        {/* The same compact bottom-sheet shape as the assistant. */}
        <View style={styles.top}>
          {/* Which bucket it lands in, at the top and changeable to the last
              moment: "actually this is a task" is a thing you realise while
              writing, not before you start.

              It slides, because it is a list that will not fit and never
              could: five kinds at a readable size run past the edge of a
              phone, and the fifth was cut in half with nothing saying there
              was anything to the right of it. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.kinds}
            style={styles.kindsRail}
          >
            {KINDS.map((option) => {
            const on = option.value === kind;
            return (
              <Pressable
                key={option.value}
                onPress={() => setKind(option.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`File as ${option.label}`}
                style={({ pressed }) => [
                  styles.kind,
                  on && styles.kindOn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.kindText, on && styles.kindTextOn]}>{option.label}</Text>
              </Pressable>
            );
          })}
          </ScrollView>

          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          >
            <Text style={styles.closeMark}>✕</Text>
          </Pressable>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={styles.body}
          contentContainerStyle={styles.bodyContent}
        >
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Title"
            placeholderTextColor={color.inkFaint}
            accessibilityLabel="Title"
            style={styles.title}
          />

          <View style={styles.memoRow}>
            <TextInput
              value={body}
              onChangeText={setBody}
              placeholder="Memo"
              placeholderTextColor={color.inkFaint}
              multiline
              accessibilityLabel="Memo"
              style={styles.memo}
            />
            {ear === null && (
              <Pressable
                onPress={() => setEar((open) => (open ?? 0) + 1)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Talk to add to this entry"
                style={({ pressed }) => [styles.talk, pressed && styles.pressed]}
              >
                <MicGlyph size={17} tint={color.onAccent} />
              </Pressable>
            )}
          </View>

          {ear !== null && (
            <Listener
              key={ear}
              onHeard={(said) => {
                setEar(null);
                if (said) setBody((had) => joinDraft(had, said));
              }}
            />
          )}

          {place && (
            <Pressable
              onPress={() => setPlace(null)}
              accessibilityRole="button"
              accessibilityLabel={`Clear saved location ${place.label}`}
              style={({ pressed }) => [styles.locationState, pressed && styles.pressed]}
            >
              <LocationGlyph tint={color.primaryInk} />
              <Text numberOfLines={1} style={styles.locationText}>{place.label}</Text>
              <Text style={styles.locationClear}>Clear</Text>
            </Pressable>
          )}

          {/* What has been chosen so far, said back. Only what was chosen —
              a row of empty chips is a form describing itself.

              And only what is *shut*. Every chip here is the closed form of a
              panel, so while that panel is open the chip stands down: the
              filing picker draws the heading and the labels itself, and a row
              of the same words directly above it was the same fact said twice
              on one sheet, with two ✕s that did the same thing and no way to
              tell which one you were about to press. */}
          {(shutDue || shutTasks) && (
            <View style={styles.chips}>
              {/* How many it leaves you owing, and the way back into the list.
                  Not a ✕ like the rest of this row: clearing four typed tasks
                  with one tap is a mistake nothing here could undo. */}
              {shutTasks && (
                <Pressable
                  onPress={() => setPanel('tasks')}
                  accessibilityRole="button"
                  accessibilityLabel={`${written.length} ${
                    written.length === 1 ? 'task' : 'tasks'
                  } — open the list`}
                  style={[styles.chip, styles.chipTasks]}
                >
                  <Text style={styles.chipText}>
                    {written.length} {written.length === 1 ? 'task' : 'tasks'}
                  </Text>
                </Pressable>
              )}
              {/* The deadline, said back the way the row in the list will say
                  it — and a tap opens the sheet again rather than clearing it.
                  Clearing is inside, next to everything else it would clear:
                  a chip that threw away an hour, a head start and a repeat on
                  one tap is a mistake nothing here could undo. */}
              {shutDue && owed.due !== undefined && (
                <Pressable
                  onPress={() => setAsking('entry')}
                  accessibilityRole="button"
                  accessibilityLabel={`Due ${owedLabel(owed)} — change it`}
                  style={[styles.chip, styles[`chip_${dueTone(owed.due)}`]]}
                >
                  <Text style={styles.chipText}>{owedLabel(owed)}</Text>
                </Pressable>
              )}
              {shutDue && owed.priority && (
                <Pressable
                  onPress={() => setAsking('entry')}
                  accessibilityRole="button"
                  accessibilityLabel={`${PRIORITY_LABEL[owed.priority]} priority — change it`}
                  style={[styles.chip, styles.chipPriority]}
                >
                  <Text style={styles.chipText}>{PRIORITY_LABEL[owed.priority]}</Text>
                </Pressable>
              )}
            </View>
          )}

          {/* What it leaves you owing. One row each: the words, and a chip
              that opens the same deadline sheet the entry's own does. */}
          {panel === 'tasks' && carries && (
            <View style={styles.panel}>
              <Text style={styles.panelLabel}>And this leaves me owing</Text>

              {todos.map((todo) => (
                <View key={todo.id} style={styles.todo}>
                  <View style={styles.todoRow}>
                    <TextInput
                      value={todo.text}
                      onChangeText={(next) => editTodo(todo.id, { text: next })}
                      placeholder="Something to do"
                      placeholderTextColor={color.inkFaint}
                      accessibilityLabel="What needs doing"
                      style={styles.todoText}
                    />
                    <Pressable
                      onPress={() => {
                        setTodos((had) => had.filter((row) => row.id !== todo.id));
                        setAsking((on) => (on === todo.id ? null : on));
                      }}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={
                        todo.text.trim() ? `Remove ${todo.text.trim()}` : 'Remove this task'
                      }
                      style={({ pressed }) => [styles.todoDrop, pressed && styles.pressed]}
                    >
                      <Text style={styles.todoDropMark}>✕</Text>
                    </Pressable>
                  </View>

                  {/* What it is owed by, said as what it is once it is set. A
                      button reading "Set a day" beside one reading "Fri 18" is
                      the control describing itself in one half and answering
                      in the other. */}
                  <View style={styles.todoWhen}>
                    <Pressable
                      onPress={() => setAsking(todo.id)}
                      accessibilityRole="button"
                      accessibilityLabel={
                        todo.owed.due !== undefined
                          ? `Due ${owedLabel(todo.owed)} — change it`
                          : 'Set a deadline for this task'
                      }
                      style={({ pressed }) => [
                        styles.todoChip,
                        todo.owed.due !== undefined && styles[`chip_${dueTone(todo.owed.due)}`],
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.todoChipText}>
                        {todo.owed.due !== undefined ? owedLabel(todo.owed) : 'No deadline'}
                      </Text>
                    </Pressable>

                    {todo.owed.priority && (
                      <Text style={styles.todoMark}>
                        {PRIORITY_LABEL[todo.owed.priority]}
                      </Text>
                    )}
                    {!!todo.owed.early && <Text style={styles.todoMark}>🔔</Text>}
                    {!!todo.owed.repeat && <Text style={styles.todoMark}>↻</Text>}
                  </View>
                </View>
              ))}

              <Pressable
                onPress={() =>
                  setTodos((had) => [
                    ...had,
                    { id: uuid(), text: '', owed: {} },
                  ])
                }
                accessibilityRole="button"
                accessibilityLabel="Add a task"
                style={({ pressed }) => [styles.quickChip, pressed && styles.pressed]}
              >
                <Text style={styles.quickText}>＋ Add a task</Text>
              </Pressable>
            </View>
          )}

          <View style={styles.panel}>
              <Text style={styles.panelLabel}>Tags</Text>
              {/* The heading first, and the labels only once there is one.
                  This was a single grid with the categories and every label in
                  the journal laid out together in one wrap — a Health beside a
                  #work beside a Sleep, all the same shape, with nothing saying
                  which of them was the heading and which belonged under it.
                  Two people can both have "Sleep", one under Health and one
                  under Work, so a label means nothing until you know which
                  heading you are reading it against.

                  The same control the question builder uses, rather than a
                  second one that agrees with it today — see `FilingPicker`. */}
              <FilingPicker
                categories={categories}
                tags={labels}
                categoryId={chosenCategory(state, tagIds)}
                tagIds={tagIds}
                onCreateTag={(label) => makeLabel(label, chosenCategory(state, tagIds))}
                locked={false}
                requireCategoryForTags
                alwaysOpen
                onCategory={(categoryId) => setTagIds(withCategory(state, tagIds, categoryId))}
                onToggleTag={(tagId) =>
                  setTagIds((on) =>
                    on.includes(tagId) ? on.filter((id) => id !== tagId) : [...on, tagId],
                  )
                }
              />
              {vocabulary.length === 0 && (
                <Text style={styles.empty}>No labels yet — make one in Tags.</Text>
              )}
          </View>

        </ScrollView>

        {/* This rail scrolls on narrow phones; Save stays put at the edge. */}
        <View style={styles.tools}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            accessibilityLabel="Entry actions"
            accessibilityHint="Swipe sideways for more actions."
            contentContainerStyle={styles.toolRail}
            style={styles.toolScroller}
          >
          {/* One button where there were three. A day, an hour and a
              priority were three drawers you opened in turn, none of which
              could say "warn me an hour before" or "every weekday". */}
          <Tool
            label="When it is owed"
            word="When"
            on={asking === 'entry'}
            marked={owed.due !== undefined || !!owed.priority}
            onPress={() => setAsking(asking === 'entry' ? null : 'entry')}
            glyph="calendar"
          />
          <Tool
            label={place ? 'Clear saved location' : 'Save current location'}
            word={locating ? 'Finding' : 'Place'}
            on={locating}
            marked={!!place}
            onPress={() => {
              if (place) setPlace(null);
              else void locate();
            }}
            glyph="pin"
          />
          {/* Only on the kinds that can leave you owing something — see
              `CARRIES_TASKS`. A task carrying tasks is a project. */}
          {carries && (
            <Tool
              label="Add the tasks it leaves"
              word="Tasks"
              on={panel === 'tasks'}
              marked={written.length > 0}
              onPress={() => toggle('tasks')}
              glyph="tick"
            />
          )}

          {/* The other way to say a lot at once. Quiet and at the end of the
              row, because typing is what this sheet is for — but a whole day
              spoken in one go is worth keeping a door to. */}
          {onSpeakAll && (
            <Pressable
              onPress={onSpeakAll}
              accessibilityRole="button"
              accessibilityLabel="Say it all out loud instead"
              style={({ pressed }) => [styles.speakAll, pressed && styles.pressed]}
            >
              <Text style={styles.speakAllText}>Say it all</Text>
            </Pressable>
          )}

          </ScrollView>
          <Pressable
            onPress={() => void save()}
            accessibilityRole="button"
            accessibilityLabel="Save it"
            style={({ pressed }) => [styles.save, pressed && styles.pressed]}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path
                d="M5 12.5l4.5 4.5L19 7.5"
                stroke={color.onAccent}
                strokeWidth={2.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </Svg>
          </Pressable>
        </View>
          </View>
        </ConversationSheet>

      {/* One deadline sheet, aimed at whichever row asked for it — the
          entry's own, or one task's. Two of them that differed only in what
          they wrote back would be two places to get a leap year wrong. */}
      {asking !== null && (
        <DueSheet
          title={asking === 'entry' ? 'When is it owed?' : 'When is that owed?'}
          value={asking === 'entry' ? owed : (todos.find((t) => t.id === asking)?.owed ?? {})}
          onChange={(next) => {
            if (asking === 'entry') setOwed(next);
            else editTodo(asking, { owed: next });
          }}
          onClose={() => setAsking(null)}
        />
      )}
      </View>
    </Modal>
  );
}

/**
 * One round button under the fields.
 *
 * `marked` is a dot rather than a filled button: the button says what it
 * opens, and the dot says whether anything has been chosen there — two facts
 * that a single "on" state would have to take turns describing.
 */
function Tool({
  label,
  word,
  on,
  marked,
  onPress,
  glyph,
}: {
  /** The whole sentence, for a screen reader. */
  label: string;
  /** The one word on the button itself. */
  word: string;
  on: boolean;
  marked: boolean;
  onPress: () => void;
  glyph: 'calendar' | 'pin' | 'tick';
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: on }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.tool, on && styles.toolOn, pressed && styles.pressed]}
    >
      {glyph === 'pin' ? (
        <LocationGlyph tint={on ? color.onAccent : color.inkSoft} />
      ) : (
        <Glyph name={glyph} tint={on ? color.onAccent : color.inkSoft} />
      )}
      <Text style={[styles.toolWord, on && styles.toolWordOn]}>{word}</Text>
      {marked && <View style={[styles.dot, on && styles.dotOn]} />}
    </Pressable>
  );
}

const Glyph = ({ name, tint }: { name: string; tint: string }) => {
  const line = { stroke: tint, strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round' as const };
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      {name === 'calendar' && (
        <Path d="M4 7.5h16M4 7.5a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 20 7.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM8 3.5v4M16 3.5v4" {...line} />
      )}
      {/* A ticked list: the two rules are what says "several things", and the
          tick beside the first is what says they are things to do. */}
      {name === 'tick' && (
        <Path d="M4 7.5l2 2 3.5-3.5M4 17l2 2 3.5-3.5M13 8h7M13 17h7" {...line} />
      )}
    </Svg>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(17, 24, 39, 0.42)' },
  sheet: {
    flex: 1,
    backgroundColor: color.card,
    paddingHorizontal: 18,
  },
  /** The kinds, and the way out, on one line across the top. */
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6 },
  /** Bounded so the rail gives the ✕ its place rather than running under it. */
  kindsRail: { flex: 1 },
  close: { paddingHorizontal: 6, paddingVertical: 4 },
  closeMark: { ...type.body, fontSize: 18, color: color.inkSoft },
  kinds: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingRight: 4 },
  kind: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  kindOn: { backgroundColor: color.primary, borderColor: color.primary },
  kindText: { ...type.small, fontSize: 12.5, fontFamily: font.semibold, color: color.inkSoft },
  kindTextOn: { color: color.onAccent },

  body: { flex: 1 },
  bodyContent: { paddingBottom: 10 },
  title: { ...type.body, fontFamily: font.semibold, color: color.ink, paddingVertical: 8 },
  memoRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  memo: {
    flex: 1,
    minHeight: 72,
    ...type.body,
    color: color.ink,
    textAlignVertical: 'top',
    paddingVertical: 6,
  },
  talk: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: color.primary,
  },
  locationState: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 4,
    borderRadius: radius.full,
    backgroundColor: color.sunken,
  },
  locationText: { ...type.small, flexShrink: 1, color: color.inkSoft },
  locationClear: { ...type.small, color: color.primaryInk, fontFamily: font.semibold },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 8 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  chipText: { ...type.small, fontSize: 11.5, fontFamily: font.semibold, color: color.inkSoft },
  /** The marks a task row wears beside its deadline: a bell, a repeat, a rank. */
  todoMark: { ...type.small, fontSize: 11, color: color.inkSoft },
  chip_overdue: { borderColor: color.overdue },
  chip_today: { borderColor: color.primary },
  chip_soon: { borderColor: color.line },
  chip_later: { borderColor: color.line },
  chipPriority: { borderColor: color.primaryInk },
  chipTasks: { borderColor: color.primary },

  /** One thing the entry leaves you owing: its words, then when they are due. */
  todo: {
    gap: 8,
    paddingVertical: 8,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  todoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  todoText: { flex: 1, ...type.body, color: color.ink, paddingVertical: 4 },
  todoWhen: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  todoChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  todoChipText: { ...type.small, fontSize: 11.5, fontFamily: font.semibold, color: color.inkSoft },
  todoDrop: { paddingHorizontal: 4, paddingVertical: 2 },
  todoDropMark: { ...type.small, fontSize: 13, color: color.inkFaint },

  panel: { paddingVertical: 10, gap: 10, borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  panelLabel: { ...type.eyebrow },
  /** The one button left in a panel: "add a task". */
  quickChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  quickText: { ...type.small, fontSize: 12.5, fontFamily: font.semibold, color: color.inkSoft },
  empty: { ...type.small, color: color.inkFaint },

  tools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  /** The variable actions scroll; the Save button beside this rail stays put. */
  toolScroller: { flex: 1, flexShrink: 1 },
  toolRail: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 8 },
  /**
   * A tool, with its own name on it.
   *
   * It was a round glyph and nothing else, and the thing that said what the
   * glyphs were was a menu you had to know to summon by typing a slash. A
   * control whose label is hidden behind a keyboard shortcut is a control most
   * people never find — so the word is on the button, and the shortcut is
   * gone. Wider than it is tall now, because it holds a word.
   */
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 11,
    borderRadius: radius.full,
    justifyContent: 'center',
    backgroundColor: color.surface,
  },
  toolOn: { backgroundColor: color.primary },
  toolWord: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.inkSoft },
  toolWordOn: { color: color.onAccent },
  dot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: color.primary,
  },
  dotOn: { backgroundColor: color.onAccent },
  speakAll: { paddingHorizontal: 10, paddingVertical: 8 },
  speakAllText: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.primaryInk },
  save: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.primary,
  },
  pressed: { opacity: 0.6 },
});
