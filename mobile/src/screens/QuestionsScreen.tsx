import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Card, Chevron, Rule } from '../components/primitives';
import { FilingPicker } from '../components/FilingPicker';
import { FilterRail } from '../components/FilterRail';
import { DayPicker } from '../components/DayPicker';
import { ScreenHeader } from '../components/ScreenHeader';
import { SpeedDialFAB } from '../components/SpeedDialFAB';
import { SwipeToDismiss } from '../components/SwipeToDismiss';
import { ThreeDotsMenu } from '../components/ThreeDotsMenu';
import { TagGlyph } from '../components/TagGlyph';
import { clampRadius } from '../components/NewPlace';
import { NO_CATEGORY } from '../components/TagRow';
import { TagManager } from '../components/TagManager';
import { TimeField } from '../components/TimeField';
import { TimePicker } from '../components/TimePicker';
import {
  PlaceFields,
  TriggerBuilder,
  WhenKind,
  defaultLabel,
  emptyPlaceWhen,
  placeLine,
  placeReady,
  type PlaceWhen,
} from '../components/TriggerBuilder';
import { toast } from '../components/Toast';
import {
  OFFSETS,
  type AnchorOption,
  anchorExists,
  draftTimes,
  anchorOptions,
  askTime,
  relationLabel,
} from '../lib/asks';
import { askAt, placeAsking } from '../lib/askText';
import { offeredTags } from '../lib/filing';
import { dayKey, fromMinutes, minutesOfDay } from '../lib/date';
import { questionCounts } from '../lib/tagUse';
import { crossingLabel, triggerLive } from '../lib/triggers';
import { routineSilences, silencingIds } from '../lib/prompts';
import { routineSpan } from '../lib/routines';
import {
  REMINDERS_SUPPORTED,
  disableAll,
  ensurePermission,
  resyncAll,
  syncAsks,
  syncBreaks,
  syncTriggers,
} from '../notify';
import { actions, getState, useStore } from '../store';
import { color, font, hairline, lift, nav, radius, type } from '../theme';
import {
  tagsIn,
  ENERGY_FACES,
  ENERGY_WORDS,
  MOOD_FACES,
  MOOD_WORDS,
  MAX_REMINDER_LABEL,
  TAG_COLORS,
  TYPE_LABEL,
  categoriesOf,
  daysLabel,
  hashed,
  type Ask,
  type AskAnchor,
  type AskResponseFormat,
  type EntryType,
  type FlowStep,
  type Place,
  type Routine,
  type State,
  type Tag,
  type Trigger,
  type TriggerWhen,
} from '../types';

const TYPES: EntryType[] = ['idea', 'task', 'meal', 'emotion', 'person', 'meeting'];

const anchorKey = (kind: AskAnchor['kind'], ref: string) => `${kind}:${ref}`;
const NO_ANCHOR = 'none';


/**
 * A row in the list.
 *
 * Still a tagged shape rather than a bare `Ask`: it used to carry the app's own
 * questions alongside yours, and the list, the grouping and the keys are all
 * written against the tag. Every question in the journal is now one somebody
 * wrote, so there is only the one kind left.
 */
type QuestionRow = { kind: 'ask'; id: string; ask: Ask };

/**
 * The half-written question, held outside the component that draws it.
 *
 * The form's own links leave this screen — "All triggers and routines" and
 * "+ Manage Places" both navigate to Triggers — and the shell renders exactly
 * one screen at a time, so following one unmounts this component and takes
 * every useState in it along. You tapped through to add the place your
 * question was about, came back, and the question, its category, its tags and
 * its format were all gone: the app discarding your work in exchange for a tap
 * it invited you to make.
 *
 * Module scope rather than the store, because this is a scratchpad and not
 * journal data — nothing here is worth syncing, and a draft that outlived the
 * process would be a different feature with different rules about going stale.
 * It is dropped when the question is saved, and by clearComposer on sign-out,
 * so one account's half-written question can never surface in another's
 * session.
 */
type Composer = {
  draft: string;
  /**
   * The sentence a detailed question opens with, when its box above is a name.
   * Kept beside the draft rather than folded into it — see `Ask.startQuestion`.
   */
  startQuestion: string;
  time: string;
  kind: EntryType;
  anchor: AskAnchor | null;
  days: number[] | undefined;
  tagIds: string[];
  triggerIds: string[];
  categoryId: string | undefined;
  chosenPlaceId: string | undefined;
  chosenRoutineId: string | undefined;
  raisedBy: RaisedKind;
  responseFormat: AskResponseFormat;
  /** Every format the question accepts, the single one above being its first. */
  responseFormats: AskResponseFormat[];
  followUpYes: string;
  followUpNo: string;
  followUpMap: Record<string, string>;
  flowMode: 'simple' | 'flow';
  flowSteps: FlowStep[];
  withEmotion: boolean;
  withEnergy: boolean;
  customOptions: string[];
  /** A glyph per choice, by label — see `Ask.optionEmoji`. */
  optionEmoji: Record<string, string>;
  /** Whether an answer may carry one choice or several — see `Ask.choiceMode`. */
  choiceMode: 'one' | 'many';
  asking: 'time' | 'place';
  where: PlaceWhen;
  placeOn: 'arrive' | 'leave';
  /** Minutes to wait after arriving or leaving before the question is raised. */
  placeAfter: number;
  /** Minutes to wait after each block of the routine before the question is raised. */
  blockAfter: number;
  blockIds: string[];
  /** Kept too: coming back to a closed form loses the draft just as well. */
  composing: boolean;
};

const blankComposer = (): Composer => ({
  draft: '',
  startQuestion: '',
  time: '',
  kind: 'idea',
  anchor: null,
  days: undefined,
  tagIds: [],
  triggerIds: [],
  categoryId: undefined,
  chosenPlaceId: undefined,
  chosenRoutineId: undefined,
  raisedBy: 'time',
  responseFormat: 'text',
  responseFormats: ['text'],
  followUpYes: '',
  followUpNo: '',
  followUpMap: {},
  flowMode: 'simple',
  flowSteps: [],
  withEmotion: false,
  withEnergy: false,
  customOptions: [],
  optionEmoji: {},
  choiceMode: 'many',
  asking: 'time',
  where: emptyPlaceWhen(),
  placeOn: 'arrive',
  placeAfter: 0,
  blockAfter: 0,
  blockIds: [],
  composing: false,
});

let kept: Composer = blankComposer();

/**
 * The clock time stored for a question the clock does not raise.
 *
 * Never shown, and never something the user picked: it is what a question
 * asked at a place falls back to if its fence is deleted out from under it.
 */
const FALLBACK_TIME = '20:00';

/**
 * How much of the list is left showing above a row brought into view.
 *
 * Small on purpose. An open question is the tallest thing this list draws, and
 * every point spent on the row above it is a point taken off the card being
 * read.
 */
const REVEAL_GAP = 12;

/**
 * Throw the draft away.
 *
 * Called on sign-out, and by the tests, which share one module instance across
 * cases and would otherwise open the second test's form onto the first's
 * half-written question.
 */
export function clearComposer() {
  kept = blankComposer();
}

