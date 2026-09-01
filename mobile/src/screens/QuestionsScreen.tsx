import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Rule } from '../components/primitives';
import { FilingPicker } from '../components/FilingPicker';
import { FilterRail } from '../components/FilterRail';
import { DayPicker } from '../components/DayPicker';
import { ScreenHeader } from '../components/ScreenHeader';
import { SpeedDialFAB } from '../components/SpeedDialFAB';
import { ThreeDotsMenu } from '../components/ThreeDotsMenu';
import { Select } from '../components/Select';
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
  anchorExists,
  anchorOptions,
  askTime,
  offsetLabel,
  relationLabel,
} from '../lib/asks';
import { dayKey, fromMinutes, minutesOfDay } from '../lib/date';
import { questionCounts } from '../lib/tagUse';
import { triggerLive } from '../lib/triggers';
import { routineSilences, silencingIds } from '../lib/prompts';
import {
  REMINDERS_SUPPORTED,
  disableAll,
  ensurePermission,
  resyncAll,
  syncAsks,
  syncTriggers,
} from '../notify';
import { actions, getState, useStore } from '../store';
import { color, font, hairline, nav, radius, type } from '../theme';
import {
  MAX_REMINDER_LABEL,
  TAG_COLORS,
  TYPE_LABEL,
  categoriesOf,
  daysLabel,
  type Ask,
  type AskAnchor,
  type AskResponseFormat,
  type EntryType,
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

function offeredTags(tags: Tag[]): Tag[] {
  const categories = categoriesOf(tags);
  return tags.filter((tag) => !categories.some((c) => c.id === tag.id));
}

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
  time: string;
  kind: EntryType;
  anchor: AskAnchor | null;
  days: number[] | undefined;
  tagIds: string[];
  triggerIds: string[];
  categoryId: string | undefined;
  chosenPlaceId: string | undefined;
  chosenRoutineId: string | undefined;
  raisedBy: 'time' | 'routine' | 'place';
  responseFormat: AskResponseFormat;
  withEmotion: boolean;
  withEnergy: boolean;
  customOptions: string[];
  asking: 'time' | 'place';
  where: PlaceWhen;
  placeOn: 'arrive' | 'leave';
  advanced: boolean;
  /** Kept too: coming back to a closed form loses the draft just as well. */
  composing: boolean;
};

