import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Rule } from '../components/primitives';
import { CategoryPicker } from '../components/CategoryPicker';
import { DayPicker } from '../components/DayPicker';
import { ScreenHeader } from '../components/ScreenHeader';
import { SegmentedTabs } from '../components/SegmentedTabs';
import { Select } from '../components/Select';
import { TagGlyph } from '../components/TagGlyph';
import { TagRow } from '../components/TagRow';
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
import { fromMinutes, minutesOfDay } from '../lib/date';
import { triggerLive } from '../lib/triggers';
import {
  ALWAYS_ASKED,
  SLOTS,
  SLOT_LABEL,
  SLOT_QUESTIONS,
  silencingIds,
  type BuiltIn,
  type Slot,
} from '../lib/prompts';
import {
  REMINDERS_SUPPORTED,
  disableAll,
  ensurePermission,
  resyncAll,
  syncAsks,
  syncTriggers,
} from '../notify';
import { actions, getState, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import {
  MAX_REMINDER_LABEL,
  TAG_COLORS,
  TYPE_LABEL,
  categoriesOf,
  daysLabel,
  type Ask,
  type AskAnchor,
  type EntryType,
  type Tag,
  type Trigger,
  type TriggerWhen,
} from '../types';

/**
 * Questions you set up yourself, each with a time.
 *
 * The built-in check-in asks what the app judged worth asking. This is the
 * other half: your wording, your clock, filed where you say. Each one becomes a
 * daily notification and is also waiting in the check-in, so a missed
 * notification never means a missed question.
 *
 * Times come from a short list rather than a free picker: a question that
 * fires at 20:00 is no worse for not firing at 20:07. The list is chosen from
 * rather than tapped through — see `Select` for why that changed.
 *
 * The saved questions read as a list under headings of the user's own. A
 * heading is a top-level tag — a category, in the words the Tags screen uses —
 * and one can be made here mid-sentence rather than by going there for it. The
 * form asks for it first and the finer labels under it second, which is the
 * order the list itself is drawn in.
 *
 * What raises a question — a time of day or a place — is built in the form
 * too, rather than on another screen; see `TriggerPicker`.
 * Breaks used to sit at the foot of this screen
 * and have moved to Triggers, which is where everything that decides when the
 * app speaks now lives; this screen decides what it asks.
 */



/** Where an answer can go. Sleep is left out: it wants two numbers, not a line. */
const TYPES: EntryType[] = ['idea', 'task', 'meal', 'emotion', 'person', 'meeting'];

/**
 * One string per anchor, because a list option carries a single value and an
 * anchor is a kind and a ref. Two breaks and a question can all be called
 * "Lunch", so the id has to be in the key rather than the label.
 */
const anchorKey = (kind: AskAnchor['kind'], ref: string) => `${kind}:${ref}`;
const NO_ANCHOR = 'none';

/**
 * The tags a question may wear: all of them, minus the categories themselves.
 *
 * These were once narrowed to the chosen category's own, on the reasoning that
 * filing under Health should offer Health's tags. It read as a bug. Picking a
 * category emptied the row — a category with nothing under it yet offers
 * nothing at all — so choosing where a question filed appeared to delete the
 * labels you were about to use.
 *
 * Sorting is the repair, not filtering. The heading is chosen first — coarse
 * before fine, the same order the saved list is drawn in — and its own labels
 * lead the row, with everything else still reachable behind them. Picking one
 * from another heading re-files the question, which is the fastest way to
 * correct a heading chosen too quickly.
 *
 * Categories are kept out of this row entirely: they have their own control
 * above, and a label in both would be the same word meaning two different
 * things a centimetre apart.
 */
function offeredTags(tags: Tag[], categoryId?: string): Tag[] {
  const categories = categoriesOf(tags);
  const offered = tags.filter((tag) => !categories.some((c) => c.id === tag.id));
  if (!categoryId) return offered;
  // Sorted, not filtered. The heading is chosen first now, so its own labels
  // are the ones being reached for and they lead — but the rest stay on the
  // row, because picking one from elsewhere is how a question gets re-filed,
  // and a row that emptied itself when a heading was chosen read as a bug.
  return [
    ...offered.filter((tag) => tag.parentId === categoryId),
    ...offered.filter((tag) => tag.parentId !== categoryId),
  ];
}

/** The category a tag lives in, if that category is still there. */
function categoryOfTag(tags: Tag[], tagId: string): string | undefined {
  const parent = tags.find((t) => t.id === tagId)?.parentId;
  return parent && tags.some((t) => t.id === parent) ? parent : undefined;
}

/**
 * The app's own questions, each one once.
 *
 * Assembled at module load rather than per render: the built-ins are code, not
 * state, so neither the list nor its length can change while the app runs.
 *
 * Once each is the point. The list used to be drawn slot by slot, so a
 * question asked in two slots appeared twice and the tab counted fourteen of
 * eleven — "How is the day sitting?" is one question the app asks twice, not
 * two questions. The hours it belongs to are on the row instead.
 */
const BUILT_INS: (BuiltIn & { slots?: Slot[] })[] = [...SLOT_QUESTIONS, ...ALWAYS_ASKED];
const BUILT_IN_COUNT = BUILT_INS.length;

/** When the app raises it, in the words the check-in uses. */
function askedAt(question: { slots?: Slot[] }): string {
  if (!question.slots) return 'Every check-in';
  // In clock order, whatever order the catalogue happens to list them in.
  return SLOTS.filter((slot) => question.slots?.includes(slot))
    .map((slot) => SLOT_LABEL[slot])
    .join(' · ');
}

export function QuestionsScreen({
  onBack,
  onOpenTriggers,
}: {
  onBack: () => void;
  /** Triggers live on their own screen; this is the way to it. */
  onOpenTriggers?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const { asks } = state;

  /**
   * Which of the page's three lists is on screen.
   *
   * The page holds three unrelated things — the questions you wrote, the ones
   * the app asks itself, and when the phone is allowed to nudge you — and used
   * to hold them as three collapsed sections in one scroll, where the third
   * was reachable only by scrolling past the first two. Tabs because each of
   * them is somewhere you arrive deliberately, and 'Yours' is where you arrive
   * by default: the questions that are yours to change.
   */
  const [activeTab, setActiveTab] = React.useState<'yours' | 'builtin' | 'reminders'>('yours');

  const [draft, setDraft] = React.useState('');
  const [time, setTime] = React.useState('20:00');
  const [kind, setKind] = React.useState<EntryType>('idea');
  /** Null means the clock time above is the real one. */
  const [anchor, setAnchor] = React.useState<AskAnchor | null>(null);
  /** Which days the new question runs on. Undefined is every day. */
  const [days, setDays] = React.useState<number[] | undefined>(undefined);
  /** The tags the question will wear, chosen before its clock or its filing. */
  const [tagIds, setTagIds] = React.useState<string[]>([]);
  /** Triggers that will raise it, on top of whatever clock it is given. */
  const [triggerIds, setTriggerIds] = React.useState<string[]>([]);
  /** Which heading it files under. Undefined is uncategorised. */
  const [categoryId, setCategoryId] = React.useState<string | undefined>(undefined);
  /**
   * Whether this question is asked at a time or on reaching a place.
   *
   * The two are one question — *when should this be asked?* — so they are one
   * control. A place answer was reachable only through "Raised by · + New",
   * which is a sentence about triggers rather than about being asked
   * somewhere, and anyone looking for it went to "Ask at" and found a clock
   * with no way out of the clock.
   *
   * What each one builds is still different underneath, and has to be: a time
   * is the question's own `time` field, and a place is a geofence, which only
   * a trigger can hold. `add` makes that trigger and hands the question to it.
   */
  const [asking, setAsking] = React.useState<'time' | 'place'>('time');
  /** Where it is asked, while `asking` is 'place'. */
  const [where, setWhere] = React.useState<PlaceWhen>(() => emptyPlaceWhen());
  /**
   * Whether the anchor controls are showing.
   *
   * Hanging a question off lunch is a real thing to want and a rare one, and
   * the control for it sat in the form permanently announcing "Nothing — use a
   * clock time", which is a row of text saying that a feature is not in use.
   */
  const [advanced, setAdvanced] = React.useState(false);
  /**
   * Whether the new-question form is open. Closed is the resting state.
   *
   * The form used to stand permanently at the top of the page: a text field, a
   * trigger row, a category, tags, a clock, a filing type and a day picker —
   * most of a screen's worth of controls, above the list of questions they
   * make. Writing a question is the rare visit; reading what the app asks is
   * every other one, and the page opened on the wrong one.
   */
  const [composing, setComposing] = React.useState(false);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = React.useState<string>('all');
  const [selectedTag, setSelectedTag] = React.useState<string>('all');

  const toggleExpand = React.useCallback((id: string) => {
    setExpandedId((current) => (current === id ? null : id));
  }, []);

  /**
   * A category written on this screen rather than on the Tags screen.
   *
   * It is a tag, so it needs the two things every tag has and this form has no
   * room to ask for. The icon is the one the Tags screen draws parents with,
   * and the colour is taken in turn, so a few categories made in a row are
   * still tellable apart at a glance. Both are editable where tags are edited.
   */
  const createCategory = (label: string) =>
    actions.addTag(label, 'box', TAG_COLORS[categories.length % TAG_COLORS.length]);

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
    if (tagIds.includes(tagId)) {
      setTagIds(tagIds.filter((t) => t !== tagId));
      return;
    }
    const parent = categoryOfTag(state.tags, tagId);
    if (parent && parent !== categoryId) {
      setCategoryId(parent);
      setTagIds([tagId]);
      return;
    }
    setTagIds([...tagIds, tagId]);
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
  const raised = triggerIds.length > 0;

  /** The top of the tag tree — see `Tag`. Both the picker and the list use it. */
  const categories = React.useMemo(() => categoriesOf(state.tags), [state.tags]);

  /** Every tag, minus the categories, the chosen heading's own first. */
  const offered = React.useMemo(
    () => offeredTags(state.tags, categoryId),
    [state.tags, categoryId],
  );

  const options = React.useMemo(() => anchorOptions(state), [state]);
  const anchored = anchor
    ? options.find((o) => o.kind === anchor.kind && o.ref === anchor.ref)
    : undefined;

  const categoryOptions = React.useMemo(() => {
    const opts: { id: string; label: string; icon?: string }[] = [
      { id: 'all', label: 'All Categories', icon: '✨' },
    ];
    for (const cat of categories) {
      opts.push({ id: cat.id, label: cat.label, icon: '📁' });
    }
    const types: { id: string; label: string; icon: string }[] = [
      { id: 'type:sleep', label: 'Sleep', icon: '🌙' },
      { id: 'type:meal', label: 'Meal', icon: '🍱' },
      { id: 'type:task', label: 'Task', icon: '✅' },
      { id: 'type:emotion', label: 'Emotion', icon: '💭' },
      { id: 'type:idea', label: 'Idea', icon: '💡' },
    ];
    for (const t of types) {
      if (!opts.some((o) => o.label.toLowerCase() === t.label.toLowerCase())) {
        opts.push(t);
      }
    }
    return opts;
  }, [categories]);

  const availableTagOptions = React.useMemo(() => {
    const opts: { id: string; label: string }[] = [{ id: 'all', label: 'All Tags' }];
    const childTags = offeredTags(
      state.tags,
      selectedCategory === 'all' || selectedCategory.startsWith('type:')
        ? undefined
        : selectedCategory,
    );
    for (const tag of childTags) {
      opts.push({ id: tag.id, label: `🏷️ ${tag.label}` });
    }
    return opts;
  }, [state.tags, selectedCategory]);

  // What the question would actually be asked at, so the choice is not made
  // blind. An anchor picked and then deleted elsewhere leaves the clock time.
  const firesAt = anchored
    ? fromMinutes(
        Math.max(0, Math.min(1439, minutesOfDay(anchored.time) + (anchor?.offset ?? 0))),
      )
    : time;

  /**
   * The saved questions, under their headings.
   *
   * Creation order for the headings rather than alphabetical: the categories
   * were made in the order the questions were thought of, and re-sorting them
   * would shuffle a list the user has a spatial memory of. Uncategorised comes
   * last, and only calls itself that when there is something above it to be
   * uncategorised in contrast to — a journal with no categories at all reads as
   * one plain list, exactly as it did before any of this existed.
   */
  const filteredAsks = React.useMemo(() => {
    let list = asks;
    if (selectedCategory !== 'all') {
      if (selectedCategory.startsWith('type:')) {
        const wantedType = selectedCategory.replace('type:', '');
        list = list.filter((ask) => ask.type === wantedType);
      } else {
        list = list.filter((ask) => ask.categoryId === selectedCategory);
      }
    }
    if (selectedTag !== 'all') {
      list = list.filter((ask) => ask.tagIds?.includes(selectedTag));
    }
    return list;
  }, [asks, selectedCategory, selectedTag]);

  const grouped = React.useMemo(() => {
    const bucket = new Map<string, Ask[]>();
    for (const ask of filteredAsks) {
      const key =
        ask.categoryId && categories.some((c) => c.id === ask.categoryId) ? ask.categoryId : '';
      const list = bucket.get(key);
      if (list) list.push(ask);
      else bucket.set(key, [ask]);
    }

    const out: { key: string; category: Tag | null; heading: string | null; rows: Ask[] }[] = [];
    for (const category of categories) {
      const rows = bucket.get(category.id);
      if (rows?.length) out.push({ key: category.id, category, heading: category.label, rows });
    }
    const loose = bucket.get('');
    if (loose?.length) {
      out.push({
        key: '',
        category: null,
        heading: out.length > 0 ? 'Uncategorised' : null,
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
   * The words are the only hard requirement in the time case. Asking at a
   * place needs the place: a fence with no coordinates is not a question that
   * arrives late, it is one that can never arrive.
   */
  const ready =
    !!draft.trim() && (asking === 'time' || placeReady(state.places, where));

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
    );
    if (days) actions.updateAsk(made.id, { days });
    if (tagIds.length > 0) actions.updateAsk(made.id, { tagIds });
    if (categoryId) actions.updateAsk(made.id, { categoryId });
    // Written onto each trigger's own list, which is where the link lives —
    // a question does not hold its triggers, a trigger holds its questions.
    for (const triggerId of triggerIds) actions.toggleAskOnTrigger(triggerId, made.id);

    /**
     * "Ask me at the gym" is a geofence, and only a trigger can hold one.
     *
     * So the answer given on the Ask row becomes a real trigger, made here and
     * carrying this question from birth. It is not hidden: it appears in the
     * "Raised by" chips, on the Triggers screen, and can be given more
     * questions or put in a routine like any other. The alternative — a place
     * stored on the question itself — would be a second geofence mechanism
     * that the scheduler, the day rail and the Triggers screen would all have
     * to learn separately.
     */
    const fence: TriggerWhen | null = atPlace
      ? { kind: 'place', placeId: where.placeId, on: where.on, after: where.after }
      : null;
    const built = fence
      ? actions.addTrigger(
          defaultLabel(fence, state.places.find((p) => p.id === where.placeId)?.name),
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
        ? `Asking ${placeLine(state.places, where)?.toLowerCase()} — saved as “${built.label}”.`
        : anchored
          ? `Asking ${relationLabel(anchor?.offset ?? 0, anchored.label)} — ${firesAt} today.`
          : `Asking at ${firesAt}, daily.`,
    );
  };


  return (
    <View style={styles.root}>
      <ScreenHeader title="Questions" onBack={onBack} compact />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* The three lists this page holds, named and counted. */}
        <SegmentedTabs
          tabs={[
            { key: 'yours', label: 'Yours', count: asks.length },
            { key: 'builtin', label: 'Built-in', count: BUILT_IN_COUNT },
            { key: 'reminders', label: 'Reminders' },
          ]}
          value={activeTab}
          onChange={setActiveTab}
        />

        {/* ── 2-Layer Filtering (Top: Categories, Bottom: Tags) ── */}
        {activeTab !== 'reminders' && (
          <View style={styles.filterContainer}>
            {/* Layer 1: Categories Bar */}
            <View style={styles.filterRowSection}>
              <Text style={styles.filterRowLabel}>CATEGORIES</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterStrip}
                keyboardShouldPersistTaps="handled"
              >
                {categoryOptions.map((opt) => {
                  const active = selectedCategory === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => {
                        setSelectedCategory(opt.id);
                        setSelectedTag('all');
                      }}
                      style={({ pressed }) => [
                        styles.filterChip,
                        active && styles.filterChipActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      {opt.icon ? <Text style={styles.filterChipIcon}>{opt.icon}</Text> : null}
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Layer 2: Tags Bar (Below Categories) */}
            {availableTagOptions.length > 1 && (
              <View style={styles.filterRowSection}>
                <Text style={styles.filterRowLabel}>TAGS</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.filterStrip}
                  keyboardShouldPersistTaps="handled"
                >
                  {availableTagOptions.map((opt) => {
                    const active = selectedTag === opt.id;
                    return (
                      <Pressable
                        key={opt.id}
                        onPress={() => setSelectedTag(opt.id)}
                        style={({ pressed }) => [
                          styles.filterChip,
                          styles.tagChip,
                          active && styles.tagChipActive,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={[styles.filterChipText, active && styles.tagChipTextActive]}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            )}
          </View>
        )}

        {/* ── TAB 1: YOUR OWN QUESTIONS ── */}
        {activeTab === 'yours' && (
          <View style={styles.tabContent}>
            <Text style={styles.tabSubtext}>
              Questions in your own wording, asked at the time you give them or by a trigger.
              Answers file under the category you choose.
            </Text>

            {/* The list first and the form last, as on Triggers: reading what
                the app already asks is every visit, writing another is the
                rare one. */}
            {asks.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Text style={styles.emptyText}>
                  No questions of your own yet. Add one to be asked something in your own words —
                  the app still asks its own either way; those are under Built-in.
                </Text>
              </Card>
            ) : (
              grouped.map((group) => (
                <View key={group.key || 'loose'}>
                  {group.heading && (
                    <GroupHead
                      category={group.category}
                      heading={group.heading}
                      count={group.rows.length}
                    />
                  )}
                  {group.rows.map((ask) => (
                    <AskRow
                      key={ask.id}
                      ask={ask}
                      expanded={expandedId === ask.id}
                      onToggleExpand={() => toggleExpand(ask.id)}
                      onChanged={reschedule}
                    />
                  ))}
                </View>
              ))
            )}

            {composing ? (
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
              <Text style={styles.sectionHeader}>CATEGORY & TAGS</Text>
              <CategoryPicker
                categories={categories}
                value={categoryId}
                onChange={(next) => {
                  setCategoryId(next);
                  setTagIds([]);
                }}
                onCreate={createCategory}
              />

              <TagRow tags={offered} chosen={tagIds} onToggle={toggleTag} />
            </View>

            {/* Raised By Triggers */}
            <View style={styles.formSection}>
              <Text style={styles.sectionHeader}>RAISED BY (TRIGGERS)</Text>
              <TriggerPicker
                triggers={state.triggers}
                chosen={triggerIds}
                onToggle={toggleTrigger}
                onNew={onOpenTriggers}
              />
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
                  <TimeField label="Ask at" title="What time?" value={time} onChange={setTime} />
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

                <Select
                  label="File as"
                  title="File the answer as"
                  value={kind}
                  options={TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
                  onChange={setKind}
                />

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
            ) : (
              <Pressable
                onPress={() => setComposing(true)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.newBtn, pressed && styles.pressed]}
              >
                <Text style={styles.newBtnPlus}>+</Text>
                <Text style={styles.newBtnLabel}>Add New Question</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* ── TAB 2: WHAT THE APP ASKS ── */}
        {activeTab === 'builtin' && (
          <View style={styles.tabContent}>
            <Text style={styles.tabSubtext}>
              The questions the app asks on its own, under the categories you file them under. The
              wording and the hour are the app's; the category, the tags and the triggers that
              raise it are yours — tap a question to set them.
            </Text>
            <BuiltIns
              expandedId={expandedId}
              onToggleExpand={toggleExpand}
              selectedCategory={selectedCategory}
              selectedTag={selectedTag}
            />
          </View>
        )}

        {/* ── TAB 3: REMINDERS ── */}
        {activeTab === 'reminders' && (
          <View style={styles.tabContent}>
            <Text style={styles.tabSubtext}>
              When the phone is allowed to nudge you, and the one switch that stops all of it.
            </Text>
            <CheckInCard />
            <RemindersCard />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

/**
 * The questions the app asks on its own, under the headings you filed them
 * under.
 *
 * These were invisible everywhere except inside the check-in that was asking
 * them, which made this screen a list of the handful of questions the user had
 * written and silent about the dozen the app asks daily — so "Questions" named
 * a page that did not contain most of them. The wording and the timing stay
 * read-only: they are what the app is for rather than a preference. What is
 * the user's — the category, the tags, the triggers that raise it — is
 * editable on every row.
 *
 * Grouped by category, the same way your own questions are, rather than by the
 * hour. The clock is the app's arrangement of them; the categories are yours,
 * and the two lists are worth reading side by side — "everything about the
 * body" should mean the same set of questions whoever wrote them. It also
 * stops a question asked in two slots being drawn as two questions.
 *
 * The hour has not been thrown away: each row says when it is raised, which is
 * where that fact belongs once it is no longer the heading.
 *
 * A journal with no categories yet reads as one plain list — no headings at
 * all, exactly as `grouped` does above.
 */
function BuiltIns({
  expandedId,
  onToggleExpand,
  selectedCategory,
  selectedTag,
}: {
  expandedId: string | null;
  onToggleExpand: (id: string) => void;
  selectedCategory: string;
  selectedTag: string;
}) {
  const state = useStore();
  const categories = React.useMemo(() => categoriesOf(state.tags), [state.tags]);

  const filteredBuiltIns = React.useMemo(() => {
    let list = BUILT_INS;
    if (selectedCategory !== 'all') {
      if (selectedCategory.startsWith('type:')) {
        const wantedType = selectedCategory.replace('type:', '');
        list = list.filter((q) => q.type === wantedType);
      } else {
        const categoryTag = categories.find((c) => c.id === selectedCategory);
        list = list.filter((q) => {
          const settings = state.builtIns[q.id];
          return (
            settings?.categoryId === selectedCategory ||
            (categoryTag && q.type.toLowerCase() === categoryTag.label.toLowerCase())
          );
        });
      }
    }
    if (selectedTag !== 'all') {
      list = list.filter((q) => {
        const settings = state.builtIns[q.id];
        return settings?.tagIds?.includes(selectedTag);
      });
    }
    return list;
  }, [state.builtIns, categories, selectedCategory, selectedTag]);

  const groups = React.useMemo(() => {
    const bucket = new Map<string, (BuiltIn & { slots?: Slot[] })[]>();
    for (const question of filteredBuiltIns) {
      const filed = state.builtIns[question.id]?.categoryId;
      const key = filed && categories.some((c) => c.id === filed) ? filed : '';
      const list = bucket.get(key);
      if (list) list.push(question);
      else bucket.set(key, [question]);
    }

    const out: {
      key: string;
      category: Tag | null;
      heading: string | null;
      rows: (BuiltIn & { slots?: Slot[] })[];
    }[] = [];
    for (const category of categories) {
      const rows = bucket.get(category.id);
      if (rows?.length) out.push({ key: category.id, category, heading: category.label, rows });
    }
    const loose = bucket.get('');
    if (loose?.length) {
      out.push({
        key: '',
        category: null,
        heading: out.length > 0 ? 'Unfiled' : null,
        rows: loose,
      });
    }
    return out;
  }, [filteredBuiltIns, state.builtIns, categories]);

  return (
    <>
      {groups.map((group) => (
        <View key={group.key || 'loose'}>
          {group.heading && (
            <GroupHead
              category={group.category}
              heading={group.heading}
              count={group.rows.length}
            />
          )}
          {group.rows.map((q) => (
            <BuiltInRow
              key={q.id}
              question={q}
              when={askedAt(q)}
              expanded={expandedId === q.id}
              onToggleExpand={() => onToggleExpand(q.id)}
            />
          ))}
        </View>
      ))}
    </>
  );
}

/**
 * One of the app's own questions: what it asks, where the answer goes, and
 * what the user has attached to it.
 *
 * The wording, the timing and the shape of the answer stay the app's — those
 * are what a built-in *is*, and a screen offering to edit them would be
 * offering a different feature. What is the user's is where the answer files
 * and what raises the question, so those two are editable and nothing else.
 *
 * Closed by default. Ten of these with their controls open is a wall, and the
 * common visit to this section is reading what the app asks rather than
 * changing it.
 */
function BuiltInRow({
  question,
  when,
  expanded,
  onToggleExpand,
}: {
  question: BuiltIn;
  /**
   * When the app raises it, in words — "Morning · Midday", "Every check-in".
   *
   * Passed in rather than worked out here because it is the caller that knows
   * how the list is arranged: this used to be the heading the row sat under,
   * and it moved onto the row when the headings became the categories.
   */
  when: string;
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const state = useStore();

  const categories = React.useMemo(() => categoriesOf(state.tags), [state.tags]);
  const settings = state.builtIns[question.id] ?? {};
  const raisedBy = state.triggers.filter((t) => t.askIds.includes(question.id));

  // The same rule the user's own questions follow — see `offeredTags`.
  const offered = offeredTags(state.tags, settings.categoryId);

  const worn = [settings.categoryId, ...(settings.tagIds ?? [])]
    .map((id) => state.tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => !!tag);

  return (
    <View style={styles.builtIn}>
      <Pressable
        onPress={onToggleExpand}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`Expand ${question.question}`}
        style={styles.builtInHead}
      >
        <View style={styles.builtInText}>
          <Text style={styles.builtInQuestion}>{question.question}</Text>
          {question.hint ? (
            <Text style={styles.builtInHint} numberOfLines={2}>
              {question.hint}
            </Text>
          ) : null}
          {/* The app's own timing, stated plainly. It is not editable — that
              is what makes this a built-in — so it reads as a fact about the
              question rather than as a control that has not been used. */}
          <Text style={styles.builtInWhen}>{when}</Text>
          <Attached
            triggers={raisedBy}
            tags={worn}
            empty={expanded ? undefined : 'No trigger or tag — tap to add'}
          />
        </View>
        <View style={styles.builtInSide}>
          <Text style={styles.builtInType}>{TYPE_LABEL[question.type]}</Text>
          <Text style={styles.chevronOpen}>{expanded ? '⌃' : '⌄'}</Text>
        </View>
      </Pressable>

      {expanded && (
        <View style={styles.builtInEditor}>
          <CategoryPicker
            categories={categories}
            value={settings.categoryId}
            onChange={(categoryId) => actions.setBuiltIn(question.id, { categoryId })}
            onCreate={(label) =>
              actions.addTag(label, 'box', TAG_COLORS[categories.length % TAG_COLORS.length])
            }
          />

          <TagRow
            tags={offered}
            chosen={settings.tagIds ?? []}
            onToggle={(tagId) => {
              const parent = categoryOfTag(state.tags, tagId);
              if (!(settings.tagIds ?? []).includes(tagId) && parent && parent !== settings.categoryId) {
                actions.setBuiltIn(question.id, { categoryId: parent, tagIds: [tagId] });
                return;
              }
              actions.toggleBuiltInTag(question.id, tagId);
            }}
          />

          <TriggerPicker
            triggers={state.triggers}
            chosen={raisedBy.map((t) => t.id)}
            onToggle={(triggerId) => {
              actions.toggleAskOnTrigger(triggerId, question.id);
              void syncTriggers(getState());
            }}
          />

          <Text style={styles.builtInNote}>
            The app still asks this at {when.toLowerCase()}. A category and its tags decide where
            the answer files; a trigger asks it again when that moment comes.
          </Text>
        </View>
      )}
    </View>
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
  triggers,
  tags,
  empty,
}: {
  triggers: Trigger[];
  tags: Tag[];
  /** What to say when nothing is attached. Omitted means say nothing. */
  empty?: string;
}) {
  if (triggers.length === 0 && tags.length === 0) {
    return empty ? <Text style={styles.attachedEmpty}>{empty}</Text> : null;
  }

  return (
    <View style={styles.attached}>
      {triggers.map((trigger) => (
        <View key={trigger.id} style={styles.raisedChip}>
          {/* The bolt says "something sets this off" in one character, which
              is the whole reason a trigger chip is not just another tag. */}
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
function GroupHead({ category, heading, count }: { category: Tag | null; heading: string; count: number }) {
  return (
    <View style={styles.groupHeadRow}>
      {category && <TagGlyph name={category.icon} color={category.color} size={13} />}
      <Text style={[styles.groupHeadText, category ? { color: category.color } : null]}>
        {heading}
        <Text style={styles.groupCount}>{`  ${count}`}</Text>
      </Text>
    </View>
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
      <Text style={styles.pickerLabel}>Raised by</Text>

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
              accessibilityLabel={`Raised by ${trigger.label}`}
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
}: {
  ask: Ask;
  expanded: boolean;
  onToggleExpand: () => void;
  onChanged: () => void;
}) {
  const state = useStore();
  const categories = React.useMemo(() => categoriesOf(state.tags), [state.tags]);
  const [confirming, setConfirming] = React.useState(false);

  const worn = (ask.tagIds ?? [])
    .map((id) => state.tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => !!tag);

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

  const raisedBy = state.triggers.filter((t) => t.askIds.includes(ask.id));
  const summary = [firesAt, TYPE_LABEL[ask.type].toLowerCase(), daysLabel(ask.days).toLowerCase()]
    .join(' · ');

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
            {carried ? `${TYPE_LABEL[ask.type].toLowerCase()} · raised by` : summary}
          </Text>
          <Attached triggers={raisedBy} tags={worn} />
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
          <CategoryPicker
            categories={categories}
            value={ask.categoryId}
            onChange={(categoryId) => {
              actions.updateAsk(ask.id, { categoryId, tagIds: [] });
              onChanged();
            }}
            onCreate={(label) =>
              actions.addTag(label, 'box', TAG_COLORS[categories.length % TAG_COLORS.length])
            }
          />

          <TagRow
            tags={offeredTags(state.tags, ask.categoryId)}
            chosen={ask.tagIds ?? []}
            onToggle={(tagId) => {
              // Files the question under the tag's category as it goes on. The
              // store holds that rule; the Tags screen assigns by it too.
              actions.toggleAskLabel(ask.id, tagId);
              onChanged();
            }}
          />

          <TriggerPicker
            triggers={state.triggers}
            chosen={raisedBy.map((t) => t.id)}
            onToggle={(triggerId) => {
              actions.toggleAskOnTrigger(triggerId, ask.id);
              onChanged();
            }}
          />

          <DayPicker
            days={ask.days}
            onChange={(next) => {
              actions.updateAsk(ask.id, { days: next });
              onChanged();
            }}
          />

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
 * The switch behind the check-in's "Stop asking me these" button.
 *
 * Off is a real off — the app never raises the questions itself again — so this
 * is the one place that undoes it, and turning it back on also clears today's
 * dismissal. Without that, a switch flipped to on would sit there doing nothing
 * visible until tomorrow, which reads as a switch that does not work.
 */
function CheckInCard() {
  const { autoCheckIn } = useStore();

  const toggle = (next: boolean) => {
    actions.setAutoCheckIn(next);
    if (next) actions.clearAnswered(...silencingIds());
  };

  return (
    <Card style={styles.card}>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text style={type.body}>Ask when I open the app</Text>
        </View>
        <Switch
          value={autoCheckIn}
          onValueChange={toggle}
          trackColor={{ true: color.personal, false: color.muted }}
          thumbColor={color.surface}
        />
      </View>
    </Card>
  );
}

/**
 * Reminder controls.
 *
 * Two daily nudges and a follow-up delay — the whole schedule, in one card.
 * The times step through a short list of civilised hours rather than opening a
 * picker: a journal reminder does not need 08:37.
 */
const FOLLOW_UP_DAYS = [2, 3, 5, 7, 14];

function RemindersCard() {
  const state = useStore();
  const { reminders } = state;
  // Which reminder's time is being chosen, or null when the sheet is closed.
  const [picking, setPicking] = React.useState<'morning' | 'evening' | null>(null);

  // Nothing to show where nothing can be scheduled. The card used to stand
  // here holding a single line of apology, which is a card's worth of space
  // spent saying that there is nothing in it.
  if (!REMINDERS_SUPPORTED) return null;

  const toggle = async (next: boolean) => {
    if (!next) {
      actions.setReminders({ enabled: false });
      await disableAll();
      return;
    }
    if (!(await ensurePermission())) {
      toast('Notifications are turned off for this app');
      return;
    }
    actions.setReminders({ enabled: true });
    await resyncAll(getState());
  };

  /** Steps to the next value in a list, wrapping. */
  const step = async <T,>(list: T[], current: T, apply: (value: T) => void) => {
    const at = list.indexOf(current);
    apply(list[(at + 1) % list.length]);
    if (reminders.enabled) await resyncAll(getState());
  };

  return (
    <Card style={styles.card}>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text style={type.body}>Daily check-in</Text>
        </View>
        <Switch
          value={reminders.enabled}
          onValueChange={(next) => void toggle(next)}
          trackColor={{ true: color.personal, false: color.muted }}
          thumbColor={color.surface}
        />
      </View>

      {reminders.enabled && (
        <>
          <Rule style={styles.rule} />
          {/* Each reminder carries its own tags, because they are two
              different nudges — the morning one is about the day ahead and
              the evening one about the day that happened, and a single row
              for the pair could only ever be wrong about one of them. Saved
              on the tap: these are live records, not a form being filled. */}
          <ReminderRow
            name={reminders.morningLabel}
            time={reminders.morning}
            onRename={(morningLabel) => actions.setReminders({ morningLabel })}
            onEditTime={() => setPicking('morning')}
          />
          <TagRow
            tags={state.tags}
            chosen={reminders.morningTagIds ?? []}
            onToggle={(tagId) => actions.toggleTagOn({ kind: 'reminder', id: 'morning' }, tagId)}
          />
          <ReminderRow
            name={reminders.eveningLabel}
            time={reminders.evening}
            onRename={(eveningLabel) => actions.setReminders({ eveningLabel })}
            onEditTime={() => setPicking('evening')}
          />
          <TagRow
            tags={state.tags}
            chosen={reminders.eveningTagIds ?? []}
            onToggle={(tagId) => actions.toggleTagOn({ kind: 'reminder', id: 'evening' }, tagId)}
          />
          <TimeRow
            label="Follow up after"
            value={`${reminders.followUpDays} days`}
            onPress={() =>
              void step(FOLLOW_UP_DAYS, reminders.followUpDays, (followUpDays) =>
                actions.setReminders({ followUpDays }),
              )
            }
          />
        </>
      )}

      {picking && (
        <TimePicker
          title={picking === 'morning' ? reminders.morningLabel : reminders.eveningLabel}
          value={picking === 'morning' ? reminders.morning : reminders.evening}
          onCancel={() => setPicking(null)}
          onConfirm={(time) => {
            actions.setReminders(picking === 'morning' ? { morning: time } : { evening: time });
            setPicking(null);
            // The notification is already scheduled at the old time; without
            // this the new one does not take effect until something else
            // happens to resync.
            if (reminders.enabled) void resyncAll(getState());
          }}
        />
      )}
    </Card>
  );
}

/**
 * One reminder: what it is called, and when it fires.
 *
 * The name is edited in place rather than behind a dialog. It is one short
 * field, and a sheet for it would be three taps to change a word.
 */
function ReminderRow({
  name,
  time,
  onRename,
  onEditTime,
}: {
  name: string;
  time: string;
  onRename: (name: string) => void;
  onEditTime: () => void;
}) {
  const [draft, setDraft] = React.useState(name);

  // A rename from elsewhere (a pull, another device) should still show.
  React.useEffect(() => setDraft(name), [name]);

  const commit = () => {
    const next = draft.trim().slice(0, MAX_REMINDER_LABEL);
    // An empty name would leave a notification with nothing to say.
    if (!next) {
      setDraft(name);
      return;
    }
    if (next !== name) onRename(next);
  };

  return (
    <View style={styles.timeRow}>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        onBlur={commit}
        onSubmitEditing={commit}
        returnKeyType="done"
        maxLength={MAX_REMINDER_LABEL}
        placeholder="Name this reminder"
        placeholderTextColor={color.inkFaint}
        style={styles.renameInput}
        accessibilityLabel={`Name of the ${name} reminder`}
      />
      <Pressable onPress={onEditTime} accessibilityRole="button" accessibilityLabel={`Change ${name} time`}>
        <Text style={styles.timeValue}>{time}</Text>
      </Pressable>
    </View>
  );
}

function TimeRow({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.timeRow} accessibilityRole="button">
      <Text style={styles.timeLabel}>{label}</Text>
      <Text style={styles.timeValue}>{value}</Text>
    </Pressable>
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
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 20 },

  label: { ...type.label, color: color.textMuted, marginTop: 28, marginBottom: 10 },

  // Worn by the accordion arrow on each question row: rotated rather than
  // swapped for a second glyph, so the two states are one control in two
  // positions.
  chevronOpen: { transform: [{ rotate: '180deg' }] },

  // The body of a tab, and the line under the tabs saying what it holds. Both
  // match the Triggers page exactly — two screens with the same shape that
  // spaced themselves differently would read as two different shapes.
  tabContent: { gap: 16, marginTop: 20 },
  tabSubtext: { ...type.small, color: color.inkSoft, paddingHorizontal: 4, lineHeight: 18 },

  emptyCard: { padding: 20 },
  emptyText: { ...type.bodyMuted, fontSize: 14 },

  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.xl,
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  newBtnPlus: { fontSize: 18, color: color.primary, fontFamily: font.bold, marginTop: -2 },
  newBtnLabel: { ...type.button, fontSize: 14, color: color.ink, fontFamily: font.semibold },

  // What the app raises the question at, on the row rather than as a heading
  // over a block of rows — see `BuiltIns`.
  builtInWhen: { ...type.small, fontSize: 11, color: color.primaryInk, marginTop: 3 },

  builtIn: {
    paddingVertical: 11,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  builtInHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  builtInText: { flex: 1, gap: 2 },
  builtInQuestion: { ...type.body, fontSize: 15, color: color.ink },
  builtInHint: { ...type.small, fontSize: 11, color: color.inkFaint },
  builtInSide: { alignItems: 'flex-end', gap: 6 },
  builtInType: { ...type.small, fontSize: 11, color: color.inkSoft },
  builtInEdit: { ...type.small, fontSize: 11, fontFamily: 'InterSemiBold', color: color.primaryInk },
  builtInEditor: { paddingBottom: 6 },
  builtInNote: { ...type.small, fontSize: 11, color: color.inkFaint, marginTop: 12, lineHeight: 16 },

  // The heading over one category's questions. A rule under it rather than a
  // filled bar: this is a divider in a list, not a section of its own.
  // The rule belongs to the row; the weight belongs to the words. Kept apart
  // because the row is a View when the heading is tappable, and font styles on
  // a View are silently dropped.
  groupHeadRow: {
    marginTop: 26,
    paddingBottom: 8,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  groupHead: {
    ...type.label,
    color: color.ink,
    marginTop: 26,
    paddingBottom: 8,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  groupHeadText: { ...type.label, color: color.ink },
  groupCount: { ...type.label, color: color.inkFaint },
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

  ask: { paddingVertical: 16, borderBottomWidth: hairline.borderWidth, borderBottomColor: color.muted },
  askHead: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  askHeadText: { flex: 1, gap: 3 },
  askText: { ...type.body, fontSize: 16 },
  askSummary: { ...type.small, fontSize: 12, color: color.inkSoft },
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

  pickerNew: { borderStyle: 'dashed' },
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
  // Quieter than the hint above it: this is the shape of an absence, and it
  // should never out-weigh the question it sits under.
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
    gap: 6,
    marginVertical: 4,
  },
  filterRowSection: {
    gap: 3,
  },
  filterRowLabel: {
    ...type.eyebrow,
    fontSize: 9,
    color: color.inkFaint,
    letterSpacing: 0.8,
    paddingHorizontal: 4,
  },
  filterStrip: {
    gap: 8,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  filterChipActive: {
    borderColor: color.primary,
    backgroundColor: color.primaryFixed,
  },
  tagChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    backgroundColor: color.surface,
    borderColor: color.line,
  },
  tagChipActive: {
    borderColor: color.primary,
    backgroundColor: color.primaryFixed,
  },
  tagChipTextActive: {
    fontFamily: font.semibold,
    color: color.primaryInk,
  },
  filterChipIcon: {
    fontSize: 12,
  },
  filterChipText: {
    ...type.small,
    fontSize: 12,
    fontFamily: font.medium,
    color: color.inkSoft,
  },
  filterChipTextActive: {
    fontFamily: font.semibold,
    color: color.primaryInk,
  },
});