export function QuestionsScreen({
  onBack,
  onOpenTriggers,
}: {
  onBack: () => void;
  onOpenTriggers?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const { asks } = state;

  const [draft, setDraft] = React.useState(() => kept.draft);
  const [startQuestion, setStartQuestion] = React.useState(() => kept.startQuestion ?? '');
  const [time, setTime] = React.useState(() => kept.time);
  const [kind, setKind] = React.useState<EntryType>(() => kept.kind);
  const [anchor, setAnchor] = React.useState<AskAnchor | null>(() => kept.anchor);
  const [days, setDays] = React.useState<number[] | undefined>(() => kept.days);
  const [tagIds, setTagIds] = React.useState<string[]>(() => kept.tagIds);
  const [triggerIds, setTriggerIds] = React.useState<string[]>(() => kept.triggerIds);
  const [categoryId, setCategoryId] = React.useState<string | undefined>(() => kept.categoryId);
  const [chosenPlaceId, setChosenPlaceId] = React.useState<string | undefined>(() => kept.chosenPlaceId);
  const [chosenRoutineId, setChosenRoutineId] = React.useState<string | undefined>(() => kept.chosenRoutineId);
  /**
   * What raises the question: a moment, a routine, or arriving somewhere.
   *
   * One choice rather than three independent ones. These used to be three
   * separate sections that could all be filled in at once, which let you build
   * a question raised by a trigger *and* owned by a routine *and* pinned to a
   * place, with nothing on the screen saying which of the three would actually
   * fire it. Picking a mode here clears the other two, so the answer to "what
   * raises this" is always the thing you can see.
   */
  const [raisedBy, setRaisedBy] = React.useState<RaisedKind>(() => kept.raisedBy);

  const pickRaisedBy = (next: RaisedKind) => {
    setRaisedBy(next);
    if (next !== 'time') setTriggerIds([]);
    if (next !== 'routine') {
      setChosenRoutineId(undefined);
      setBlockIds([]);
    }
    if (next !== 'place') {
      setChosenPlaceId(undefined);
      setPlaceOn('arrive');
      setPlaceAfter(0);
    }
  };



  // Aspect & format state for new questions
  const [responseFormat, setResponseFormat] = React.useState<AskResponseFormat>(() => kept.responseFormat ?? 'text');
  const [responseFormats, setResponseFormats] = React.useState<AskResponseFormat[]>(() => kept.responseFormats ?? [kept.responseFormat ?? 'text']);
  const [followUpYes, setFollowUpYes] = React.useState<string>(() => kept.followUpYes ?? '');
  const [followUpNo, setFollowUpNo] = React.useState<string>(() => kept.followUpNo ?? '');
  const [followUpMap, setFollowUpMap] = React.useState<Record<string, string>>(() => kept.followUpMap ?? {});
  const [flowMode, setFlowMode] = React.useState<'simple' | 'flow'>(() => kept.flowMode ?? 'simple');
  const [flowSteps, setFlowSteps] = React.useState<FlowStep[]>(() => kept.flowSteps ?? []);
  const [withEmotion, setWithEmotion] = React.useState(() => kept.withEmotion);
  const [withEnergy, setWithEnergy] = React.useState(() => kept.withEnergy);
  const [customOptions, setCustomOptions] = React.useState<string[]>(() => kept.customOptions ?? []);
  const [optionEmoji, setOptionEmoji] = React.useState<Record<string, string>>(
    () => kept.optionEmoji ?? {},
  );
  const [choiceMode, setChoiceMode] = React.useState<'one' | 'many'>(
    () => kept.choiceMode ?? 'many',
  );

  const [asking, setAsking] = React.useState<'time' | 'place'>(() => kept.asking);
  const [where, setWhere] = React.useState<PlaceWhen>(() => kept.where);
  const [placeOn, setPlaceOn] = React.useState<'arrive' | 'leave'>(() => kept.placeOn);
  const [placeAfter, setPlaceAfter] = React.useState<number>(() => kept.placeAfter ?? 0);
  const [blockAfter, setBlockAfter] = React.useState<number>(() => kept.blockAfter ?? 0);
  /**
   * Which of the routine's blocks raise this, empty meaning all of them.
   *
   * A routine is a switch over several moments, and a question that belongs to
   * one of them — "what did you eat" at lunch — was being put on every block
   * the routine had, because there was nothing on the form that could say
   * otherwise. Empty is still every block: that is what the form did before,
   * and it is the right answer for a question about the routine as a whole.
   */
  const [blockIds, setBlockIds] = React.useState<string[]>(() => kept.blockIds ?? []);
  const [composing, setComposing] = React.useState(() => kept.composing);

  kept = {
    draft,
    startQuestion,
    time,
    kind,
    anchor,
    days,
    tagIds,
    triggerIds,
    categoryId,
    chosenPlaceId,
    chosenRoutineId,
    raisedBy,
    responseFormat,
    responseFormats,
    followUpYes,
    followUpNo,
    followUpMap,
    flowMode,
    flowSteps,
    withEmotion,
    withEnergy,
    customOptions,
    optionEmoji,
    choiceMode,
    asking,
    where,
    placeOn,
    placeAfter,
    blockAfter,
    blockIds,
    composing,
  };
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  /**
   * The category groups that have been opened.
   *
   * Held as what is open rather than what is shut, so a category made after
   * this screen was drawn starts shut like the rest instead of springing open
   * because nobody had closed it yet.
   */
  const [openGroups, setOpenGroups] = React.useState<string[]>([]);
  const toggleGroup = (key: string) =>
    setOpenGroups((current) =>
      current.includes(key) ? current.filter((k) => k !== key) : [...current, key],
    );
  const [selectedCategory, setSelectedCategory] = React.useState<string>('all');
  const [selectedTag, setSelectedTag] = React.useState<string>('all');

  const [creatingCategoryInFilter, setCreatingCategoryInFilter] = React.useState(false);
  const [newCategoryDraft, setNewCategoryDraft] = React.useState('');

  const [creatingTagInFilter, setCreatingTagInFilter] = React.useState(false);
  const [newTagDraft, setNewTagDraft] = React.useState('');
  const [tagParentCategory, setTagParentCategory] = React.useState<string | undefined>(undefined);

  /**
   * Manage mode: the chips stop filtering and start being editable.
   *
   * Held per row rather than once for the screen, because the two rows are
   * separate lists and turning one into an editor should not disturb the
   * other. Only one chip is edited at a time either way, so the draft and the
   * delete confirmation below are shared.
   */
  const [managingCategories, setManagingCategories] = React.useState(false);
  const [managingTags, setManagingTags] = React.useState(false);
  /**
   * The whole list, opened as a sheet.
   *
   * Manage mode edits in place, which suits fixing one chip you can already
   * see. It cannot answer "what have I got, and what is any of it on" — the
   * strips scroll, so past the fourth chip the answer is off screen. That is
   * what this opens for: everything at once, with its usage beside it.
   */
  const [showAllTags, setShowAllTags] = React.useState(false);
  /** Whether the optional filing controls are open. Shut to begin with. */
  /**
   * Whether the filing rows are open. Open from the start, because a question
   * cannot be saved without them — a required step folded away is one the
   * reader finds by being refused.
   */
  const [filing, setFiling] = React.useState(true);
  /**
   * The part of the form being worked on, lit while the rest recedes.
   *
   * The form asks for five unrelated things down one column, and every one of
   * them is a heading in the same grey — so the eye has to re-find its place
   * after every tap. Lighting the part in hand says where you are without
   * taking anything away: the others are dimmed rather than hidden, still
   * legible, and one touch brings any of them forward.
   *
   * Starts on the question itself, which is the one field that must be filled
   * and the only reason the form is open.
   */
  const [section, setSection] = React.useState<SectionKey>('question');
  const [editingChipId, setEditingChipId] = React.useState<string | null>(null);
  const [editingChipDraft, setEditingChipDraft] = React.useState('');
  const [confirmingChipDelete, setConfirmingChipDelete] = React.useState(false);

  /**
   * Which question has its fields open for changing, rather than summarised.
   *
   * Held here rather than on the row, for the reason `expandedId` is: the list
   * is grouped by heading, so filing a question under one moves its row to
   * another group — React unmounts it and mounts it again somewhere else, and
   * anything the row was remembering goes with the old copy. Kept there, "I am
   * editing this" did not survive the move, so choosing a category shut the
   * editor it had just been chosen in.
   */
  const [editingId, setEditingId] = React.useState<string | null>(null);

  const toggleExpand = React.useCallback((id: string) => {
    setExpandedId((current) => (current === id ? null : id));
    // Forgotten whenever the open question changes, so the next one is opened
    // to be read — the way this one was.
    setEditingId(null);
  }, []);

  /**
   * The list, and the view inside it that its rows are positioned against.
   *
   * Both, because `measureLayout` reports a row's position relative to an
   * ancestor, and the ancestor sharing the scroll's own coordinates is the
   * inner view rather than the `ScrollView` around it.
   */
  const listRef = React.useRef<ScrollView>(null);
  // Cast because `innerViewRef` is typed as a ref that is never null, which no
  // ref is until the first render has happened. The read below still checks.
  const listInnerRef = React.useRef<View>(null) as React.RefObject<View>;

  /**
   * Brings a row to the top of the screen.
   *
   * A question is edited in place, in a list that re-sorts itself as it is
   * edited: opening one grows a card several screens tall out of a single
   * line, and re-filing one moves it under a different heading. Neither moved
   * the scroll — so the card opened below the fold, and a re-filed question
   * left the screen altogether. Both are the same failure, which is a list
   * losing the thing you are working on while insisting nothing happened.
   *
   * The top of the screen rather than merely on it: the card is taller than
   * the viewport more often than not, and revealed anywhere lower it is opened
   * with most of itself still below the fold.
   */
  const revealRow = React.useCallback((row: View | null) => {
    const inner = listInnerRef.current;
    if (!row || !inner) return;
    row.measureLayout(
      inner,
      (_x, y) => listRef.current?.scrollTo({ y: Math.max(0, y - REVEAL_GAP), animated: true }),
      // Nothing to do if the row has gone: a filter or a delete took it, and
      // scrolling to where it used to be is worse than staying put.
      () => {},
    );
  }, []);

  /**
   * Opens a heading, leaving every other one as it is.
   *
   * Called when a question is filed into one. Headings are shut until the
   * reader opens them, so re-filing a question used to file it out of sight —
   * the row unmounted mid-edit, taking the open card with it, and the question
   * was simply gone from the page it was being edited on.
   */
  const openGroup = React.useCallback((key: string) => {
    setOpenGroups((current) => (current.includes(key) ? current : [...current, key]));
  }, []);

  const categories = React.useMemo(() => categoriesOf(tagsIn(state.tags, 'question')), [state.tags]);
  /** How many questions each chip is on — see `questionCounts`. */
  const counts = React.useMemo(() => questionCounts(state), [state]);

  const handleAddCategoryInFilter = () => {
    const label = newCategoryDraft.trim();
    if (!label) return;
    const made = actions.addTag(
      label,
      'box',
      TAG_COLORS[categories.length % TAG_COLORS.length],
    );
    if (!made) {
      toast(`You already have one called “${label}”.`);
      return;
    }
    setSelectedCategory(made.id);
    setSelectedTag('all');
    setNewCategoryDraft('');
    setCreatingCategoryInFilter(false);
    toast(`Category “${made.label}” created.`);
  };

  /**
   * Whether the new tag has somewhere to go.
   *
   * The category used to be inferred — from the picker, then from whichever
   * filter chip happened to be lit, then from the first category in the list —
   * so a tag made while looking at "All" was filed under a heading the user
   * never saw, let alone chose. Nothing on screen said which. Now it is asked,
   * and creation waits for the answer; None is one of the answers.
   */
  const tagParentChosen = categories.length === 0 || tagParentCategory !== undefined;

  /** Opening the field forgets the last choice, so every tag asks again. */
  const toggleTagComposer = () => {
    setCreatingTagInFilter((open) => !open);
    setTagParentCategory(undefined);
  };

  const handleAddTagInFilter = () => {
    const label = newTagDraft.trim();
    if (!label || !tagParentChosen) return;

    const parentId = tagParentCategory === NO_CATEGORY ? undefined : tagParentCategory;

    const made = actions.addTag(
      label,
      'tag',
      TAG_COLORS[(state.tags.length + 1) % TAG_COLORS.length],
      parentId,
    );
    if (!made) {
      toast(`You already have one called “${label}”.`);
      return;
    }
    setSelectedTag(made.id);
    setNewTagDraft('');
    setCreatingTagInFilter(false);
    setTagParentCategory(undefined);
    const catLabel = categories.find((c) => c.id === parentId)?.label;
    toast(
      catLabel
        ? `Tag “${made.label}” created under “${catLabel}”.`
        : `Tag “${made.label}” created, filed under N/A.`,
    );
  };

  /** The chip being renamed, if it still exists — deletion elsewhere closes the editor. */
  const editingChip = editingChipId
    ? state.tags.find((t) => t.id === editingChipId)
    : undefined;

  /** Leaves manage mode cleanly, so a half-typed rename never survives it. */
  const closeChipEditor = () => {
    setEditingChipId(null);
    setEditingChipDraft('');
    setConfirmingChipDelete(false);
  };

  const toggleManageCategories = () => {
    setManagingCategories((on) => !on);
    setManagingTags(false);
    setCreatingCategoryInFilter(false);
    closeChipEditor();
  };

  const toggleManageTags = () => {
    setManagingTags((on) => !on);
    setManagingCategories(false);
    setCreatingTagInFilter(false);
    closeChipEditor();
  };

  /** Tapping a chip while managing opens it for renaming rather than filtering by it. */
  const startChipEdit = (tagId: string) => {
    const tag = state.tags.find((t) => t.id === tagId);
    if (!tag) return;
    if (editingChipId === tagId) {
      closeChipEditor();
      return;
    }
    setEditingChipId(tagId);
    setEditingChipDraft(tag.label);
    setConfirmingChipDelete(false);
  };

  /**
   * A rename, refused on a name already taken.
   *
   * `addTag` refuses duplicates for the same reason — two chips reading the
   * same word are indistinguishable in a strip — so renaming has to hold the
   * same line, minus the tag's own name, which is not a clash with itself.
   */
  const handleRenameChip = () => {
    const label = editingChipDraft.trim();
    if (!editingChip || !label) return;
    if (label === editingChip.label) {
      closeChipEditor();
      return;
    }
    const taken = state.tags.some(
      (t) => t.id !== editingChip.id && t.label.toLowerCase() === label.toLowerCase(),
    );
    if (taken) {
      toast(`You already have one called “${label}”.`);
      return;
    }
    actions.updateTag(editingChip.id, { label });
    toast(`Renamed to “${label}”.`);
    closeChipEditor();
  };

  /**
   * Deletes the chip, and says what became of what was under it.
   *
   * `removeTag` promotes a category's children rather than taking them with
   * it, and unfiles the questions that pointed at it. Both are worth saying
   * out loud: a delete that silently moves other things is the kind users
   * only discover later.
   */
  const handleDeleteChip = () => {
    if (!editingChip) return;
    const { id: goneId, label } = editingChip;
    const orphans = state.tags.filter((t) => t.parentId === goneId).length;
    actions.removeTag(goneId);
    if (selectedCategory === goneId) setSelectedCategory('all');
    if (selectedTag === goneId) setSelectedTag('all');
    if (tagParentCategory === goneId) setTagParentCategory(undefined);
    closeChipEditor();
    toast(
      orphans > 0
        ? `“${label}” deleted — ${orphans} tag${orphans === 1 ? '' : 's'} kept, now uncategorised.`
        : `“${label}” deleted.`,
    );
  };

  /**
   * Puts a tag on the question, and files the question where that tag lives.
   *
   * The same rule the Tags screen assigns by — see `toggleAskLabel`. A tag only
   * means anything inside its own category, so picking one from a different
   * category moves the question rather than leaving it filed under a heading
   * the label does not belong to. The tags already chosen belonged to the old
   * heading, which is why this replaces them rather than appending.
   */
  const toggleTag = (tagId: string) => {
    setTagIds((current) =>
      current.includes(tagId)
        ? current.filter((t) => t !== tagId)
        : [...current, tagId],
    );
  };

  /**
   * Whether a trigger is carrying this question.
   *
   * When one is, the clock, the anchor and the days all stop meaning anything
   * — the trigger holds all three — so the form drops them rather than showing
   * controls whose values are never read.
   */
  /**
   * Whether something else already decides when this is asked.
   *
   * A trigger is a moment, and so is arriving at a place — either one answers
   * "when" on its own, and the clock section below would be a second, quieter
   * answer to a question already settled. A routine is not: it is a switch
   * over questions, so a question in one still needs a time of its own.
   */
  /**
   * Whether something other than the clock is raising this question.
   *
   * A routine counts for the same reason a fence does: its blocks are its
   * times and each of them raises the question, so the form has no business
   * demanding an hour on top of them. The clock time is still stored, and is
   * still what the question falls back to if the routine loses its blocks or
   * is deleted out from under it — see `FALLBACK_TIME`.
   */
  const raised =
    triggerIds.length > 0 ||
    (raisedBy === 'place' && !!chosenPlaceId) ||
    (raisedBy === 'routine' && !!chosenRoutineId);

  /** Every tag, minus the categories, the chosen heading's own first. */
  const offered = React.useMemo(
    () => offeredTags(tagsIn(state.tags, 'question')),
    [state.tags],
  );

  const options = React.useMemo(() => anchorOptions(state), [state]);
  const anchored = anchor
    ? options.find((o) => o.kind === anchor.kind && o.ref === anchor.ref)
    : undefined;

  /**
   * When the question being written would actually be asked, said outright.
   *
   * Every control in "when to ask" is legible on its own and the answer they
   * add up to is not: a block at 19:30, "after", "15 min" is three settings
   * anybody can read and an hour nobody works out in their head while writing
   * a question. So the form says it — the same arithmetic the scheduler does,
   * from `draftTimes`, rather than a second opinion about it.
   *
   * A place has no hour to give. It fires when you cross the fence, which is
   * an answer rather than a gap, so it is worded rather than left blank.
   */
  const firesAtLine = React.useMemo(() => {
    if (raisedBy === 'place') {
      const place = state.places.find((pl) => pl.id === chosenPlaceId);
      if (!place) return undefined;
      const when = placeOn === 'arrive' ? 'you arrive at' : 'you leave';
      // The heading over it carries the verb, so this is only the moment.
      return placeAfter === 0
        ? `as ${when} ${place.name}`
        : `${placeAfter} min after ${when} ${place.name}`;
    }

    const times = draftTimes(state, {
      raisedBy,
      anchor,
      time,
      routineId: chosenRoutineId,
      blockIds,
      blockAfter,
    });

    if (times.length === 0) {
      // A routine with no blocks raises nothing at all, which is worth saying
      // here rather than leaving to be discovered by a question never asked.
      return raisedBy === 'routine' && chosenRoutineId
        ? 'never — this routine has no blocks yet'
        : undefined;
    }
    // Every hour it lands on, not a count of them: four times is still short
    // enough to read, and the count would be the thing the reader has to
    // expand in their head all over again.
    return `at ${times.join(', ')}`;
  }, [
    raisedBy,
    state,
    chosenPlaceId,
    placeOn,
    placeAfter,
    anchor,
    time,
    chosenRoutineId,
    blockIds,
    blockAfter,
  ]);

  /**
   * The chips in the categories strip: the user's own headings, and only those.
   *
   * It used to open with All and N/A and close with five `type:` chips —
   * Sleep, Meal, Task, Emotion, Idea — that read a question's type rather than
   * its filing. Seven chips of the app's own before the first of yours, all
   * dressed as categories, and picking one of the five and getting a blank
   * page was the moment the difference showed. `All` went with them: nothing
   * lit is already the whole list, and the chip that is lit clears itself when
   * tapped again, so a row of your own headings says everything the sentinels
   * were there to say.
   */
  const categoryOptions = React.useMemo(
    () => [
      // The way back to the whole list, said in one word. Tapping the lit chip
      // clears it too, but that is a gesture you have to already know; this is
      // the one that can be read.
      { id: 'all', label: 'All' },
      ...categories.map((cat) => ({ id: cat.id, label: cat.label })),
    ],
    [categories],
  );

  /**
   * The tags on offer, narrowed to the heading above them.
   *
   * Tags are filed under categories, so the row showed every tag in the
   * journal no matter which category was lit — pick Health and you were still
   * offered tags belonging to Work, most of which can only ever narrow the
   * list to nothing. The two rows read as one sentence now: the category says
   * which shelf, the tags row says what is on it.
   *
   * With no category lit the whole row is offered, because no shelf has been
   * named to narrow it to.
   */
  const availableTagOptions = React.useMemo(() => {
    const childTags = offeredTags(tagsIn(state.tags, 'question'));
    const underCategory = categories.some((c) => c.id === selectedCategory);
    const shown = underCategory
      ? childTags.filter((tag) => tag.parentId === selectedCategory)
      : childTags;
    return [
      { id: 'all', label: 'All' },
      ...shown.map((tag) => ({ id: tag.id, label: tag.label })),
    ];
  }, [state.tags, categories, selectedCategory]);

  // What the question would actually be asked at, so the choice is not made
  // blind. An anchor picked and then deleted elsewhere leaves the clock time.
  //
  // The fallback is for the paths that never ask for a clock time at all — a
  // question raised by a place or by an existing trigger still stores one, as
  // what it drops back to if that trigger is ever deleted. Where the clock is
  // what raises it, `ready` below will not let the form be saved until a time
  // has actually been picked, so this stands in for nothing the user chose.
  const firesAt = anchored
    ? fromMinutes(
        Math.max(0, Math.min(1439, minutesOfDay(anchored.time) + (anchor?.offset ?? 0))),
      )
    : time || FALLBACK_TIME;

  /**
   * The saved questions, under their headings.
  *
   * Creation order for the headings rather than alphabetical: the categories
   * were made in the order the questions were thought of, and re-sorting them
   * would shuffle a list the user has a spatial memory of. N/A comes
   * last, and only calls itself that when there is something above it to be
   * uncategorised in contrast to — a journal with no categories at all reads as
   * one plain list, exactly as it did before any of this existed.
   */
function stripIcon(str: string): string {
  if (!str) return '';
  return str
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1F1E6}-\u{1F1FF}\u{2B50}\u{2B55}\u{2934}\u{2935}\u{25AA}-\u{25FE}]/gu, '')
    .trim();
}

  const filteredAsks = React.useMemo(() => {
    let list = asks;
    if (selectedCategory !== 'all') {
      list = list.filter((ask) => ask.categoryId === selectedCategory);
    }
    if (selectedTag !== 'all') {
      list = list.filter((ask) => ask.tagIds?.includes(selectedTag));
    }
    return list;
  }, [asks, selectedCategory, selectedTag]);

  /**
   * What the strip is currently narrowing to, named.
   *
   * The empty state has to say which chip is the reason nothing is showing —
   * "no questions" and "no questions under Health" are different sentences,
   * and only one of them is true when a filter is on.
   */
  const activeFilterName = React.useMemo(() => {
    const parts: string[] = [];
    if (selectedCategory !== 'all') {
      const opt = categoryOptions.find((o) => o.id === selectedCategory);
      if (opt) parts.push(stripIcon(opt.label));
    }
    if (selectedTag !== 'all') {
      const opt = availableTagOptions.find((o) => o.id === selectedTag);
      if (opt) parts.push(stripIcon(opt.label));
    }
    return parts.join(' · ');
  }, [selectedCategory, selectedTag, categoryOptions, availableTagOptions]);

  const filtering = selectedCategory !== 'all' || selectedTag !== 'all';

  const clearFilters = () => {
    setSelectedCategory('all');
    setSelectedTag('all');
  };

  /**
   * What the question is being filed as, named, for the shut header.
   *
   * `undefined` when nothing is chosen, so the header can say "Optional"
   * instead — a collapsed section that hid a choice already made would be a
   * worse control than one always open.
   */
  const filedSummary = React.useMemo(() => {
    const words = [
      categories.find((c) => c.id === categoryId)?.label,
      ...tagIds.map((id) => state.tags.find((t) => t.id === id)?.label),
    ].filter((word): word is string => Boolean(word));
    return words.length > 0 ? words.map(stripIcon).join(' · ') : undefined;
  }, [categoryId, tagIds, categories, state.tags]);

  /**
   * One list, under the headings things are filed under.
   *
   * These were two tabs — Yours and Built-in — which split the page by who
   * wrote a question rather than by what it is about. It meant a category you
   * had made held some of its questions on one tab and the rest on another,
   * and answering "what does this app ask me about sleep?" took two visits.
   * Authorship is a property of a question, not a place to keep it, so it is
   * a badge on the row now and the headings are the filing again.
   */
  const grouped = React.useMemo(() => {
    const bucket = new Map<string, QuestionRow[]>();
    const put = (key: string, row: QuestionRow) => {
      const list = bucket.get(key);
      if (list) list.push(row);
      else bucket.set(key, [row]);
    };

    for (const ask of filteredAsks) {
      const filed =
        ask.categoryId && categories.some((c) => c.id === ask.categoryId) ? ask.categoryId : '';
      put(filed, { kind: 'ask', id: ask.id, ask });
    }
    const out: { key: string; category: Tag | null; heading: string | null; rows: QuestionRow[] }[] =
      [];
    for (const category of categories) {
      const rows = bucket.get(category.id);
      if (rows?.length) out.push({ key: category.id, category, heading: category.label, rows });
    }
    const loose = bucket.get('');
    if (loose?.length) {
      out.push({
        key: '',
        category: null,
        heading: out.length > 0 ? 'N/A' : null,
        rows: loose,
      });
    }
    return out;
  }, [filteredAsks, categories]);

  /** The list is keyed by a single string, so kind and ref travel together. */
  const pickAnchor = (key: string) => {
    if (key === NO_ANCHOR) {
      setAnchor(null);
      return;
    }
    const picked = options.find((o) => anchorKey(o.kind, o.ref) === key);
    if (!picked) return;
    setAnchor({ kind: picked.kind, ref: picked.ref, offset: anchor?.offset ?? 0 });
  };

  /**
   * Every change rewrites the schedule — the store is the source of truth.
   *
   * Both sides, because the two schedules are linked: a question a trigger
   * owns stops carrying its own daily nudge, so moving a question onto or off
   * a trigger changes what each of them is due to fire.
   */
  const reschedule = React.useCallback(() => {
    void syncAsks(getState());
    void syncTriggers(getState());
    // And the blocks. A block's nudge is built out of the questions on it —
    // their wording, whether they are on, and how many minutes after the block
    // each one is asked — so editing a question here changes what a block is
    // due to say and when. Left out, the block went on firing to its old
    // schedule until the app was next restarted or the Triggers screen
    // happened to be opened.
    void syncBreaks(getState());
  }, []);

  /**
   * The breaks are a routine too, wherever you first meet them.
   *
   * The blocks the app ships with — a morning break, lunch, an afternoon one —
   * belong to no routine, and everything that offers a routine offers
   * `state.routines`. So they were not on the list: a question could be hung
   * off Work or Meals but not off lunch, which is the block most people would
   * reach for first, and nothing on screen explained the absence.
   *
   * The Triggers screen has always adopted them on sight. Doing it here too
   * means what the list holds stops depending on which screen you happened to
   * open first — under the same label, so the two cannot disagree about what
   * it is called, and only once, because adoption leaves no orphans behind.
   */
  const orphanBlocks = state.breaks.slots.filter((slot) => !slot.routineId).length;
  React.useEffect(() => {
    if (orphanBlocks === 0) return;
    if (actions.adoptBlocks('My day')) reschedule();
  }, [orphanBlocks, reschedule]);

  /**
   * The same for triggers, now that this form no longer offers them loose.
   *
   * A question is hung on a trigger by picking the routine that holds it, so a
   * trigger in no routine is one nothing on this page can reach — see
   * `adoptTriggers` for why it gets a switched-on routine of its own rather
   * than the blocks' one.
   */
  const looseTriggers = state.triggers.filter((t) => !t.routineId).length;
  React.useEffect(() => {
    if (looseTriggers === 0) return;
    if (actions.adoptTriggers('My triggers')) reschedule();
  }, [looseTriggers, reschedule]);

  /**
   * Whether the form has an answer to every question it is asking.
   *
   * Every field this form actually asks for has to have been answered, rather
   * than merely left at whatever it opened with. Asking at a place needs the
   * place and how close counts: a fence with no coordinates is not a question
   * that arrives late, it is one that can never arrive, and one drawn too
   * tight fails exactly the same way while looking set up. Asking at a time
   * needs the time — unless something else is raising the question, in which
   * case the clock is not being asked about at all.
   */
  /**
   * Whether the question has been filed.
   *
   * The heading, and only the heading. Filing is what makes a question
   * findable later and a category is the shelf it goes on, so that much is
   * genuinely required — but a label is a refinement of a shelf you have
   * already chosen, and the form was refusing to save until one was picked.
   *
   * That made the commonest question in the journal — one that belongs under
   * Health and needs no finer word than that — impossible to write without
   * inventing a label for it, and the button sat dead saying "Pick a tag" as
   * though something were missing when nothing was.
   */
  const filed = !!categoryId;

  /**
   * Whether the question has words to arrive with.
   *
   * On a simple question the box at the top is those words. On a detailed one
   * it is the name, and the sentence is written under Question flow — so a
   * detailed question saved without it would arrive reading "Work reflection",
   * which is a filing label rather than something anybody can answer.
   */
  const worded = !!draft.trim() && (flowMode !== 'flow' || !!startQuestion.trim());

  const ready =
    worded &&
    filed &&
    (raised ||
      (asking === 'place'
        ? placeReady(state.places, where) && where.radius !== null
        : !!anchored || time !== ''));

  /**
   * Filing done, so the form moves itself on to what is asked next.
   *
   * A heading and a label is a finished answer, and what follows it is the
   * step nobody scrolls to on their own — the form used to sit lit on a
   * section with nothing left to give while the next question waited in grey
   * below it.
   *
   * The moment it becomes filed, not the state of being filed: a form opened
   * on a category it kept from the last question is already filed and has been
   * asked nothing yet, so it must open where it always opens. `null` is that
   * distinction — no answer recorded yet, as against an answer of no.
   */
  const wasFiled = React.useRef<boolean | null>(null);
  React.useEffect(() => {
    if (!composing) {
      wasFiled.current = null;
      return;
    }
    const before = wasFiled.current;
    wasFiled.current = filed;
    if (before === false && filed) setSection('format');
  }, [composing, filed]);

  const add = async () => {
    const question = draft.trim();
    if (!question) return;
    if (!ready) return;

    const atPlace = asking === 'place';

    // The resolved time goes in as the clock time too: it is what the question
    // falls back to if whatever it hangs off is ever deleted. A question asked
    // at a place keeps one as well — it is what it falls back to if the fence
    // is ever deleted, and `syncAsks` does not use it while a live trigger
    // carries the question.
    const made = actions.addAsk(
      question,
      firesAt,
      kind,
      !atPlace && anchored ? (anchor ?? undefined) : undefined,
      {
        responseFormat: responseFormats[0] ?? responseFormat,
        responseFormats,
        withEmotion,
        withEnergy,
        options: customOptions,
        // Only where they mean something: a glyph on a choice that is gone, or
        // a limit on a question with no choices, is a setting nothing reads.
        optionEmoji:
          customOptions.length > 0 && Object.keys(optionEmoji).length > 0
            ? optionEmoji
            : undefined,
        choiceMode: customOptions.length > 0 && choiceMode === 'one' ? 'one' : undefined,
        followUpYes: followUpYes.trim() || undefined,
        followUpNo: followUpNo.trim() || undefined,
        followUpMap: Object.keys(followUpMap).length > 0 ? followUpMap : undefined,
        flowMode,
        // Only on a detailed question, where the box at the top of the form is
        // the name rather than the sentence — see `Ask.startQuestion`. A
        // simple question is its own name, so storing a second copy of it
        // would give `askText` two sources for one string.
        startQuestion:
          flowMode === 'flow' && startQuestion.trim() ? startQuestion.trim() : undefined,
        flowSteps: flowMode === 'flow' && flowSteps.length > 0 ? flowSteps : undefined,
        // Only where it means something. A lag is counted from a block, so a
        // question no routine raises has nothing to be late for.
        blockAfter: raisedBy === 'routine' && blockAfter !== 0 ? blockAfter : undefined,
        // Something other than the clock raises this and no hour was picked,
        // so the fallback below must not raise it a second time at 20:00 —
        // see `Ask.noClock`.
        noClock: raised && !anchored && time === '' ? true : undefined,
      },
    );
    if (days) actions.updateAsk(made.id, { days });
    if (tagIds.length > 0) actions.updateAsk(made.id, { tagIds });
    if (categoryId) actions.updateAsk(made.id, { categoryId });
    if (chosenPlaceId) actions.updateAsk(made.id, { placeId: chosenPlaceId });
    if (chosenRoutineId) actions.updateAsk(made.id, { routineId: chosenRoutineId });
    // A question put on a routine is put on the whole of it: a routine's blocks
    // are its times, so each of them raises it. Called only in this mode, so a
    // question asked by the clock or at a place is left off blocks entirely.
    if (raisedBy === 'routine') {
      actions.setAskOnRoutineBlocks(
        made.id,
        chosenRoutineId,
        blockIds.length > 0 ? blockIds : undefined,
      );
    }
    for (const triggerId of triggerIds) actions.toggleAskOnTrigger(triggerId, made.id);

    const fenceWhen: PlaceWhen | null = atPlace
      ? where
      : raisedBy === 'place' && chosenPlaceId
        ? { ...emptyPlaceWhen(chosenPlaceId), on: placeOn, after: placeAfter }
        : null;

    if (atPlace && where.radius !== null) {
      const place = state.places.find((pl) => pl.id === where.placeId);
      if (place && place.radius !== where.radius) {
        actions.updatePlace(place.id, { radius: clampRadius(where.radius) });
      }
    }

    const fence: TriggerWhen | null = fenceWhen
      ? { kind: 'place', placeId: fenceWhen.placeId, on: fenceWhen.on, after: fenceWhen.after }
      : null;
    const built =
      fence && fenceWhen
        ? actions.addTrigger(
            defaultLabel(fence, state.places.find((p) => p.id === fenceWhen.placeId)?.name),
            fence,
            [made.id],
            { days },
          )
        : null;

    setDraft('');
    setStartQuestion('');
    // Back to the top for whatever is written next: the question is the one
    // field a new question cannot do without.
    setSection('question');
    setAnchor(null);
    setDays(undefined);
    setTagIds([]);
    setTriggerIds([]);
    setChosenPlaceId(undefined);
    setPlaceOn('arrive');
    setPlaceAfter(0);
    setBlockAfter(0);
    setBlockIds([]);
    setChosenRoutineId(undefined);
    setRaisedBy('time');
    setResponseFormat('text');
    setResponseFormats(['text']);
    setFollowUpYes('');
    setFollowUpNo('');
    setFollowUpMap({});
    setFlowMode('simple');
    setFlowSteps([]);
    setWithEmotion(false);
    setWithEnergy(false);
    setCustomOptions([]);
    setOptionEmoji({});
    setChoiceMode('many');
    setAsking('time');
    setWhere(emptyPlaceWhen());
    setComposing(false);
    // The category is deliberately kept. Questions arrive in runs — three
    // about the body, then four about work — and re-picking the same heading
    // for each of them is the app making you say something it already knows.

    const askMsg = built
      ? `Asking ${placeLine(state.places, fenceWhen!)?.toLowerCase()} — saved as “${built.label}”.`
      : anchored
        ? `Asking ${relationLabel(anchor?.offset ?? 0, anchored.label)} — ${firesAt} today.`
        : `Asking at ${firesAt}, daily.`;

    if (!REMINDERS_SUPPORTED) {
      toast(`${askMsg} Notifications need the phone app; the check-in will still ask.`);
      reschedule();
      return;
    }
    if (!(await ensurePermission())) {
      toast(`${askMsg} (Notifications are off for this app)`);
      return;
    }
    reschedule();
    toast(askMsg);
  };


  const headerMenuItems = React.useMemo(
    () => [
      {
        key: 'tags',
        label: 'Manage Tags & Categories',
        emoji: '🏷️',
        onPress: () => setShowAllTags(true),
      },
      {
        key: 'resync',
        label: 'Resync Notifications',
        emoji: '🔔',
        onPress: () => {
          void resyncAll(getState());
          toast('Notifications re-synced.');
        },
      },
      {
        key: 'disable',
        label: 'Disable All Notifications',
        emoji: '🚫',
        destructive: true,
        onPress: () => {
          void disableAll();
          toast('Notifications disabled.');
        },
      },
    ],
    [],
  );

  /**
   * Opens the form on the kind of question being written.
   *
   * The two kinds want different first moves — a simple question wants its
   * words and nothing else, a detailed one wants a branch to hang answers off
   * — and the switch for it used to sit halfway down the form under a heading
   * you had to already know to look for. Asking at the door is the same
   * choice, made where it changes what you see.
   *
   * A detailed question needs something to branch on, so a fresh one opens on
   * Yes / No: those are the two lanes the builder draws, and a flow whose root
   * takes a paragraph has nothing to split. Only on a blank form, so resuming
   * a half-written question never rewrites a format already chosen.
   */
  const startComposing = (mode: 'simple' | 'flow') => {
    setFlowMode(mode);
    if (mode === 'flow' && !draft.trim() && !BRANCHABLE.includes(responseFormat)) {
      setResponseFormat('yesno');
      setResponseFormats(['yesno']);
    }
    setComposing(true);
  };

  const speedDialActions = React.useMemo(
    () => [
      {
        key: 'question',
        label: 'Simple Question',
        emoji: '❓',
        onPress: () => startComposing('simple'),
      },
      {
        key: 'flow',
        label: 'Detailed Question',
        emoji: '🔀',
        onPress: () => startComposing('flow'),
      },
    ],
    // `startComposing` reads the draft and the format, so the list is rebuilt
    // when either moves rather than closing over the first render's values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, responseFormat],
  );

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Questions"
        onBack={onBack}
        compact
        right={<ThreeDotsMenu items={headerMenuItems} />}
      />

      <ScrollView
        ref={listRef}
        innerViewRef={listInnerRef}
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + nav.scrollClearance }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >

        {/* ── 2-Layer Filtering (Top: Categories, Bottom: Tags) ── */}
        <View style={styles.filterContainer}>
            {/* Layer 1: Categories Bar */}
            <View style={styles.filterRowSection}>
              <View style={styles.filterRowHead}>
                <Text style={styles.filterRowLabel}>CATEGORIES</Text>
                {/* The two verbs for this row, kept out of the scrolling strip
                    so they stay put while the chips slide under them. */}
                <View style={styles.filterRowTools}>
                  {managingCategories ? (
                    <Pressable
                      onPress={toggleManageCategories}
                      hitSlop={8}
                      style={({ pressed }) => [styles.doneChip, pressed && styles.pressed]}
                      accessibilityRole="button"
                      accessibilityLabel="Done managing categories"
                    >
                      <Text style={styles.doneChipText}>Done</Text>
                    </Pressable>
                  ) : (
                    <ThreeDotsMenu
                      size="sm"
                      label="Category row options"
                      items={[
                        {
                          key: 'all',
                          label: 'Show all tags & categories',
                          emoji: '🏷️',
                          onPress: () => setShowAllTags(true),
                        },
                        ...(categories.length > 0
                          ? [
                              {
                                key: 'manage',
                                label: 'Rename or delete a category',
                                emoji: '✎',
                                onPress: toggleManageCategories,
                              },
                            ]
                          : []),
                      ]}
                    />
                  )}
                </View>
              </View>

              {managingCategories && (
                <Text style={styles.manageHint}>
                  Tap a category of your own to rename or delete it. The rest are built in.
                </Text>
              )}

              <FilterRail>
                {categories.length === 0 && (
                  <Text style={styles.stripEmpty}>No categories yet — make one with +</Text>
                )}

                {categoryOptions.map((opt) => {
                  const active = selectedCategory === opt.id;
                  const managing = managingCategories;
                  const editing = managing && editingChipId === opt.id;
                  /**
                   * The whole list, which is not a heading anything is filed
                   * under. So it carries no count — nothing is "in" it — and
                   * renaming mode leaves it alone: there is no row in `tags`
                   * behind it to rename.
                   */
                  const isAll = opt.id === 'all';
                  const labelText = stripIcon(opt.label);
                  return (
                    <React.Fragment key={opt.id}>
                    <Pressable
                      onPress={() => {
                        if (managing) {
                          if (!isAll) startChipEdit(opt.id);
                          return;
                        }
                        // Tapping the lit one clears it too, which is the same
                        // thing All does — one gesture for people who found it,
                        // one chip for people who did not.
                        setSelectedCategory(active ? 'all' : opt.id);
                        setSelectedTag('all');
                      }}
                      disabled={managing && isAll}
                      accessibilityRole={managing ? 'button' : 'radio'}
                      accessibilityState={{
                        selected: managing ? editing : active,
                        disabled: managing && isAll,
                      }}
                      accessibilityLabel={managing ? `Edit ${labelText}` : `Show ${labelText}`}
                      style={({ pressed }) => [
                        styles.filterChip,
                        !managing && active && styles.filterChipActive,
                        managing && !isAll && styles.chipEditable,
                        managing && isAll && styles.chipLocked,
                        editing && styles.chipEditing,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          !managing && active && styles.filterChipTextActive,
                          editing && styles.chipEditingText,
                        ]}
                      >
                        {labelText}
                      </Text>
                      {/* How many questions are filed here, on the chip that
                          filters by it. */}
                      <Text
                        style={[styles.chipCount, !managing && active && styles.chipCountActive]}
                      >
                        {isAll ? asks.length : (counts.get(opt.id) ?? 0)}
                      </Text>
                      {managing && !isAll && <Text style={styles.chipEditMark}>✎</Text>}
                    </Pressable>
                    </React.Fragment>
                  );
                })}
              </FilterRail>

              {managingCategories && editingChip && (
                <ChipEditor
                  draft={editingChipDraft}
                  onDraft={setEditingChipDraft}
                  onSave={handleRenameChip}
                  onCancel={closeChipEditor}
                  onDelete={handleDeleteChip}
                  confirming={confirmingChipDelete}
                  onConfirming={setConfirmingChipDelete}
                  noun="category"
                />
              )}

              {creatingCategoryInFilter && (
                <View style={styles.filterInlineRow}>
                  <TextInput
                    value={newCategoryDraft}
                    onChangeText={setNewCategoryDraft}
                    placeholder="New Category name…"
                    placeholderTextColor={color.inkFaint}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={handleAddCategoryInFilter}
                    style={styles.filterInlineInput}
                  />
                  <Pressable
                    onPress={handleAddCategoryInFilter}
                    disabled={!newCategoryDraft.trim()}
                    style={[
                      styles.filterInlineAdd,
                      !newCategoryDraft.trim() && styles.filterInlineAddOff,
                    ]}
                  >
                    <Text style={styles.filterInlineAddText}>Add</Text>
                  </Pressable>
                </View>
              )}
            </View>

            {/* Layer 2: Tags Bar (Below Categories) */}
            <View style={styles.filterRowSection}>
              <View style={styles.filterRowHead}>
                <Text style={styles.filterRowLabel}>TAGS</Text>
                <View style={styles.filterRowTools}>
                  <Pressable
                    onPress={() => {
                      toggleTagComposer();
                      setManagingTags(false);
                      closeChipEditor();
                    }}
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.iconChip,
                      styles.iconChipNew,
                      creatingTagInFilter && styles.iconChipOn,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: creatingTagInFilter }}
                    accessibilityLabel="Add new tag"
                  >
                    <Text
                      style={[styles.iconChipText, creatingTagInFilter && styles.iconChipTextOn]}
                    >
                      {creatingTagInFilter ? '−' : '+'}
                    </Text>
                  </Pressable>

                  {managingTags ? (
                    <Pressable
                      onPress={toggleManageTags}
                      hitSlop={8}
                      style={({ pressed }) => [styles.doneChip, pressed && styles.pressed]}
                      accessibilityRole="button"
                      accessibilityLabel="Done managing tags"
                    >
                      <Text style={styles.doneChipText}>Done</Text>
                    </Pressable>
                  ) : (
                    <ThreeDotsMenu
                      size="sm"
                      label="Tag row options"
                      items={[
                        ...(offered.length > 0
                          ? [
                              {
                                key: 'manage',
                                label: 'Rename or delete a tag',
                                emoji: '✎',
                                onPress: toggleManageTags,
                              },
                            ]
                          : []),
                        {
                          key: 'all',
                          label: 'Show all tags & categories',
                          emoji: '🏷️',
                          onPress: () => setShowAllTags(true),
                        },
                      ]}
                    />
                  )}
                </View>
              </View>

              {managingTags && (
                <Text style={styles.manageHint}>Tap a tag to rename or delete it.</Text>
              )}

              <FilterRail>
                {availableTagOptions.length <= 1 && (
                  <Text style={styles.stripEmpty}>
                    {selectedCategory === 'all'
                      ? 'No tags yet — make one with +'
                      : 'Nothing filed under this category yet'}
                  </Text>
                )}

                {availableTagOptions.map((opt) => {
                  const active = selectedTag === opt.id;
                  const managing = managingTags;
                  const editing = managing && editingChipId === opt.id;
                  const isAll = opt.id === 'all';
                  const labelText = stripIcon(opt.label);
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => {
                        if (managing) {
                          if (!isAll) startChipEdit(opt.id);
                          return;
                        }
                        setSelectedTag(active ? 'all' : opt.id);
                      }}
                      disabled={managing && isAll}
                      accessibilityRole={managing ? 'button' : 'radio'}
                      accessibilityState={{
                        selected: managing ? editing : active,
                        disabled: managing && isAll,
                      }}
                      accessibilityLabel={
                        managing ? `Edit tag ${labelText}` : `Show tag ${labelText}`
                      }
                      style={({ pressed }) => [
                        styles.filterChip,
                        styles.tagChip,
                        !managing && active && styles.tagChipActive,
                        managing && !isAll && styles.chipEditable,
                        managing && isAll && styles.chipLocked,
                        editing && styles.chipEditing,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          !managing && active && styles.tagChipTextActive,
                          editing && styles.chipEditingText,
                        ]}
                      >
                        {isAll ? labelText : hashed(labelText)}
                      </Text>
                      {!isAll && (
                        <Text
                          style={[
                            styles.chipCount,
                            !managing && active && styles.tagChipCountActive,
                          ]}
                        >
                          {counts.get(opt.id) ?? 0}
                        </Text>
                      )}
                      {managing && !isAll && <Text style={styles.chipEditMark}>✎</Text>}
                    </Pressable>
                  );
                })}
              </FilterRail>

              {managingTags && editingChip && (
                <ChipEditor
                  draft={editingChipDraft}
                  onDraft={setEditingChipDraft}
                  onSave={handleRenameChip}
                  onCancel={closeChipEditor}
                  onDelete={handleDeleteChip}
                  confirming={confirmingChipDelete}
                  onConfirming={setConfirmingChipDelete}
                  noun="tag"
                />
              )}

              {creatingTagInFilter && (
                <View style={{ gap: 8, marginTop: 8 }}>
                  <Text style={styles.filterRowLabel}>
                    {tagParentChosen ? 'CATEGORY FOR THIS TAG' : 'PICK A CATEGORY FOR THIS TAG'}
                  </Text>
                  <FilterRail>
                    {categories.map((cat) => {
                      const active = tagParentCategory === cat.id;
                      return (
                        <Pressable
                          key={cat.id}
                          onPress={() => setTagParentCategory(cat.id)}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: active }}
                          accessibilityLabel={`File under ${cat.label}`}
                          style={[
                            styles.filterChip,
                            active && styles.filterChipActive,
                            { paddingHorizontal: 11, paddingVertical: 5 },
                          ]}
                        >
                          <TagGlyph
                            name={cat.icon}
                            color={active ? color.onAccent : cat.color || color.inkSoft}
                            size={12}
                          />
                          <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                            {cat.label}
                          </Text>
                        </Pressable>
                      );
                    })}

                    {/* Filing it nowhere is a choice too, and needs saying out
                        loud — a required question with no way to answer none
                        only pushes tags under headings to get past it. */}
                    <Pressable
                      onPress={() => setTagParentCategory(NO_CATEGORY)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: tagParentCategory === NO_CATEGORY }}
                      accessibilityLabel="File under no category"
                      style={[
                        styles.filterChip,
                        tagParentCategory === NO_CATEGORY && styles.filterChipActive,
                        { paddingHorizontal: 10, paddingVertical: 4 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          tagParentCategory === NO_CATEGORY && styles.filterChipTextActive,
                        ]}
                      >
                        ❓ None
                      </Text>
                    </Pressable>
                  </FilterRail>

                  <View style={styles.filterInlineRow}>
                    <TextInput
                      value={newTagDraft}
                      onChangeText={setNewTagDraft}
                      placeholder="New Tag name…"
                      placeholderTextColor={color.inkFaint}
                      autoFocus
                      returnKeyType="done"
                      onSubmitEditing={handleAddTagInFilter}
                      style={styles.filterInlineInput}
                    />
                    <Pressable
                      onPress={handleAddTagInFilter}
                      disabled={!newTagDraft.trim() || !tagParentChosen}
                      style={[
                        styles.filterInlineAdd,
                        (!newTagDraft.trim() || !tagParentChosen) && styles.filterInlineAddOff,
                      ]}
                    >
                      <Text style={styles.filterInlineAddText}>Add Tag</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          </View>

        {/* ── TAB 1: YOUR OWN QUESTIONS ── */}
        <View style={styles.tabContent}>

            {/* The list first and the form last, as on Triggers: reading what
                the app already asks is every visit, writing another is the
                rare one.

                There is no "nothing here yet" card any more, and there cannot
                be: the app's own prompts are in this list, so a journal with
                nothing written in it still opens onto a page full of
                questions to read or copy. Empty now only ever means a filter
                emptied it. */}
            {grouped.length === 0 ? (
              /* Questions exist, none match the chips. This used to render the
                 empty array and nothing else — a blank page with no message,
                 which reads as the app having lost them rather than as a
                 filter doing its job. */
              <FilteredEmpty name={activeFilterName} onClear={clearFilters} noun="questions" />
            ) : (
              grouped.map((group) => {
                // Filtering is already the act of looking for something, so a
                // narrowed list opens itself rather than making you press
                // through the headings that survived the filter.
                const open = !group.heading || filtering || openGroups.includes(group.key);
                return (
                <View key={group.key || 'loose'}>
                  {group.heading && (
                    <GroupHead
                      category={group.category}
                      heading={group.heading}
                      count={group.rows.length}
                      open={open}
                      onToggle={() => toggleGroup(group.key)}
                    />
                  )}
                  {open &&
                    group.rows.map((row) => (
                      <AskRow
                        key={row.id}
                        ask={row.ask}
                        expanded={expandedId === row.id}
                        isAnyExpanded={expandedId !== null}
                        onToggleExpand={() => toggleExpand(row.id)}
                        onChanged={reschedule}
                        onManageTags={() => setShowAllTags(true)}
                        onOpenTriggers={onOpenTriggers}
                        onReveal={revealRow}
                        onFiled={openGroup}
                        editing={editingId === row.id}
                        onEditing={(next) => setEditingId(next ? row.id : null)}
                      />
                    ))}
                </View>
                );
              })
            )}
        </View>
      </ScrollView>

      <SpeedDialFAB actions={speedDialActions} />

      {/*
        The composer, as a screen of its own.

        It used to open as a card in the middle of the list, which made writing
        a question the one task in the app you did through a letterbox: the
        form was as wide as a row, the sections below the fold were behind the
        list's own scroll, the Add button sat at the bottom of a page that kept
        growing as you filled it in, and the capture button floated over the
        whole thing. Worse, the list stayed live underneath — the questions you
        were adding to kept scrolling past behind the form you were writing.

        Writing a question is a task with a beginning and an end, so it gets a
        surface with a beginning and an end. Full screen, its own header, and
        the one action pinned to the foot where it cannot drift out of reach.
      */}
      <Modal
        visible={composing}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setComposing(false)}
      >
        {/* Draggable off to the right, as well as closable by the ✕. The ✕ is
            a small target in a far corner and it was the only way out of a
            sheet that covers the whole page — see `SwipeToDismiss`. */}
        <SwipeToDismiss onDismiss={() => setComposing(false)}>
        <KeyboardAvoidingView
          style={styles.formScreen}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* The app's own header, not one of this screen's making — a full
              screen in this app looks like this, and a composer that drew its
              own title bar would be the twenty-fourth screen with a
              twenty-fourth idea of where a title sits. No back chevron: there
              is nothing behind this, and the way out of a draft is abandoning
              it, which is a ✕. */}
          <ScreenHeader
            title="New Question"
            compact
            right={
              <Pressable
                onPress={() => setComposing(false)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Close without saving"
              >
                <Text style={styles.closeBtn}>✕</Text>
              </Pressable>
            }
          />

          <ScrollView
            style={styles.formScroll}
            contentContainerStyle={styles.formBody}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Question Text Box */}
            <View
              onTouchStart={() => setSection('question')}
              accessibilityLabel="Your question"
              style={[styles.inputContainer, section === 'question' && styles.inputContainerOn]}
            >
              <TextInput
                value={draft}
                onChangeText={setDraft}
                onFocus={() => setSection('question')}
                /* Named for what it will be, which is not the same thing in
                   the two modes. A simple question is one sentence and is its
                   own best name. A detailed one is several, and this box was
                   being asked to be the name of the set *and* the sentence it
                   opens with — so a journal of detailed questions listed six
                   rows of "How was your work today?" and none of them said
                   which was which. Here it is the name; the sentence is
                   written under QUESTION FLOW, where the rest of the set is.
                   See `Ask.startQuestion`. */
                placeholder={
                  flowMode === 'flow'
                    ? 'Work reflection (Name this detailed question...)'
                    : 'Did you walk today? (Title for your question...)'
                }
                placeholderTextColor={color.inkFaint}
                multiline
                style={styles.input}
              />
            </View>

            {/* Which kind it is, under the question it is about.
                The + offers both as a way in, so the mode is usually settled
                before this is read — but it was settled at a door, out of
                sight of the thing it describes, and could not be changed
                without starting again. Asked here it is answered next to the
                question, and before anything below depends on it: the formats
                are the starting question's formats, and the follow-ups hang
                off it. */}
            <View style={styles.modeRow}>
              <Pressable
                onPress={() => setFlowMode('simple')}
                accessibilityRole="radio"
                accessibilityState={{ checked: flowMode === 'simple' }}
                accessibilityLabel="Make this a simple question"
                style={({ pressed }) => [
                  styles.modeChip,
                  flowMode === 'simple' && styles.modeChipOn,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[styles.modeChipText, flowMode === 'simple' && styles.modeChipTextOn]}
                >
                  💬 Simple
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setFlowMode('flow')}
                accessibilityRole="radio"
                accessibilityState={{ checked: flowMode === 'flow' }}
                accessibilityLabel="Make this a detailed question"
                style={({ pressed }) => [
                  styles.modeChip,
                  flowMode === 'flow' && styles.modeChipOn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.modeChipText, flowMode === 'flow' && styles.modeChipTextOn]}>
                  🔀 Detailed
                </Text>
              </Pressable>
            </View>
            <Text style={styles.modeNote}>
              {flowMode === 'flow'
                ? 'The box above names this set of questions. The one it opens with — and what follows it, when the answer calls for it — is written under Question flow.'
                : 'One question, answered one way.'}
            </Text>

            {/* Category & Tags */}
            {/* Waiting on the question itself: there is nothing to file until
                something has been asked. */}
            <FormSection
              name="Category and tags"
              active={section === 'filing'}
              reached={!!draft.trim()}
              onEnter={() => setSection('filing')}
            >
              {/* No heading over it, and nothing to open first. Each line
                  names itself — "Categories", then "Tags" — so a shouted
                  title above them was saying a third time what the two lines
                  say twice, and the drawer it opened was a tap between the
                  reader and a control that was never going to be optional. */}
              <FilingPicker
                categories={categories}
                tags={offered}
                categoryId={categoryId}
                tagIds={tagIds}
                onCategory={setCategoryId}
                onToggleTag={toggleTag}
                onEdit={() => setShowAllTags(true)}
                locked={false}
                requireCategoryForTags
              />
            </FormSection>

            {/* Response Format & Aspects */}
            {/* And these two on the filing, which is the last thing the form
                requires before the question is a question. The answer format
                has a value from the start, so what the section below it waits
                on is the same thing this one does. */}
            <FormSection
              name="Response format"
              active={section === 'format'}
              reached={filed}
              onEnter={() => setSection('format')}
            >
              <QuestionAspectsEditor
                hasQuestion={!!draft.trim()}
                responseFormat={responseFormat}
                onFormatChange={setResponseFormat}
                responseFormats={responseFormats}
                onFormatsChange={setResponseFormats}
                withEmotion={withEmotion}
                onEmotionToggle={setWithEmotion}
                withEnergy={withEnergy}
                onEnergyToggle={setWithEnergy}
                options={customOptions}
                onOptionsChange={setCustomOptions}
                optionEmoji={optionEmoji}
                onOptionEmojiChange={setOptionEmoji}
                choiceMode={choiceMode}
                onChoiceModeChange={setChoiceMode}
                followUpYes={followUpYes}
                onFollowUpYesChange={setFollowUpYes}
                followUpNo={followUpNo}
                onFollowUpNoChange={setFollowUpNo}
                followUpMap={followUpMap}
                onFollowUpMapChange={setFollowUpMap}
                flowMode={flowMode}
                onFlowModeChange={setFlowMode}
                startQuestion={startQuestion}
                onStartQuestionChange={setStartQuestion}
                flowSteps={flowSteps}
                onFlowStepsChange={setFlowSteps}
              />
            </FormSection>

            {/* Unified WHEN TO ASK Section */}
            <FormSection
              name="When to ask"
              active={section === 'when'}
              reached={filed}
              onEnter={() => setSection('when')}
            >
              <Text style={styles.sectionHeader}>WHEN TO ASK</Text>

              <View style={styles.raisedKinds}>
                {RAISED_KINDS.map(([kind, label]) => {
                  const on = raisedBy === kind;
                  return (
                    <Pressable
                      key={kind}
                      onPress={() => pickRaisedBy(kind)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={label}
                      style={({ pressed }) => [
                        styles.raisedKind,
                        on && styles.raisedKindOn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.raisedKindText, on && styles.raisedKindTextOn]}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Mode 1: At a time */}
              {raisedBy === 'time' && (
                <View style={{ gap: 12, marginTop: 8 }}>
                  <AskAtRail
                    options={options}
                    anchor={anchor}
                    time={time}
                    onAnchor={pickAnchor}
                    onTime={(next) => {
                      setAnchor(null);
                      setTime(next);
                    }}
                  />

                  {/* The same control the routine mode uses, because it is
                      the same question: which side of a moment, and how far
                      from it. It was a dropdown here and a row of chips there
                      — two shapes for one decision, and the dropdown hid the
                      choice of side entirely behind a word like "at the same
                      time". */}
                  {anchored && (
                    <LagPicker
                      label="WHEN TO ASK, AROUND THE TIME CHOSEN"
                      after={anchor?.offset ?? 0}
                      onPick={(next) => setAnchor({ ...anchor!, offset: next })}
                      allowBefore
                    />
                  )}

                  <DayPicker days={days} onChange={setDays} />

                  {/* No trigger list here. A trigger belongs to a routine —
                      it is one of the moments a part of the day is made of —
                      so the way to hang a question on one is to answer "by
                      routine" and pick the routine that holds it. Offered
                      loose under "at a time", it was a second, parallel answer
                      to the same question, and one that could attach a
                      question to a moment filed nowhere. */}
                </View>
              )}

              {/* Mode 2: By routine */}
              {raisedBy === 'routine' && (
                <View style={{ gap: 10, marginTop: 8 }}>
                  <RoutinePicker
                    routines={state.routines}
                    chosen={chosenRoutineId}
                    onToggle={(routineId) => {
                      setChosenRoutineId(routineId);
                      setBlockIds([]);
                    }}
                    onOpenTriggers={onOpenTriggers}
                  />

                  {/* Only once there is a routine to be late for. A routine
                      has no time of its own — its blocks are its times — so
                      the hours come off them, and the lag is counted from
                      each one. */}
                  {!!chosenRoutineId && (
                    <>
                      <RoutineWhen state={state} routineId={chosenRoutineId} />
                      <BlockPicker
                        state={state}
                        routineId={chosenRoutineId}
                        chosen={blockIds}
                        onToggle={(slotId) =>
                          setBlockIds((current) =>
                            current.includes(slotId)
                              ? current.filter((id) => id !== slotId)
                              : [...current, slotId],
                          )
                        }
                        onEvery={() => setBlockIds([])}
                      />
                      <LagPicker
                        label={
                          blockIds.length > 0
                            ? 'WHEN TO ASK, AROUND THE BLOCKS CHOSEN'
                            : 'WHEN TO ASK, AROUND EACH BLOCK'
                        }
                        after={blockAfter}
                        onPick={setBlockAfter}
                        allowBefore
                      />
                    </>
                  )}
                </View>
              )}

              {/* Mode 3: At a place */}
              {raisedBy === 'place' && (
                <View style={{ gap: 10, marginTop: 8 }}>
                  <PlacePicker
                    places={state.places}
                    chosen={chosenPlaceId}
                    onToggle={setChosenPlaceId}
                    onOpenTriggers={onOpenTriggers}
                  />

                  {!!chosenPlaceId && (
                    <CrossingPicker
                      on={placeOn}
                      after={placeAfter}
                      onPick={(nextOn, nextAfter) => {
                        setPlaceOn(nextOn);
                        setPlaceAfter(nextAfter);
                      }}
                    />
                  )}
                </View>
              )}

              {/* The answer everything above adds up to, at the end of it.
                  It sat under the three kinds at the top, which put it before
                  the block and the lag that decide it — so the number moved
                  when you changed something below it and you were not looking
                  at it. Last, it is where the reading stops. */}
              {!!firesAtLine && (
                <View style={styles.firesAtBox}>
                  <Text style={styles.firesAtLabel}>THIS QUESTION WILL BE ASKED</Text>
                  <Text style={styles.firesAt}>{firesAtLine}</Text>
                </View>
              )}

            </FormSection>
          </ScrollView>

          {/* Pinned, so the one thing this screen is for is always under the
              thumb — and so its label can keep saying what is still missing
              while you are looking at the field that is missing it. */}
          <View style={[styles.formFoot, { paddingBottom: insets.bottom + 14 }]}>
            <Pressable
              onPress={() => void add()}
              style={[styles.primary, !ready && styles.primaryOff]}
              disabled={!ready}
              accessibilityRole="button"
            >
              {/* A dead button says only that something is wrong. Naming the
                  step that is missing is the difference between a form that
                  refuses and one that asks. */}
              <Text style={styles.primaryText}>
                {asking === 'place' && draft.trim() && !placeReady(state.places, where)
                  ? 'Pick a place'
                  : draft.trim() && !categoryId
                    ? 'Pick a category'
                    : // Named last, because it is asked last: the flow section
                      // is the one below the filing. No "Pick a tag" among
                      // them any more — a label is optional, so a form that
                      // refused without one was naming a step that was not a
                      // step.
                      filed && !worded
                      ? 'Write the starting question'
                      : 'Add Question'}
              </Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
        </SwipeToDismiss>
      </Modal>

      {showAllTags && <TagManager onClose={() => setShowAllTags(false)} />}

    </View>
  );
}

/**
 * One setting on an opened row: what it is set to, and a way in to change it.
 *
 * An opened row used to draw every picker at once — every category, every tag,
 * every trigger, every routine, all expanded, whether or not anything was
 * chosen. Four full pickers is a wall, and the common reason to open a row is
 * to see what it is set to rather than to change it. So the answer is what
 * shows, and the options only appear once you say you want them.
 *
 * Open state is per field and per row, and deliberately not remembered: the
 * next row you open is a fresh question about a different question.
 */
type RaisedKind = 'time' | 'routine' | 'place';

/**
 * The three things that can raise a question, in the order they are offered.
 *
 * There was a fourth, By trigger, and it was not a fourth thing: a trigger is
 * a time of day or a fence somebody has already named, so it answered the same
 * question At a time and At a place answer. Choosing between them meant
 * knowing whether the moment you wanted had been given a name yet — which is
 * not a fact about the question being written. The triggers are offered inside
 * At a time now, under the day's own hours.
 */
const RAISED_KINDS: readonly (readonly [RaisedKind, string])[] = [
  ['time', 'At a time'],
  ['routine', 'By routine'],
  ['place', 'At a place'],
] as const;

/** The two ways a fence can be crossed. Both are armed; a trigger picks one. */
const CROSSINGS: readonly (readonly ['arrive' | 'leave', string])[] = [
  ['arrive', 'When I get there'],
  ['leave', 'When I leave'],
] as const;

/**
 * What raises a question, asked once, on a saved question as on a new one.
 */
function RaisedByEditor({
  state,
  kind,
  onKind,
  triggerIds,
  routineId,
  onRoutine,
  blockAfter = 0,
  onBlockAfter,
  blockIds,
  onToggleBlock,
  onEveryBlock,
  placeId,
  placeOn,
  placeAfter = 0,
  onFence,
  onOpenTriggers,
}: {
  state: State;
  kind: RaisedKind;
  onKind: (next: RaisedKind) => void;
  triggerIds: string[];
  routineId: string | undefined;
  onRoutine: (routineId: string | undefined) => void;
  /** Minutes to wait after each of the routine's blocks before asking. */
  blockAfter?: number;
  onBlockAfter: (next: number) => void;
  /**
   * Which of the routine's blocks raise it, empty meaning all of them.
   *
   * The same answer the new-question form asks for, and it has to be askable
   * again here: a question put on "every block" and then wanted at lunch only
   * had no way back to that choice once it was saved — the row said "3 blocks"
   * and left the three unnamed.
   */
  blockIds: string[];
  onToggleBlock: (slotId: string) => void;
  onEveryBlock: () => void;
  placeId: string | undefined;
  placeOn: 'arrive' | 'leave';
  placeAfter?: number;
  /** Both halves of the place answer, since either one alone builds nothing. */
  onFence: (placeId: string | undefined, on: 'arrive' | 'leave', after: number) => void;
  onOpenTriggers?: () => void;
}) {
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.raisedKinds}>
        {RAISED_KINDS.map(([option, label]) => {
          const on = kind === option;
          return (
            <Pressable
              key={option}
              onPress={() => onKind(option)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={label}
              style={({ pressed }) => [
                styles.raisedKind,
                on && styles.raisedKindOn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.raisedKindText, on && styles.raisedKindTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* No trigger list here either — see the note in the new-question form.
          A question already hung on one keeps it; `raisedLine` still says so,
          and the routine that holds the trigger is where it is changed. */}

      {kind === 'routine' && (
        <>
          <RoutinePicker
            routines={state.routines}
            chosen={routineId}
            onToggle={onRoutine}
            onOpenTriggers={onOpenTriggers}
          />

          {!!routineId && (
            <>
              <RoutineWhen state={state} routineId={routineId} />
              {/* The blocks themselves, not just their count. "10:00 – 16:00 ·
                  3 blocks" says the routine runs and how often, and says
                  nothing about which of those three this question belongs to —
                  which is the thing being edited. */}
              <BlockPicker
                state={state}
                routineId={routineId}
                chosen={blockIds}
                onToggle={onToggleBlock}
                onEvery={onEveryBlock}
              />
              <LagPicker
                label={
                  blockIds.length > 0
                    ? 'WHEN TO ASK, AROUND THE BLOCKS CHOSEN'
                    : 'WHEN TO ASK, AROUND EACH BLOCK'
                }
                after={blockAfter}
                onPick={onBlockAfter}
                allowBefore
              />
            </>
          )}
        </>
      )}

      {kind === 'place' && (
        <>
          <PlacePicker
            places={state.places}
            chosen={placeId}
            onToggle={(next) => onFence(next, placeOn, placeAfter)}
            onOpenTriggers={onOpenTriggers}
          />

          {!!placeId && (
            <CrossingPicker
              on={placeOn}
              after={placeAfter}
              onPick={(nextOn, nextAfter) => onFence(placeId, nextOn, nextAfter)}
            />
          )}
        </>
      )}
    </View>
  );
}

/**
 * When to ask, offered as the day already runs.
 *
 * A clock time is the rarer answer. Most questions belong to a moment that
 * already exists — the morning nudge, the end of a block, another question
 * asked right before this one — and the form used to make you find that out
 * the hard way: a "Pick a time" dropdown, and under it, behind a link reading
 * "Hang it off something instead", a second dropdown listing the moments. Two
 * controls, one of them hidden, for one question with a handful of answers.
 *
 * They are the row of times they are. Every moment the day already has, in the
 * order they happen, with the hour on top so the row can be read as a
 * timetable rather than a list of names; a question hung off one of them moves
 * when it moves. The last chip is the clock, for the time that is not on the
 * day yet — it opens the phone's own picker and shows what came back, so the
 * custom hour is a chip in the row like the rest of them rather than a field
 * above it.
 */
function AskAtRail({
  options,
  anchor,
  time,
  onAnchor,
  onTime,
}: {
  options: AnchorOption[];
  anchor: AskAnchor | null;
  /** HH:MM, or empty for a question with no hour of its own yet. */
  time: string;
  onAnchor: (key: string) => void;
  onTime: (time: string) => void;
}) {
  const [picking, setPicking] = React.useState(false);
  /** A clock time only counts as the answer while nothing else is chosen. */
  const custom = !anchor && time !== '';

  return (
    <View style={styles.askAtRoot}>
      {/* The clock sits beside the words, not at the end of the row.
          It was the last chip in the rail, which is the right place for
          "none of the above" and the wrong place for a control: past four
          moments it was off the end of a scrolling row, so the one answer
          that is always available was the one you had to go looking for. */}
      <View style={styles.askAtHead}>
        <Text style={styles.pickerLabel}>Ask at</Text>
      </View>

      <FilterRail>
        <Pressable
          onPress={() => setPicking(true)}
          accessibilityRole="button"
          accessibilityLabel={custom ? `Ask at ${time}. Change the time.` : 'Add a custom time'}
          style={({ pressed }) => [
            styles.timeChip,
            custom && styles.timeChipOn,
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.timeChipHour, custom && styles.timeChipHourOn]}>
            {custom ? time : '＋'}
          </Text>
          <Text
            style={[styles.timeChipLabel, custom && styles.timeChipLabelOn]}
            numberOfLines={1}
          >
            {custom ? 'Custom time' : 'New time'}
          </Text>
        </Pressable>

        {options.map((option) => {
          const key = anchorKey(option.kind, option.ref);
          const on = !!anchor && anchor.kind === option.kind && anchor.ref === option.ref;
          return (
            <Pressable
              key={key}
              onPress={() => onAnchor(on ? NO_ANCHOR : key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Ask at ${option.label}, ${option.time}`}
              style={({ pressed }) => [
                styles.timeChip,
                on && styles.timeChipOn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.timeChipHour, on && styles.timeChipHourOn]}>{option.time}</Text>
              <Text
                style={[styles.timeChipLabel, on && styles.timeChipLabelOn]}
                numberOfLines={1}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </FilterRail>

      {picking && (
        <TimePicker
          title="What time?"
          value={custom ? time : '20:00'}
          onCancel={() => setPicking(false)}
          onConfirm={(next) => {
            setPicking(false);
            onTime(next);
          }}
        />
      )}
    </View>
  );
}

/**
 * The glyphs a choice may wear.
 *
 * A short list on purpose. This is a label to be recognised at a glance in a
 * check-in rather than self-expression, and most of the emoji there are cannot
 * be told apart at the size a pill draws them. These read at fourteen points
 * and cover what the app is actually used to record — meals, movement, work,
 * mood, money, places, and the plain yes/no/maybe of everything else.
 */
const CHOICE_EMOJI = [
  '👍', '👎', '🤷', '✅', '❌',
  '🍽️', '🥗', '🍕', '☕', '💧',
  '🏃', '🧘', '😴', '💊', '🤒',
  '💼', '📚', '💡', '🎯', '📞',
  '🏠', '🚗', '💰', '🎉', '❤️',
];

const LAG_OPTIONS = [
  { value: 0, label: 'Right after' },
  { value: 5, label: '5 min' },
  { value: 10, label: '10 min' },
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
];

/** Longest lag worth offering: past this the question belongs to a later moment. */
const MAX_LAG = 720;

/**
 * The answer formats a follow-up can be chosen by.
 *
 * A branch needs an answer with a fixed set of outcomes to sort into. Yes / No
 * gives two and a choice list gives one per option; a paragraph and a 1–5
 * rating give none you could write a rule against, so a flow rooted on either
 * has a trunk and no limbs.
 */
const BRANCHABLE: AskResponseFormat[] = ['yesno', 'choice'];

/**
 * One lane of a flow: a condition, and the steps waiting behind it.
 *
 * `always` is the trunk — the questions asked whatever the answer was — and
 * the rest are branches off it. Modelled as lanes rather than as the flat list
 * they are stored in because that is the shape of the thing: "what happens if
 * they say no" is one question, and a list you have to read a chip at a time
 * to answer it is a list that hides its own structure.
 */
type FlowLane = {
  /** Matches `FlowStep.condition`. */
  id: string;
  /** What the lane is, in the words the branch would be described in. */
  label: string;
  /** The steps filed under it, with their index in the stored list. */
  steps: { step: FlowStep; index: number }[];
};

/**
 * The lanes a flow splits into, given what its root question asks for.
 *
 * Always the trunk, plus one branch per outcome the root's format can produce.
 * A step whose condition names an outcome that has gone — the choice was
 * renamed, or the format changed under it — is gathered into the trunk rather
 * than dropped: it is still a question somebody wrote, and losing it silently
 * because a chip above it changed would be the worse of the two.
 */
function lanesOf(
  steps: FlowStep[],
  format: AskResponseFormat,
  options: string[],
): FlowLane[] {
  const branches: { id: string; label: string }[] =
    format === 'yesno'
      ? [
          { id: 'if_yes', label: 'If they say Yes' },
          { id: 'if_no', label: 'If they say No' },
        ]
      : format === 'choice'
        ? options.filter(Boolean).map((opt) => ({ id: opt, label: `If they pick ${opt}` }))
        : [];

  const known = new Set(branches.map((b) => b.id));
  const lanes: FlowLane[] = [
    { id: 'always', label: 'Always asked next', steps: [] },
    ...branches.map((b) => ({ ...b, steps: [] as { step: FlowStep; index: number }[] })),
  ];
  const byId = new Map(lanes.map((lane) => [lane.id, lane]));

  steps.forEach((step, index) => {
    const condition = step.condition ?? 'always';
    const lane = known.has(condition) ? byId.get(condition)! : byId.get('always')!;
    lane.steps.push({ step, index });
  });

  return lanes;
}

/**
 * The parts of the new-question form, in the order they are asked.
 *
 * Only the question itself is required; the rest are choices with defaults.
 * They are named so one of them can be lit while the others recede — see
 * `section` on the composer.
 */
type SectionKey = 'question' | 'filing' | 'format' | 'when';

/**
 * One part of the form, in one of three states.
 *
 * **In hand** — the border and the white ground. **Reached** — no border, but
 * full strength, because the step above it has been answered and this is
 * somewhere you can now go. **Not yet** — dimmed, because the form is asking
 * for something else first.
 *
 * The middle state is the one that was missing. Every section that was not the
 * one in hand was dimmed identically, so a section you had already filled in
 * and a section you could not usefully touch yet looked the same, and the form
 * went pale everywhere you were not looking.
 *
 * The dimming is opacity rather than collapsing, so nothing a person already
 * chose disappears while they are looking at something else — a form that
 * hides an answered field to keep itself tidy is a form you cannot check.
 *
 * `onTouchStart` rather than a wrapping Pressable: a Pressable here would sit
 * between every control and the finger, and touches bubble, so this hears the
 * tap that lands on a chip inside it without taking that tap away.
 */
function FormSection({
  name,
  active,
  reached,
  onEnter,
  children,
}: {
  /** What this part of the form is for, so it can be reached by name. */
  name: string;
  active: boolean;
  /** Whether what this section needs from the one above it has been given. */
  reached: boolean;
  onEnter: () => void;
  children: React.ReactNode;
}) {
  return (
    <View
      onTouchStart={onEnter}
      accessibilityLabel={name}
      style={[
        styles.formSection,
        active && styles.formSectionOn,
        !active && !reached && styles.formSectionOff,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * Which of a routine's blocks raise the question.
 *
 * A routine is a switch over several moments rather than a moment itself, and
 * the form used to put a question on every one of them — the row said "3
 * blocks" and left you to discover that "what did you eat" was being asked at
 * the start of work as well as at lunch. The blocks are what the routine
 * actually is, so they are shown and picked from.
 *
 * Every block stays the default and is a chip of its own rather than the
 * absence of a choice: it is the right answer for a question about the routine
 * as a whole, and a row where nothing is on reads as a question that has not
 * been answered yet.
 */
function BlockPicker({
  state,
  routineId,
  chosen,
  onToggle,
  onEvery,
}: {
  state: State;
  routineId: string;
  /** Empty is every block — see `blockIds`. */
  chosen: string[];
  onToggle: (slotId: string) => void;
  onEvery: () => void;
}) {
  const blocks = React.useMemo(
    () =>
      state.breaks.slots
        .filter((slot) => slot.routineId === routineId)
        .sort(
          (a, b) =>
            minutesOfDay(a.startTime ?? a.time) - minutesOfDay(b.startTime ?? b.time),
        ),
    [state.breaks.slots, routineId],
  );

  // A routine with no blocks raises nothing at all, which `RoutineWhen` says
  // above in the words that matter. A picker over none of them adds nothing.
  if (blocks.length === 0) return null;

  const every = chosen.length === 0;

  return (
    <View style={styles.pickerRoot}>
      <Text style={styles.pickerLabel}>Which block</Text>
      <FilterRail>
        <Pressable
          onPress={onEvery}
          accessibilityRole="radio"
          accessibilityState={{ checked: every }}
          accessibilityLabel="Every block"
          style={({ pressed }) => [
            styles.timeChip,
            every && styles.timeChipOn,
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.timeChipHour, every && styles.timeChipHourOn]}>All</Text>
          <Text style={[styles.timeChipLabel, every && styles.timeChipLabelOn]}>
            Every block
          </Text>
        </Pressable>

        {blocks.map((slot) => {
          const on = chosen.includes(slot.id);
          const at = slot.startTime ?? slot.time;
          /**
           * The whole of what a block covers, not the minute it opens on.
           *
           * A block is often a stretch — a working day, an evening — and
           * showing only its start said "07:30" for something that runs until
           * five. That is the half of it you already knew from the name, and
           * it left the reader unable to tell a moment from a period, which is
           * exactly the difference that decides whether a question asked
           * "around" it lands anywhere sensible.
           *
           * A block with no end is a moment, and reads as one.
           */
          const until = slot.hasEndTime && slot.endTime ? slot.endTime : undefined;
          const span = until ? `${at} – ${until}` : at;
          return (
            <Pressable
              key={slot.id}
              onPress={() => onToggle(slot.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={
                until ? `Block ${slot.label}, ${at} to ${until}` : `Block ${slot.label}, ${at}`
              }
              style={({ pressed }) => [
                styles.timeChip,
                on && styles.timeChipOn,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[styles.timeChipHour, on && styles.timeChipHourOn]}
                numberOfLines={1}
              >
                {span}
              </Text>
              <Text
                style={[styles.timeChipLabel, on && styles.timeChipLabelOn]}
                numberOfLines={1}
              >
                {slot.label}
              </Text>
            </Pressable>
          );
        })}
      </FilterRail>
    </View>
  );
}

/**
 * The one thing the blocks below cannot say for themselves.
 *
 * This used to print the span and the count — "07:30 – 16:30 · 1 block" —
 * which was the only way to know a routine's hours back when the blocks
 * themselves were not drawn. They are drawn now, each with its own time on it,
 * so the line above them was the same information in a worse form: a summary
 * of a list that is right there, and on a routine with one block it was that
 * block's own hour written twice.
 *
 * A routine with *no* blocks is the case the list cannot cover, because there
 * is no list — it raises nothing, so a question put on it would never be
 * asked, and that is worth saying at the moment of choosing rather than
 * leaving to be discovered by a silence.
 */
function RoutineWhen({ state, routineId }: { state: State; routineId: string }) {
  if (routineSpan(state, routineId)) return null;

  return (
    <Text style={styles.routineWhenEmpty}>
      No blocks yet — add times under Manage, or this question will never be raised.
    </Text>
  );
}

/**
 * How long to wait after the moment before asking.
 *
 * Shared by the two moments that have one — crossing a fence, and a block of a
 * routine coming round — because the choice is the same choice: the instant
 * something happens is rarely the instant worth asking about it. Only the
 * heading differs, which is why that is the prop.
 *
 * The four round numbers cover most of it and `Custom` covers the rest: forty
 * minutes into a workout is a real answer, and a picker offering only what
 * somebody else thought of leaves it unreachable.
 */
function LagPicker({
  label,
  after,
  onPick,
  allowBefore = false,
}: {
  label: string;
  after: number;
  onPick: (next: number) => void;
  /**
   * Whether the moment can also be anticipated.
   *
   * True for a block, which is on the clock and can be prepared for — "ask me
   * ten minutes before lunch" is a real thing to want. False for a fence,
   * where there is nothing to count back from: the app cannot know you are
   * about to arrive somewhere.
   */
  allowBefore?: boolean;
}) {
  /**
   * Which side of the moment, and how far from it.
   *
   * The sign carries the side and the size is its magnitude — but zero has no
   * sign, so a side chosen while the amount is still nought would be forgotten
   * the moment it was picked. The remembered side covers exactly that gap: the
   * stored value wins wherever it says anything, and this speaks only for
   * zero.
   */
  const [side, setSide] = React.useState<'before' | 'after'>(after < 0 ? 'before' : 'after');

  React.useEffect(() => {
    if (after < 0) setSide('before');
    else if (after > 0) setSide('after');
  }, [after]);

  const before = side === 'before';
  const size = Math.abs(after);
  const sign = (n: number) => (before ? -n : n);
  const isPreset = LAG_OPTIONS.some((opt) => opt.value === size);
  // Opened by what is already stored rather than tracked from the first tap, so
  // reopening a question saved with forty minutes shows forty rather than
  // snapping to whichever chip is nearest.
  const [custom, setCustom] = React.useState(!isPreset);
  const [draft, setDraft] = React.useState(isPreset ? '' : String(size));

  const commit = (text: string) => {
    // Digits only: the field means minutes, and a minus sign or a decimal point
    // is a value this cannot honour.
    const digits = text.replace(/[^0-9]/g, '');
    setDraft(digits);
    if (digits === '') return;
    onPick(sign(Math.min(Number(digits), MAX_LAG)));
  };

  return (
    <View style={{ gap: 4, marginTop: 4 }}>
      <Text style={styles.pickerLabel}>{label}</Text>

      {/* Which side of the moment, when the moment has one. A block is on the
          clock and can be prepared for; a fence cannot, so this is absent
          there rather than offered and ignored. */}
      {allowBefore && (
        <View style={styles.raisedKinds}>
          {([
            ['before', 'Before'],
            ['after', 'After'],
          ] as const).map(([option, sideLabel]) => {
            const on = option === (before ? 'before' : 'after');
            return (
              <Pressable
                key={option}
                onPress={() => {
                  setSide(option);
                  onPick(option === 'before' ? -size : size);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={sideLabel}
                style={({ pressed }) => [
                  styles.raisedKind,
                  on && styles.raisedKindOn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.raisedKindText, on && styles.raisedKindTextOn]}>
                  {sideLabel}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
        keyboardShouldPersistTaps="handled"
      >
        {LAG_OPTIONS.map((opt) => {
          const active = !custom && size === opt.value;
          const displayLabel = opt.value === 0 ? (before ? 'Right before' : 'Right after') : opt.label;
          return (
            <Pressable
              key={opt.value}
              onPress={() => {
                setCustom(false);
                setDraft('');
                onPick(sign(opt.value));
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={displayLabel}
              style={({ pressed }) => [
                styles.filterChip,
                active && styles.filterChipActive,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                {displayLabel}
              </Text>
            </Pressable>
          );
        })}

        <Pressable
          onPress={() => setCustom(true)}
          accessibilityRole="radio"
          accessibilityState={{ selected: custom }}
          accessibilityLabel="A custom number of minutes"
          style={({ pressed }) => [
            styles.filterChip,
            custom && styles.filterChipActive,
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.filterChipText, custom && styles.filterChipTextActive]}>Custom</Text>
        </Pressable>
      </ScrollView>

      {custom && (
        <View style={styles.lagCustom}>
          <TextInput
            value={draft}
            onChangeText={commit}
            keyboardType="number-pad"
            placeholder="e.g. 40"
            placeholderTextColor={color.inkFaint}
            accessibilityLabel="Minutes to wait"
            style={styles.lagCustomInput}
          />
          <Text style={styles.lagCustomUnit}>minutes</Text>
        </View>
      )}
    </View>
  );
}

/** Which crossing of a fence a question hangs off, and optional lag after crossing. */
function CrossingPicker({
  on,
  after = 0,
  onPick,
}: {
  on: 'arrive' | 'leave';
  after?: number;
  onPick: (nextOn: 'arrive' | 'leave', nextAfter: number) => void;
}) {
  return (
    <View style={{ gap: 8, marginTop: 4 }}>
      <View style={styles.raisedKinds}>
        {CROSSINGS.map(([option, label]) => {
          const chosen = on === option;
          return (
            <Pressable
              key={option}
              onPress={() => onPick(option, after)}
              accessibilityRole="radio"
              accessibilityState={{ checked: chosen }}
              accessibilityLabel={label}
              style={({ pressed }) => [
                styles.raisedKind,
                chosen && styles.raisedKindOn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.raisedKindText, chosen && styles.raisedKindTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <LagPicker
        label="LAG / DELAY AFTER CROSSING"
        after={after}
        onPick={(next) => onPick(on, next)}
      />
    </View>
  );
}

/**
 * The place trigger a question hangs off, if it has one.
 *
 * Geofencing runs off triggers, never off `ask.placeId` — that field only
 * files the question against a place. So the fence is the trigger, and this is
 * how a row reads back what it already set.
 */
function fenceOf(state: State, askId: string): Trigger | undefined {
  return state.triggers.find((t) => t.when.kind === 'place' && t.askIds.includes(askId));
}

/**
 * Points a question's fence at a place, a crossing, and an optional lag (after).
 */
function setFence(
  askId: string,
  placeId: string | undefined,
  on: 'arrive' | 'leave',
  after = 0,
): void {
  const before = fenceOf(getState(), askId);
  if (before) {
    actions.toggleAskOnTrigger(before.id, askId);
    const left = getState().triggers.find((t) => t.id === before.id);
    if (left && left.askIds.length === 0) actions.removeTrigger(left.id);
  }

  if (!placeId) return;

  const state = getState();
  const already = state.triggers.find(
    (t) =>
      t.when.kind === 'place' &&
      t.when.placeId === placeId &&
      t.when.on === on &&
      (t.when.after ?? 0) === after,
  );
  if (already) {
    actions.toggleAskOnTrigger(already.id, askId);
    return;
  }

  const when: TriggerWhen = { kind: 'place', placeId, on, after };
  const place = state.places.find((pl) => pl.id === placeId);
  actions.addTrigger(defaultLabel(when, place?.name), when, [askId]);
}

/**
 * One setting on an open question: its name, and either its value or its editor.
 *
 * Opened from outside rather than by a menu of its own. Every field used to
 * carry its own ⋮, so an open question was a column of identical menus each
 * holding the same single word — and editing two things meant finding Edit,
 * then Done, then Edit again, when what the user had actually decided was
 * "I want to change this question". One control does that now; see the row's
 * own ⋮.
 */
function Field({
  label,
  summary,
  open,
  children,
}: {
  label: string;
  /** What it is set to, in a few words. "Not filed", "None" when it is unset. */
  summary: string;
  /** Whether the card is in editing mode — all fields open or all shut. */
  open: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.field}>
      <View style={styles.fieldHead}>
        <Text style={styles.fieldLabel}>{label}</Text>
      </View>

      {open ? (
        children
      ) : (
        <Text style={styles.fieldSummary} numberOfLines={2}>
          {summary}
        </Text>
      )}
    </View>
  );
}

/**
 * What raises a question, said in one line.
 *
 * The three ways are one answer, not three settings — a question is raised by
 * a time, by a routine, or at a place — so they are summarised together and
 * edited together.
 */
function raisedSummary(routine: Routine | undefined, triggers: Trigger[]): string {
  const parts: string[] = [];
  if (routine) parts.push(routine.label);
  for (const trigger of triggers) parts.push(trigger.label);
  return parts.length > 0 ? parts.join(' · ') : 'Nothing yet';
}

/**
 * Why the list is empty, when it is the filter that emptied it.
 *
 * The list used to render its group array and stop: filter to something
 * nothing matches and you got a blank stretch of page, with the chips still
 * lit at the top and nothing connecting the two. The fix is a sentence naming
 * the chip that did it and a way back out, which is the difference between a
 * filter and a bug.
 *
 * The type chips get an extra line because they are the ones that surprise:
 * Sleep sits in the categories strip looking exactly like Health, and picking
 * it is the first time anything says they are not the same kind of thing.
 */
function FilteredEmpty({
  name,
  onClear,
  noun,
}: {
  /** The chips doing the narrowing, already joined — "Health", "Health · Gym". */
  name: string;
  onClear: () => void;
  /** What the list holds, for the sentence — "questions", "tag", "category". */
  noun: string;
}) {
  return (
    <Card style={styles.emptyCard}>
      <Text style={styles.emptyText}>
        {name ? `No ${noun} under ${name}.` : `No ${noun} here.`}
      </Text>

      <Pressable
        onPress={onClear}
        accessibilityRole="button"
        accessibilityLabel="Clear the filter and show everything"
        style={({ pressed }) => [styles.emptyClear, pressed && styles.pressed]}
      >
        <Text style={styles.emptyClearText}>Show all</Text>
      </Pressable>
    </Card>
  );
}

/**
 * What is attached to a question, small, on the row you read it from.
 *
 * Two different kinds of thing, told apart by shape rather than by a heading,
 * because a heading each would cost two lines on every row in the list:
 *
 *   - a **trigger** is a moment, drawn as a filled chip with a bolt. It is the
 *     more consequential of the two — it decides whether the question arrives
 *     at all — so it comes first and carries the weight.
 *   - a **tag** is a subject, drawn as its own glyph and word in its own
 *     colour, the way a tag appears everywhere else in the app.
 *
 * Silent when there is nothing to say, *unless* the caller passes `empty`.
 * On a written question the summary line already answers "when is this
 * asked" — "20:00 · every day" — so a row adding "no trigger" would be
 * labouring a point already made. One of the app's own questions says only
 * "Sleep" or "Meal", so on those the absence is worth a line: without it
 * nothing on the row suggests a trigger is a thing that could be attached at
 * all, which is exactly how you end up looking for the feature and concluding
 * it is missing.
 *
 * Used by both the user's questions and the app's own, so the two report what
 * is on them in the same shape — a built-in with a trigger and a label is
 * carrying exactly what a written one carries.
 */
function Attached({
  place,
  routine,
  triggers,
  category,
  tags,
  empty,
}: {
  place?: Place;
  routine?: Routine;
  triggers: Trigger[];
  /**
   * The heading it is filed under, kept apart from the labels below it.
   *
   * A category wears no hash — it is the drawer, not a label — and lumping the
   * two together here printed "#Professional" beside "#work", which flattens
   * the one distinction the filing rests on.
   */
  category?: Tag;
  tags: Tag[];
  /** What to say when nothing is attached. Omitted means say nothing. */
  empty?: string;
}) {
  if (!place && !routine && triggers.length === 0 && !category && tags.length === 0) {
    return empty ? <Text style={styles.attachedEmpty}>{empty}</Text> : null;
  }

  /**
   * The crossing that fires at the place shown, when there is one.
   *
   * A place trigger's label already ends with the place — "10 min after
   * leaving Club Studio" — so beside a chip that has just said Club Studio it
   * said it twice. Folded into that chip instead, and only the crossing part.
   */
  const atPlace = place
    ? (triggers.find((t) => t.when.kind === 'place' && t.when.placeId === place.id) ??
        null)
    : null;
  const crossing = atPlace ? crossingLabel(atPlace) : null;
  /** Whatever the place chip did not absorb: a time trigger, or another fence. */
  const elsewhere = triggers.filter((t) => t.id !== atPlace?.id);

  return (
    <View style={styles.attached} testID="attached">
      {/* The place and the crossing that fires there are one fact, so they are
          one chip rather than a place on one line and a trigger repeating its
          name on the next. */}
      {place && (
        <View style={[styles.metaChip, { borderColor: color.primary }]}>
          <Text style={styles.metaGlyph}>📍</Text>
          <Text style={[styles.metaText, { color: color.primaryInk }]} numberOfLines={1}>
            {crossing ? `${place.name} · ${crossing}` : place.name}
          </Text>
        </View>
      )}

      {routine && (
        <View style={[styles.metaChip, { borderColor: color.secondary }]}>
          <Text style={styles.metaGlyph}>⏱️</Text>
          <Text style={[styles.metaText, { color: color.secondaryInk }]} numberOfLines={1}>
            {routine.label}
          </Text>
        </View>
      )}

      {elsewhere.map((trigger) => (
        <View key={trigger.id} style={[styles.metaChip, { borderColor: color.primary }]}>
          <Text style={styles.metaGlyph}>⚡</Text>
          <Text style={[styles.metaText, { color: color.primaryInk }]} numberOfLines={1}>
            {trigger.label}
          </Text>
        </View>
      ))}

      {category && (
        <View style={[styles.metaChip, { borderColor: category.color }]}>
          <TagGlyph name={category.icon} color={category.color} size={11} />
          <Text style={[styles.metaText, { color: category.color }]} numberOfLines={1}>
            {category.label}
          </Text>
        </View>
      )}

      {/* A label is not drawn in a ring. The hash is what says "tag", and it
          says it in one character — a pill around it is a second mark for the
          same thing, and it makes a word you are only reading look like a
          control you could press. The chips above are the moments and the
          heading, which *are* bounded things; a tag is a word the question
          wears. Same as the timeline draws them — see `eventTag` there. */}
      {tags.map((tag) => (
        <View key={tag.id} style={styles.metaTag}>
          <Text style={[styles.metaText, { color: tag.color }]} numberOfLines={1}>
            {hashed(tag.label)}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * How close counts, edited where the fence is actually chosen.
 *
 * This is the only place in the app that asks for it. It used to be set twice
 * on the Triggers screen — once while naming a place, once per saved row — and
 * neither moment is the one where the number means anything: a radius only
 * makes sense next to the question that will fire at it. Standing in a place
 * naming it, you have no idea yet whether 50m or 500m is right.
 *
 * The value belongs to the place, not to this question, so editing it here
 * changes it everywhere the place is used. That is the intent — there is one
 * fence per place, not one per question asked at it.
 */
function PlaceRadiusField({ place, on }: { place: Place; on: boolean }) {
  const [text, setText] = React.useState(String(place.radius));

  // Follow the store if the place changes underneath us — another question's
  // row edits the same number.
  React.useEffect(() => {
    setText(String(place.radius));
  }, [place.radius]);

  const commit = () => {
    const next = clampRadius(Number(text));
    setText(String(next));
    if (next !== place.radius) {
      actions.updatePlace(place.id, { radius: next });
      toast(`${place.name} now counts within ${next}m.`);
    }
  };

  return (
    <View style={styles.placeRadiusEdit}>
      <TextInput
        value={text}
        onChangeText={setText}
        onBlur={commit}
        onSubmitEditing={commit}
        keyboardType="number-pad"
        returnKeyType="done"
        style={[styles.placeRadiusInput, on && styles.placeRadiusInputOn]}
        accessibilityLabel={`How close counts for ${place.name}, in metres`}
      />
      <Text style={[styles.placeRadius, on && styles.placeRadiusOn]}>m</Text>
    </View>
  );
}

function PlacePicker({
  places,
  chosen,
  onToggle,
  onOpenTriggers,
}: {
  places: Place[];
  chosen: string | undefined;
  onToggle: (placeId: string | undefined) => void;
  onOpenTriggers?: () => void;
}) {
  /**
   * A list down the page rather than chips along it.
   *
   * A place is the one thing picked here that carries a number with it — how
   * close you have to be before it fires — and a horizontal chip has nowhere
   * to put one. Stacked, each row has a right-hand column, and the radius sits
   * in it: the same figure the Triggers screen calls "How close counts", shown
   * where the choice is actually made instead of only where it was set.
   */
  return (
    <View style={styles.pickerRoot}>
      <View style={styles.askAtHead}>
        <Text style={styles.pickerLabel}>Place</Text>
        {onOpenTriggers && (
          <ThreeDotsMenu
            size="sm"
            label="Place options"
            items={[
              {
                key: 'manage',
                label: 'Manage places & triggers',
                emoji: '⚙️',
                onPress: onOpenTriggers,
              },
            ]}
          />
        )}
      </View>
      {places.map((place) => {
        const on = chosen === place.id;
        return (
          <Pressable
            key={place.id}
            onPress={() => onToggle(on ? undefined : place.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`Raised at ${place.name}, within ${place.radius} metres`}
            style={({ pressed }) => [
              styles.placeRow,
              on && styles.placeRowOn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.chipIcon}>📍</Text>
            <View style={styles.placeRowText}>
              <Text style={[styles.pickerText, on && styles.placeRowNameOn]} numberOfLines={1}>
                {place.name}
              </Text>
              {place.address ? (
                <Text style={styles.placeRowAddress} numberOfLines={1}>
                  {place.address}
                </Text>
              ) : null}
            </View>
            <PlaceRadiusField place={place} on={on} />
          </Pressable>
        );
      })}

      {places.length === 0 && (
        <Text style={styles.pickerEmpty}>No places saved yet. Tap option menu (⋮) to add one.</Text>
      )}
    </View>
  );
}

function RoutinePicker({
  routines,
  chosen,
  onToggle,
  onOpenTriggers,
}: {
  routines: Routine[];
  chosen: string | undefined;
  onToggle: (routineId: string | undefined) => void;
  onOpenTriggers?: () => void;
}) {
  const [naming, setNaming] = React.useState(false);
  const [draft, setDraft] = React.useState('');

  const createRoutine = () => {
    if (!draft.trim()) return;
    const made = actions.addRoutine(draft.trim());
    if (made) {
      onToggle(made.id);
      setDraft('');
      setNaming(false);
      toast(`Routine “${made.label}” created.`);
    }
  };

  return (
    <View style={styles.pickerRoot}>
      <View style={styles.askAtHead}>
        <Text style={styles.pickerLabel}>Routine</Text>
        <ThreeDotsMenu
          size="sm"
          label="Routine options"
          items={[
            {
              key: 'new',
              label: naming ? 'Cancel creating routine' : 'Create new routine',
              emoji: '➕',
              onPress: () => setNaming((was) => !was),
            },
            ...(onOpenTriggers
              ? [
                  {
                    key: 'manage',
                    label: 'Manage routines & triggers',
                    emoji: '⚙️',
                    onPress: onOpenTriggers,
                  },
                ]
              : []),
          ]}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pickerRow}
        keyboardShouldPersistTaps="handled"
      >
        {routines.map((routine) => {
          const on = chosen === routine.id;
          return (
            <Pressable
              key={routine.id}
              onPress={() => onToggle(on ? undefined : routine.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Routine ${routine.label}`}
              style={({ pressed }) => [
                styles.pickerChip,
                on && styles.pickerChipOn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.chipIcon}>⏱️</Text>
              <Text style={[styles.pickerText, on && styles.pickerTextOn]} numberOfLines={1}>
                {routine.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {naming && (
        <View style={styles.namingRow}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Workday, Exercise, Evening..."
            placeholderTextColor={color.inkFaint}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={createRoutine}
            style={styles.namingInput}
          />
          <Pressable
            onPress={createRoutine}
            disabled={!draft.trim()}
            accessibilityRole="button"
            style={[styles.add, !draft.trim() && styles.addOff]}
          >
            <Text style={styles.addText}>Add</Text>
          </Pressable>
        </View>
      )}

      {routines.length === 0 && !naming && (
        <Text style={styles.pickerEmpty}>No routines configured yet. Tap options (⋮) to create one.</Text>
      )}
    </View>
  );
}

/**
 * The heading over one category's questions.
 *
 * Only a heading. It used to carry a rename and a delete, from when a category
 * was its own small thing that existed nowhere else — a typo in one would
 * otherwise have been permanent. A category is a tag now, which means it is
 * also on meals and ideas and people, and a Delete on a list of questions is
 * the wrong place from which to take a label off all of them. Editing lives
 * where the tags do.
 *
 * It wears its own icon and colour, which is the whole reason a category is a
 * tag rather than a bare word: the heading over the questions and the label on
 * their answers are visibly the same thing.
 */
/**
 * A category, and a lid on the questions filed under it.
 *
 * The page holds both your questions and the app's now, which is a long
 * scroll to read past when you came for one heading. Shut by default: what
 * you are looking for is a category first and a question second, and the
 * count on the heading already answers "is there anything in here".
 *
 * A group with no heading cannot be shut — there is nothing to press — which
 * is the case where the journal has no categories at all and the list is one
 * plain run of questions. Nothing to fold there, and nowhere to put the lid.
 */
function GroupHead({
  category,
  heading,
  count,
  open,
  onToggle,
}: {
  category: Tag | null;
  heading: string;
  count: number;
  open: boolean;
  onToggle: () => void;
}) {
  const catColor = category?.color || color.inkSoft;
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${heading}, ${count} ${count === 1 ? 'question' : 'questions'}`}
      style={({ pressed }) => [styles.groupHeadRow, pressed && styles.pressed]}
    >
      {/* The only colour on the row, and the only thing on it that is not
          words. A category's colour and its glyph are what you scan a list of
          headings by; a tinted card, a tinted border, a tinted badge and a
          tinted title were four ways of saying the same thing, and four
          categories drawn that way is a page of coloured slabs with the
          questions squeezed between them. */}
      <TagGlyph name={category?.icon ?? 'box'} color={catColor} size={15} />
      <Text style={styles.groupHeadText} numberOfLines={1}>
        {heading}
      </Text>
      {/* Plain, and set beside the heading rather than in a badge of its own:
          it is a fact about the group, and it is being read at a glance by
          somebody deciding whether to open it. */}
      <Text style={styles.groupCount}>{count}</Text>
      <Chevron open={open} tint={color.inkFaint} size={14} />
    </Pressable>
  );
}

/** One saved question: its time, where it files, and a switch to silence it. */
function AskRow({
  ask,
  expanded,
  isAnyExpanded,
  onToggleExpand,
  onChanged,
  onManageTags,
  onOpenTriggers,
  onReveal,
  onFiled,
  editing = false,
  onEditing,
}: {
  ask: Ask;
  expanded: boolean;
  isAnyExpanded?: boolean;
  onToggleExpand: () => void;
  onChanged: () => void;
  /** Opens the full tag list, where one can be renamed or deleted. */
  onManageTags?: () => void;
  /** The full trigger editor, for the parts this row deliberately omits. */
  onOpenTriggers?: () => void;
  /** Scrolls the list to this row — see `revealRow`. */
  onReveal?: (row: View | null) => void;
  /** Opens the heading this question has just been filed under. */
  onFiled?: (key: string) => void;
  /**
   * Whether the settings below are open for changing, all of them together.
   *
   * Opening a question and editing it are two different intentions: most of
   * the time it is opened to be read — what raises it, what it is filed under
   * — and the summaries answer that without a single editor on screen. So the
   * fields start closed and one control opens them, and it is forgotten when
   * the question closes.
   *
   * Both facts are the list's rather than this row's, because this row does
   * not outlive being re-filed — see `editingId`.
   */
  editing?: boolean;
  onEditing?: (next: boolean) => void;
}) {
  const state = useStore();
  const categories = React.useMemo(() => categoriesOf(tagsIn(state.tags, 'question')), [state.tags]);
  const [confirming, setConfirming] = React.useState(false);

  /** The heading, and the labels under it — drawn differently, so kept apart. */
  const filedUnder = state.tags.find((tag) => tag.id === ask.categoryId);
  const worn = (ask.tagIds ?? [])
    .map((id) => state.tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => !!tag);

  /**
   * The fence this question hangs off, and which of the three answers to show.
   *
   * The mode is read from what the question already carries rather than kept
   * as a preference — opening a row that is raised at the gym on the "By time"
   * tab would be the row lying about itself. It is state only so that choosing
   * a mode can show its picker before anything has been picked in it.
   */
  const fence = fenceOf(state, ask.id);
  const [raisedKind, setRaisedKind] = React.useState<RaisedKind>(() =>
    fence ? 'place' : ask.routineId ? 'routine' : 'time',
  );

  const held = ask.anchor && anchorExists(state, ask.anchor) ? ask.anchor : undefined;
  const target = held
    ? anchorOptions(state, ask.id).find((o) => o.kind === held.kind && o.ref === held.ref)
    : undefined;
  const firesAt = askTime(state, ask);

  const stepOffset = () => {
    if (!held) return;
    const at = OFFSETS.indexOf(held.offset);
    actions.updateAsk(ask.id, {
      anchor: { ...held, offset: OFFSETS[(at + 1) % OFFSETS.length] },
    });
    onChanged();
  };

  const detach = () => {
    actions.updateAsk(ask.id, { anchor: undefined, time: firesAt });
    onChanged();
  };

  const place = ask.placeId ? state.places.find((p) => p.id === ask.placeId) : undefined;
  const routine = ask.routineId ? state.routines.find((r) => r.id === ask.routineId) : undefined;
  const raisedBy = state.triggers.filter((t) => t.askIds.includes(ask.id));
  const counts = React.useMemo(() => questionCounts(state), [state]);

  /** Where this row is, for the list to scroll to. */
  const rowRef = React.useRef<View>(null);

  /**
   * Comes to the top when it opens, and again wherever re-filing sends it.
   *
   * `categoryId` is in the dependencies because it is the field that moves the
   * row: the list is grouped by heading, so choosing a different one picks up
   * the card being typed into and puts it somewhere else entirely. Measured a
   * frame later, once that move has happened — asked any sooner, the row
   * answers with where it used to be.
   */
  React.useEffect(() => {
    if (!expanded || !onReveal) return;
    const frame = requestAnimationFrame(() => onReveal(rowRef.current));
    return () => cancelAnimationFrame(frame);
  }, [expanded, ask.categoryId, onReveal]);

  /**
   * Which of the routine's blocks raise this, in the picker's own terms.
   *
   * Membership lives on the blocks — `slot.askIds` — rather than on the ask,
   * so it is read back off them. Every block is reported as an empty list,
   * which is what the picker and the new-question form both mean by it: a
   * question on the whole routine then arrives saying "All", rather than as
   * three chips that are all on and look like a choice already narrowed.
   */
  const routineBlocks = React.useMemo(
    () =>
      ask.routineId ? state.breaks.slots.filter((slot) => slot.routineId === ask.routineId) : [],
    [state.breaks.slots, ask.routineId],
  );
  const chosenBlockIds = React.useMemo(() => {
    const on = routineBlocks.filter((slot) => (slot.askIds ?? []).includes(ask.id));
    return on.length === routineBlocks.length ? [] : on.map((slot) => slot.id);
  }, [routineBlocks, ask.id]);

  /**
   * Writes the choice back the way the form that made it does.
   *
   * Through `setAskOnRoutineBlocks` rather than block by block, so both paths
   * mean the same thing by an empty list. On none of them is not a state worth
   * being able to reach — a question on a routine and on no moment of it is
   * never asked, and nothing on screen would explain the silence — so turning
   * the last block off returns it to every block, where it began.
   */
  const setBlocks = (next: string[]) => {
    actions.setAskOnRoutineBlocks(ask.id, ask.routineId, next.length > 0 ? next : undefined);
    onChanged();
  };

  const raisedLine = raisedSummary(
    state.routines.find((r) => r.id === ask.routineId),
    raisedBy,
  );

  const hasLocationTrigger =
    !!fence || !!place || raisedBy.some((t) => t.when.kind === 'place') || raisedKind === 'place';

  /**
   * When the row says it is asked.
   *
   * A question with no clock of its own must not print one. It used to show
   * `firesAt`, which for these is `FALLBACK_TIME` — so a question set to be
   * asked ten minutes after a nine o'clock block read "20:00 · every day",
   * an hour nobody chose and nothing would ask at.
   */
  const routineOf = state.routines.find((r) => r.id === ask.routineId);
  const summary = hasLocationTrigger
    ? daysLabel(ask.days).toLowerCase()
    : ask.noClock
      ? [
          routineOf
            ? ask.blockAfter
              ? `${Math.abs(ask.blockAfter)} min ${ask.blockAfter < 0 ? 'before' : 'after'} each ${routineOf.label} block`
              : `with each ${routineOf.label} block`
            : 'when its trigger fires',
          daysLabel(ask.days).toLowerCase(),
        ].join(' · ')
      : [firesAt, daysLabel(ask.days).toLowerCase()].join(' · ');

  const carried = raisedBy.some((t) => triggerLive(state, t));
  // A bolt rather than the words. The chips underneath already name what
  // raises it, so "triggered by" was a caption on a picture of itself — and it
  // sat on a line of its own, which is a whole row spent on two words.
  const asked = carried
    ? hasLocationTrigger
      ? '⚡'
      : `${firesAt} · ⚡`
    : summary;

  /**
   * A silenced question says so, since the switch that said it is now inside.
   *
   * `enabled` is not decoration: a question that is off is never raised and
   * never scheduled — see `pendingPrompts` and `notify`. So the one place it
   * showed could not simply be hidden, or a question the user had turned off
   * would read exactly like one that was about to arrive, and the hour beside
   * it would be a promise the app had no intention of keeping.
   *
   * The word goes first, before the hour, because it governs it. What follows
   * is kept rather than replaced: it is still when this *would* be asked, and
   * it is what the row is turned back on to.
   */
  const summaryLine = ask.enabled ? asked : `Off · ${asked}`;

  return (
    <View
      ref={rowRef}
      style={[
        styles.ask,
        expanded && styles.askExpanded,
        isAnyExpanded && !expanded && styles.askDimmed,
      ]}
    >
      <Pressable
        onPress={onToggleExpand}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${ask.question}. ${summaryLine}.`}
        style={styles.askHead}
      >
        <View style={styles.askHeadText}>
          {/* Off, the row goes quiet as well as saying so. The summary is
              accent-coloured, which on a silenced question would announce an
              hour it is not going to keep. */}
          {/* The name with its place worked into it, rather than the words it
              will ask: a detailed question opens with a sentence written
              further down, and a list of those does not say which question is
              which. The place belongs to both — see `askAt`. */}
          <Text style={[styles.askText, !ask.enabled && styles.askTextOff]}>
            {askAt(ask.question, placeAsking(state, ask.id))}
          </Text>
          <Text
            style={[styles.askSummary, !ask.enabled && styles.askSummaryOff]}
            numberOfLines={1}
          >
            {summaryLine}
          </Text>
          <View style={styles.inlineMetaRow}>
            <Attached
              place={place}
              routine={routine}
              triggers={raisedBy}
              category={expanded ? undefined : filedUnder}
              tags={expanded ? [] : worn}
            />
            {/* Only on an open question, and it opens every field at once.
                Closed, the row is a line in a list to read down, and the menu
                said "Edit" to mean "open this", which the row itself already
                does when tapped and the chevron already promises. Open, it is
                the one control for the whole question rather than one per
                setting — see `Field`. */}
            {expanded && (
              <ThreeDotsMenu
                size="sm"
                label={editing ? `Done editing ${ask.question}` : `Edit ${ask.question}`}
                items={[
                  {
                    key: 'edit',
                    label: editing ? 'Done' : 'Edit',
                    emoji: editing ? '✓' : '✎',
                    onPress: () => onEditing?.(!editing),
                  },
                ]}
              />
            )}
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {/* Only while the row is open.
              Closed, this is a list to read down — and a switch on every line
              of it is a control at the edge of a card whose text you were
              scanning, close enough to the chevron that reaching for one
              finds the other. Silencing a question is not something to do in
              passing; it belongs with the rest of the editing, behind the
              same tap. What the switch was *saying* when closed is said by
              the row itself now — see `summaryLine`. */}
          {expanded && (
            <Switch
              value={ask.enabled}
              onValueChange={(enabled) => {
                actions.updateAsk(ask.id, { enabled });
                onChanged();
              }}
              trackColor={{ true: color.primary, false: color.line }}
              thumbColor={color.surface}
            />
          )}
          <Chevron open={expanded} tint={color.inkFaint} size={16} />
        </View>
      </Pressable>

      {/* Everything below is editing, and editing is the rare case. */}
      {expanded && (
        <>
          {/* Re-filing a question is the whole reason the headings above are
              worth anything: a list only stays sorted if a question can move
              once you have decided where it really belongs. */}
          {/* The heading first, then the labels under it — the same order and
              the same rule as the new-question form, so a question does not
              behave one way while it is written and another once it is saved. */}
          <FilingPicker
            categories={categories}
            tags={offeredTags(tagsIn(state.tags, 'question'))}
            categoryId={ask.categoryId}
            tagIds={ask.tagIds ?? []}
            onCategory={(categoryId) => {
              actions.updateAsk(ask.id, { categoryId });
              onChanged();
              // The heading it has just landed under, opened — so the card
              // survives the move, and the question is still on the page once
              // the card is closed again. The empty key is the loose group,
              // which the list heads "N/A".
              onFiled?.(categoryId ?? '');
            }}
            onToggleTag={(tagId) => {
              actions.toggleTagOn({ kind: 'ask', id: ask.id }, tagId);
              onChanged();
            }}
            onEdit={onManageTags}
            // The row's own Edit, not a second one of its own. It used to grow
            // its own lock and its own ⋮ directly under this row's — two
            // identical menus, stacked, and the top one did not open the
            // filing. One question, one way in.
            editing={editing}
          />

          <QuestionAspectsEditor
            responseFormat={ask.responseFormat ?? 'text'}
            onFormatChange={(responseFormat) => {
              actions.updateAsk(ask.id, { responseFormat });
              onChanged();
            }}
            responseFormats={ask.responseFormats}
            onFormatsChange={(responseFormats) => {
              actions.updateAsk(ask.id, { responseFormats });
              onChanged();
            }}
            withEmotion={ask.withEmotion ?? false}
            onEmotionToggle={(withEmotion) => {
              actions.updateAsk(ask.id, { withEmotion });
              onChanged();
            }}
            withEnergy={ask.withEnergy ?? false}
            onEnergyToggle={(withEnergy) => {
              actions.updateAsk(ask.id, { withEnergy });
              onChanged();
            }}
            options={ask.options ?? []}
            onOptionsChange={(options) => {
              actions.updateAsk(ask.id, { options });
              onChanged();
            }}
            optionEmoji={ask.optionEmoji}
            onOptionEmojiChange={(map) => {
              actions.updateAsk(ask.id, {
                optionEmoji: Object.keys(map).length > 0 ? map : undefined,
              });
              onChanged();
            }}
            choiceMode={ask.choiceMode}
            onChoiceModeChange={(choiceMode) => {
              actions.updateAsk(ask.id, { choiceMode });
              onChanged();
            }}
            followUpYes={ask.followUpYes}
            onFollowUpYesChange={(val) => {
              actions.updateAsk(ask.id, { followUpYes: val || undefined });
              onChanged();
            }}
            followUpNo={ask.followUpNo}
            onFollowUpNoChange={(val) => {
              actions.updateAsk(ask.id, { followUpNo: val || undefined });
              onChanged();
            }}
            followUpMap={ask.followUpMap}
            onFollowUpMapChange={(map) => {
              actions.updateAsk(ask.id, { followUpMap: map });
              onChanged();
            }}
            canChangeMode
            flowMode={ask.flowMode ?? 'simple'}
            onFlowModeChange={(flowMode) => {
              actions.updateAsk(ask.id, { flowMode });
              onChanged();
            }}
            startQuestion={ask.startQuestion ?? ''}
            onStartQuestionChange={(text) => {
              actions.updateAsk(ask.id, { startQuestion: text.trim() ? text : undefined });
              onChanged();
            }}
            flowSteps={ask.flowSteps ?? []}
            onFlowStepsChange={(flowSteps) => {
              actions.updateAsk(ask.id, { flowSteps });
              onChanged();
            }}
          />

          <Field label="Triggered by" summary={raisedLine} open={editing}>
            <RaisedByEditor
              state={state}
              kind={raisedKind}
              onKind={setRaisedKind}
              triggerIds={raisedBy.map((t) => t.id)}
              routineId={ask.routineId}
              onRoutine={(routineId) => {
                // Through `setAskRaising`, not `updateAsk`: a routine's blocks
                // raise the question now, so the hour it was carrying is a
                // fallback rather than an answer, and firing at it as well is
                // the daily reminder at a time nobody set that this whole
                // flag exists to stop.
                actions.setAskRaising(ask.id, { routineId });
                // The blocks follow the routine: moving a question to another
                // one has to take it off the blocks of the one it left, or it
                // ends up asked by both.
                actions.setAskOnRoutineBlocks(ask.id, routineId);
                onChanged();
              }}
              blockAfter={ask.blockAfter ?? 0}
              onBlockAfter={(next) => {
                actions.updateAsk(ask.id, { blockAfter: next !== 0 ? next : undefined });
                onChanged();
              }}
              blockIds={chosenBlockIds}
              onToggleBlock={(slotId) =>
                setBlocks(
                  chosenBlockIds.includes(slotId)
                    ? chosenBlockIds.filter((id) => id !== slotId)
                    : [...chosenBlockIds, slotId],
                )
              }
              onEveryBlock={() => setBlocks([])}
              placeId={fence?.when.kind === 'place' ? fence.when.placeId : undefined}
              placeOn={fence?.when.kind === 'place' ? fence.when.on : 'arrive'}
              placeAfter={fence?.when.kind === 'place' ? (fence.when.after ?? 0) : 0}
              onFence={(placeId, on, after) => {
                setFence(ask.id, placeId, on, after);
                // The question is filed against the place too, so the row can
                // say where it is raised without going through the trigger.
                actions.updateAsk(ask.id, { placeId });
                // A fence raises it now — or, with the fence taken off, nothing
                // does and its own hour is all it has left.
                actions.setAskRaising(ask.id, {
                  routineId: ask.routineId,
                  placeRaised: !!placeId,
                });
                onChanged();
              }}
              onOpenTriggers={onOpenTriggers}
            />
          </Field>

          {/* Daily, or on the days you name. `daysLabel` already says which of
              the two it is — "Every day", "Weekdays", "Mon, Wed, Fri" — so the
              summary is the selector when it is shut. */}
          <Field label="Asked on" summary={daysLabel(ask.days)} open={editing}>
            <DayPicker
              days={ask.days}
              onChange={(next) => {
                actions.updateAsk(ask.id, { days: next });
                onChanged();
              }}
            />
          </Field>

          <View style={styles.askMeta}>
            {!hasLocationTrigger && (
              held ? (
                <Pressable
                  onPress={stepOffset}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Change how far from the anchor"
                >
                  <Text style={styles.askTime}>
                    {relationLabel(held.offset, target?.label ?? '')}
                  </Text>
                </Pressable>
              ) : (
                <TimeField
                  compact
                  value={firesAt}
                  label="Asked at"
                  title="Ask this at"
                  // `setAskTime`, so picking an hour also gives the question
                  // its clock back. Through `updateAsk` this silently did
                  // nothing on a question a routine or a fence had taken the
                  // clock away from.
                  onChange={(time) => {
                    actions.setAskTime(ask.id, time);
                    onChanged();
                  }}
                />
              )
            )}
            {held && !hasLocationTrigger && (
              <Pressable onPress={detach} hitSlop={8} accessibilityRole="button">
                <Text style={styles.detachText}>Unlink</Text>
              </Pressable>
            )}

            <Pressable
              onPress={() => {
                if (!confirming) {
                  setConfirming(true);
                  return;
                }
                actions.removeAsk(ask.id);
                onChanged();
              }}
              hitSlop={8}
              accessibilityRole="button"
              style={styles.delete}
            >
              <Text style={styles.deleteText}>{confirming ? 'Sure?' : 'Delete'}</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

/**
 * The rename-or-delete panel for one chip.
 *
 * Deliberately below the strip rather than inside the chip: a horizontal
 * scroller has no room for a text field, and an X on every chip turns a row
 * the user reads constantly into a row they can destroy by mistake. Delete
 * asks twice, the way the question rows do.
 */
/**
 * One filter row, drawn as a single control rather than a line of loose
 * buttons.
 *
 * The chips slide inside a recessed track instead of floating over the card,
 * so a row that scrolls looks like a row that scrolls: the ground stays put
 * and only the selection moves along it. The hairline along the bottom says
 * how much of the row is still off-screen, and appears only when some of it
 * is — a scrollbar under a row that fits is a promise of more that isn't
 * there.
 */
function ChipEditor({
  draft,
  onDraft,
  onSave,
  onCancel,
  onDelete,
  confirming,
  onConfirming,
  noun,
}: {
  draft: string;
  onDraft: (next: string) => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete: () => void;
  confirming: boolean;
  onConfirming: (next: boolean) => void;
  noun: 'category' | 'tag';
}) {
  return (
    <View style={styles.chipEditor}>
      <View style={styles.filterInlineRow}>
        <TextInput
          value={draft}
          onChangeText={(next) => {
            onDraft(next);
            onConfirming(false);
          }}
          placeholder={`Rename this ${noun}…`}
          placeholderTextColor={color.inkFaint}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={onSave}
          style={styles.filterInlineInput}
          accessibilityLabel={`New name for this ${noun}`}
        />
        <Pressable
          onPress={onSave}
          disabled={!draft.trim()}
          style={[styles.filterInlineAdd, !draft.trim() && styles.filterInlineAddOff]}
          accessibilityRole="button"
          accessibilityLabel="Save new name"
        >
          <Text style={styles.filterInlineAddText}>Save</Text>
        </Pressable>
      </View>

      <View style={styles.chipEditorActions}>
        <Pressable onPress={onCancel} hitSlop={8} accessibilityRole="button">
          <Text style={styles.chipEditorCancel}>Cancel</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            if (!confirming) {
              onConfirming(true);
              return;
            }
            onDelete();
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={confirming ? `Confirm deleting this ${noun}` : `Delete this ${noun}`}
        >
          <Text style={styles.chipEditorDelete}>
            {confirming
              ? noun === 'category'
                ? 'Sure? Tags inside are kept'
                : 'Sure?'
              : 'Delete'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, marginTop: 8 },
  rule: { marginVertical: 12 },
  switchRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  switchText: { flex: 1, gap: 4 },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  timeLabel: { ...type.body },
  timeValue: { ...type.body, color: color.primary },
  renameInput: { ...type.body, flex: 1, color: color.ink, padding: 0, marginRight: 12 },
  root: { flex: 1, backgroundColor: color.surface },
  // The same dock the root BottomNav uses — centred, transparent, and clear of
  // taps either side of the capsule. Only the pinning is this screen's own.
  scroll: { flex: 1 },
  // See TriggersScreen: flexGrow lets a short page hand its spare room to the
  // tab column, which is what lets the add button sit above the bar.
  content: { paddingHorizontal: 16, paddingTop: 16, flexGrow: 1 },

  label: { ...type.eyebrow, color: color.inkSoft, marginTop: 28, marginBottom: 10 },

  // Worn by the accordion arrow on each question row: rotated rather than
  // swapped for a second glyph, so the two states are one control in two
  // positions.
  chevronOpen: { transform: [{ rotate: '180deg' }] },

  // The body of a tab, and the line under the tabs saying what it holds. Both
  // match the Triggers page exactly — two screens with the same shape that
  // spaced themselves differently would read as two different shapes.
  tabContent: { gap: 16, marginTop: 20, flexGrow: 1 },

  inlineMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
  deleteBtn: {
    borderWidth: hairline.borderWidth,
    borderColor: color.overdue,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.dangerSoft,
  },
  deleteBtnText: {
    ...type.small,
    fontSize: 12,
    fontFamily: font.semibold,
    color: color.overdue,
  },
  namingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  namingInput: {
    ...type.body,
    fontSize: 13,
    flex: 1,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: color.card,
  },
  add: {
    backgroundColor: color.primary,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.md,
  },
  addOff: {
    backgroundColor: color.inkFaint,
  },
  addText: {
    ...type.button,
    fontSize: 12,
    color: color.onAccent,
  },
  // Description / Subtext banner
  tabSubtext: {
    ...type.small,
    color: color.primaryInk,
    backgroundColor: color.primarySoft,
    borderColor: color.primaryFixed,
    borderWidth: hairline.borderWidth,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    lineHeight: 18,
    marginVertical: 4,
  },

  emptyClear: {
    alignSelf: 'flex-start',
    marginTop: 12,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.primary,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  emptyClearText: { ...type.eyebrow, fontSize: 12, color: color.primary },
  emptyCard: { padding: 24, borderRadius: radius.xl, backgroundColor: color.card, borderWidth: hairline.borderWidth, borderColor: color.line },
  emptyText: { ...type.bodyMuted, fontSize: 14, lineHeight: 20 },

  // What the app raises the question at, on the row rather than as a heading
  // over a block of rows.

  field: {
    paddingVertical: 8,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
    gap: 6,
  },
  fieldHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fieldLabel: { ...type.eyebrow, fontSize: 10 },
  // The answer, in the row's own voice. Faint when there is not one, so an
  // unset field reads as unset rather than as a value called "None".
  fieldSummary: { ...type.small, fontSize: 13, color: color.ink },
  // Says where a row came from, quietly. An outline rather than a fill: it is
  // a fact about the row, not a state it is in.
  originBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
  originBadgeText: { ...type.small, fontSize: 10, fontFamily: font.semibold, color: color.inkSoft },
  copyBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.primary,
    backgroundColor: color.primaryFixed,
    marginBottom: 10,
  },
  copyBtnText: { ...type.button, fontSize: 13, color: color.primaryInk },

  // Group Head
  /**
   * A heading with room to breathe, and a rule under it rather than a box
   * around it.
   *
   * It had become the box: a card with its own border, its own shadow, a
   * tinted fill in the category's colour, a glyph in a tinted square and a
   * count in a tinted pill. Every one of those is a container, and the thing
   * inside all of them is one word. Four categories then read as four filled
   * blocks stacked down the page, each heavier than the questions it was
   * introducing — the list looked like its own table of contents.
   *
   * A heading does not need a container. It needs to sit above what it names,
   * with air over it and a line under it, and to be quieter than the content.
   */
  groupHeadRow: {
    marginTop: 22,
    marginBottom: 2,
    paddingBottom: 9,
    paddingHorizontal: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  groupHeadText: {
    ...type.small,
    fontSize: 13,
    fontFamily: font.semibold,
    color: color.ink,
    letterSpacing: 0.2,
    flex: 1,
  },
  groupCount: { ...type.small, fontSize: 12, color: color.inkFaint },
  groupEdit: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 10 },
  groupEditInput: {
    ...type.body,
    fontSize: 14,
    flex: 1,
    minWidth: 0,
    color: color.ink,
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  groupSave: { ...type.eyebrow, color: color.primary },
  groupDelete: { ...type.eyebrow, color: color.inkSoft },

  // ── the composer, as its own screen ──────────────────────────────────
  /** The page under the modal: the same ground every other screen stands on. */
  formScreen: { flex: 1, backgroundColor: color.surface },
  formScroll: { flex: 1 },
  formBody: { padding: 16, paddingBottom: 28, gap: 16 },
  /**
   * The foot the one action is pinned to, held off the scroll by a rule —
   * the header's rule, mirrored, so the form scrolls between two edges.
   */
  formFoot: {
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: color.surface,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  closeBtn: {
    fontSize: 17,
    color: color.inkSoft,
    padding: 4,
  },
  inputContainer: {
    borderWidth: 1.5,
    borderColor: color.line,
    borderRadius: radius.lg,
    backgroundColor: color.surface,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  input: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: font.medium,
    color: color.ink,
    minHeight: 48,
    textAlignVertical: 'top',
  },
  formSection: {
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  formSectionOn: { borderColor: color.primary, backgroundColor: color.surface },
  /**
   * Not yet — the form is asking for something above this first.
   *
   * Only the sections that are actually waiting wear it. It used to be on
   * everything that was not in hand, which on the section holding the flow
   * builder — where the text was already the palest grey in the palette and
   * the unchosen chips carried a second helping of the same trick — put black
   * text on white at about a quarter of its contrast.
   */
  formSectionOff: { opacity: 0.55 },
  inputContainerOn: { borderColor: color.primary },
  sectionHeader: {
    ...type.eyebrow,
    fontSize: 10,
    color: color.ink,
    letterSpacing: 0.8,
  },
  primary: {
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryOff: { backgroundColor: color.inkFaint, opacity: 0.5 },
  primaryText: { ...type.button, color: color.onAccent },

  ask: {
    backgroundColor: color.card,
    borderRadius: radius.xl,
    padding: 16,
    marginVertical: 6,
    borderWidth: 1,
    borderColor: color.line,
    ...lift.card,
  },
  // Opened, so it comes up off the page — the same height as anything else
  // the user has deliberately opened.
  askExpanded: { borderColor: color.primary, ...lift.raised },
  askDimmed: { opacity: 0.5 },
  lagCustom: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  lagCustomInput: {
    ...type.body,
    fontSize: 14,
    color: color.ink,
    minWidth: 78,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  lagCustomUnit: { ...type.small, fontSize: 12, color: color.inkSoft },
  routineWhen: { ...type.small, fontSize: 12, color: color.primaryInk, fontFamily: font.medium },
  routineWhenEmpty: { ...type.small, fontSize: 12, color: color.danger },
  askHead: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  askHeadText: { flex: 1, gap: 3 },
  askText: { ...type.body, fontSize: 15, fontFamily: font.semibold, color: color.ink, lineHeight: 22 },
  askSummary: { ...type.small, fontSize: 12, color: color.primaryInk, fontFamily: font.medium, marginTop: 2 },
  /** A question that is off: still legible, no longer speaking in the accent. */
  askTextOff: { color: color.inkSoft },
  askSummaryOff: { color: color.inkFaint },
  raisedKinds: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
  },
  raisedKind: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
  raisedKindOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  raisedKindText: { ...type.small, fontSize: 12, color: color.inkSoft },
  raisedKindTextOn: { fontFamily: font.semibold, color: color.primaryInk },

  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 6,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  placeRowOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  placeRowText: { flex: 1, gap: 1 },
  placeRowNameOn: { fontFamily: font.semibold, color: color.primaryInk },
  placeRowAddress: { ...type.small, fontSize: 11, color: color.inkFaint },
  placeRadiusEdit: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  placeRadiusInput: {
    ...type.small,
    fontSize: 12,
    color: color.ink,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    backgroundColor: color.card,
    paddingHorizontal: 6,
    paddingVertical: 3,
    minWidth: 46,
    textAlign: 'center',
  },
  placeRadiusInputOn: { borderColor: color.primary, color: color.primaryInk, fontFamily: font.semibold },
  placeRadius: { ...type.small, fontSize: 12, color: color.inkSoft },
  placeRadiusOn: { fontFamily: font.semibold, color: color.primaryInk },

  pickerRoot: { marginTop: 14, gap: 6 },
  askAtRoot: { gap: 6 },
  askAtHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  /**
   * The way to an hour the day does not have yet, beside the words that ask
   * for one.
   *
   * Small and open where the moments below are filled: it makes an answer
   * rather than being one, and a control the size of the things it sits above
   * would read as a fifth moment.
   */
  askAtClock: {
    paddingHorizontal: 8,
    paddingVertical: 1,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.primary,
    backgroundColor: color.card,
  },
  askAtClockOn: { backgroundColor: color.primaryFixed },
  askAtClockText: {
    ...type.small,
    fontSize: 11,
    fontFamily: font.semibold,
    color: color.primaryInk,
    fontVariant: ['tabular-nums'],
  },
  askAtClockTextOn: { color: color.primaryInk },
  /**
   * One moment of the day, drawn as a time with its name under it.
   *
   * The hour leads because the row is read as a timetable: what the eye is
   * looking for is "when", and the names are how you tell two whens apart. A
   * ceiling on the width because a moment can be another question, and a
   * question is a sentence — without it one chip would fill the rail and the
   * rest of the day would be off the end of it.
   */
  timeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    maxWidth: 132,
  },
  timeChipOn: { borderColor: color.primary, borderWidth: 1.5, backgroundColor: color.primaryFixed },
  timeChipHour: {
    ...type.small,
    fontSize: 12,
    fontFamily: font.semibold,
    color: color.ink,
    fontVariant: ['tabular-nums'],
  },
  timeChipHourOn: { color: color.primaryInk },
  timeChipLabel: { ...type.small, fontSize: 10, color: color.inkSoft },
  timeChipLabelOn: { color: color.primaryInk },
  pickerLabel: { ...type.eyebrow, fontSize: 10, color: color.inkFaint },
  pickerRow: { gap: 6, paddingRight: 4 },
  pickerChip: {
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pickerChipOn: { borderColor: color.primary },
  pickerText: { ...type.small, fontSize: 12, color: color.inkSoft },
  askWhen: { marginTop: 14, gap: 6 },
  askWhenLine: { ...type.small, fontSize: 11, color: color.inkSoft, marginTop: 2 },

  pickerNew: { borderColor: color.primary },
  pickerNewText: {
    ...type.small,
    fontSize: 12,
    color: color.primaryInk,
    fontFamily: font.semibold,
  },
  pickerLink: {
    ...type.small,
    fontSize: 11,
    color: color.primaryInk,
    fontFamily: font.semibold,
    marginTop: 6,
  },
  pickerEmpty: { ...type.small, fontSize: 12, color: color.primaryInk },
  pickerTextOn: { color: color.primaryInk, fontFamily: font.semibold },
  pressed: { opacity: 0.7 },

  attached: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 6 },
  chipIcon: { fontSize: 11 },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: 220,
  },
  /** A tag: the word and its colour, no ring. Padded to sit level with the chips. */
  metaTag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 3,
    maxWidth: 220,
  },
  /** Which kind of question, asked under the question itself. */
  modeRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  modeChip: {
    flex: 1,
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    paddingVertical: 9,
  },
  modeChipOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  modeChipText: { ...type.small, fontSize: 13, color: color.inkSoft },
  modeChipTextOn: { color: color.primaryInk, fontFamily: font.semibold },
  modeNote: { ...type.small, fontSize: 11, color: color.inkFaint, marginTop: 6 },
  /**
   * What everything above it adds up to, drawn as the answer it is.
   *
   * A filled block rather than one more grey line: the rest of this section is
   * controls, and the one thing here that is a *result* should not have to be
   * told apart from them by reading it.
   */
  firesAtBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: color.primarySoft,
    borderWidth: hairline.borderWidth,
    borderColor: color.primaryFixed,
    gap: 3,
  },
  firesAtLabel: { ...type.eyebrow, fontSize: 10, color: color.inkFaint },
  firesAt: { ...type.body, fontSize: 15, color: color.primaryInk, fontFamily: font.semibold },

  metaGlyph: { fontSize: 9 },
  metaText: { ...type.small, fontSize: 11, fontFamily: font.medium, flexShrink: 1 },
  attachedEmpty: { ...type.small, fontSize: 11, color: color.inkFaint, marginTop: 4 },
  askMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  askTime: { ...type.body, color: color.primary },
  delete: { paddingHorizontal: 4 },
  deleteText: { ...type.eyebrow, color: color.inkSoft },
  detachText: { ...type.eyebrow, color: color.primary },

  /**
   * The two filter rows, on the page rather than in a card.
   *
   * They were inside a white panel with its own border and shadow, which put
   * a box around two rows of chips that are themselves boxes, above a list of
   * cards. Three depths of container in the first screenful, and the panel was
   * the loudest thing on a page whose subject is the questions underneath it.
   *
   * A rule is enough. It says the same thing the panel said — these controls
   * are not part of the list — and costs one line instead of a slab.
   */
  filterContainer: {
    marginTop: 2,
    marginBottom: 10,
    paddingBottom: 14,
    gap: 14,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  filterRowSection: {
    gap: 8,
  },
  /** Names the row for anyone looking for it, and is otherwise invisible. */
  filterRowLabel: {
    ...type.eyebrow,
    fontSize: 10,
    color: color.inkFaint,
    letterSpacing: 0.9,
    fontFamily: font.medium,
  },
  /**
   * One fill, one hairline, and the word. Nothing else.
   *
   * A chip used to carry a border, a fill, a shadow when lit, and a count in a
   * filled pill of its own — four decorations on a control the size of a word,
   * which is what made a row of them read as clutter rather than as choices.
   */
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  /** A heading, chosen: solid, because it narrows everything below it. */
  filterChipActive: {
    borderColor: color.primary,
    backgroundColor: color.primary,
  },
  tagChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  /**
   * A label, chosen: tinted rather than solid.
   *
   * The two rows are not equals — a category narrows the tags under it — and
   * drawing both selections identically said they were. Loud for the heading,
   * quiet for the label under it, is the same order the rows are already in.
   */
  tagChipActive: {
    borderColor: color.primaryFixed,
    backgroundColor: color.primaryFixed,
  },
  tagChipTextActive: {
    fontFamily: font.semibold,
    color: color.primaryInk,
  },
  chipCount: {
    ...type.small,
    fontSize: 11,
    fontFamily: font.medium,
    color: color.inkFaint,
  },
  chipCountActive: {
    color: 'rgba(255,255,255,0.7)',
  },
  tagChipCountActive: {
    color: color.primaryInk,
    opacity: 0.55,
  },
  filterChipText: {
    ...type.small,
    fontSize: 12.5,
    fontFamily: font.medium,
    color: color.inkSoft,
  },
  filterChipTextActive: {
    fontFamily: font.semibold,
    color: color.onAccent,
  },
  filterRowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 2,
  },
  filterRowTools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  /**
   * Add, and the menu beside it. A glyph, until it is doing something.
   *
   * The + was a filled blue circle with a blue border, sitting on the same row
   * as the lit blue filter chip and drawn with more contrast than it — so the
   * loudest thing on the page was a control most people press once a month.
   */
  iconChip: {
    width: 26,
    height: 26,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: hairline.borderWidth,
    borderColor: 'transparent',
    backgroundColor: 'transparent',
  },
  iconChipNew: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  /** Open, so it is the way back out — the one state worth drawing. */
  iconChipOn: {
    borderColor: color.primary,
    backgroundColor: color.primary,
  },
  iconChipText: {
    ...type.small,
    fontSize: 17,
    lineHeight: 19,
    fontFamily: font.medium,
    color: color.inkSoft,
  },
  iconChipTextOn: { color: color.onAccent },
  optionalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  optionalNote: { ...type.small, fontSize: 11, color: color.inkFaint, flex: 1 },
  requiredNote: {
    ...type.small,
    fontSize: 11,
    color: color.primary,
    fontFamily: font.medium,
    flex: 1,
  },
  optionalChevron: { ...type.small, fontSize: 12, color: color.inkFaint },
  // The way out of renaming, drawn as the one thing on the row that is on.
  doneChip: {
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.primary,
    backgroundColor: color.primary,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  doneChipText: {
    ...type.small,
    fontSize: 11,
    fontFamily: font.semibold,
    color: color.onAccent,
  },
  stripEmpty: {
    ...type.small,
    fontSize: 11,
    color: color.inkFaint,
    paddingHorizontal: 2,
    paddingVertical: 6,
  },
  manageHint: {
    ...type.small,
    fontSize: 11,
    color: color.inkFaint,
    paddingHorizontal: 2,
  },
  chipEditable: {
    borderStyle: 'dashed',
    borderColor: color.inkFaint,
    backgroundColor: color.card,
  },
  chipEditing: {
    borderStyle: 'solid',
    borderColor: color.primary,
    backgroundColor: color.primaryFixed,
  },
  chipEditingText: { fontFamily: font.semibold, color: color.primaryInk },
  // All, while renaming: there is no row behind it to rename.
  chipLocked: { opacity: 0.4 },
  chipEditMark: { fontSize: 10, color: color.inkFaint },
  chipEditor: {
    gap: 8,
    marginTop: 8,
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  chipEditorActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  chipEditorCancel: { ...type.eyebrow, color: color.inkSoft },
  chipEditorDelete: { ...type.eyebrow, color: color.danger },
  filterInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    paddingHorizontal: 2,
  },
  filterInlineInput: {
    ...type.body,
    fontSize: 13,
    flex: 1,
    color: color.ink,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterInlineAdd: {
    backgroundColor: color.primary,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  filterInlineAddOff: { backgroundColor: color.inkFaint },
  filterInlineAddText: { ...type.button, fontSize: 13, color: color.onAccent },
});

function QuestionAspectsEditor({
  responseFormat,
  onFormatChange,
  responseFormats,
  onFormatsChange,
  withEmotion,
  onEmotionToggle,
  withEnergy,
  onEnergyToggle,
  options,
  onOptionsChange,
  optionEmoji,
  onOptionEmojiChange,
  choiceMode,
  onChoiceModeChange,
  followUpYes,
  onFollowUpYesChange,
  followUpNo,
  onFollowUpNoChange,
  followUpMap,
  onFollowUpMapChange,
  flowMode = 'simple',
  onFlowModeChange,
  startQuestion = '',
  onStartQuestionChange,
  flowSteps = [],
  onFlowStepsChange,
  canChangeMode = false,
  hasQuestion = true,
}: {
  responseFormat: AskResponseFormat;
  onFormatChange: (fmt: AskResponseFormat) => void;
  responseFormats?: AskResponseFormat[];
  onFormatsChange?: (fmts: AskResponseFormat[]) => void;
  withEmotion: boolean;
  onEmotionToggle: (val: boolean) => void;
  withEnergy: boolean;
  onEnergyToggle: (val: boolean) => void;
  options: string[];
  onOptionsChange: (opts: string[]) => void;
  /** A glyph per choice, by label — see `Ask.optionEmoji`. */
  optionEmoji?: Record<string, string>;
  onOptionEmojiChange?: (map: Record<string, string>) => void;
  /** Whether an answer may carry one choice or several. Absent is several. */
  choiceMode?: 'one' | 'many';
  onChoiceModeChange?: (mode: 'one' | 'many') => void;
  followUpYes?: string;
  onFollowUpYesChange?: (val: string) => void;
  followUpNo?: string;
  onFollowUpNoChange?: (val: string) => void;
  followUpMap?: Record<string, string>;
  onFollowUpMapChange?: (map: Record<string, string>) => void;
  flowMode?: 'simple' | 'flow';
  onFlowModeChange?: (mode: 'simple' | 'flow') => void;
  /**
   * The sentence a detailed question opens with.
   *
   * Only read in flow mode. The box at the top of the form names the set, and
   * this is the first thing actually asked — the two used to be one field, and
   * one field cannot be both. See `Ask.startQuestion`.
   */
  startQuestion?: string;
  onStartQuestionChange?: (text: string) => void;
  flowSteps?: FlowStep[];
  onFlowStepsChange?: (steps: FlowStep[]) => void;
  /**
   * Whether there is a question here yet.
   *
   * How something is answered is a question about the question, and until one
   * has been written there is nothing for the formats to be the answer to —
   * a row of them over an empty box asks you to decide the shape of a
   * sentence you have not said yet. The branches go with them: a branch reads
   * the first answer, so an empty form drew lanes off a question that did not
   * exist.
   */
  hasQuestion?: boolean;
  /**
   * Whether the simple/detailed switch is offered here.
   *
   * Off while writing a new question, where the dial already asked. On when
   * editing a saved one, which is the only place the question exists before
   * the choice can be revisited.
   */
  canChangeMode?: boolean;
}) {
  const [optionDraft, setOptionDraft] = React.useState('');
  /** Which choice's icon is being picked, or null while none is. */
  const [emojiFor, setEmojiFor] = React.useState<string | null>(null);

  /**
   * Puts a glyph on one choice, or takes it off.
   *
   * The key is deleted rather than set to empty, so a choice with no glyph is
   * absent from the map instead of present with nothing in it — the two would
   * read the same on screen and differently to anything counting keys.
   */
  const setOptionEmoji = (opt: string, glyph: string | undefined) => {
    if (!onOptionEmojiChange) return;
    const next = { ...(optionEmoji ?? {}) };
    if (glyph) next[opt] = glyph;
    else delete next[opt];
    onOptionEmojiChange(next);
  };
  const [activeStepIndex, setActiveStepIndex] = React.useState<number>(0);
  const [activeFieldId, setActiveFieldId] = React.useState<string | null>(null);

  const activeFormats = responseFormats && responseFormats.length > 0 ? responseFormats : [responseFormat];

  const toggleFormat = (fmt: AskResponseFormat) => {
    let next: AskResponseFormat[];
    if (activeFormats.includes(fmt)) {
      if (activeFormats.length === 1) return; // keep at least 1
      next = activeFormats.filter((f) => f !== fmt);
    } else {
      next = [...activeFormats, fmt];
    }
    if (onFormatsChange) {
      onFormatsChange(next);
    }
    onFormatChange(next[0] ?? fmt);
  };

  const addOption = () => {
    const val = optionDraft.trim();
    if (!val) return;
    if (!options.includes(val)) {
      onOptionsChange([...options, val]);
    }
    setOptionDraft('');
  };

  const removeOption = (val: string) => {
    onOptionsChange(options.filter((o) => o !== val));
    if (followUpMap && onFollowUpMapChange) {
      const nextMap = { ...followUpMap };
      delete nextMap[val];
      onFollowUpMapChange(nextMap);
    }
  };

  /**
   * The lanes the flow splits into, and whether the root can split at all.
   *
   * Read off the root's live format rather than stored, so changing the answer
   * above redraws the branches under it: a flow rooted on Yes / No that is
   * switched to a rating has no branches left to offer, and the steps written
   * into them fall back to the trunk rather than vanishing.
   */
  const branchable = BRANCHABLE.includes(activeFormats[0] ?? responseFormat);
  const lanes = lanesOf(flowSteps, activeFormats[0] ?? responseFormat, options);

  /**
   * The two scales, under the formats rather than inside them.
   *
   * They are not formats and never were. A format is the shape of the answer
   * and you pick one — or, on a simple question, a few — whereas these are
   * pinned *to* whatever that answer turns out to be: a question can be spoken
   * and carry a mood. Sat in the middle of the format row, between "Text /
   * Voice" and "Rating (1-5)", they read as two more shapes of answer, and the
   * row asked one question in the middle of another.
   *
   * So they are their own block below it, and each wears the face it will
   * actually be answered by. The scales are five faces on the check-in — see
   * `FeelScale` — and a chip that says only "Mood Scale" makes the writer
   * choose a control they have to remember rather than one they can see.
   */
  /**
   * One scale, drawn as the row of faces it will actually be answered by.
   *
   * A chip reading "+ Mood Scale" asked the writer to pick a control from
   * memory. The scale is five faces on the check-in — see `FeelScale` — so the
   * builder shows those five faces, and the row *is* the switch: tap anywhere
   * on it to pin the scale to this question, tap again to take it off.
   *
   * The faces are inert as faces here. Nothing is being answered while a
   * question is being written, and a builder that let you pick a mood would be
   * recording today's rather than describing tomorrow's question.
   */
  const scaleRow = (
    on: boolean,
    toggle: (next: boolean) => void,
    name: string,
    faces: string[],
    words: string[],
  ) => (
    <Pressable
      onPress={() => toggle(!on)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${name} scale`}
      style={({ pressed }) => [
        aspectStyles.scaleCard,
        on && aspectStyles.scaleCardOn,
        pressed && styles.pressed,
      ]}
    >
      <View style={aspectStyles.scaleHead}>
        <Text style={[aspectStyles.scaleName, on && aspectStyles.scaleNameOn]} numberOfLines={1}>
          {on ? '✓ ' : '＋ '}{name}
        </Text>
        <Text style={aspectStyles.scaleEnds}>
          {words[0]} → {words[words.length - 1]}
        </Text>
      </View>
      <View style={aspectStyles.scaleFaces}>
        {faces.map((face, i) => (
          <Text key={i} style={[aspectStyles.scaleFace, !on && aspectStyles.scaleFaceOff]}>
            {face}
          </Text>
        ))}
      </View>
    </Pressable>
  );

  const scales = (
    <>
      <Text style={aspectStyles.subLabel}>ALSO PINNED TO THE ANSWER</Text>
      <View style={aspectStyles.scaleRowContainer}>
        {scaleRow(!!withEmotion, onEmotionToggle, 'Mood', MOOD_FACES, MOOD_WORDS)}
        {scaleRow(!!withEnergy, onEnergyToggle, 'Energy', ENERGY_FACES, ENERGY_WORDS)}
      </View>
    </>
  );

  /**
   * One answer format, in the multi-select row a simple question uses.
   *
   * A function rather than a list mapped over, because the row is not in list
   * order: the two scales sit in the middle of it, and threading them through
   * a `.map` meant either a marker entry in the array or the same chip written
   * out twice on either side of them.
   */
  const formatChip = (id: AskResponseFormat, label: string) => {
    const active = activeFormats.includes(id);
    return (
      <Pressable
        key={id}
        onPress={() => toggleFormat(id)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: active }}
        accessibilityLabel={`Answer format: ${label}`}
        style={[aspectStyles.chip, active && aspectStyles.chipActive]}
      >
        <Text style={[aspectStyles.chipText, active && aspectStyles.chipTextActive]}>
          {active ? '✓ ' : ''}{label}
        </Text>
      </Pressable>
    );
  };

  /** The same chip in the flow's row, where the choice is one of and not many. */
  const rootFormatChip = (id: AskResponseFormat, label: string) => {
    const active = (activeFormats[0] ?? responseFormat) === id;
    return (
      <Pressable
        key={id}
        onPress={() => {
          onFormatChange(id);
          onFormatsChange?.([id]);
        }}
        accessibilityRole="radio"
        accessibilityState={{ checked: active }}
        accessibilityLabel={`First answer: ${label}`}
        style={[aspectStyles.chip, active && aspectStyles.chipActive]}
      >
        <Text style={[aspectStyles.chipText, active && aspectStyles.chipTextActive]}>
          {label}
        </Text>
      </Pressable>
    );
  };

  /** A new step, filed into the branch whose `+` was tapped. */
  const addFlowStep = (condition: string) => {
    if (!onFlowStepsChange) return;
    const newStep: FlowStep = {
      id: Date.now().toString(),
      question: '',
      condition,
      responseFormat: 'text',
    };
    onFlowStepsChange([...flowSteps, newStep]);
    setActiveStepIndex(flowSteps.length);
  };

  const updateFlowStep = (index: number, patch: Partial<FlowStep>) => {
    if (!onFlowStepsChange) return;
    const next = flowSteps.map((step, i) => (i === index ? { ...step, ...patch } : step));
    onFlowStepsChange(next);
  };

  const removeFlowStep = (index: number) => {
    if (!onFlowStepsChange) return;
    onFlowStepsChange(flowSteps.filter((_, i) => i !== index));
    if (activeStepIndex >= index && activeStepIndex > 0) {
      setActiveStepIndex(activeStepIndex - 1);
    }
  };

  const moveFlowStep = (index: number, direction: 'up' | 'down') => {
    if (!onFlowStepsChange) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= flowSteps.length) return;
    const next = [...flowSteps];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    onFlowStepsChange(next);
    setActiveStepIndex(targetIndex);
  };

  const isYesNoActive = activeFormats.includes('yesno');
  const isChoiceActive = activeFormats.includes('choice');

  /**
   * The choices the question offers, and the field that writes one more.
   *
   * They wrap into the row of answer formats rather than opening a titled
   * block under it. Choosing Custom Choices used to push a whole second
   * section onto the page — its own heading, its own list, its own input row
   * — so the three words you wanted to type arrived below the fold, under a
   * title repeating the chip you had just pressed. The list belongs to that
   * chip, so it appears where the chip is.
   *
   * They are still plainly not formats: a format is a square-cornered chip you
   * choose between, a choice is a rounded pill you wrote and can take off
   * again, and the field that makes the next one sits at the end of them.
   *
   * Held here rather than written twice: the options belong to the root
   * question, not to either mode, and a flow branching on them needs the same
   * editor a simple question does.
   */
  const choiceChips = (
    <>
      {options.map((opt) => (
        <View key={opt} style={aspectStyles.optPill}>
          {/* The glyph, and the way to set one: the slot is the button. A
              choice with none shows a faint outline rather than nothing, or
              there would be no target to press and no hint that a face is
              even on offer. */}
          <Pressable
            onPress={() => setEmojiFor(emojiFor === opt ? null : opt)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityState={{ expanded: emojiFor === opt }}
            accessibilityLabel={
              optionEmoji?.[opt]
                ? `Change the icon on ${opt}`
                : `Put an icon on ${opt}`
            }
          >
            <Text
              style={[
                aspectStyles.optPillGlyph,
                !optionEmoji?.[opt] && aspectStyles.optPillGlyphEmpty,
              ]}
            >
              {optionEmoji?.[opt] || '☺'}
            </Text>
          </Pressable>
          <Text style={aspectStyles.optPillText}>{opt}</Text>
          <Pressable
            onPress={() => removeOption(opt)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Remove the choice ${opt}`}
          >
            <Text style={aspectStyles.optPillClose}> ✕</Text>
          </Pressable>
        </View>
      ))}
      <View
        style={[
          aspectStyles.addOptChip,
          activeFieldId === 'addOpt' && aspectStyles.addOptChipOn,
        ]}
      >
        <TextInput
          value={optionDraft}
          onChangeText={setOptionDraft}
          onFocus={() => setActiveFieldId('addOpt')}
          onBlur={() => setActiveFieldId(null)}
          placeholder="+ Add choice"
          placeholderTextColor={color.inkFaint}
          returnKeyType="done"
          blurOnSubmit={false}
          onSubmitEditing={addOption}
          accessibilityLabel="Add a choice option"
          style={aspectStyles.addOptField}
        />
        {/* Enter adds one, and so does this — the tick is for the keyboards
            that send Done rather than a newline, and for a thumb already on
            the chip. It is there only when there is something to add. */}
        {!!optionDraft.trim() && (
          <Pressable
            onPress={addOption}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Add this choice"
          >
            <Text style={aspectStyles.addOptTick}>✓</Text>
          </Pressable>
        )}
      </View>
    </>
  );

  /**
   * What a choice may be answered with, and how many of them.
   *
   * Below the pills rather than among them: these are two questions about the
   * set, and a control that belongs to the set has no business wrapping into
   * the middle of its members.
   *
   * The palette is a short list rather than the phone's own keyboard. A glyph
   * here is a label to be recognised at a glance in a check-in, not
   * self-expression — twenty that read clearly at pill size beat every emoji
   * there is, most of which are indistinguishable at fourteen points.
   */
  const choiceSettings = (
    <>
      {emojiFor !== null && (
        <View style={aspectStyles.emojiPalette}>
          <Text style={aspectStyles.subLabel}>AN ICON FOR “{emojiFor}”</Text>
          <View style={aspectStyles.emojiGrid}>
            {CHOICE_EMOJI.map((glyph) => {
              const on = optionEmoji?.[emojiFor] === glyph;
              return (
                <Pressable
                  key={glyph}
                  onPress={() => {
                    setOptionEmoji(emojiFor, on ? undefined : glyph);
                    setEmojiFor(null);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`Icon ${glyph} for ${emojiFor}`}
                  style={[aspectStyles.emojiCell, on && aspectStyles.emojiCellOn]}
                >
                  <Text style={aspectStyles.emojiCellText}>{glyph}</Text>
                </Pressable>
              );
            })}
            {/* The way back to no glyph at all, which has to be reachable:
                every other cell sets one, and a choice that should be plain
                words again would otherwise be stuck wearing a face. */}
            <Pressable
              onPress={() => {
                setOptionEmoji(emojiFor, undefined);
                setEmojiFor(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={`No icon on ${emojiFor}`}
              style={aspectStyles.emojiCell}
            >
              <Text style={aspectStyles.emojiNone}>none</Text>
            </Pressable>
          </View>
        </View>
      )}

      <Text style={aspectStyles.subLabel}>HOW MANY MAY BE PICKED</Text>
      <View style={aspectStyles.formatRow}>
        {([
          ['one', 'Just one'],
          ['many', 'Any that apply'],
        ] as const).map(([mode, label]) => {
          // Absent is `many`, which is what choices have always done — see
          // `Ask.choiceMode`. Reading it as anything else here would silently
          // narrow every question written before the setting existed.
          const on = (choiceMode ?? 'many') === mode;
          return (
            <Pressable
              key={mode}
              onPress={() => onChoiceModeChange?.(mode)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Answers may carry ${label.toLowerCase()}`}
              style={[aspectStyles.chip, on && aspectStyles.chipActive]}
            >
              <Text style={[aspectStyles.chipText, on && aspectStyles.chipTextActive]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );


  return (
    <View style={aspectStyles.section}>
      <Text style={aspectStyles.header}>
        {flowMode === 'flow' ? 'QUESTION FLOW' : 'ANSWER & ASPECTS'}
      </Text>

      {/* The switch between the two kinds is the dial that opened this form —
          Simple Question or Detailed Question — so it is not asked twice. It
          comes back only when editing a question that already exists, which is
          the one place the choice cannot be made at the door. */}
      {canChangeMode && (
        <View style={aspectStyles.modeSwitchRow}>
          <Pressable
            onPress={() => onFlowModeChange?.('simple')}
            accessibilityRole="radio"
            accessibilityState={{ checked: flowMode === 'simple' }}
            accessibilityLabel="Make this a simple question"
            style={[aspectStyles.modeBtn, flowMode === 'simple' && aspectStyles.modeBtnActive]}
          >
            <Text style={[aspectStyles.modeBtnText, flowMode === 'simple' && aspectStyles.modeBtnTextActive]}>
              💬 Simple
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onFlowModeChange?.('flow')}
            accessibilityRole="radio"
            accessibilityState={{ checked: flowMode === 'flow' }}
            accessibilityLabel="Make this a detailed question"
            style={[aspectStyles.modeBtn, flowMode === 'flow' && aspectStyles.modeBtnActive]}
          >
            <Text style={[aspectStyles.modeBtnText, flowMode === 'flow' && aspectStyles.modeBtnTextActive]}>
              🔀 Detailed
            </Text>
          </Pressable>
        </View>
      )}

      {!hasQuestion && (
        <Text style={aspectStyles.flowHelpText}>
          {flowMode === 'flow'
            ? // The box above is the name of the set on a detailed question,
              // so this cannot ask for the starting question — that is written
              // here, once there is a set for it to start.
              'Name the question above, and this is where its flow is written.'
            : 'Write the question above, and this asks how it is answered.'}
        </Text>
      )}

      {/* MODE 1: Simple Question */}
      {hasQuestion && flowMode === 'simple' && (
        <>
          {/* Multi-Select Answer Format (No Icons) */}
          <Text style={aspectStyles.subLabel}>ANSWER FORMATS (CAN SELECT MULTIPLE)</Text>
          {/* One line that slides, rather than a block that wraps.

              Four formats and the choices they open wrapped onto three or four
              rows, and a wrapped row of chips has no shape: which line a chip
              lands on depends on how many words the one before it had, so the
              row read differently on every question. One sliding line always
              starts in the same place and always runs the same way — the same
              rail the categories and tags above it use, so the whole form is
              read with one gesture.

              The same order as the flow's row below, for the same reasons —
              they are the same chips, and a form that lists them one way here
              and another way there makes you read the row twice. */}
          <FilterRail>
            {formatChip('text', 'Text / Voice')}
            {formatChip('rating', 'Rating (1–5)')}
            {formatChip('yesno', 'Yes / No')}
            {formatChip('choice', 'Custom Choices')}
            {(isChoiceActive || options.length > 0) && choiceChips}
          </FilterRail>

          {/* What the choices are answered with, and how many. Only where
              there are choices for it to be about. */}
          {(isChoiceActive || options.length > 0) && choiceSettings}

          {scales}

          {/* Follow-up Branching Questions for Yes / No */}
          {isYesNoActive && (
            <View style={aspectStyles.branchSection}>
              <Text style={aspectStyles.subLabel}>FOLLOW-UP QUESTIONS FOR YES / NO</Text>
              <View style={[aspectStyles.branchField, activeFieldId === 'yes' && aspectStyles.branchFieldActive]}>
                <Text style={aspectStyles.branchLabel}>If answer is YES, ask:</Text>
                <TextInput
                  value={followUpYes ?? ''}
                  onChangeText={(val) => onFollowUpYesChange?.(val)}
                  onFocus={() => setActiveFieldId('yes')}
                  onBlur={() => setActiveFieldId(null)}
                  placeholder="e.g. How did it go? Write down or record..."
                  placeholderTextColor={color.inkFaint}
                  style={[aspectStyles.branchInput, activeFieldId === 'yes' && aspectStyles.branchInputActive]}
                />
              </View>
              <View style={[aspectStyles.branchField, activeFieldId === 'no' && aspectStyles.branchFieldActive]}>
                <Text style={aspectStyles.branchLabel}>If answer is NO, ask:</Text>
                <TextInput
                  value={followUpNo ?? ''}
                  onChangeText={(val) => onFollowUpNoChange?.(val)}
                  onFocus={() => setActiveFieldId('no')}
                  onBlur={() => setActiveFieldId(null)}
                  placeholder="e.g. Why not? What got in the way?"
                  placeholderTextColor={color.inkFaint}
                  style={[aspectStyles.branchInput, activeFieldId === 'no' && aspectStyles.branchInputActive]}
                />
              </View>
            </View>
          )}

          {/* What each choice leads on to, which is a question about the
              choices rather than one of them, so it stays a block of its own
              below — the chips themselves are up in the row of formats. */}
          {options.length > 0 && onFollowUpMapChange && (
                <View style={aspectStyles.optionBranchSection}>
                  <Text style={aspectStyles.subLabel}>FOLLOW-UP QUESTION PER CHOICE OPTION (OPTIONAL)</Text>
                  {options.map((opt) => {
                    const fieldKey = `opt_${opt}`;
                    const isFocused = activeFieldId === fieldKey;
                    return (
                      <View key={opt} style={[aspectStyles.branchField, isFocused && aspectStyles.branchFieldActive]}>
                        <Text style={aspectStyles.branchLabel}>If "{opt}" selected, ask:</Text>
                        <TextInput
                          value={followUpMap?.[opt] ?? ''}
                          onChangeText={(text) =>
                            onFollowUpMapChange({
                              ...(followUpMap ?? {}),
                              [opt]: text,
                            })
                          }
                          onFocus={() => setActiveFieldId(fieldKey)}
                          onBlur={() => setActiveFieldId(null)}
                          placeholder={`e.g. Details about ${opt}...`}
                          placeholderTextColor={color.inkFaint}
                          style={[aspectStyles.branchInput, isFocused && aspectStyles.branchInputActive]}
                        />
                      </View>
                    );
                  })}
                </View>
          )}
        </>
      )}

      {/* MODE 2: Question Flow, drawn as the branches it is */}
      {hasQuestion && flowMode === 'flow' && (
        <View style={aspectStyles.flowBuilderContainer}>
          {/* The first thing actually asked, at the head of the set it starts.
              It lived in the box at the top of the form, which also had to be
              the name the journal lists this under — so the writer picked one
              and lost the other. Here it sits above the format that reads it
              and the branches that read that, which is the order the flow
              runs in and the order it is now written in. */}
          <Text style={aspectStyles.subLabel}>STARTING QUESTION</Text>
          <TextInput
            value={startQuestion}
            onChangeText={(text) => onStartQuestionChange?.(text)}
            onFocus={() => setActiveFieldId('start')}
            onBlur={() => setActiveFieldId(null)}
            placeholder="e.g. How was your work today?"
            placeholderTextColor={color.inkFaint}
            accessibilityLabel="The question this flow starts with"
            multiline
            style={[
              aspectStyles.startInput,
              activeFieldId === 'start' && aspectStyles.branchInputActive,
            ]}
          />
          {/* Said once, where it can be acted on. A blank box with a label
              over it does not explain that the question above it is a name,
              and this is the moment that matters — the reader is looking at
              the field that is missing. */}
          {!startQuestion.trim() && (
            <Text style={aspectStyles.flowHelpText}>
              Without this the question arrives under its name. Write what you
              want to be asked.
            </Text>
          )}

          {/* The root's own format, single-select here where it is multi in a
              simple question: this is the answer the branches read, and a root
              that took Yes / No *and* a rating would leave "if they say yes"
              meaning two things. */}
          <Text style={aspectStyles.subLabel}>HOW THE STARTING QUESTION IS ANSWERED</Text>
          {/* The order is the order they are reached for. Words first, because
              most questions want words; the two scales next, which are asked
              alongside an answer rather than instead of one; then the three
              that shape the answer into something countable, ending on the two
              that can be branched from. Custom Choices is last of them so the
              chip and the choices it opens are side by side rather than a row
              apart. */}
          {/* One sliding line, as above — see the note on the simple row. */}
          <FilterRail>
            {rootFormatChip('text', 'Text / Voice')}
            {rootFormatChip('rating', 'Rating (1-5)')}
            {rootFormatChip('yesno', 'Yes / No')}
            {rootFormatChip('choice', 'Custom Choices')}
            {(isChoiceActive || options.length > 0) && choiceChips}
          </FilterRail>

          {(isChoiceActive || options.length > 0) && choiceSettings}

          {scales}

          {branchable ? (
            <Text style={aspectStyles.flowHelpText}>
              The answer above decides what gets asked next. Put a follow-up under a
              branch and it is only asked when the answer went that way.
            </Text>
          ) : (
            <Text style={aspectStyles.flowWarnText}>
              Set the answer format to Yes / No or Custom Choices to branch on the
              answer. Until then everything here is asked in order.
            </Text>
          )}

          {lanes.map((lane, laneNumber) => {
            // A branch nobody has written into is still worth drawing: it is
            // where the answer goes, and an empty one is the invitation.
            const isTrunk = lane.id === 'always';
            /**
             * The branch's number, and the stem every question under it counts
             * from — 1.0 heading 1.1, 1.2, and so on.
             *
             * The flow was drawn as indentation and box-drawing characters,
             * which says "this is nested" and nothing else: two questions three
             * branches apart looked alike, neither could be referred to out
             * loud, and the trunk and its branches were the same object at two
             * margins. A number says where you are, what order it runs in, and
             * which branch owns it, in four characters.
             */
            const stem = laneNumber + 1;
            return (
              <View
                key={lane.id}
                accessibilityLabel={lane.label}
                style={[aspectStyles.flowLane, !isTrunk && aspectStyles.flowLaneBranch]}
              >
                <View style={aspectStyles.flowLaneHead}>
                  <Text
                    style={[
                      aspectStyles.flowNumber,
                      aspectStyles.flowLaneNumber,
                      !isTrunk && aspectStyles.flowNumberBranch,
                    ]}
                  >
                    {stem}.0
                  </Text>
                  <Text style={[aspectStyles.flowLaneLabel, !isTrunk && aspectStyles.flowLaneLabelBranch]}>
                    {lane.label}
                  </Text>
                  <Text style={aspectStyles.flowLaneCount}>
                    {lane.steps.length === 0
                      ? 'nothing yet'
                      : `${lane.steps.length} follow-up${lane.steps.length === 1 ? '' : 's'}`}
                  </Text>
                </View>

                {lane.steps.map(({ step, index }, position) => {
                  const isActive = activeStepIndex === index;
                  return (
                    <Pressable
                      key={step.id || String(index)}
                      onPress={() => setActiveStepIndex(index)}
                      accessibilityLabel={`Follow-up ${stem}.${position + 1}, ${lane.label}`}
                      style={[
                        aspectStyles.flowStepCard,
                        isActive ? aspectStyles.flowStepCardActive : aspectStyles.flowStepCardDimmed,
                      ]}
                    >
                      <View style={aspectStyles.flowStepHeader}>
                        <View style={aspectStyles.flowStepTitleRow}>
                          {/* The number carries its branch, so a question can
                              be named — "the one under 2.1" — without anybody
                              having to describe where it sits. */}
                          <Text
                            style={[
                              aspectStyles.flowNumber,
                              !isTrunk && aspectStyles.flowNumberBranch,
                              isActive && aspectStyles.flowNumberActive,
                            ]}
                          >
                            {stem}.{position + 1}
                          </Text>
                          <Text
                            style={[aspectStyles.flowStepTitle, isActive && aspectStyles.flowStepTitleActive]}
                            numberOfLines={1}
                          >
                            {step.question.trim() || 'Untitled follow-up'}
                          </Text>
                        </View>
                        <View style={aspectStyles.flowStepControls}>
                          {position > 0 && (
                            <Pressable
                              onPress={() => moveFlowStep(index, 'up')}
                              accessibilityLabel={`Move ${stem}.${position + 1} earlier`}
                              hitSlop={6}
                            >
                              <Text style={aspectStyles.flowMoveBtn}>▲</Text>
                            </Pressable>
                          )}
                          {position < lane.steps.length - 1 && (
                            <Pressable
                              onPress={() => moveFlowStep(index, 'down')}
                              accessibilityLabel={`Move ${stem}.${position + 1} later`}
                              hitSlop={6}
                            >
                              <Text style={aspectStyles.flowMoveBtn}>▼</Text>
                            </Pressable>
                          )}
                          <Pressable
                            onPress={() => removeFlowStep(index)}
                            accessibilityLabel={`Remove ${stem}.${position + 1}`}
                            hitSlop={6}
                          >
                            <Text style={aspectStyles.flowRemoveBtn}>✕</Text>
                          </Pressable>
                        </View>
                      </View>

                      {/* Named, on the step in hand. A follow-up is two
                          decisions — what is asked, and what may be said back
                          — and only the second of them was labelled, which
                          left the field above it looking like the heading's
                          own text box rather than the question itself. On the
                          active step only, for the same reason the format row
                          is: a label over every closed step is the builder
                          repeating itself down the page. */}
                      {isActive && <Text style={aspectStyles.subLabel}>QUESTION ASK</Text>}
                      <TextInput
                        value={step.question}
                        onChangeText={(text) => updateFlowStep(index, { question: text })}
                        onFocus={() => setActiveStepIndex(index)}
                        placeholder="e.g. How did it go?"
                        placeholderTextColor={color.inkFaint}
                        accessibilityLabel={`Follow-up ${stem}.${position + 1} wording`}
                        style={[aspectStyles.branchInput, isActive && aspectStyles.branchInputActive]}
                      />

                      {/* Only on the step in hand. Three format rows stacked
                          under one another is the builder shouting; the one
                          being edited is the only one whose format is being
                          decided. */}
                      {isActive && (
                        <>
                          <Text style={aspectStyles.subLabel}>TYPE OF RESPONSE</Text>
                          <View style={aspectStyles.formatRow}>
                            {[
                              { id: 'text', label: 'Text / Voice' },
                              { id: 'yesno', label: 'Yes / No' },
                              { id: 'rating', label: 'Rating (1–5)' },
                            ].map((fmt) => {
                              const active = (step.responseFormat ?? 'text') === fmt.id;
                              return (
                                <Pressable
                                  key={fmt.id}
                                  onPress={() =>
                                    updateFlowStep(index, {
                                      responseFormat: fmt.id as AskResponseFormat,
                                    })
                                  }
                                  style={[aspectStyles.chip, active && aspectStyles.chipActive]}
                                >
                                  <Text
                                    style={[aspectStyles.chipText, active && aspectStyles.chipTextActive]}
                                  >
                                    {fmt.label}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>

                          {/* Moving a step between branches is the one edit
                              the lanes cannot express by dragging, so it stays
                              a choice on the step itself. */}
                          {lanes.length > 1 && (
                            <>
                              <Text style={aspectStyles.subLabel}>ASK THIS WHEN</Text>
                              <View style={aspectStyles.conditionRow}>
                                {lanes.map((target) => {
                                  const active = target.id === lane.id;
                                  return (
                                    <Pressable
                                      key={target.id}
                                      onPress={() => updateFlowStep(index, { condition: target.id })}
                                      accessibilityLabel={`Move to ${target.label}`}
                                      style={[
                                        aspectStyles.condChip,
                                        active && aspectStyles.condChipActive,
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          aspectStyles.condChipText,
                                          active && aspectStyles.condChipTextActive,
                                        ]}
                                      >
                                        {target.label}
                                      </Text>
                                    </Pressable>
                                  );
                                })}
                              </View>
                            </>
                          )}
                        </>
                      )}
                    </Pressable>
                  );
                })}

                {/* Solid, and inside the branch's own card: it belongs to
                    this branch rather than to the flow, and a dashed outline at
                    every level made the two reads identical. Named with the
                    number it is about to create, so what the button does is the
                    same fact the row above it is already showing. */}
                <Pressable
                  onPress={() => addFlowStep(lane.id)}
                  accessibilityLabel={`Add a follow-up to ${lane.label}`}
                  style={({ pressed }) => [aspectStyles.addStepBtn, pressed && styles.pressed]}
                >
                  <Text style={aspectStyles.addStepBtnText}>
                    + Add follow-up {stem}.{lane.steps.length + 1}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

    </View>
  );
}

const aspectStyles = StyleSheet.create({
  section: { marginTop: 12, gap: 8 },
  header: { ...type.eyebrow, fontSize: 10, color: color.ink },
  subLabel: { ...type.eyebrow, fontSize: 9, color: color.ink, marginTop: 6 },
  
  modeSwitchRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    alignItems: 'center',
    backgroundColor: color.surface,
  },
  modeBtnActive: {
    borderColor: color.primary,
    backgroundColor: color.primaryFixed,
  },
  modeBtnText: { ...type.small, fontSize: 11, color: color.ink },
  modeBtnTextActive: { color: color.primaryInk, fontFamily: font.semibold },

  formatRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },

  /**
   * A scale, drawn as the thing it is rather than named as a setting.
   *
   * Wider than a chip because it holds a row of five faces, and its own card
   * because two of them stacked read as two scales rather than as a wrapped
   * row of options — which is exactly the confusion that put them among the
   * answer formats in the first place.
   */
  scaleRowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  scaleCard: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
  scaleCardOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  scaleHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  scaleName: { ...type.small, fontSize: 12, color: color.ink, fontFamily: font.medium },
  scaleNameOn: { color: color.primaryInk, fontFamily: font.semibold },
  scaleEnds: { ...type.small, fontSize: 10, color: color.inkFaint },
  scaleFaces: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6 },
  scaleFace: { fontSize: 20 },
  /** Off, the scale is still legible as a scale — just not attached. */
  scaleFaceOff: { opacity: 0.4 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
  chipActive: {
    borderColor: color.primary,
    backgroundColor: color.primaryFixed,
  },
  chipText: { ...type.small, fontSize: 12, color: color.ink },
  chipTextActive: { color: color.primaryInk, fontFamily: font.semibold },

  branchSection: { gap: 6, marginTop: 4, padding: 8, borderRadius: radius.sm, backgroundColor: color.surface },
  branchField: { gap: 2, opacity: 0.9 },
  branchFieldActive: { opacity: 1 },
  branchLabel: { ...type.small, fontSize: 11, color: color.ink, fontFamily: font.medium },
  branchInput: {
    ...type.body,
    fontSize: 12,
    color: color.ink,
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  /**
   * Taller and plainer than a follow-up's field, because it is not one.
   * It is the question the whole set opens with, and it reads as the top of
   * the flow rather than as the first of a list of equals.
   */
  startInput: {
    ...type.body,
    fontSize: 14,
    color: color.ink,
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 44,
    textAlignVertical: 'top',
  },
  branchInputActive: {
    borderColor: color.primary,
  },

  aspectToggleRow: { flexDirection: 'row', gap: 8 },
  aspectBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    alignItems: 'center',
    backgroundColor: color.surface,
  },
  aspectBtnActive: {
    borderColor: color.primary,
    backgroundColor: color.primaryFixed,
  },
  aspectBtnText: { ...type.small, fontSize: 12, color: color.ink },
  aspectBtnTextActive: { color: color.primaryInk, fontFamily: font.semibold },

  optPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: color.primaryFixed,
    borderWidth: hairline.borderWidth,
    borderColor: color.primary,
  },
  optPillText: { ...type.small, fontSize: 12, color: color.primaryInk, fontFamily: font.semibold },
  optPillClose: { fontSize: 12, color: color.primaryInk, fontFamily: font.bold },
  /**
   * The glyph on a choice, and the slot where one would go.
   *
   * The empty state is a faint outline face rather than nothing at all: a slot
   * with nothing in it has no target to press and gives no hint that a glyph
   * is on offer, which is how a feature ships and is never found.
   */
  optPillGlyph: { fontSize: 13 },
  optPillGlyphEmpty: { opacity: 0.35 },

  /** The short list of glyphs, opened by the slot on one choice. */
  emojiPalette: {
    gap: 6,
    marginTop: 6,
    padding: 8,
    borderRadius: radius.sm,
    backgroundColor: color.surface,
  },
  emojiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  emojiCell: {
    minWidth: 34,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    alignItems: 'center',
  },
  emojiCellOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  emojiCellText: { fontSize: 17 },
  emojiNone: { ...type.small, fontSize: 11, color: color.inkSoft },

  /**
   * The field that writes the next choice, sitting in the row with the ones
   * already written.
   *
   * Shaped like the pill it produces — same height, same full radius — so the
   * end of the row reads as "and one more", not as a form control that
   * wandered into a row of chips. Open at the edge rather than filled: what is
   * in the list is a fill of the accent, and an empty field is not in the list
   * yet.
   *
   * A width of its own, because a `TextInput` in a wrapping row has none: it
   * would collapse to its own text and a placeholder would arrive clipped to
   * three characters.
   */
  addOptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 1,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    minWidth: 128,
  },
  addOptChipOn: { borderColor: color.primary, borderWidth: 1.5 },
  addOptField: {
    ...type.small,
    fontSize: 12,
    color: color.ink,
    flex: 1,
    minWidth: 0,
    paddingVertical: 4,
  },
  addOptTick: { ...type.small, fontSize: 13, fontFamily: font.bold, color: color.primaryInk },
  optionBranchSection: { marginTop: 6, gap: 6 },

  // Flow Builder Styles
  flowBuilderContainer: { marginTop: 6, gap: 10 },
  flowHelpText: { ...type.small, fontSize: 11, color: color.ink, fontStyle: 'italic' },
  // Said in the warning colour, because a flow whose root cannot branch is a
  // flow whose branches are not going to appear however long you look.
  flowWarnText: { ...type.small, fontSize: 11, color: color.danger, fontStyle: 'italic' },

  /**
   * One branch of the flow, as the thing that houses its questions.
   *
   * It was a margin and a box-drawing character — the trunk flush, the
   * branches indented off it with `└─`. That draws the shape and nothing else:
   * on a phone the indent is a few points, the questions inside a branch and
   * the questions outside it are the same card at two margins, and there is
   * nothing to point at when you want to talk about one of them.
   *
   * A branch is a container now, with a number on it and its questions inside
   * its own edge. Which of them a question belongs to is the box it is drawn
   * in, not how far in from the left it starts.
   */
  flowLane: {
    gap: 8,
    marginTop: 10,
    padding: 10,
    borderRadius: radius.lg,
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  /** A branch is the conditional half, so it wears the accent its number does. */
  flowLaneBranch: { borderColor: color.primaryFixed, backgroundColor: color.primarySoft },
  flowLaneHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flowLaneLabel: {
    ...type.eyebrow,
    fontSize: 10,
    color: color.ink,
    letterSpacing: 0.6,
    flexShrink: 1,
  },
  flowLaneLabelBranch: { color: color.primaryInk },
  flowLaneCount: { ...type.small, fontSize: 10, color: color.inkSoft, flex: 1, textAlign: 'right' },

  /**
   * The number, on a branch and on every question under it.
   *
   * Tabular figures and a fixed weight so a column of them lines up: 1.10 sits
   * under 1.9 rather than half a character to the right of it, which is the
   * whole reason to number something rather than bullet it.
   */
  flowNumber: {
    ...type.small,
    fontSize: 11,
    fontFamily: font.bold,
    color: color.inkSoft,
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.2,
  },
  flowLaneNumber: { fontSize: 12, color: color.ink },
  flowNumberBranch: { color: color.primary },
  flowNumberActive: { color: color.primaryInk },

  /**
   * One question in the flow.
   *
   * The border is 1.5 in every state and only its colour changes. It used to
   * thicken from a hairline when the step was picked, which moved the card's
   * ten points of padding — and so its title, its field and its chips — a
   * point inward, and left the cards either side of it edged differently to
   * the one in hand.
   */
  flowStepCard: {
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    borderWidth: 1.5,
    borderColor: color.line,
    gap: 6,
  },
  flowStepCardActive: {
    borderColor: color.primary,
    backgroundColor: color.card,
    opacity: 1,
  },
  flowStepCardDimmed: {
    borderColor: color.line,
    // Dimmed rather than hidden, and barely: the point of numbering the list is
    // being able to find your place in it while you are editing somewhere else,
    // and at 0.6 the questions you were not on were grey on grey.
    opacity: 0.9,
  },
  flowStepHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  flowStepTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  flowStepTitle: {
    ...type.small,
    fontSize: 12,
    fontFamily: font.semibold,
    color: color.ink,
    flexShrink: 1,
  },
  flowStepTitleActive: { color: color.ink },
  flowStepControls: { flexDirection: 'row', gap: 6, alignItems: 'center', flexShrink: 0 },
  flowMoveBtn: { fontSize: 12, color: color.inkSoft, paddingHorizontal: 3 },
  flowRemoveBtn: { ...type.small, fontSize: 12, color: color.inkSoft },

  /**
   * Wrapping, like every other row of chips on this form.
   *
   * A flow branching on Yes / No has three lanes to move a step between, and
   * three of these do not fit across a card. Without this the third was drawn
   * past the card's right edge and clipped — a control you could see half of
   * and could not press.
   */
  conditionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  condChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  condChipActive: {
    borderColor: color.primary,
    backgroundColor: color.primaryFixed,
  },
  condChipText: { ...type.small, fontSize: 11, color: color.ink },
  condChipTextActive: { color: color.primaryInk, fontFamily: font.semibold },

  /**
   * The branch's own action, inside the branch.
   *
   * Solid rather than dashed. A dashed outline reads as "there could be
   * something here", which is right for the one place that adds a whole new
   * thing and wrong for the button that fills in the branch you are already
   * standing in — drawn the same way, the two said the same thing at two
   * levels and neither said which level it was.
   */
  addStepBtn: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    // The same 1.5 the step cards above it carry, in its own fill so nothing
    // is drawn: the button and the cards are the branch's column, and a
    // hairline here put its edge a point outside theirs.
    borderWidth: 1.5,
    borderColor: color.primaryFixed,
    alignItems: 'center',
    backgroundColor: color.primaryFixed,
  },
  addStepBtnText: { ...type.button, fontSize: 12, color: color.primaryInk },
});