const blankComposer = (): Composer => ({
  draft: '',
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
  withEmotion: false,
  withEnergy: false,
  customOptions: [],
  asking: 'time',
  where: emptyPlaceWhen(),
  placeOn: 'arrive',
  advanced: false,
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
  const [raisedBy, setRaisedBy] = React.useState<'time' | 'routine' | 'place'>(() => kept.raisedBy);

  const pickRaisedBy = (next: 'time' | 'routine' | 'place') => {
    setRaisedBy(next);
    if (next !== 'time') setTriggerIds([]);
    if (next !== 'routine') setChosenRoutineId(undefined);
    if (next !== 'place') setChosenPlaceId(undefined);
  };

  // Aspect & format state for new questions
  const [responseFormat, setResponseFormat] = React.useState<AskResponseFormat>(() => kept.responseFormat);
  const [withEmotion, setWithEmotion] = React.useState(() => kept.withEmotion);
  const [withEnergy, setWithEnergy] = React.useState(() => kept.withEnergy);
  const [customOptions, setCustomOptions] = React.useState<string[]>(() => kept.customOptions);

  const [asking, setAsking] = React.useState<'time' | 'place'>(() => kept.asking);
  const [where, setWhere] = React.useState<PlaceWhen>(() => kept.where);
  /**
   * Which crossing of the chosen place raises the question.
   *
   * Lives beside `chosenPlaceId` rather than inside `where`: the RAISED BY
   * path and the WHEN TO ASK path are two different ways into the same fence,
   * and picking a place in the first one hides the second entirely — so the
   * arrive/leave choice had nowhere to be made and the flow quietly assumed
   * "arrive". It is asked here now, next to the place it applies to.
   */
  const [placeOn, setPlaceOn] = React.useState<'arrive' | 'leave'>(() => kept.placeOn);
  const [advanced, setAdvanced] = React.useState(() => kept.advanced);
  const [composing, setComposing] = React.useState(() => kept.composing);

  // Snapshot the form on every render, rather than from an effect.
  //
  // An effect's timing is not ours to control: it can still be pending when
  // the screen is torn down, and it then lands *after* whoever cleared the
  // draft did so — resurrecting a question that was saved or signed out of.
  // Assigning here keeps the cache exactly as current as what is on screen.
  // It is a pure snapshot of values already computed, so a render React
  // discards costs nothing and the next one overwrites it.
  kept = {
    draft,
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
    withEmotion,
    withEnergy,
    customOptions,
    asking,
    where,
    placeOn,
    advanced,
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
  const [filing, setFiling] = React.useState(false);
  const [editingChipId, setEditingChipId] = React.useState<string | null>(null);
  const [editingChipDraft, setEditingChipDraft] = React.useState('');
  const [confirmingChipDelete, setConfirmingChipDelete] = React.useState(false);

  const toggleExpand = React.useCallback((id: string) => {
    setExpandedId((current) => (current === id ? null : id));
  }, []);

  const categories = React.useMemo(() => categoriesOf(state.tags), [state.tags]);
  /** How many questions each chip is on — see `questionCounts`. */
  const counts = React.useMemo(() => questionCounts(state), [state]);

  const createCategory = (label: string) =>
    actions.addTag(label, 'box', TAG_COLORS[categories.length % TAG_COLORS.length]);

  /**
   * A tag made mid-sentence, filed where the picker was told to file it.
   *
   * `parentId` is passed straight through, undefined included: `TagRow` asks
   * for a category before it will make one, so undefined here means the user
   * chose None rather than that nobody looked. It used to fall back to the
   * form's own category and then to the first category in the list, which
   * filed tags under headings nobody picked.
   */
  const createTag = (label: string, parentId?: string) =>
    actions.addTag(
      label,
      'tag',
      TAG_COLORS[(state.tags.length + 1) % TAG_COLORS.length],
      parentId,
    );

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

  const toggleTrigger = (triggerId: string) =>
    setTriggerIds((current) =>
      current.includes(triggerId)
        ? current.filter((t) => t !== triggerId)
        : [...current, triggerId],
    );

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
  const raised = triggerIds.length > 0 || (raisedBy === 'place' && !!chosenPlaceId);

  /** Every tag, minus the categories, the chosen heading's own first. */
  const offered = React.useMemo(
    () => offeredTags(state.tags),
    [state.tags],
  );

  const options = React.useMemo(() => anchorOptions(state), [state]);
  const anchored = anchor
    ? options.find((o) => o.kind === anchor.kind && o.ref === anchor.ref)
    : undefined;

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
    () => categories.map((cat) => ({ id: cat.id, label: cat.label, icon: '📁' })),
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
    const childTags = offeredTags(state.tags);
    const underCategory = categories.some((c) => c.id === selectedCategory);
    const shown = underCategory
      ? childTags.filter((tag) => tag.parentId === selectedCategory)
      : childTags;
    return shown.map((tag) => ({ id: tag.id, label: `🏷️ ${tag.label}` }));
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
      if (opt) parts.push(opt.label);
    }
    if (selectedTag !== 'all') {
      const opt = availableTagOptions.find((o) => o.id === selectedTag);
      // The strip prefixes tags with a glyph for the chip; the sentence wants
      // the word on its own.
      if (opt) parts.push(opt.label.replace(/^\S*\s+/, ''));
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
    ].filter(Boolean);
    return words.length > 0 ? words.join(' · ') : undefined;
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
  }, []);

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
  const ready =
    !!draft.trim() &&
    (raised ||
      (asking === 'place'
        ? placeReady(state.places, where) && where.radius !== null
        : !!anchored || time !== ''));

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
        responseFormat,
        withEmotion,
        withEnergy,
        options: customOptions,
      },
    );
    if (days) actions.updateAsk(made.id, { days });
    if (tagIds.length > 0) actions.updateAsk(made.id, { tagIds });
    if (categoryId) actions.updateAsk(made.id, { categoryId });
    if (chosenPlaceId) actions.updateAsk(made.id, { placeId: chosenPlaceId });
    if (chosenRoutineId) actions.updateAsk(made.id, { routineId: chosenRoutineId });
    for (const triggerId of triggerIds) actions.toggleAskOnTrigger(triggerId, made.id);

    /**
     * The fence, from whichever of the two paths described one.
     *
     * RAISED BY → By place used to stamp `ask.placeId` and stop there, which
     * files the question against a place but builds nothing that can fire:
     * geofencing runs off triggers, not off that field, so a question "raised
     * by" a place was never actually raised by it. Now that the crossing is
     * asked for, the path builds the trigger the answer implies. `after` stays
     * at the shared default — one number this screen does not ask for.
     */
    const fenceWhen: PlaceWhen | null = atPlace
      ? where
      : raisedBy === 'place' && chosenPlaceId
        ? { ...emptyPlaceWhen(chosenPlaceId), on: placeOn }
        : null;

    // The distance was typed against the place, so it belongs to the place.
    // Writing it before the trigger is built means the fence is registered at
    // the size that was actually asked for.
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
    setAnchor(null);
    setDays(undefined);
    setTagIds([]);
    setTriggerIds([]);
    setChosenPlaceId(undefined);
    setPlaceOn('arrive');
    setChosenRoutineId(undefined);
    setRaisedBy('time');
    setResponseFormat('text');
    setWithEmotion(false);
    setWithEnergy(false);
    setCustomOptions([]);
    setAsking('time');
    setWhere(emptyPlaceWhen());
    setComposing(false);
    // The category is deliberately kept. Questions arrive in runs — three
    // about the body, then four about work — and re-picking the same heading
    // for each of them is the app making you say something it already knows.

    if (!REMINDERS_SUPPORTED) {
      toast('Saved. Notifications need the phone app; the check-in will still ask.');
      reschedule();
      return;
    }
    if (!(await ensurePermission())) {
      toast('Saved, but notifications are off for this app.');
      return;
    }
    reschedule();
    toast(
      built
        ? `Asking ${placeLine(state.places, fenceWhen!)?.toLowerCase()} — saved as “${built.label}”.`
        : anchored
          ? `Asking ${relationLabel(anchor?.offset ?? 0, anchored.label)} — ${firesAt} today.`
          : `Asking at ${firesAt}, daily.`,
    );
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

  const speedDialActions = React.useMemo(
    () => [
      {
        key: 'question',
        label: 'Add New Question',
        emoji: '❓',
        onPress: () => setComposing(true),
      },
      {
        key: 'tags',
        label: 'Manage Tags & Categories',
        emoji: '🏷️',
        onPress: () => setShowAllTags(true),
      },
      {
        key: 'routines',
        label: 'Manage Triggers & Places',
        emoji: '🔄',
        onPress: () => onOpenTriggers?.(),
      },
    ],
    [onOpenTriggers],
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
                  <Pressable
                    onPress={() => {
                      setCreatingCategoryInFilter((open) => !open);
                      setManagingCategories(false);
                      closeChipEditor();
                    }}
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.iconChip,
                      styles.iconChipNew,
                      creatingCategoryInFilter && styles.iconChipOn,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: creatingCategoryInFilter }}
                    accessibilityLabel="Add new category"
                  >
                    <Text
                      style={[
                        styles.iconChipText,
                        creatingCategoryInFilter && styles.iconChipTextOn,
                      ]}
                    >
                      {creatingCategoryInFilter ? '−' : '+'}
                    </Text>
                  </Pressable>

                  {/* Renaming is a mode, and a mode needs a way out you can
                      see — a Done behind a menu is a door that locks from the
                      inside. So the menu starts it and this ends it. */}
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

              {managingCategories && (
                <Text style={styles.manageHint}>
                  Tap a category of your own to rename or delete it. The rest are built in.
                </Text>
              )}

              <FilterRail>
                {categoryOptions.length === 0 && (
                  <Text style={styles.stripEmpty}>No categories yet — make one with +</Text>
                )}

                {categoryOptions.map((opt) => {
                  const active = selectedCategory === opt.id;
                  const managing = managingCategories;
                  const editing = managing && editingChipId === opt.id;
                  return (
                    <React.Fragment key={opt.id}>
                    <Pressable
                      onPress={() => {
                        if (managing) {
                          startChipEdit(opt.id);
                          return;
                        }
                        // Tapping the lit one clears it. There is no All chip
                        // to go back to any more, so the chip has to be its
                        // own way out.
                        setSelectedCategory(active ? 'all' : opt.id);
                        setSelectedTag('all');
                      }}
                      // The chip is an emoji and a word in two loose Texts,
                      // which a screen reader reads as neither a control nor a
                      // set. Named here so it is both.
                      accessibilityRole={managing ? 'button' : 'radio'}
                      accessibilityState={{ selected: managing ? editing : active }}
                      accessibilityLabel={managing ? `Edit ${opt.label}` : `Show ${opt.label}`}
                      style={({ pressed }) => [
                        styles.filterChip,
                        !managing && active && styles.filterChipActive,
                        managing && styles.chipEditable,
                        editing && styles.chipEditing,
                        pressed && styles.pressed,
                      ]}
                    >
                      {opt.icon ? <Text style={styles.filterChipIcon}>{opt.icon}</Text> : null}
                      <Text
                        style={[
                          styles.filterChipText,
                          !managing && active && styles.filterChipTextActive,
                          editing && styles.chipEditingText,
                        ]}
                      >
                        {opt.label}
                      </Text>
                      {/* How many questions are filed here, on the chip that
                          filters by it. Every chip in this strip is a heading
                          of the user's now, so every one of them counts. */}
                      <Text
                        style={[styles.chipCount, !managing && active && styles.chipCountActive]}
                      >
                        {counts.get(opt.id) ?? 0}
                      </Text>
                      {managing && <Text style={styles.chipEditMark}>✎</Text>}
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
                {availableTagOptions.length === 0 && (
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
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => {
                        if (managing) {
                          startChipEdit(opt.id);
                          return;
                        }
                        setSelectedTag(active ? 'all' : opt.id);
                      }}
                      accessibilityRole={managing ? 'button' : 'radio'}
                      accessibilityState={{ selected: managing ? editing : active }}
                      accessibilityLabel={
                        managing ? `Edit tag ${opt.label}` : `Show tag ${opt.label}`
                      }
                      style={({ pressed }) => [
                        styles.filterChip,
                        styles.tagChip,
                        !managing && active && styles.tagChipActive,
                        managing && styles.chipEditable,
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
                        {opt.label}
                      </Text>
                      <Text
                        style={[styles.chipCount, !managing && active && styles.chipCountActive]}
                      >
                        {counts.get(opt.id) ?? 0}
                      </Text>
                      {managing && <Text style={styles.chipEditMark}>✎</Text>}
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
                            { paddingHorizontal: 10, paddingVertical: 4 },
                          ]}
                        >
                          <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                            📁 {cat.label}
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
                        onToggleExpand={() => toggleExpand(row.id)}
                        onChanged={reschedule}
                        onManageTags={() => setShowAllTags(true)}
                        onOpenTriggers={onOpenTriggers}
                      />
                    ))}
                </View>
                );
              })
            )}

            {composing && (
          <Card style={styles.formCard}>
            <View style={styles.formHeader}>
              <Text style={styles.formTitle}>New Question</Text>
              <Pressable onPress={() => setComposing(false)} hitSlop={8}>
                <Text style={styles.closeBtn}>✕</Text>
              </Pressable>
            </View>

            {/* Question Text Box */}
            <View style={styles.inputContainer}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Did you walk today? (Type your question...)"
                placeholderTextColor={color.inkFaint}
                multiline
                style={styles.input}
              />
            </View>

            {/* Category & Tags */}
            <View style={styles.formSection}>
              {/* Filing was never required to save a question — `ready` asks
                  for the words and nothing else — but it sat open above every
                  other control, which made it read as a step rather than an
                  option. Shut by default, and it says what it is holding, so
                  closing it never hides a choice already made. */}
              <Pressable
                onPress={() => setFiling((was) => !was)}
                accessibilityRole="button"
                accessibilityState={{ expanded: filing }}
                accessibilityLabel="Category and tags, optional"
                style={({ pressed }) => [styles.optionalHead, pressed && styles.pressed]}
              >
                <Text style={styles.sectionHeader}>CATEGORY & TAGS</Text>
                <Text style={styles.optionalNote} numberOfLines={1}>
                  {filedSummary ?? 'Optional'}
                </Text>
                <Text style={styles.optionalChevron}>{filing ? '⌃' : '⌄'}</Text>
              </Pressable>

              {filing && (
                <FilingPicker
                  categories={categories}
                  tags={offered}
                  categoryId={categoryId}
                  tagIds={tagIds}
                  onCategory={setCategoryId}
                  onToggleTag={toggleTag}
                  onCreateCategory={createCategory}
                  onCreateTag={createTag}
                  onEdit={() => setShowAllTags(true)}
                  locked={false}
                />
              )}
            </View>

            {/* Response Format & Aspects */}
            <View style={styles.formSection}>
              <QuestionAspectsEditor
                responseFormat={responseFormat}
                onFormatChange={setResponseFormat}
                withEmotion={withEmotion}
                onEmotionToggle={setWithEmotion}
                withEnergy={withEnergy}
                onEnergyToggle={setWithEnergy}
                options={customOptions}
                onOptionsChange={setCustomOptions}
              />
            </View>

            {/* What raises it — one question, asked once.
                Places and Routine used to be sections of their own above this
                one, which made three ways of answering the same question look
                like three separate settings. */}
            <View style={styles.formSection}>
              <Text style={styles.sectionHeader}>TRIGGERED BY</Text>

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

              {raisedBy === 'time' && (
                <TriggerPicker
                  triggers={state.triggers}
                  chosen={triggerIds}
                  onToggle={toggleTrigger}
                  onNew={onOpenTriggers}
                />
              )}

              {raisedBy === 'routine' && (
                <RoutinePicker
                  routines={state.routines}
                  chosen={chosenRoutineId}
                  onToggle={setChosenRoutineId}
                  onOpenTriggers={onOpenTriggers}
                />
              )}

              {raisedBy === 'place' && (
                <>
                  <PlacePicker
                    places={state.places}
                    chosen={chosenPlaceId}
                    onToggle={setChosenPlaceId}
                    onOpenTriggers={onOpenTriggers}
                  />

                  {/* Only once there is a place for it to be about. Asked with
                      the same two chips as the row above so the section reads
                      as one decision made in two parts, not two settings. */}
                  {!!chosenPlaceId && <CrossingPicker on={placeOn} onPick={setPlaceOn} />}
                </>
              )}
            </View>

            {/* Timing & Scheduling Block */}
            {!raised && (
              <View style={styles.formSection}>
                <Text style={styles.sectionHeader}>WHEN TO ASK</Text>
                <View style={styles.askWhen}>
                  <WhenKind
                    value={asking}
                    onChange={(next) => {
                      setAsking(next);
                      if (next === 'place') setAnchor(null);
                    }}
                    labels={{ time: 'At a time', place: 'At a place' }}
                  />
                </View>

                {!raised && asking === 'time' && !anchored && (
                  <TimeField
                    label="Ask at"
                    title="What time?"
                    value={time}
                    placeholder="Pick a time"
                    onChange={setTime}
                  />
                )}

                {!raised && asking === 'place' && (
                  <>
                    <PlaceFields value={where} onChange={setWhere} />
                    <Text style={styles.askWhenLine}>
                      {placeReady(state.places, where)
                        ? `${placeLine(state.places, where)} · ${daysLabel(days)}`
                        : 'Pick a place, or save the one you are standing in.'}
                    </Text>
                  </>
                )}

                {!raised && asking === 'time' && options.length > 0 && advanced && (
                  <Select
                    label="Relative to"
                    title="Hang this off"
                    value={anchored ? anchorKey(anchored.kind, anchored.ref) : NO_ANCHOR}
                    options={[
                      { value: NO_ANCHOR, label: 'Nothing — use a clock time' },
                      ...options.map((o) => ({
                        value: anchorKey(o.kind, o.ref),
                        label: o.label,
                        note: o.time,
                      })),
                    ]}
                    onChange={pickAnchor}
                  />
                )}

                {!raised && asking === 'time' && anchored && (
                  <Select
                    label="How long after"
                    title={`How far from ${anchored.label}?`}
                    value={String(anchor?.offset ?? 0)}
                    options={OFFSETS.map((o) => ({
                      value: String(o),
                      label: offsetLabel(o),
                      note: fromMinutes(
                        Math.max(0, Math.min(1439, minutesOfDay(anchored.time) + o)),
                      ),
                    }))}
                    onChange={(next) => setAnchor({ ...anchor!, offset: Number(next) })}
                  />
                )}

                {!raised && <DayPicker days={days} onChange={setDays} />}

                {!raised && asking === 'time' && !anchored && options.length > 0 && !advanced && (
                  <Pressable
                    onPress={() => setAdvanced(true)}
                    accessibilityRole="button"
                    style={({ pressed }) => [pressed && styles.pressed]}
                  >
                    <Text style={styles.moreLink}>Hang it off something instead →</Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* Form Footer Action */}
            <Pressable
              onPress={() => void add()}
              style={[styles.primary, !ready && styles.primaryOff]}
              disabled={!ready}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>
                {asking === 'place' && draft.trim() && !placeReady(state.places, where)
                  ? 'Pick a place'
                  : 'Add Question'}
              </Text>
            </Pressable>
          </Card>
            )}
        </View>
      </ScrollView>

      <SpeedDialFAB actions={speedDialActions} />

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

/** The three things that can raise a question, in the order they are offered. */
const RAISED_KINDS: readonly (readonly [RaisedKind, string])[] = [
  ['time', 'By time'],
  ['routine', 'By routine'],
  ['place', 'By place'],
] as const;

/** The two ways a fence can be crossed. Both are armed; a trigger picks one. */
const CROSSINGS: readonly (readonly ['arrive' | 'leave', string])[] = [
  ['arrive', 'When I get there'],
  ['leave', 'When I leave'],
] as const;

/**
 * What raises a question, asked once, on a saved question as on a new one.
 *
 * Three answers and they are exclusive — a clock, a routine, or a doorway —
 * so they are three buttons rather than three stacked pickers. Each wants
 * something different once it is chosen, which is the whole reason the switch
 * exists: a routine needs a routine, a place needs a place *and* which
 * crossing of it, and a time needs a time. Stacked pickers asked for all of
 * them at once and answered none of them clearly.
 *
 * By place was missing here entirely. A question already saved could be filed
 * against a routine or hung off an existing trigger, but there was no way to
 * say "ask me this when I get to the gym" without deleting it and writing it
 * again — while the new-question form two hundred lines up offered exactly
 * that.
 */
function RaisedByEditor({
  state,
  kind,
  onKind,
  triggerIds,
  onToggleTrigger,
  routineId,
  onRoutine,
  placeId,
  placeOn,
  onFence,
  onOpenTriggers,
}: {
  state: State;
  kind: RaisedKind;
  onKind: (next: RaisedKind) => void;
  triggerIds: string[];
  onToggleTrigger: (triggerId: string) => void;
  routineId: string | undefined;
  onRoutine: (routineId: string | undefined) => void;
  placeId: string | undefined;
  placeOn: 'arrive' | 'leave';
  /** Both halves of the place answer, since either one alone builds nothing. */
  onFence: (placeId: string | undefined, on: 'arrive' | 'leave') => void;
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

      {kind === 'time' && (
        <TriggerPicker
          triggers={state.triggers}
          chosen={triggerIds}
          onToggle={onToggleTrigger}
          onNew={onOpenTriggers}
        />
      )}

      {kind === 'routine' && (
        <RoutinePicker
          routines={state.routines}
          chosen={routineId}
          onToggle={onRoutine}
          onOpenTriggers={onOpenTriggers}
        />
      )}

      {kind === 'place' && (
        <>
          <PlacePicker
            places={state.places}
            chosen={placeId}
            onToggle={(next) => onFence(next, placeOn)}
            onOpenTriggers={onOpenTriggers}
          />

          {/* Only once there is a place for it to be about, and asked with the
              same chips as the row above so the section reads as one decision
              made in two parts rather than as two settings. */}
          {!!placeId && <CrossingPicker on={placeOn} onPick={(next) => onFence(placeId, next)} />}
        </>
      )}
    </View>
  );
}

/** Which crossing of a fence a question hangs off. Both are watched for. */
function CrossingPicker({
  on,
  onPick,
}: {
  on: 'arrive' | 'leave';
  onPick: (next: 'arrive' | 'leave') => void;
}) {
  return (
    <View style={styles.raisedKinds}>
      {CROSSINGS.map(([option, label]) => {
        const chosen = on === option;
        return (
          <Pressable
            key={option}
            onPress={() => onPick(option)}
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
 * Points a question's fence at a place and a crossing.
 *
 * A trigger can carry several questions, so this never edits one in place —
 * moving a shared trigger would move everyone else's question with it. The
 * question is detached from whatever fence it was on and attached to the one
 * that matches the answer, which is made if it does not exist yet. A fence
 * left carrying nothing is deleted rather than left watching a place for no
 * reason.
 */
function setFence(askId: string, placeId: string | undefined, on: 'arrive' | 'leave'): void {
  const before = fenceOf(getState(), askId);
  if (before) {
    actions.toggleAskOnTrigger(before.id, askId);
    const left = getState().triggers.find((t) => t.id === before.id);
    if (left && left.askIds.length === 0) actions.removeTrigger(left.id);
  }

  if (!placeId) return;

  const state = getState();
  const already = state.triggers.find(
    (t) => t.when.kind === 'place' && t.when.placeId === placeId && t.when.on === on,
  );
  if (already) {
    actions.toggleAskOnTrigger(already.id, askId);
    return;
  }

  const base = emptyPlaceWhen(placeId);
  const when: TriggerWhen = { kind: 'place', placeId, on, after: base.after };
  const place = state.places.find((pl) => pl.id === placeId);
  actions.addTrigger(defaultLabel(when, place?.name), when, [askId]);
}

function Field({
  label,
  summary,
  children,
}: {
  label: string;
  /** What it is set to, in a few words. "Not filed", "None" when it is unset. */
  summary: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <View style={styles.field}>
      <View style={styles.fieldHead}>
        <Text style={styles.fieldLabel}>{label}</Text>
        <Pressable
          onPress={() => setOpen((was) => !was)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={open ? `Done editing ${label}` : `Edit ${label}`}
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <Text style={styles.fieldEdit}>{open ? 'Done' : 'Edit'}</Text>
        </Pressable>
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
  tags,
  empty,
}: {
  place?: Place;
  routine?: Routine;
  triggers: Trigger[];
  tags: Tag[];
  /** What to say when nothing is attached. Omitted means say nothing. */
  empty?: string;
}) {
  if (!place && !routine && triggers.length === 0 && tags.length === 0) {
    return empty ? <Text style={styles.attachedEmpty}>{empty}</Text> : null;
  }

  return (
    <View style={styles.attached}>
      {place && (
        <View style={styles.placeChip}>
          <Text style={styles.raisedBolt}>📍</Text>
          <Text style={styles.raisedText} numberOfLines={1}>
            {place.name}
          </Text>
        </View>
      )}
      {routine && (
        <View style={styles.routineChipBadge}>
          <Text style={styles.raisedBolt}>⏱️</Text>
          <Text style={styles.raisedText} numberOfLines={1}>
            {routine.label}
          </Text>
        </View>
      )}
      {triggers.map((trigger) => (
        <View key={trigger.id} style={styles.raisedChip}>
          <Text style={styles.raisedBolt}>⚡</Text>
          <Text style={styles.raisedText} numberOfLines={1}>
            {trigger.label}
          </Text>
        </View>
      ))}
      {tags.map((tag) => (
        <View key={tag.id} style={styles.askTag}>
          <TagGlyph name={tag.icon} color={tag.color} size={11} />
          <Text style={[styles.askTagText, { color: tag.color }]}>{tag.label}</Text>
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
        <Text style={styles.pickerEmpty}>No places saved yet. Tap "+ Manage Places" to add one.</Text>
      )}

      {onOpenTriggers && (
        <Pressable
          onPress={onOpenTriggers}
          accessibilityRole="button"
          accessibilityLabel="Manage places"
          style={({ pressed }) => [styles.pickerChip, styles.pickerNew, pressed && styles.pressed]}
        >
          <Text style={styles.pickerNewText}>+ Manage Places</Text>
        </Pressable>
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
      <Text style={styles.pickerLabel}>Routine</Text>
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

        <Pressable
          onPress={() => setNaming((was) => !was)}
          accessibilityRole="button"
          accessibilityState={{ expanded: naming }}
          style={({ pressed }) => [styles.pickerChip, styles.pickerNew, pressed && styles.pressed]}
        >
          <Text style={styles.pickerNewText}>{naming ? '− Cancel' : '+ Routine'}</Text>
        </Pressable>

        {onOpenTriggers && (
          <Pressable
            onPress={onOpenTriggers}
            accessibilityRole="button"
            style={({ pressed }) => [styles.pickerChip, styles.pickerNew, pressed && styles.pressed]}
          >
            <Text style={styles.pickerNewText}>+ Manage</Text>
          </Pressable>
        )}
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
        <Text style={styles.pickerEmpty}>No routines configured yet. Tap "+ Routine" to create one.</Text>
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
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${heading}, ${count} ${count === 1 ? 'question' : 'questions'}`}
      style={({ pressed }) => [styles.groupHeadRow, pressed && styles.pressed]}
    >
      {category && <TagGlyph name={category.icon} color={category.color} size={13} />}
      <Text style={[styles.groupHeadText, category ? { color: category.color } : null]}>
        {heading}
        <Text style={styles.groupCount}>{`  ${count}`}</Text>
      </Text>
      <Text style={styles.groupChevron}>{open ? '⌃' : '⌄'}</Text>
    </Pressable>
  );
}

/** One saved question: its time, where it files, and a switch to silence it. */
/**
 * Which triggers raise a question, chosen — or built — from the question's side.
 *
 * The same link the Triggers screen edits, read the other way round. Both are
 * needed because people arrive from both directions: sometimes you are
 * building "when I get to work" and listing what it should ask, and sometimes
 * you have just written a question and know exactly when you want it.
 *
 * That second direction used to stop here. The row could only offer triggers
 * that already existed, so the answer everybody has to "when should this be
 * asked?" — *when I get to the gym* — meant abandoning a half-written question,
 * going to another screen, and coming back to an empty form. `+ New` opens a
 * trigger builder in place, with both kinds on it: a time of day, or a place.
 * See `TriggerBuilder`.
 *
 * Horizontal chips rather than a list. Unlike the tags beside it, this does
 * not go silent when there is nothing to show: a tag is a nicety you can live
 * without, and a trigger is how a question gets asked at all. A row that
 * vanished left the first and most consequential choice on this form invisible
 * until you happened to have built a trigger elsewhere first.
 */
function TriggerPicker({
  triggers,
  chosen,
  onToggle,
  onNew,
}: {
  triggers: Trigger[];
  chosen: string[];
  onToggle: (triggerId: string) => void;
  /** The full editor, for the parts this form deliberately does not carry. */
  onNew?: () => void;
}) {
  const [building, setBuilding] = React.useState(false);

  return (
    <View style={styles.pickerRoot}>
      <Text style={styles.pickerLabel}>Triggered by</Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pickerRow}
        keyboardShouldPersistTaps="handled"
      >
        {triggers.map((trigger) => {
          const on = chosen.includes(trigger.id);
          return (
            <Pressable
              key={trigger.id}
              onPress={() => onToggle(trigger.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Triggered by ${trigger.label}`}
              style={({ pressed }) => [
                styles.pickerChip,
                on && styles.pickerChipOn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.pickerText, on && styles.pickerTextOn]} numberOfLines={1}>
                {trigger.label}
              </Text>
            </Pressable>
          );
        })}

        {/* Last, and quieter than the triggers themselves — the way to make
            one, not one of the things being chosen between. The same shape the
            category row uses for the same job. */}
        <Pressable
          onPress={() => setBuilding((was) => !was)}
          accessibilityRole="button"
          accessibilityState={{ expanded: building }}
          accessibilityLabel="Build a trigger — a time of day, or a place"
          style={({ pressed }) => [styles.pickerChip, styles.pickerNew, pressed && styles.pressed]}
        >
          <Text style={styles.pickerNewText}>{building ? '− New' : '+ New'}</Text>
        </Pressable>
      </ScrollView>

      {/* Said only while there is nothing to pick and nothing being built. A
          question with no trigger is not in a bad state — it has a clock. */}
      {triggers.length === 0 && !building && (
        <Text style={styles.pickerEmpty}>
          A clock time, for now. A trigger raises it at a moment you name instead — a time of day,
          or a place you reach.
        </Text>
      )}

      {building && (
        <TriggerBuilder
          onMade={(made) => {
            setBuilding(false);
            // Ticked as it is made. Building a trigger from inside a question
            // is already saying the question should be on it.
            onToggle(made.id);
            toast(`${made.label} added, and this question is on it.`);
          }}
          onCancel={() => setBuilding(false)}
        />
      )}

      {/* Anchors, the questions that ride along, which routine it belongs to:
          all of it is on the trigger's own screen, and none of it is worth
          carrying here. */}
      {onNew && !building && (
        <Pressable
          onPress={onNew}
          accessibilityRole="button"
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <Text style={styles.pickerLink}>All triggers and routines →</Text>
        </Pressable>
      )}
    </View>
  );
}

function AskRow({
  ask,
  expanded,
  onToggleExpand,
  onChanged,
  onManageTags,
  onOpenTriggers,
}: {
  ask: Ask;
  expanded: boolean;
  onToggleExpand: () => void;
  onChanged: () => void;
  /** Opens the full tag list, where one can be renamed or deleted. */
  onManageTags?: () => void;
  /** The full trigger editor, for the parts this row deliberately omits. */
  onOpenTriggers?: () => void;
}) {
  const state = useStore();
  const categories = React.useMemo(() => categoriesOf(state.tags), [state.tags]);
  const [confirming, setConfirming] = React.useState(false);

  const worn = [ask.categoryId, ...(ask.tagIds ?? [])]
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
  const raisedLine = raisedSummary(
    state.routines.find((r) => r.id === ask.routineId),
    raisedBy,
  );
  const summary = [firesAt, daysLabel(ask.days).toLowerCase()].join(' · ');

  const carried = raisedBy.some((t) => triggerLive(state, t));

  return (
    <View style={styles.ask}>
      <Pressable
        onPress={onToggleExpand}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${ask.question}. ${summary}.`}
        style={styles.askHead}
      >
        <View style={styles.askHeadText}>
          <Text style={styles.askText}>{ask.question}</Text>
          <Text style={styles.askSummary} numberOfLines={1}>
            {carried ? `${firesAt} · triggered by` : summary}
          </Text>
          <View style={styles.inlineMetaRow}>
            <Attached place={place} routine={routine} triggers={raisedBy} tags={worn} />
            <Pressable
              onPress={onToggleExpand}
              hitSlop={8}
              accessibilityRole="button"
              style={({ pressed }) => [styles.inlineEditBtn, pressed && styles.pressed]}
            >
              <Text style={styles.inlineEditText}>{expanded ? 'Done' : 'Edit'}</Text>
            </Pressable>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Switch
            value={ask.enabled}
            onValueChange={(enabled) => {
              actions.updateAsk(ask.id, { enabled });
              onChanged();
            }}
            trackColor={{ true: color.personal, false: color.muted }}
            thumbColor={color.surface}
          />
          <Text style={styles.chevronOpen}>{expanded ? '⌃' : '⌄'}</Text>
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
            tags={offeredTags(state.tags)}
            categoryId={ask.categoryId}
            tagIds={ask.tagIds ?? []}
            onCategory={(categoryId) => {
              actions.updateAsk(ask.id, { categoryId });
              onChanged();
            }}
            onToggleTag={(tagId) => {
              actions.toggleTagOn({ kind: 'ask', id: ask.id }, tagId);
              onChanged();
            }}
            onCreateCategory={(label) =>
              actions.addTag(label, 'box', TAG_COLORS[categories.length % TAG_COLORS.length])
            }
            onCreateTag={(label, parentId) =>
              actions.addTag(
                label,
                'tag',
                TAG_COLORS[(state.tags.length + 1) % TAG_COLORS.length],
                parentId,
              )
            }
            onEdit={onManageTags}
          />

          <QuestionAspectsEditor
            responseFormat={ask.responseFormat ?? 'text'}
            onFormatChange={(responseFormat) => {
              actions.updateAsk(ask.id, { responseFormat });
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
          />

          <Field label="Triggered by" summary={raisedLine}>
            <RaisedByEditor
              state={state}
              kind={raisedKind}
              onKind={setRaisedKind}
              triggerIds={raisedBy.map((t) => t.id)}
              onToggleTrigger={(triggerId) => {
                actions.toggleAskOnTrigger(triggerId, ask.id);
                onChanged();
              }}
              routineId={ask.routineId}
              onRoutine={(routineId) => {
                actions.updateAsk(ask.id, { routineId });
                onChanged();
              }}
              placeId={fence?.when.kind === 'place' ? fence.when.placeId : undefined}
              placeOn={fence?.when.kind === 'place' ? fence.when.on : 'arrive'}
              onFence={(placeId, on) => {
                setFence(ask.id, placeId, on);
                // The question is filed against the place too, so the row can
                // say where it is raised without going through the trigger.
                actions.updateAsk(ask.id, { placeId });
                onChanged();
              }}
              onOpenTriggers={onOpenTriggers}
            />
          </Field>

          {/* Daily, or on the days you name. `daysLabel` already says which of
              the two it is — "Every day", "Weekdays", "Mon, Wed, Fri" — so the
              summary is the selector when it is shut. */}
          <Field label="Asked on" summary={daysLabel(ask.days)}>
            <DayPicker
              days={ask.days}
              onChange={(next) => {
                actions.updateAsk(ask.id, { days: next });
                onChanged();
              }}
            />
          </Field>

          <View style={styles.askMeta}>
            {held ? (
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
                onChange={(time) => {
                  actions.updateAsk(ask.id, { time });
                  onChanged();
                }}
              />
            )}
            {held && (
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
  timeValue: { ...type.dataSm, color: color.primary },
  renameInput: { ...type.body, flex: 1, color: color.ink, padding: 0, marginRight: 12 },
  root: { flex: 1, backgroundColor: color.background },
  // The same dock the root BottomNav uses — centred, transparent, and clear of
  // taps either side of the capsule. Only the pinning is this screen's own.
  scroll: { flex: 1 },
  // See TriggersScreen: flexGrow lets a short page hand its spare room to the
  // tab column, which is what lets the add button sit above the bar.
  content: { paddingHorizontal: 16, paddingTop: 16, flexGrow: 1 },

  label: { ...type.label, color: color.textMuted, marginTop: 28, marginBottom: 10 },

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
  inlineEditBtn: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
  inlineEditText: {
    ...type.small,
    fontSize: 10,
    fontFamily: font.semibold,
    color: color.primaryInk,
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
    backgroundColor: '#fef2f2',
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
    color: '#1e40af',
    backgroundColor: '#eff6ff',
    borderColor: '#bfdbfe',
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
  emptyClearText: { ...type.label, fontSize: 12, color: color.primary },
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
  fieldEdit: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.primary },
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
  groupHeadRow: {
    marginTop: 18,
    marginBottom: 6,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  groupHead: {
    ...type.label,
    color: color.ink,
    marginTop: 18,
    paddingBottom: 8,
  },
  groupHeadText: { ...type.eyebrow, fontSize: 11, color: color.ink, letterSpacing: 0.6, fontFamily: font.bold },
  groupCount: { ...type.label, color: color.inkFaint, fontSize: 11 },
  // Pushed to the far end, so the heading reads as a lid rather than a label
  // that happens to be tappable.
  groupChevron: { ...type.small, marginLeft: 'auto', color: color.inkFaint, fontSize: 13 },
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
  groupSave: { ...type.label, color: color.primary },
  groupDelete: { ...type.label, color: color.textMuted },

  formCard: {
    padding: 18,
    gap: 16,
    borderRadius: radius.xl,
    backgroundColor: color.card,
    marginTop: 12,
    marginBottom: 8,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  formHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  formTitle: {
    ...type.h3,
    fontSize: 16,
  },
  closeBtn: {
    fontSize: 16,
    color: color.inkFaint,
    padding: 4,
  },
  inputContainer: {
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    backgroundColor: color.surface,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  input: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: 'InterMedium',
    color: color.ink,
    minHeight: 48,
    textAlignVertical: 'top',
  },
  formSection: {
    gap: 10,
    paddingTop: 10,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  sectionHeader: {
    ...type.eyebrow,
    fontSize: 10,
    color: color.inkSoft,
    letterSpacing: 0.8,
  },
  primary: {
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 12,
  },
  primaryOff: { opacity: 0.4 },
  primaryText: { ...type.button, color: color.onAccent, fontSize: 14 },

  ask: {
    backgroundColor: color.card,
    borderRadius: radius.xl,
    padding: 16,
    marginVertical: 5,
    borderWidth: hairline.borderWidth,
    borderColor: '#e2e8f0',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  askHead: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  askHeadText: { flex: 1, gap: 3 },
  askText: { ...type.body, fontSize: 15, fontFamily: font.semibold, color: color.ink, lineHeight: 22 },
  askSummary: { ...type.small, fontSize: 12, color: color.primaryInk, fontFamily: font.medium, marginTop: 2 },
  // The three-way switch. Wider than a chip row on purpose: this is the one
  // choice on the form that changes what the rest of it means.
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
  // The number the row is really about, right-aligned so a column of them
  // reads down the page as distances rather than as part of each name.
  placeRadiusEdit: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  // Bordered, so it reads as a field rather than as the label it replaced.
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
    fontFamily: 'InterSemiBold',
  },
  pickerLink: {
    ...type.small,
    fontSize: 11,
    color: color.primaryInk,
    fontFamily: 'InterSemiBold',
    marginTop: 6,
  },
  pickerEmpty: { ...type.small, fontSize: 12, color: color.primaryInk },
  moreLink: { ...type.small, fontSize: 12, color: color.primaryInk, fontFamily: 'InterSemiBold' },
  pickerTextOn: { color: color.primaryInk, fontFamily: 'InterSemiBold' },
  pressed: { opacity: 0.7 },

  // One wrapped row of small things: triggers first, then labels.
  attached: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 6 },
  chipIcon: { fontSize: 11 },
  placeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.full,
    backgroundColor: color.surface,
    borderColor: color.line,
    borderWidth: hairline.borderWidth,
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: 190,
  },
  routineChipBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.full,
    backgroundColor: color.secondaryFixed,
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: 190,
  },
  raisedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.full,
    backgroundColor: color.primaryFixed,
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: 190,
  },
  raisedBolt: { fontSize: 9 },
  attachedEmpty: { ...type.small, fontSize: 11, color: color.inkFaint, marginTop: 4 },
  raisedText: {
    ...type.small,
    fontSize: 11,
    fontFamily: 'InterSemiBold',
    color: color.primaryInk,
  },

  askTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  askTagText: { ...type.small, fontSize: 11, fontFamily: 'InterMedium' },
  askMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  askTime: { ...type.dataSm, color: color.primary },
  delete: { paddingHorizontal: 4 },
  deleteText: { ...type.label, color: color.textMuted },
  detachText: { ...type.label, color: color.primary },

  // Horizontal Category & Tag Filter Strip
  filterContainer: {
    backgroundColor: '#f8fafc',
    borderRadius: radius.xl,
    padding: 14,
    borderWidth: hairline.borderWidth,
    borderColor: '#e2e8f0',
    marginVertical: 10,
    gap: 12,
  },
  filterRowSection: {
    gap: 6,
  },
  filterRowLabel: {
    ...type.eyebrow,
    fontSize: 10,
    color: '#64748b',
    letterSpacing: 1,
    paddingHorizontal: 4,
    fontFamily: font.semibold,
  },
  // Unselected is the track showing through: no fill, no outline, no shadow,
  // so the one chip that is filled is unmistakably the one that is on. The
  // transparent hairline is kept rather than dropped, so selecting a chip
  // moves nothing beside it by a pixel.
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: 'transparent',
    backgroundColor: 'transparent',
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  filterChipActive: {
    borderColor: color.primary,
    backgroundColor: color.primary,
    shadowColor: color.primary,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.22,
    shadowRadius: 3,
    elevation: 2,
  },
  tagChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tagChipActive: {
    borderColor: color.primary,
    backgroundColor: color.primary,
  },
  tagChipTextActive: {
    fontFamily: font.semibold,
    color: '#ffffff',
  },
  filterChipIcon: {
    fontSize: 12,
  },
  filterChipText: {
    ...type.small,
    fontSize: 12,
    fontFamily: font.medium,
    color: '#475569',
  },
  filterChipTextActive: {
    fontFamily: font.semibold,
    color: '#ffffff',
  },
  filterRowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  filterRowTools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  // Square-ish and just wide enough for one glyph: the words moved to the
  // accessibility label, where they cost the strip no width.
  iconChip: {
    width: 26,
    height: 26,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: hairline.borderWidth,
    borderColor: 'transparent',
    backgroundColor: '#eef2f7',
  },
  iconChipNew: {
    backgroundColor: color.primaryFixed,
  },
  iconChipOn: {
    borderStyle: 'solid',
    borderColor: color.primary,
    backgroundColor: color.primary,
  },
  iconChipText: {
    ...type.small,
    fontSize: 16,
    lineHeight: 18,
    fontFamily: font.semibold,
    color: color.primaryInk,
  },
  iconChipTextOn: { color: '#ffffff' },
  optionalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  // What it holds, or the word that says it need not hold anything.
  optionalNote: { ...type.small, fontSize: 11, color: color.inkFaint, flex: 1 },
  optionalChevron: { ...type.small, fontSize: 12, color: color.inkFaint },
  // The way out of renaming, drawn as the one thing on the row that is on.
  doneChip: {
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.primary,
    backgroundColor: color.primary,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  doneChipText: {
    ...type.small,
    fontSize: 11,
    fontFamily: font.semibold,
    color: '#ffffff',
  },
  // A count, not a badge: it sits inside the chip in the chip's own voice,
  // because it describes the chip rather than alerting about it.
  chipCount: {
    ...type.small,
    fontSize: 10,
    fontFamily: font.semibold,
    color: '#94a3b8',
  },
  chipCountActive: { color: '#dbeafe' },
  stripEmpty: {
    ...type.small,
    fontSize: 11,
    color: color.inkFaint,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  manageHint: {
    ...type.small,
    fontSize: 11,
    color: '#64748b',
    paddingHorizontal: 4,
  },
  chipEditable: {
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
  },
  chipEditing: {
    borderStyle: 'solid',
    borderColor: color.primary,
    backgroundColor: '#f0f6ff',
  },
  chipEditingText: { fontFamily: font.semibold, color: color.primaryInk },
  chipEditMark: { fontSize: 10, color: '#94a3b8' },
  chipEditor: {
    gap: 8,
    marginTop: 8,
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: '#e2e8f0',
    backgroundColor: '#ffffff',
  },
  chipEditorActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  chipEditorCancel: { ...type.label, color: color.textMuted },
  chipEditorDelete: { ...type.label, color: color.danger },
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
  withEmotion,
  onEmotionToggle,
  withEnergy,
  onEnergyToggle,
  options,
  onOptionsChange,
}: {
  responseFormat: AskResponseFormat;
  onFormatChange: (fmt: AskResponseFormat) => void;
  withEmotion: boolean;
  onEmotionToggle: (val: boolean) => void;
  withEnergy: boolean;
  onEnergyToggle: (val: boolean) => void;
  options: string[];
  onOptionsChange: (opts: string[]) => void;
}) {
  const [optionDraft, setOptionDraft] = React.useState('');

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
  };

  return (
    <View style={aspectStyles.section}>
      <Text style={aspectStyles.header}>RESPONSE FORMAT & ASPECTS</Text>

      {/* Answer Format */}
      <Text style={aspectStyles.subLabel}>ANSWER FORMAT</Text>
      <View style={aspectStyles.formatRow}>
        {[
          { id: 'text', label: 'Text / Voice', icon: '✍️' },
          { id: 'yesno', label: 'Yes / No', icon: '☑️' },
          { id: 'rating', label: 'Rating (1–5)', icon: '⭐' },
          { id: 'choice', label: 'Custom Choices', icon: '🎛️' },
        ].map((item) => {
          const active = responseFormat === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => onFormatChange(item.id as AskResponseFormat)}
              style={[aspectStyles.chip, active && aspectStyles.chipActive]}
            >
              <Text style={[aspectStyles.chipText, active && aspectStyles.chipTextActive]}>
                {item.icon} {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Attachable Ratings */}
      <Text style={aspectStyles.subLabel}>ADDITIONAL RATINGS & ASPECTS</Text>
      <View style={aspectStyles.aspectToggleRow}>
        <Pressable
          onPress={() => onEmotionToggle(!withEmotion)}
          style={[aspectStyles.aspectBtn, withEmotion && aspectStyles.aspectBtnActive]}
        >
          <Text style={[aspectStyles.aspectBtnText, withEmotion && aspectStyles.aspectBtnTextActive]}>
            {withEmotion ? '✓ ' : '+ '}Mood Scale (😊)
          </Text>
        </Pressable>

        <Pressable
          onPress={() => onEnergyToggle(!withEnergy)}
          style={[aspectStyles.aspectBtn, withEnergy && aspectStyles.aspectBtnActive]}
        >
          <Text style={[aspectStyles.aspectBtnText, withEnergy && aspectStyles.aspectBtnTextActive]}>
            {withEnergy ? '✓ ' : '+ '}Energy Scale (⚡)
          </Text>
        </Pressable>
      </View>

      {/* Custom Option Pills Manager */}
      {(responseFormat === 'choice' || options.length > 0) && (
        <View style={aspectStyles.optionsManager}>
          <Text style={aspectStyles.subLabel}>CUSTOM CHOICE OPTIONS (E.G. ATE OUT, HOME, HEALTHY)</Text>
          <View style={aspectStyles.chipsList}>
            {options.map((opt) => (
              <View key={opt} style={aspectStyles.optPill}>
                <Text style={aspectStyles.optPillText}>{opt}</Text>
                <Pressable onPress={() => removeOption(opt)} hitSlop={6}>
                  <Text style={aspectStyles.optPillClose}> ✕</Text>
                </Pressable>
              </View>
            ))}
          </View>
          <View style={aspectStyles.addOptRow}>
            <TextInput
              value={optionDraft}
              onChangeText={setOptionDraft}
              placeholder="Add choice option (e.g. Healthy)..."
              placeholderTextColor={color.inkFaint}
              returnKeyType="done"
              onSubmitEditing={addOption}
              style={aspectStyles.addOptInput}
            />
            <Pressable
              onPress={addOption}
              disabled={!optionDraft.trim()}
              style={[aspectStyles.addOptBtn, !optionDraft.trim() && aspectStyles.addOptBtnOff]}
            >
              <Text style={aspectStyles.addOptBtnText}>Add</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

const aspectStyles = StyleSheet.create({
  section: { marginTop: 12, gap: 8 },
  header: { ...type.eyebrow, fontSize: 10, color: color.inkFaint },
  subLabel: { ...type.eyebrow, fontSize: 9, color: color.inkFaint, marginTop: 4 },
  formatRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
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
    borderWidth: 1.5,
  },
  chipText: { ...type.small, fontSize: 12, color: color.inkSoft },
  chipTextActive: { color: color.primaryInk, fontFamily: 'InterSemiBold' },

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
    borderWidth: 1.5,
  },
  aspectBtnText: { ...type.small, fontSize: 12, color: color.inkSoft },
  aspectBtnTextActive: { color: color.primaryInk, fontFamily: 'InterSemiBold' },

  optionsManager: { marginTop: 8, gap: 6 },
  chipsList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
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
  optPillText: { ...type.small, fontSize: 12, color: color.primaryInk, fontFamily: 'InterSemiBold' },
  optPillClose: { fontSize: 12, color: color.primaryInk, fontWeight: 'bold' },

  addOptRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  addOptInput: {
    ...type.body,
    fontSize: 13,
    flex: 1,
    color: color.ink,
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  addOptBtn: {
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  addOptBtnOff: { backgroundColor: color.inkFaint },
  addOptBtnText: { ...type.button, fontSize: 12, color: color.onAccent },
});
