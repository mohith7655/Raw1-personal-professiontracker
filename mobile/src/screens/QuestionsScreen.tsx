import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Rule } from '../components/primitives';
import { DayPicker } from '../components/DayPicker';
import { ScreenHeader } from '../components/ScreenHeader';
import { Select } from '../components/Select';
import { TagGlyph } from '../components/TagGlyph';
import { TagRow } from '../components/TagRow';
import { TimePicker } from '../components/TimePicker';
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
import { silencingIds } from '../lib/prompts';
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
import { color, hairline, radius, type } from '../theme';
import {
  MAX_REMINDER_LABEL,
  TYPE_LABEL,
  WEEKDAY_LABEL,
  daysLabel,
  type Ask,
  type AskAnchor,
  type EntryType,
  type Tag,
  type Trigger,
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
 */

const TIMES = [
  '06:00', '07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00',
  '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00', '22:00',
];

/** Where an answer can go. Sleep is left out: it wants two numbers, not a line. */
const TYPES: EntryType[] = ['idea', 'task', 'meal', 'emotion', 'person', 'meeting'];

/**
 * One string per anchor, because a list option carries a single value and an
 * anchor is a kind and a ref. Two breaks and a question can all be called
 * "Lunch", so the id has to be in the key rather than the label.
 */
const anchorKey = (kind: AskAnchor['kind'], ref: string) => `${kind}:${ref}`;
const NO_ANCHOR = 'none';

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
  /**
   * Whether the anchor controls are showing.
   *
   * Hanging a question off lunch is a real thing to want and a rare one, and
   * the control for it sat in the form permanently announcing "Nothing — use a
   * clock time", which is a row of text saying that a feature is not in use.
   */
  const [advanced, setAdvanced] = React.useState(false);

  const toggleTag = (tagId: string) =>
    setTagIds((current) =>
      current.includes(tagId) ? current.filter((t) => t !== tagId) : [...current, tagId],
    );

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

  const options = React.useMemo(() => anchorOptions(state), [state]);
  const anchored = anchor
    ? options.find((o) => o.kind === anchor.kind && o.ref === anchor.ref)
    : undefined;

  // What the question would actually be asked at, so the choice is not made
  // blind. An anchor picked and then deleted elsewhere leaves the clock time.
  const firesAt = anchored
    ? fromMinutes(
        Math.max(0, Math.min(1439, minutesOfDay(anchored.time) + (anchor?.offset ?? 0))),
      )
    : time;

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

  const add = async () => {
    const question = draft.trim();
    if (!question) return;

    // The resolved time goes in as the clock time too: it is what the question
    // falls back to if whatever it hangs off is ever deleted.
    const made = actions.addAsk(
      question,
      firesAt,
      kind,
      anchored ? (anchor ?? undefined) : undefined,
    );
    if (days) actions.updateAsk(made.id, { days });
    if (tagIds.length > 0) actions.updateAsk(made.id, { tagIds });
    // Written onto each trigger's own list, which is where the link lives —
    // a question does not hold its triggers, a trigger holds its questions.
    for (const triggerId of triggerIds) actions.toggleAskOnTrigger(triggerId, made.id);
    setDraft('');
    setAnchor(null);
    setDays(undefined);
    setTagIds([]);
    setTriggerIds([]);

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
      anchored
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
        <Text style={[type.label, styles.label]}>Daily check-in</Text>
        <CheckInCard />
        <RemindersCard />

        <Text style={[type.label, styles.label, styles.listGap]}>New question</Text>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Did you walk today?"
          placeholderTextColor={color.textMuted}
          multiline
          style={styles.input}
        />

        {/* First, because it is the question that changes the rest of the form.
            A trigger is a moment the user named — six o'clock, arriving at the
            gym — and it decides when this gets asked. Pick one and the clock
            below is not just unnecessary, it is inert: a question a trigger
            raises does not fire on its own time. See `syncAsks`. */}
        <TriggerPicker
          triggers={state.triggers}
          chosen={triggerIds}
          onToggle={toggleTrigger}
          onNew={onOpenTriggers}
        />

        {/* What it is about, which is what makes the answer findable next to
            everything else on the subject. Draws nothing until there are tags. */}
        <TagRow tags={state.tags} chosen={tagIds} onToggle={toggleTag} />

        {/* The clock time is only in play while nothing else decides it. */}
        {!raised && !anchored && (
          <Select
            label="Ask at"
            title="What time?"
            value={time}
            options={TIMES.map((t) => ({ value: t, label: t }))}
            onChange={setTime}
          />
        )}

        {!raised && options.length > 0 && advanced && (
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

        {!raised && anchored && (
          <>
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
          </>
        )}

        <Select
          label="File as"
          title="File the answer as"
          value={kind}
          options={TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
          onChange={setKind}
        />

        {/* Which days is the trigger's business once one is chosen — it has
            its own, and two answers to the same question would disagree. */}
        {!raised && <DayPicker days={days} onChange={setDays} />}

        {/* Offered, not shown. One line that costs nothing until it is wanted,
            in place of a control that was permanently saying it was unused. */}
        {!raised && !anchored && options.length > 0 && !advanced && (
          <Pressable
            onPress={() => setAdvanced(true)}
            accessibilityRole="button"
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <Text style={styles.moreLink}>Hang it off something instead →</Text>
          </Pressable>
        )}

        <Pressable
          onPress={() => void add()}
          style={[styles.primary, !draft.trim() && styles.primaryOff]}
          disabled={!draft.trim()}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>Add question</Text>
        </Pressable>

        <Text style={[type.label, styles.label, styles.listGap]}>
          {asks.length === 0 ? 'Nothing set up yet' : `${asks.length} set up`}
        </Text>

        {asks.map((ask) => (
          <AskRow key={ask.id} ask={ask} onChanged={reschedule} />
        ))}

        <Breaks />
      </ScrollView>
    </View>
  );
}

/** Break lengths worth offering. Stepped, like every other time in this app. */
const LENGTHS = [5, 10, 15, 20, 30, 45, 60];

/**
 * When to stop and when to start again, by day of the week.
 *
 * Each break schedules two notifications rather than one. The stop is the
 * reminder people ask for; the resume is the one that makes it safe to take —
 * a break with no end is why the ten-minute one becomes forty.
 */
function Breaks() {
  const { breaks } = useStore();

  /**
   * Every edit rewrites the whole schedule, same contract as the questions.
   *
   * The questions go with it because a break can be anchoring some of them:
   * moving lunch has to move the notification for "half an hour before lunch"
   * too, and that one is not in the break schedule at all.
   */
  const reschedule = React.useCallback(() => {
    void syncBreaks(getState().breaks);
    void syncAsks(getState());
  }, []);

  const toggle = async (on: boolean) => {
    actions.setBreaks({ enabled: on });
    if (!on) {
      reschedule();
      toast('Break reminders off.');
      return;
    }
    if (!REMINDERS_SUPPORTED) {
      toast('Saved. Break reminders need the phone app.');
      return;
    }
    if (!(await ensurePermission())) {
      toast('Saved, but notifications are off for this app.');
      return;
    }
    reschedule();
    toast(`${breaks.slots.length} breaks, ${breaks.days.length} days a week.`);
  };

  return (
    <View style={styles.breaksBlock}>
      <View style={styles.breaksHead}>
        <Text style={[type.label, styles.breaksTitle]}>Breaks</Text>
        <Switch
          value={breaks.enabled}
          onValueChange={(on) => void toggle(on)}
          trackColor={{ true: color.primary, false: color.muted }}
          thumbColor={color.surface}
        />
      </View>

      <Text style={[type.label, styles.label]}>Days</Text>
      <View style={styles.dayRow}>
        {WEEKDAY_LABEL.map((name, day) => {
          const on = breaks.days.includes(day);
          return (
            <Pressable
              key={day}
              onPress={() => {
                actions.toggleBreakDay(day);
                reschedule();
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={name}
              style={[styles.day, on && styles.dayOn]}
            >
              <Text style={[styles.dayText, on && styles.dayTextOn]}>{name}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[type.label, styles.label]}>
        {breaks.slots.length === 0 ? 'No breaks set' : `${breaks.slots.length} a day`}
      </Text>

      {breaks.slots.map((slot) => (
        <View key={slot.id} style={styles.slotRow}>
          <View style={styles.slotText}>
            <Text style={type.body}>{slot.label}</Text>
            <Text style={styles.slotWhen}>
              {slot.time} – {endOf(slot.time, slot.minutes)} · {slot.minutes} min
            </Text>
          </View>

          <Pressable
            onPress={() => {
              const at = TIMES.indexOf(slot.time);
              const from = at >= 0 ? at : nearestTime(slot.time);
              actions.updateBreakSlot(slot.id, { time: TIMES[(from + 1) % TIMES.length] });
              reschedule();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Change ${slot.label} start time`}
            style={styles.slotBtn}
          >
            <Text style={styles.slotBtnText}>{slot.time}</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              const at = LENGTHS.indexOf(slot.minutes);
              const next = LENGTHS[(at >= 0 ? at + 1 : 0) % LENGTHS.length];
              actions.updateBreakSlot(slot.id, { minutes: next });
              reschedule();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Change ${slot.label} length`}
            style={styles.slotBtn}
          >
            <Text style={styles.slotBtnText}>{slot.minutes}m</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              actions.removeBreakSlot(slot.id);
              reschedule();
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${slot.label}`}
          >
            <Text style={styles.slotRemove}>✕</Text>
          </Pressable>
        </View>
      ))}

      <Pressable
        onPress={() => {
          actions.addBreakSlot('16:00', 15, 'Break');
          reschedule();
        }}
        accessibilityRole="button"
        style={styles.secondary}
      >
        <Text style={styles.secondaryText}>Add a break</Text>
      </Pressable>
    </View>
  );
}

/** "13:00" + 45 -> "13:45". Clamped at the end of the day, never wrapped. */
function endOf(time: string, minutes: number): string {
  const end = Math.min(minutesOfDay(time) + minutes, 24 * 60 - 1);
  return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
}

/** One saved question: its time, where it files, and a switch to silence it. */
/**
 * Which triggers raise a question, chosen from the question's side.
 *
 * The same link the Triggers screen edits, read the other way round. Both are
 * needed because people arrive from both directions: sometimes you are
 * building "when I get to work" and listing what it should ask, and sometimes
 * you have just written a question and know exactly when you want it.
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
  /** The way to build one, for when there are none. */
  onNew?: () => void;
}) {
  if (triggers.length === 0) {
    return (
      <View style={styles.pickerRoot}>
        <Text style={styles.pickerLabel}>Raised by</Text>
        <Pressable
          onPress={onNew}
          disabled={!onNew}
          accessibilityRole={onNew ? 'button' : undefined}
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <Text style={styles.pickerEmpty}>
            A clock time, for now. {onNew ? 'Build a trigger →' : 'Triggers are built in Triggers.'}
          </Text>
        </Pressable>
      </View>
    );
  }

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
              <Text
                style={[styles.pickerText, on && styles.pickerTextOn]}
                numberOfLines={1}
              >
                {trigger.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function AskRow({ ask, onChanged }: { ask: Ask; onChanged: () => void }) {
  const state = useStore();
  const [confirming, setConfirming] = React.useState(false);
  /** Closed is the resting state: a list to read, not a page of forms. */
  const [open, setOpen] = React.useState(false);

  // Its tags, resolved now rather than stored: a tag renamed or deleted has to
  // change here too. Same treatment as a trigger's, for the same reason.
  const worn = (ask.tagIds ?? [])
    .map((id) => state.tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => !!tag);

  // The anchor may have been deleted since; then this reads as a plain time.
  const held = ask.anchor && anchorExists(state, ask.anchor) ? ask.anchor : undefined;
  const target = held
    ? anchorOptions(state, ask.id).find((o) => o.kind === held.kind && o.ref === held.ref)
    : undefined;
  const firesAt = askTime(state, ask);

  const stepTime = () => {
    // Snap onto the list first: a time saved before the list changed, or one
    // that never came from it, would otherwise step from nowhere.
    const at = TIMES.indexOf(ask.time);
    const from = at >= 0 ? at : nearestTime(ask.time);
    actions.updateAsk(ask.id, { time: TIMES[(from + 1) % TIMES.length] });
    onChanged();
  };

  /** On an anchored question the tappable number is the gap, not the clock. */
  const stepOffset = () => {
    if (!held) return;
    const at = OFFSETS.indexOf(held.offset);
    actions.updateAsk(ask.id, {
      anchor: { ...held, offset: OFFSETS[(at + 1) % OFFSETS.length] },
    });
    onChanged();
  };

  /** Keeps the time it was firing at, and stops following the anchor. */
  const detach = () => {
    actions.updateAsk(ask.id, { anchor: undefined, time: firesAt });
    onChanged();
  };

  const raisedBy = state.triggers.filter((t) => t.askIds.includes(ask.id));

  /**
   * One line saying everything the row used to spend a screen on.
   *
   * A question is read far more often than it is edited, and every one of them
   * was carrying an open day picker, a trigger picker and a delete button
   * whether or not anyone was changing it. Ten questions was a page you
   * scrolled past rather than a list you read.
   */
  const summary = [
    firesAt,
    TYPE_LABEL[ask.type].toLowerCase(),
    daysLabel(ask.days).toLowerCase(),
    raisedBy.length > 0 ? raisedBy.map((t) => t.label).join(', ') : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={styles.ask}>
      <Pressable
        onPress={() => setOpen((was) => !was)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${ask.question}. ${summary}. Tap to ${open ? 'close' : 'edit'}.`}
        style={styles.askHead}
      >
        <View style={styles.askHeadText}>
          <Text style={styles.askText}>{ask.question}</Text>
          <Text style={styles.askSummary} numberOfLines={1}>
            {summary}
          </Text>
          {worn.length > 0 && (
            <View style={styles.askTags}>
              {worn.map((tag) => (
                <View key={tag.id} style={styles.askTag}>
                  <TagGlyph name={tag.icon} color={tag.color} size={11} />
                  <Text style={[styles.askTagText, { color: tag.color }]}>{tag.label}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
        <Switch
          value={ask.enabled}
          onValueChange={(enabled) => {
            actions.updateAsk(ask.id, { enabled });
            onChanged();
          }}
          trackColor={{ true: color.personal, false: color.muted }}
          thumbColor={color.surface}
        />
      </Pressable>

      {/* Everything below is editing, and editing is the rare case. */}
      {open && (
        <>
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
            <Pressable
              onPress={held ? stepOffset : stepTime}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={held ? 'Change how far from the anchor' : 'Change the time'}
            >
              <Text style={styles.askTime}>{held ? relationLabel(held.offset, target?.label ?? '') : firesAt}</Text>
            </Pressable>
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

/** Index of the listed time closest to one that is not on the list. */
function nearestTime(value: string): number {
  const target = minutesOfDay(value);
  let best = 0;
  for (let i = 1; i < TIMES.length; i++) {
    if (Math.abs(minutesOfDay(TIMES[i]) - target) < Math.abs(minutesOfDay(TIMES[best]) - target)) {
      best = i;
    }
  }
  return best;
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
  listGap: { marginTop: 44 },

  breaksBlock: {
    marginTop: 48,
    paddingTop: 24,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.muted,
  },
  breaksHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  breaksTitle: { ...type.h3, color: color.textDark },

  dayRow: { flexDirection: 'row', gap: 6 },
  day: {
    flex: 1,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    paddingVertical: 10,
    alignItems: 'center',
  },
  dayOn: { backgroundColor: color.primary, borderColor: color.primary },
  dayText: { ...type.dataXs, color: color.textMuted },
  dayTextOn: { color: color.textLight },

  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  slotText: { flex: 1 },
  slotWhen: { ...type.dataXs, marginTop: 2 },
  slotBtn: {
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  slotBtnText: { ...type.dataXs, color: color.textDark },
  slotRemove: { ...type.body, color: color.textMuted },

  secondary: {
    marginTop: 16,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    paddingVertical: 16,
    alignItems: 'center',
  },
  secondaryText: { ...type.button, color: color.textDark },

  input: {
    fontSize: 20,
    lineHeight: 28,
    color: color.textDark,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
    paddingBottom: 10,
    minHeight: 40,
    textAlignVertical: 'top',
  },


  primary: {
    backgroundColor: color.primary,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 24,
  },
  primaryOff: { opacity: 0.35 },
  primaryText: { ...type.button, color: color.textLight },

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
  pickerEmpty: { ...type.small, fontSize: 12, color: color.primaryInk },
  moreLink: { ...type.small, fontSize: 12, color: color.primaryInk, fontFamily: 'InterSemiBold' },
  pickerTextOn: { color: color.primaryInk, fontFamily: 'InterSemiBold' },
  pressed: { opacity: 0.7 },

  askTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  askTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  askTagText: { ...type.small, fontSize: 11, fontFamily: 'InterMedium' },
  askMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  askDays: { marginTop: 10 },
  askTime: { ...type.dataSm, color: color.primary },
  askKind: { ...type.dataXs, flex: 1 },
  delete: { paddingHorizontal: 4 },
  deleteText: { ...type.label, color: color.textMuted },
  detachText: { ...type.label, color: color.primary },
});
