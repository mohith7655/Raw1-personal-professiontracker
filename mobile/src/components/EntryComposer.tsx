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
import { matchCommands, slashOf, type Command } from '../lib/commands';
import { dayKey } from '../lib/date';
import { END_OF_DAY, dueAt, dueLabel, dueTone } from '../lib/deadline';
import { fileEntry } from '../lib/fileEntry';
import { chosenCategory, offeredTags, withCategory } from '../lib/filing';
import { uuid } from '../lib/uuid';
import { armDeadline } from '../notify';
import { actions, useStore } from '../store';
import { color, font, hairline, lift, radius, type } from '../theme';
import {
  PRIORITIES,
  PRIORITY_LABEL,
  categoriesOf,
  tagsIn,
  type Dated,
  type EntryType,
  type Priority,
} from '../types';
import { FilingPicker } from './FilingPicker';
import { SlashMenu } from './SlashMenu';
import { MonthPicker } from './MonthPicker';
import { MicButton } from './MicButton';
import { TimeField } from './TimeField';
import { toast } from './Toast';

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
 * to a field that stays editable — see `MicButton`.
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

type Panel = 'day' | 'time' | 'priority' | 'filing' | 'tasks' | null;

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
 * wrong. Held as a day and an hour apart, exactly as the entry's own is — see
 * `dueAt`.
 */
type Todo = {
  /** For the list's key and for aiming a picker at one row. Never stored. */
  id: string;
  text: string;
  day: string | null;
  time: string;
  /** Whether an hour was actually chosen, or `time` is just the default. */
  timed: boolean;
};

/**
 * The kinds that can carry them.
 *
 * Not a task, and the omission is the point: a task's own deadline is the two
 * buttons already in the row below, and a task holding a list of other tasks
 * is a project — a different thing, which this sheet is not for.
 */
const CARRIES_TASKS: EntryType[] = ['idea', 'meeting', 'meal', 'person'];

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
   * The calendar, which is a sheet of its own rather than a panel in this one.
   *
   * It is the same month sheet the timeline opens, and it is the size of a
   * month — drawing it inside a panel that is already inside a sheet would put
   * three scrolling surfaces on top of each other. The three quick chips cover
   * the days people actually pick; this is for the rest.
   */
  const [calendar, setCalendar] = React.useState<null | { todoId?: string }>(null);

  /**
   * The deadline, held as a day and an hour rather than as one number.
   *
   * They are set by two different controls and either can be set without the
   * other: a day with no hour is an ordinary way to owe something, and an hour
   * with no day is somebody halfway through choosing. Combined only at the
   * point of filing — see `dueAt`.
   */
  const [day, setDay] = React.useState<string | null>(null);
  const [time, setTime] = React.useState<string>(END_OF_DAY);
  const [timed, setTimed] = React.useState(false);
  const [priority, setPriority] = React.useState<Priority | undefined>(undefined);
  const [tagIds, setTagIds] = React.useState<string[]>(seed?.tagIds ?? []);
  /** What this entry leaves you owing — see `Todo`. */
  const [todos, setTodos] = React.useState<Todo[]>([]);
  /**
   * Which task row has its day or its hour open, if any.
   *
   * One at a time and held here rather than in each row, because two rows with
   * their pickers open at once is a form again — and because the panel is
   * inside a sheet that already scrolls.
   */
  const [openOn, setOpenOn] = React.useState<{ id: string; which: 'day' | 'time' } | null>(null);

  const carries = CARRIES_TASKS.includes(kind);

  /**
   * Which field is being typed into, so the slash menu knows whose slash it is.
   *
   * Both fields take one. The title is where somebody reaches first and the
   * memo is where they are when they realise they wanted a deadline, and a
   * menu that only worked in one of them would be a menu you have to remember
   * the location of.
   */
  const [typing, setTyping] = React.useState<'title' | 'memo'>('title');
  const query = slashOf(typing === 'title' ? title : body);
  const offered = React.useMemo(
    // The sheet's own controls, by name. A row of round glyphs is four things
    // you have to already know; a list of words is four that say what they are.
    () => (query === null ? [] : matchCommands(query, 'composer', carries ? ['tasks'] : [])),
    [carries, query],
  );

  /** Clears the slash out of whichever field it was typed in. */
  const clearSlash = () => (typing === 'title' ? setTitle('') : setBody(''));

  /** Does what a command says. Every one of these is a button on this sheet. */
  const run = (command: Command) => {
    clearSlash();
    const doing = command.doing;
    if (doing.do === 'kind') {
      setKind(doing.type);
      return;
    }
    if (doing.do === 'panel') {
      setPanel(doing.which);
      return;
    }
    if (doing.do === 'file') void save();
  };
  /** Rows with nothing typed in them are drafts, not tasks. */
  const written = React.useMemo(() => todos.filter((todo) => todo.text.trim()), [todos]);

  const editTodo = (id: string, patch: Partial<Omit<Todo, 'id'>>) =>
    setTodos((had) => had.map((todo) => (todo.id === id ? { ...todo, ...patch } : todo)));

  const vocabulary = React.useMemo(() => tagsIn(state.tags, 'question'), [state.tags]);
  const categories = React.useMemo(() => categoriesOf(vocabulary), [vocabulary]);
  const labels = React.useMemo(() => offeredTags(vocabulary), [vocabulary]);

  const due = day ? dueAt(day, timed ? time : undefined) : undefined;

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
    const extra: Dated = {
      ...(due !== undefined ? { due } : {}),
      ...(priority ? { priority } : {}),
    };

    const on = day ?? undefined;
    /** The record the tasks below will name as where they came from. */
    let parent: string | undefined;
    if (kind === 'task') {
      const task = actions.addTask(text, on, tagIds, undefined, aside, extra);
      void armDeadline(task);
      parent = task.id;
    } else if (kind === 'meeting') {
      // A meeting's own clock is the day and hour chosen here, which is what
      // `addMeeting` would otherwise go looking for inside the words.
      parent = actions.addMeeting(
        timed ? `${time} ${text}` : text,
        on,
        tagIds,
        undefined,
        aside,
      ).id;
    } else if (kind === 'idea') {
      const idea = actions.addIdea(text, on, tagIds, undefined, aside, extra);
      void armDeadline(idea);
      parent = idea.id;
    } else {
      // Meals and people, which have their own homes in the journal and no
      // deadline to carry — a meal is a thing that happened, and a person's
      // own nudge is the follow-up `fileEntry` arms.
      parent = fileEntry(kind, text, { on, tagIds, aside });
    }

    // What it leaves you owing, wearing the entry's filing. Written after it
    // rather than with it, because each is a task in its own right from here
    // on: it is ticked off, chased and reminded about like any other, and the
    // only thing saying where it came from is the category and the labels it
    // shares with the thing above. See `Todo`.
    for (const todo of written) {
      const owed = todo.day ? dueAt(todo.day, todo.timed ? todo.time : undefined) : undefined;
      const task = actions.addTask(
        todo.text.trim(),
        // Stamped on the day it is owed where there is one, which is what the
        // sheet does with a task written on its own — a thing due Friday
        // belongs to Friday, not to the Tuesday you thought of it.
        todo.day ?? on,
        tagIds,
        undefined,
        undefined,
        {
          ...(owed !== undefined ? { due: owed } : {}),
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

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
        <View style={styles.grip} />

        {/* Which bucket it lands in, at the top and changeable to the last
            moment: "actually this is a task" is a thing you realise while
            writing, not before you start. */}
        <View style={styles.kinds}>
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
        </View>

        {/* What typing `/` offers, above the fields it was typed in. The four
            round buttons below are the same things, and they are glyphs: this
            is the list that says what they are. */}
        {query !== null && <SlashMenu commands={offered} onPick={run} />}

        <ScrollView keyboardShouldPersistTaps="handled" style={styles.body}>
          <TextInput
            value={title}
            onChangeText={setTitle}
            onFocus={() => setTyping('title')}
            placeholder="Title  ( / for shortcuts )"
            placeholderTextColor={color.inkFaint}
            accessibilityLabel="Title"
            style={styles.title}
          />

          <View style={styles.memoRow}>
            <TextInput
              value={body}
              onChangeText={setBody}
              onFocus={() => setTyping('memo')}
              placeholder="Memo"
              placeholderTextColor={color.inkFaint}
              multiline
              accessibilityLabel="Memo"
              style={styles.memo}
            />
            {/* Appends rather than replaces: speaking is the fastest way to
                get a paragraph down and the worst way to correct one. */}
            <MicButton
              onText={(said) => setBody((had) => (had ? `${had} ${said}` : said))}
              label=""
            />
          </View>

          {/* What has been chosen so far, said back. Only what was chosen —
              a row of empty chips is a form describing itself. */}
          {(due !== undefined || priority || tagIds.length > 0 || written.length > 0) && (
            <View style={styles.chips}>
              {/* How many it leaves you owing, and the way back into the list.
                  Not a ✕ like the rest of this row: clearing four typed tasks
                  with one tap is a mistake nothing here could undo. */}
              {written.length > 0 && (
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
              {due !== undefined && (
                <Pressable
                  onPress={() => {
                    setDay(null);
                    setTimed(false);
                  }}
                  accessibilityLabel={`Clear the deadline, ${dueLabel(due)}`}
                  style={[styles.chip, styles[`chip_${dueTone(due)}`]]}
                >
                  <Text style={styles.chipText}>{dueLabel(due)} ✕</Text>
                </Pressable>
              )}
              {priority && (
                <Pressable
                  onPress={() => setPriority(undefined)}
                  accessibilityLabel={`Clear the priority, ${PRIORITY_LABEL[priority]}`}
                  style={[styles.chip, styles.chipPriority]}
                >
                  <Text style={styles.chipText}>{PRIORITY_LABEL[priority]} ✕</Text>
                </Pressable>
              )}
              {tagIds.map((id) => {
                const tag = state.tags.find((t) => t.id === id);
                if (!tag) return null;
                const heading = id === chosenCategory(state, tagIds);
                return (
                  <Pressable
                    key={id}
                    onPress={() =>
                      // Taking the heading off takes its labels with it, which
                      // is what the picker below does too: a label was only
                      // ever offered because of the heading it sits under, and
                      // one that outlives it is an orphan filed under nothing.
                      setTagIds((had) => (heading ? [] : had.filter((x) => x !== id)))
                    }
                    accessibilityLabel={
                      heading
                        // Named apart from the picker's own ✕, which does the
                        // same thing a panel away — two controls with one label
                        // in one sheet is a screen reader saying the same
                        // sentence in two places and meaning two buttons.
                        ? `Clear the category ${tag.label} and its tags`
                        : `Remove ${tag.label}`
                    }
                    style={[styles.chip, { borderColor: tag.color }]}
                  >
                    <Text style={[styles.chipText, { color: tag.color }]}>{tag.label} ✕</Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          {/* ── the panel the row below opens ── */}
          {panel === 'day' && (
            <View style={styles.panel}>
              <DayChoice
                onPick={(value) => {
                  setDay(value);
                  setPanel(null);
                }}
                onCalendar={() => setCalendar({})}
              />
            </View>
          )}

          {panel === 'time' && (
            <View style={styles.panel}>
              <Text style={styles.panelLabel}>The hour it is owed</Text>
              <TimeField
                label="Due at"
                value={time}
                onChange={(next) => {
                  setTime(next);
                  setTimed(true);
                  // An hour with no day is half a deadline, so choosing one
                  // settles the day on today unless one was already picked.
                  setDay((had) => had ?? dayKey());
                }}
              />
            </View>
          )}

          {panel === 'priority' && (
            <View style={styles.panel}>
              <View style={styles.quick}>
                {PRIORITIES.map((level) => {
                  const on = priority === level;
                  return (
                    <Pressable
                      key={level}
                      onPress={() => {
                        setPriority(on ? undefined : level);
                        setPanel(null);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${PRIORITY_LABEL[level]} priority`}
                      style={({ pressed }) => [
                        styles.quickChip,
                        on && styles.quickOn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.quickText, on && styles.quickTextOn]}>
                        {PRIORITY_LABEL[level]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* What it leaves you owing. One row each: the words, then the day
              and the hour they are owed by — the same pair the entry's own
              deadline is made of, asked the same way. */}
          {panel === 'tasks' && carries && (
            <View style={styles.panel}>
              <Text style={styles.panelLabel}>And this leaves me owing</Text>

              {todos.map((todo) => {
                const open = openOn?.id === todo.id ? openOn.which : null;
                const owed = todo.day ? dueAt(todo.day, todo.timed ? todo.time : undefined) : undefined;
                return (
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
                          setOpenOn((on) => (on?.id === todo.id ? null : on));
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

                    {/* The day and the hour, said as what they are once they
                        are set. A button reading "Set a day" beside one
                        reading "Fri 18" is the control describing itself in
                        one half and answering in the other. */}
                    <View style={styles.todoWhen}>
                      <Pressable
                        onPress={() =>
                          setOpenOn((on) =>
                            on?.id === todo.id && on.which === 'day'
                              ? null
                              : { id: todo.id, which: 'day' },
                          )
                        }
                        accessibilityRole="button"
                        accessibilityState={{ expanded: open === 'day' }}
                        accessibilityLabel={
                          owed !== undefined ? `Due ${dueLabel(owed)}` : 'Set a day for this task'
                        }
                        style={({ pressed }) => [
                          styles.todoChip,
                          owed !== undefined && styles[`chip_${dueTone(owed)}`],
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.todoChipText}>
                          {owed !== undefined ? dueLabel(owed) : 'No day'}
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() =>
                          setOpenOn((on) =>
                            on?.id === todo.id && on.which === 'time'
                              ? null
                              : { id: todo.id, which: 'time' },
                          )
                        }
                        accessibilityRole="button"
                        accessibilityState={{ expanded: open === 'time' }}
                        accessibilityLabel={
                          todo.timed ? `Due at ${todo.time}` : 'Set an hour for this task'
                        }
                        style={({ pressed }) => [styles.todoChip, pressed && styles.pressed]}
                      >
                        <Text style={styles.todoChipText}>
                          {todo.timed ? todo.time : 'Any time'}
                        </Text>
                      </Pressable>

                      {todo.day !== null && (
                        <Pressable
                          onPress={() => {
                            editTodo(todo.id, { day: null, timed: false });
                            setOpenOn(null);
                          }}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="Clear this task's deadline"
                          style={({ pressed }) => [styles.todoDrop, pressed && styles.pressed]}
                        >
                          <Text style={styles.todoDropMark}>✕</Text>
                        </Pressable>
                      )}
                    </View>

                    {open === 'day' && (
                      <DayChoice
                        onPick={(value) => {
                          editTodo(todo.id, { day: value });
                          setOpenOn(null);
                        }}
                        onCalendar={() => setCalendar({ todoId: todo.id })}
                      />
                    )}

                    {open === 'time' && (
                      <TimeField
                        label="Due at"
                        value={todo.time}
                        onChange={(next) =>
                          // An hour with no day is half a deadline — the same
                          // rule the entry's own hour follows above.
                          editTodo(todo.id, {
                            time: next,
                            timed: true,
                            day: todo.day ?? dayKey(),
                          })
                        }
                      />
                    )}
                  </View>
                );
              })}

              <Pressable
                onPress={() =>
                  setTodos((had) => [
                    ...had,
                    { id: uuid(), text: '', day: null, time: END_OF_DAY, timed: false },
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

          {panel === 'filing' && (
            <View style={styles.panel}>
              <Text style={styles.panelLabel}>Filed under</Text>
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
                locked={false}
                requireCategoryForTags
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
          )}
        </ScrollView>

        {/* The row of round buttons, and the tick that files it. */}
        <View style={styles.tools}>
          <Tool
            label="Set a day"
            on={panel === 'day'}
            marked={day !== null}
            onPress={() => toggle('day')}
            glyph="calendar"
          />
          <Tool
            label="Set an hour"
            on={panel === 'time'}
            marked={timed}
            onPress={() => toggle('time')}
            glyph="clock"
          />
          <Tool
            label="Set a priority"
            on={panel === 'priority'}
            marked={!!priority}
            onPress={() => toggle('priority')}
            glyph="flag"
          />
          <Tool
            label="File it under a label"
            on={panel === 'filing'}
            marked={tagIds.length > 0}
            onPress={() => toggle('filing')}
            glyph="tag"
          />
          {/* Only on the kinds that can leave you owing something — see
              `CARRIES_TASKS`. A task carrying tasks is a project. */}
          {carries && (
            <Tool
              label="Add the tasks it leaves"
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

          <View style={styles.spacer} />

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

      {/* One calendar, aimed at whichever day asked for it — the entry's own,
          or one task's. Two month sheets that differ only in what they write
          back would be two places to get a leap year wrong. */}
      {calendar && (
        <MonthPicker
          selected={
            (calendar.todoId
              ? todos.find((todo) => todo.id === calendar.todoId)?.day
              : day) ?? dayKey()
          }
          onSelect={(next) => {
            if (calendar.todoId) {
              editTodo(calendar.todoId, { day: next });
              setOpenOn(null);
            } else {
              setDay(next);
              setPanel(null);
            }
            setCalendar(null);
          }}
          onClose={() => setCalendar(null)}
        />
      )}
    </Modal>
  );
}

/**
 * The days people actually pick, and a way to the rest.
 *
 * One component because it is asked twice — once for the entry's own deadline
 * and once per task under it — and two copies of "what does next week mean"
 * is two chances for them to disagree inside one sheet.
 */
function DayChoice({
  onPick,
  onCalendar,
}: {
  onPick: (day: string) => void;
  onCalendar: () => void;
}) {
  return (
    <View style={styles.quick}>
      {[
        ['Today', dayKey()],
        ['Tomorrow', dayKey(new Date(Date.now() + 86_400_000))],
        ['Next week', dayKey(new Date(Date.now() + 7 * 86_400_000))],
      ].map(([label, value]) => (
        <Pressable
          key={label}
          onPress={() => onPick(value)}
          accessibilityRole="button"
          accessibilityLabel={`Due ${label}`}
          style={({ pressed }) => [styles.quickChip, pressed && styles.pressed]}
        >
          <Text style={styles.quickText}>{label}</Text>
        </Pressable>
      ))}
      <Pressable
        onPress={onCalendar}
        accessibilityRole="button"
        accessibilityLabel="Pick a day from the calendar"
        style={({ pressed }) => [styles.quickChip, pressed && styles.pressed]}
      >
        <Text style={styles.quickText}>Pick a day…</Text>
      </Pressable>
    </View>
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
  on,
  marked,
  onPress,
  glyph,
}: {
  label: string;
  on: boolean;
  marked: boolean;
  onPress: () => void;
  glyph: 'calendar' | 'clock' | 'flag' | 'tag' | 'tick';
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: on }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.tool, on && styles.toolOn, pressed && styles.pressed]}
    >
      <Glyph name={glyph} tint={on ? color.onAccent : color.inkSoft} />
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
      {name === 'clock' && <Path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2" {...line} />}
      {name === 'flag' && <Path d="M6 20.5V4.5h11l-2 3.5 2 3.5H6" {...line} />}
      {name === 'tag' && (
        <Path d="M4 11V5.5A1.5 1.5 0 0 1 5.5 4H11l8.5 8.5a1.5 1.5 0 0 1 0 2.1l-5 5a1.5 1.5 0 0 1-2.1 0zM8 8h.01" {...line} />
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
  backdrop: { flex: 1, backgroundColor: 'rgba(17,24,39,0.35)' },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 18,
    paddingTop: 8,
    maxHeight: '86%',
    ...lift.raised,
  },
  grip: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: color.line,
    marginBottom: 12,
  },
  kinds: { flexDirection: 'row', gap: 8, marginBottom: 10 },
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

  body: { flexGrow: 0 },
  title: { ...type.body, fontFamily: font.semibold, color: color.ink, paddingVertical: 8 },
  memoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  memo: {
    flex: 1,
    minHeight: 72,
    ...type.body,
    color: color.ink,
    textAlignVertical: 'top',
    paddingVertical: 6,
  },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 8 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  chipText: { ...type.small, fontSize: 11.5, fontFamily: font.semibold, color: color.inkSoft },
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
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  quickOn: { backgroundColor: color.primary, borderColor: color.primary },
  quickText: { ...type.small, fontSize: 12.5, fontFamily: font.semibold, color: color.inkSoft },
  quickTextOn: { color: color.onAccent },
  empty: { ...type.small, color: color.inkFaint },

  tools: {
    flexDirection: 'row',
    alignItems: 'center',
    // Tight, because there are five of these on the kinds that carry tasks,
    // and they share the row with the way out and the tick that files it.
    gap: 6,
    paddingTop: 10,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  tool: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surface,
  },
  toolOn: { backgroundColor: color.primary },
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
  spacer: { flex: 1 },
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
