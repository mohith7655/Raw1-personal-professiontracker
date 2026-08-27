import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Card } from '../components/primitives';
import { DayPicker } from '../components/DayPicker';
import { LocationAccess } from '../components/LocationAccess';
import { ScreenHeader } from '../components/ScreenHeader';
import { SegmentedTabs } from '../components/SegmentedTabs';
import { Select } from '../components/Select';
import { TagRow } from '../components/TagRow';
import { TimeField } from '../components/TimeField';
import { toast } from '../components/Toast';
import { OFFSETS, anchorOptions, offsetLabel } from '../lib/asks';
import { fromMinutes, minutesOfDay } from '../lib/date';
import { describe, spanLabel } from '../lib/triggers';
import { REMINDERS_SUPPORTED, syncAsks, syncBreaks, syncTriggers } from '../notify';
import { PLACES_SUPPORTED, findAddress, hereNow } from '../places';
import { actions, getState, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import {
  BLOCK_KINDS,
  BLOCK_LABEL,
  BLOCK_VERB,
  DEFAULT_PLACE_RADIUS,
  PLACE_FALLBACK,
  PLACE_KINDS,
  PLACE_LABEL,
  daysLabel,
  TYPE_LABEL,
  type AskAnchor,
  type BlockKind,
  type BreakSlot,
  type Place,
  type PlaceKind,
  type Routine,
  type Trigger,
  type TriggerWhen,
} from '../types';

export const MIN_RADIUS = 50;
export const MAX_RADIUS = 5000;

export function clampRadius(metres: number): number {
  if (!Number.isFinite(metres) || metres <= 0) return DEFAULT_PLACE_RADIUS;
  return Math.round(Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, metres)));
}

function radiusNote(metres: number): string {
  if (!Number.isFinite(metres) || metres <= 0) return 'Metres from the centre';
  if (metres < 100) return `${metres}m — tight; phone may miss crossing`;
  if (metres <= 150) return `${metres}m — building radius`;
  if (metres <= 500) return `${metres}m — block radius`;
  return `${metres}m — area radius`;
}

const anchorKey = (kind: AskAnchor['kind'], ref: string) => `${kind}:${ref}`;
const NO_ANCHOR = 'none';
const NEW_PLACE = 'new';

export function TriggersScreen({
  onBack,
  onOpenQuestions,
}: {
  onBack: () => void;
  onOpenQuestions?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const [activeTab, setActiveTab] = React.useState<'triggers' | 'routines' | 'places'>('triggers');

  // Trigger Creation Form State
  const [label, setLabel] = React.useState('');
  const [kind, setKind] = React.useState<'time' | 'place'>('time');
  const [time, setTime] = React.useState('18:00');
  const [anchor, setAnchor] = React.useState<AskAnchor | null>(null);
  const [placeId, setPlaceId] = React.useState<string>(NEW_PLACE);
  const [on, setOn] = React.useState<'arrive' | 'leave'>('arrive');
  const [wait, setWait] = React.useState(20);
  const [picked, setPicked] = React.useState<string[]>([]);
  const [tagIds, setTagIds] = React.useState<string[]>([]);
  const [days, setDays] = React.useState<number[] | undefined>(undefined);
  const [showCreateTrigger, setShowCreateTrigger] = React.useState(false);

  const options = React.useMemo(() => anchorOptions(state), [state]);
  const anchored = anchor
    ? options.find((o) => o.kind === anchor.kind && o.ref === anchor.ref)
    : undefined;

  const firesAt = anchored
    ? fromMinutes(Math.max(0, Math.min(1439, minutesOfDay(anchored.time) + (anchor?.offset ?? 0))))
    : time;

  const place = state.places.find((p) => p.id === placeId);

  const resync = React.useCallback(() => {
    void syncTriggers(getState());
    void syncAsks(getState());
    void syncBreaks(getState());
  }, []);

  const toggleQuestion = (id: string) =>
    setPicked((current) =>
      current.includes(id) ? current.filter((q) => q !== id) : [...current, id],
    );

  const ready = kind === 'time' || (!!place && placeId !== NEW_PLACE);

  const add = () => {
    if (!ready) return;
    const when: TriggerWhen =
      kind === 'time'
        ? { kind: 'time', time: firesAt, anchor: anchored ? (anchor ?? undefined) : undefined }
        : { kind: 'place', placeId, on, after: wait };

    const named = label.trim() || defaultLabel(kind, when, place, firesAt);
    actions.addTrigger(named, when, picked, { days, tagIds });

    setLabel('');
    setPicked([]);
    setTagIds([]);
    setAnchor(null);
    setDays(undefined);
    setShowCreateTrigger(false);
    resync();

    toast(
      kind === 'time'
        ? REMINDERS_SUPPORTED
          ? `Asking at ${firesAt}, daily.`
          : 'Saved.'
        : PLACES_SUPPORTED
          ? `Watching ${place?.name}.`
          : 'Saved.',
    );
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Triggers & Routines" onBack={onBack} compact />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Modern 3-Tab Segmented Selector */}
        <SegmentedTabs
          tabs={[
            { key: 'triggers', label: 'Triggers', count: state.triggers.length },
            { key: 'routines', label: 'Routines', count: state.routines.length },
            { key: 'places', label: 'Places', count: state.places.length },
          ]}
          value={activeTab}
          onChange={setActiveTab}
        />

        {/* ── TAB 1: TRIGGERS ── */}
        {activeTab === 'triggers' && (
          <View style={styles.tabContent}>
            <Text style={styles.tabSubtext}>
              Triggers fire automatically when a specific time or location condition occurs, raising assigned questions.
            </Text>

            {state.triggers.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>⚡</Text>
                <Text style={styles.emptyTitle}>No Triggers Configured</Text>
                <Text style={styles.emptyText}>
                  Create a trigger to ask your questions automatically when you arrive at a place or reach a time.
                </Text>
              </Card>
            ) : (
              state.triggers.map((trigger) => (
                <TriggerRow
                  key={trigger.id}
                  trigger={trigger}
                  onChanged={resync}
                  onOpenQuestions={onOpenQuestions}
                />
              ))
            )}

            {showCreateTrigger ? (
              <Card style={styles.formCard}>
                <View style={styles.formHeader}>
                  <View style={styles.formTitleRow}>
                    <Text style={styles.formIcon}>⚡</Text>
                    <Text style={styles.formTitle}>New Trigger</Text>
                  </View>
                  <Pressable onPress={() => setShowCreateTrigger(false)} hitSlop={8}>
                    <Text style={styles.closeBtn}>✕</Text>
                  </Pressable>
                </View>

                <TextInput
                  value={label}
                  onChangeText={setLabel}
                  placeholder="Trigger name (e.g. After work, At the gym)..."
                  placeholderTextColor={color.inkFaint}
                  style={styles.nameInput}
                />

                <View style={styles.formSection}>
                  <Text style={styles.sectionHeader}>CONDITION (WHEN IT FIRES)</Text>
                  <Select
                    label="Fires on"
                    title="What sets it off?"
                    value={kind}
                    options={[
                      { value: 'time', label: 'Time of day' },
                      { value: 'place', label: 'Location / Place' },
                    ]}
                    onChange={(next) => setKind(next as 'time' | 'place')}
                  />

                  {kind === 'time' ? (
                    <>
                      {!anchored && (
                        <TimeField label="At time" title="What time?" value={time} onChange={setTime} />
                      )}
                      {options.length > 0 && (
                        <Select
                          label="Relative to"
                          title="Hang this off"
                          value={anchored ? anchorKey(anchored.kind, anchored.ref) : NO_ANCHOR}
                          options={[
                            { value: NO_ANCHOR, label: 'Nothing — use clock time' },
                            ...options.map((o) => ({
                              value: anchorKey(o.kind, o.ref),
                              label: o.label,
                              note: o.time,
                            })),
                          ]}
                          onChange={(key) => {
                            if (key === NO_ANCHOR) return setAnchor(null);
                            const hit = options.find((o) => anchorKey(o.kind, o.ref) === key);
                            if (hit) setAnchor({ kind: hit.kind, ref: hit.ref, offset: anchor?.offset ?? 0 });
                          }}
                        />
                      )}
                    </>
                  ) : (
                    <>
                      <Select
                        label="Place"
                        title="Which place?"
                        value={placeId}
                        options={[
                          ...state.places.map((p) => ({
                            value: p.id,
                            label: p.name,
                            note: `${p.radius}m`,
                          })),
                          { value: NEW_PLACE, label: 'Add a place…' },
                        ]}
                        onChange={setPlaceId}
                      />
                      {placeId === NEW_PLACE && <NewPlace onSaved={setPlaceId} />}
                      <Select
                        label="When I"
                        title="Arriving or leaving?"
                        value={on}
                        options={[
                          { value: 'arrive', label: 'Get there' },
                          { value: 'leave', label: 'Leave' },
                        ]}
                        onChange={(next) => setOn(next as 'arrive' | 'leave')}
                      />
                    </>
                  )}

                  <DayPicker days={days} onChange={setDays} />
                </View>

                <View style={styles.formSection}>
                  <Text style={styles.sectionHeader}>ASSIGN QUESTIONS TO ASK</Text>
                  {state.asks.length === 0 ? (
                    <Text style={styles.noteText}>No questions written yet. Create questions on the Questions screen first.</Text>
                  ) : (
                    <Card style={styles.pickCard}>
                      {state.asks.map((ask, i) => {
                        const chosen = picked.includes(ask.id);
                        return (
                          <Pressable
                            key={ask.id}
                            onPress={() => toggleQuestion(ask.id)}
                            style={({ pressed }) => [
                              styles.pick,
                              i > 0 && styles.divided,
                              pressed && styles.pressed,
                            ]}
                          >
                            <View style={[styles.box, chosen && styles.boxOn]}>{chosen && <Tick />}</View>
                            <Text style={styles.pickText} numberOfLines={2}>
                              {ask.question}
                            </Text>
                            <Text style={styles.pickType}>{TYPE_LABEL[ask.type]}</Text>
                          </Pressable>
                        );
                      })}
                    </Card>
                  )}
                </View>

                <Pressable
                  onPress={add}
                  disabled={!ready}
                  style={[styles.primaryBtn, !ready && styles.primaryBtnOff]}
                >
                  <Text style={styles.primaryBtnText}>
                    {picked.length === 0 ? 'Create Trigger' : `Create Trigger (${picked.length} questions)`}
                  </Text>
                </Pressable>
              </Card>
            ) : (
              <Pressable
                onPress={() => setShowCreateTrigger(true)}
                style={({ pressed }) => [styles.newBtnContainer, pressed && styles.pressed]}
              >
                <View style={styles.plusIconBg}>
                  <Text style={styles.newBtnPlus}>+</Text>
                </View>
                <Text style={styles.newBtnLabel}>Add New Trigger</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* ── TAB 2: ROUTINES ── */}
        {activeTab === 'routines' && (
          <View style={styles.tabContent}>
            <Text style={styles.tabSubtext}>
              Routines represent parts of your day (e.g. Work Time, Meals, Exercise) so you can toggle a whole schedule block on or off.
            </Text>
            <Routines />
          </View>
        )}

        {/* ── TAB 3: PLACES ── */}
        {activeTab === 'places' && (
          <View style={styles.tabContent}>
            <Text style={styles.tabSubtext}>
              Saved locations (e.g. Home, Office, Gym) used for location-based triggers.
            </Text>
            <Places onChanged={resync} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function defaultLabel(
  kind: 'time' | 'place',
  when: TriggerWhen,
  place: Place | undefined,
  firesAt: string,
): string {
  if (kind === 'time' || when.kind === 'time') return `At ${firesAt}`;
  const verb = when.on === 'arrive' ? 'At' : 'Leaving';
  return `${verb} ${place?.name ?? 'a place'}`;
}

function TriggerRow({
  trigger,
  onChanged,
  onOpenQuestions,
}: {
  trigger: Trigger;
  onChanged: () => void;
  onOpenQuestions?: () => void;
}) {
  const state = useStore();
  const line = describe(state, trigger);
  const routine = state.routines.find((r) => r.id === trigger.routineId);
  const held = routine && !routine.enabled ? routine : undefined;
  const [confirming, setConfirming] = React.useState(false);
  const [picking, setPicking] = React.useState(false);

  return (
    <Card style={styles.rowCard}>
      <View style={styles.rowHead}>
        <View style={styles.triggerBadge}>
          <Text style={styles.triggerBadgeIcon}>⚡</Text>
        </View>
        <View style={styles.rowText}>
          <Text style={[styles.rowLabel, !trigger.enabled && styles.off]} numberOfLines={1}>
            {trigger.label}
          </Text>
          <Text style={[type.small, line.broken && styles.broken]} numberOfLines={2}>
            {line.broken ? 'Its questions are gone' : line.when}
          </Text>
          {held && trigger.enabled && (
            <Text style={styles.heldText} numberOfLines={1}>
              Quiet — {held.label} is off
            </Text>
          )}
        </View>
        <Switch
          value={trigger.enabled}
          onValueChange={(next) => {
            actions.updateTrigger(trigger.id, { enabled: next });
            onChanged();
          }}
          trackColor={{ true: color.primary, false: color.line }}
          thumbColor={color.card}
        />
      </View>

      {state.routines.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pickStrip}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable
            onPress={() => {
              actions.setTriggerRoutine(trigger.id, undefined);
              onChanged();
            }}
            style={({ pressed }) => [
              styles.routineChip,
              !trigger.routineId && styles.routineChipOn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.routineChipText, !trigger.routineId && styles.routineChipTextOn]}>
              On its own
            </Text>
          </Pressable>
          {state.routines.map((routineItem) => {
            const on = trigger.routineId === routineItem.id;
            return (
              <Pressable
                key={routineItem.id}
                onPress={() => {
                  actions.setTriggerRoutine(trigger.id, on ? undefined : routineItem.id);
                  onChanged();
                }}
                style={({ pressed }) => [
                  styles.routineChip,
                  on && styles.routineChipOn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.routineChipText, on && styles.routineChipTextOn]}>
                  {routineItem.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <View style={styles.rowFoot}>
        <Pressable
          onPress={() => setPicking((open) => !open)}
          hitSlop={8}
        >
          <Text style={styles.rowCount}>
            {line.count} {line.count === 1 ? 'question' : 'questions'}
            <Text style={styles.rowPick}>{picking ? ' · Done' : ' · Assign Questions'}</Text>
          </Text>
        </Pressable>
        {confirming ? (
          <View style={styles.confirm}>
            <Pressable onPress={() => setConfirming(false)} hitSlop={8}>
              <Text style={styles.keep}>Keep</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                actions.removeTrigger(trigger.id);
                onChanged();
              }}
              hitSlop={8}
            >
              <Text style={styles.delete}>Delete</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={() => setConfirming(true)}
            hitSlop={8}
          >
            <Text style={styles.delete}>Delete</Text>
          </Pressable>
        )}
      </View>

      {state.tags.length > 0 && (
        <TagRow
          tags={state.tags}
          chosen={trigger.tagIds ?? []}
          onToggle={(tagId) => actions.toggleTagOn({ kind: 'trigger', id: trigger.id }, tagId)}
        />
      )}

      {picking &&
        (state.asks.length === 0 ? (
          <Pressable
            onPress={onOpenQuestions}
            disabled={!onOpenQuestions}
            style={({ pressed }) => [styles.linkOut, pressed && styles.pressed]}
          >
            <Text style={styles.linkOutText}>Write a question →</Text>
          </Pressable>
        ) : (
          <Card style={styles.pickCard}>
            {state.asks.map((ask, i) => {
              const chosen = trigger.askIds.includes(ask.id);
              return (
                <Pressable
                  key={ask.id}
                  onPress={() => {
                    actions.toggleAskOnTrigger(trigger.id, ask.id);
                    onChanged();
                  }}
                  style={({ pressed }) => [
                    styles.pick,
                    i > 0 && styles.divided,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={[styles.box, chosen && styles.boxOn]}>{chosen && <Tick />}</View>
                  <Text style={styles.pickText} numberOfLines={2}>
                    {ask.question}
                  </Text>
                  <Text style={styles.pickType}>{TYPE_LABEL[ask.type]}</Text>
                </Pressable>
              );
            })}
          </Card>
        ))}
    </Card>
  );
}

function Routines() {
  const state = useStore();
  const [draft, setDraft] = React.useState('');

  const resync = React.useCallback(() => {
    void syncTriggers(getState());
    void syncAsks(getState());
    void syncBreaks(getState());
  }, []);

  const orphans = state.breaks.slots.filter((slot) => !slot.routineId).length;

  React.useEffect(() => {
    if (orphans === 0) return;
    if (actions.adoptBlocks('My day')) resync();
  }, [orphans, resync]);

  const add = () => {
    const made = actions.addRoutine(draft);
    if (!made) return;
    setDraft('');
    toast(`${made.label} added. Give it times, and put triggers in it from their own rows.`);
  };

  return (
    <View style={styles.routinesSection}>
      {state.routines.map((routine) => (
        <RoutineRow key={routine.id} routine={routine} onChanged={resync} />
      ))}

      <Card style={styles.formCard}>
        <View style={styles.formTitleRow}>
          <Text style={styles.formIcon}>🔄</Text>
          <Text style={styles.formTitle}>Create Routine Block</Text>
        </View>
        <View style={styles.newQuestion}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="e.g. Workday, Weekend, Exercise Routine"
            placeholderTextColor={color.inkFaint}
            onSubmitEditing={add}
            returnKeyType="done"
            style={[styles.nameInput, styles.newQuestionInput]}
          />
          <Pressable
            onPress={add}
            disabled={!draft.trim()}
            style={[styles.smallButton, !draft.trim() && styles.smallButtonOff]}
          >
            <Text style={styles.smallButtonText}>Add Routine</Text>
          </Pressable>
        </View>
      </Card>
    </View>
  );
}

function RoutineRow({ routine, onChanged }: { routine: Routine; onChanged: () => void }) {
  const state = useStore();
  const [confirming, setConfirming] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState('');

  const held = state.triggers.filter((t) => t.routineId === routine.id);
  const times = state.breaks.slots.filter((s) => s.routineId === routine.id);

  const inside =
    held.length === 0 && times.length === 0
      ? 'Nothing in it yet — add a time slot below'
      : [
          times.length > 0 ? `${times.length} ${times.length === 1 ? 'slot' : 'slots'}` : null,
          held.length > 0 ? `${held.length} ${held.length === 1 ? 'trigger' : 'triggers'}` : null,
          daysLabel(routine.days),
          routine.enabled ? null : 'all quiet',
        ]
          .filter(Boolean)
          .join(' · ');

  const nextName = () => {
    const taken = new Set(times.map((slot) => slot.label.toLowerCase()));
    const name = draft.trim();
    if (name && !taken.has(name.toLowerCase())) return name;
    if (name) return `${name} 2`;
    if (!taken.has('new time')) return 'New time';
    let n = 2;
    while (taken.has(`new time ${n}`)) n += 1;
    return `New time ${n}`;
  };

  const addTime = () => {
    const made = actions.addBreakSlot('09:00', 0, nextName(), routine.id, 'focus');
    setDraft('');
    onChanged();
    toast(`${made.label} added to ${routine.label}. Set when it reminds you below.`);
  };

  return (
    <Card style={styles.rowCard}>
      <View style={styles.rowHead}>
        <View style={styles.routineBadge}>
          <Text style={styles.routineBadgeIcon}>🔄</Text>
        </View>
        <Pressable
          onPress={() => setOpen((was) => !was)}
          style={styles.rowText}
        >
          <Text style={[styles.rowLabel, !routine.enabled && styles.off]} numberOfLines={1}>
            {routine.label}
          </Text>
          <Text style={type.small} numberOfLines={2}>
            {inside}
          </Text>
        </Pressable>
        <Switch
          value={routine.enabled}
          onValueChange={(enabled) => {
            actions.updateRoutine(routine.id, { enabled });
            onChanged();
          }}
          trackColor={{ true: color.primary, false: color.line }}
          thumbColor={color.card}
        />
      </View>

      {open && (
        <>
          <DayPicker
            label="Runs on"
            days={routine.days}
            onChange={(days) => {
              actions.updateRoutine(routine.id, { days });
              onChanged();
            }}
          />

          {state.tags.length > 0 && (
            <View style={styles.routineTags}>
              <Text style={styles.sectionHeader}>TAGS ON EVERYTHING IT RAISES</Text>
              <TagRow
                tags={state.tags}
                chosen={routine.tagIds ?? []}
                onToggle={(tagId) => {
                  actions.toggleTagOn({ kind: 'routine', id: routine.id }, tagId);
                  onChanged();
                }}
              />
            </View>
          )}

          {times.length > 0 && (
            <Text style={[type.label, styles.blockLabel]}>
              {times.length === 1 ? 'Time Slot' : 'Time Slots'}
            </Text>
          )}
          {times.map((slot) => (
            <BlockRow key={slot.id} slot={slot} onChanged={onChanged} />
          ))}

          <View style={styles.newQuestion}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="e.g. Work time, Lunch break, Workout"
              placeholderTextColor={color.inkFaint}
              onSubmitEditing={addTime}
              returnKeyType="done"
              style={[styles.nameInput, styles.newQuestionInput]}
            />
            <Pressable
              onPress={addTime}
              style={styles.smallButton}
            >
              <Text style={styles.smallButtonText}>Add Time Slot</Text>
            </Pressable>
          </View>

          <View style={styles.rowFoot}>
            <Text style={styles.rowCount} numberOfLines={1}>
              {held.map((t) => t.label).join(', ') || 'No triggers in it'}
            </Text>
            {confirming ? (
              <View style={styles.confirm}>
                <Pressable onPress={() => setConfirming(false)} hitSlop={8}>
                  <Text style={styles.keep}>Keep</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    actions.removeRoutine(routine.id);
                    onChanged();
                    toast(`${routine.label} removed.`);
                  }}
                  hitSlop={8}
                >
                  <Text style={styles.delete}>Delete Routine</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable onPress={() => setConfirming(true)} hitSlop={8}>
                <Text style={styles.delete}>Delete Routine</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
    </Card>
  );
}

function BlockRow({ slot, onChanged }: { slot: BreakSlot; onChanged: () => void }) {
  const [confirming, setConfirming] = React.useState(false);
  const [draft, setDraft] = React.useState(slot.label);

  React.useEffect(() => setDraft(slot.label), [slot.label]);

  const commit = () => {
    const next = draft.trim();
    if (!next) {
      setDraft(slot.label);
      return;
    }
    if (next === slot.label) return;
    actions.updateBreakSlot(slot.id, { label: next });
    onChanged();
  };

  return (
    <Card style={styles.blockCard}>
      <View style={styles.rowHead}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onBlur={commit}
          onSubmitEditing={commit}
          returnKeyType="done"
          placeholder="Name this time"
          placeholderTextColor={color.inkFaint}
          style={styles.breakName}
        />
        {confirming ? (
          <View style={styles.confirm}>
            <Pressable onPress={() => setConfirming(false)} hitSlop={8}>
              <Text style={styles.keep}>Keep</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                actions.removeBreakSlot(slot.id);
                onChanged();
              }}
              hitSlop={8}
            >
              <Text style={styles.delete}>Delete</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={() => setConfirming(true)} hitSlop={8}>
            <Text style={styles.delete}>Delete</Text>
          </Pressable>
        )}
      </View>

      <Text style={type.small}>
        {BLOCK_VERB[slot.kind ?? 'break'].start} at {slot.time}
      </Text>

      <Select
        label="For"
        title={`What is ${slot.label} for?`}
        value={slot.kind ?? 'break'}
        options={BLOCK_KINDS.map((k) => ({
          value: k,
          label: BLOCK_LABEL[k],
          note: BLOCK_VERB[k].start,
        }))}
        onChange={(next) => {
          actions.updateBreakSlot(slot.id, { kind: next as BlockKind });
          onChanged();
        }}
      />

      <TimeField
        label="Remind at"
        title={`When should ${slot.label} remind you?`}
        value={slot.time}
        onChange={(time) => {
          actions.updateBreakSlot(slot.id, { time, minutes: 0 });
          onChanged();
        }}
      />
    </Card>
  );
}

function Places({ onChanged }: { onChanged: () => void }) {
  const state = useStore();
  return (
    <View style={styles.placesSection}>
      <Card style={styles.listCard}>
        {state.places.length === 0 ? (
          <Text style={styles.emptyText}>No saved places yet.</Text>
        ) : (
          state.places.map((place, i) => (
            <PlaceRow key={place.id} place={place} first={i === 0} onChanged={onChanged} />
          ))
        )}
      </Card>
      <Text style={styles.sectionHeader}>ADD NEW PLACE</Text>
      <NewPlace onSaved={() => onChanged()} />
    </View>
  );
}

function PlaceRow({
  place,
  first,
  onChanged,
}: {
  place: Place;
  first: boolean;
  onChanged: () => void;
}) {
  const [confirming, setConfirming] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [radiusText, setRadiusText] = React.useState(String(place.radius));

  const commitRadius = () => {
    const next = clampRadius(Number(radiusText));
    setRadiusText(String(next));
    if (next !== place.radius) {
      actions.updatePlace(place.id, { radius: next });
      onChanged();
      toast(`${place.name} is now ${next}m`);
    }
  };

  return (
    <View style={!first && styles.divided}>
      <View style={styles.pick}>
        <View style={styles.placeBadge}>
          <Text style={styles.placeBadgeIcon}>📍</Text>
        </View>
        <Pressable
          onPress={() => setOpen((was) => !was)}
          style={styles.pickTextBlock}
        >
          <Text style={styles.rowLabel} numberOfLines={1}>
            {place.name}
          </Text>
          <Text style={type.small} numberOfLines={1}>
            {place.address || `${place.latitude.toFixed(4)}, ${place.longitude.toFixed(4)}`}
          </Text>
        </Pressable>

        <View style={styles.radiusEdit}>
          <TextInput
            value={radiusText}
            onChangeText={setRadiusText}
            onBlur={commitRadius}
            onSubmitEditing={commitRadius}
            keyboardType="number-pad"
            returnKeyType="done"
            style={styles.radiusEditInput}
          />
          <Text style={styles.radiusUnit}>m</Text>
        </View>
        {confirming ? (
          <View style={styles.confirm}>
            <Pressable onPress={() => setConfirming(false)} hitSlop={8}>
              <Text style={styles.keep}>Keep</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                actions.removePlace(place.id);
                onChanged();
              }}
              hitSlop={8}
            >
              <Text style={styles.delete}>Delete</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={() => setConfirming(true)} hitSlop={8}>
            <Text style={styles.delete}>Delete</Text>
          </Pressable>
        )}
      </View>

      {open && (
        <View style={styles.placeKind}>
          <KindStrip
            name={place.name}
            value={place.kind ?? PLACE_FALLBACK}
            onChange={(kind) => {
              actions.updatePlace(place.id, { kind });
              setOpen(false);
            }}
          />
        </View>
      )}
    </View>
  );
}

function NewPlace({ onSaved }: { onSaved: (placeId: string) => void }) {
  const [name, setName] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [radiusText, setRadiusText] = React.useState(String(DEFAULT_PLACE_RADIUS));
  const radius = clampRadius(Number(radiusText));
  const [busy, setBusy] = React.useState(false);
  const [kind, setKind] = React.useState<PlaceKind>(PLACE_FALLBACK);

  const save = (address: string, latitude: number, longitude: number) => {
    const place = actions.addPlace(
      name.trim() || address || 'Place',
      address,
      latitude,
      longitude,
      radius,
      kind,
    );
    onSaved(place.id);
    setName('');
    setQuery('');
    setKind(PLACE_FALLBACK);
    toast(`Saved ${place.name} under ${PLACE_LABEL[kind]}.`);
  };

  const useHere = async () => {
    if (!name.trim()) return toast('Give the place a name first.');
    setBusy(true);
    const at = await hereNow();
    setBusy(false);
    if (!at) return toast('No location fix. Allow location, then try again outdoors.');
    save('', at.latitude, at.longitude);
  };

  const search = async () => {
    const wanted = query.trim();
    if (!name.trim()) return toast('Give the place a name first.');
    if (wanted.length < 3) return;
    setBusy(true);
    const hits = await findAddress(wanted);
    setBusy(false);
    if (hits.length === 0) return toast('Nothing found for that. Try a fuller address.');
    save(hits[0].address, hits[0].latitude, hits[0].longitude);
  };

  return (
    <Card style={styles.newPlace}>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="What do you call it? “Gym”, “Office”"
        placeholderTextColor={color.inkFaint}
        style={styles.nameInput}
      />

      <KindStrip name={name.trim() || 'This place'} value={kind} onChange={setKind} />

      <View style={styles.radiusRow}>
        <Text style={styles.radiusLabel}>How close counts</Text>
        <TextInput
          value={radiusText}
          onChangeText={setRadiusText}
          keyboardType="number-pad"
          placeholder={String(DEFAULT_PLACE_RADIUS)}
          placeholderTextColor={color.inkFaint}
          style={[styles.nameInput, styles.radiusInput]}
        />
        <Text style={styles.radiusUnit}>m</Text>
      </View>
      <Text style={styles.noteText}>{radiusNote(radius)}</Text>

      <Pressable
        onPress={() => void useHere()}
        disabled={busy || !PLACES_SUPPORTED}
        style={[styles.primaryBtn, (busy || !PLACES_SUPPORTED) && styles.primaryBtnOff]}
      >
        {busy ? <ActivityIndicator color={color.onAccent} /> : (
          <Text style={styles.primaryBtnText}>Use where I am now</Text>
        )}
      </Pressable>

      <View style={styles.newQuestion}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="…or search an address"
          placeholderTextColor={color.inkFaint}
          onSubmitEditing={() => void search()}
          style={[styles.nameInput, styles.newQuestionInput]}
        />
        <Pressable
          onPress={() => void search()}
          disabled={busy || query.trim().length < 3}
          style={[
            styles.smallButton,
            (busy || query.trim().length < 3) && styles.smallButtonOff,
          ]}
        >
          <Text style={styles.smallButtonText}>Find</Text>
        </Pressable>
      </View>
    </Card>
  );
}

function KindStrip({
  name,
  value,
  onChange,
}: {
  name: string;
  value: PlaceKind;
  onChange: (kind: PlaceKind) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.pickStrip}
      keyboardShouldPersistTaps="handled"
    >
      {PLACE_KINDS.map((kind) => {
        const on = value === kind;
        return (
          <Pressable
            key={kind}
            onPress={() => onChange(kind)}
            style={[styles.routineChip, on && styles.routineChipOn]}
          >
            <Text style={[styles.routineChipText, on && styles.routineChipTextOn]}>
              {PLACE_LABEL[kind]}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const Tick = () => (
  <Svg width={12} height={12} viewBox="0 0 24 24">
    <Path d="M20 6L9 17l-5-5" stroke={color.onAccent} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </Svg>
);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 16 },

  tabContent: { gap: 16 },
  routineTags: { gap: 8, marginTop: 4 },
  tabSubtext: { ...type.small, color: color.inkSoft, paddingHorizontal: 4, lineHeight: 18 },

  // Empty State
  emptyCard: { padding: 24, alignItems: 'center', gap: 8, borderRadius: radius.xl },
  emptyIcon: { fontSize: 32 },
  emptyTitle: { ...type.h3, fontSize: 16, textAlign: 'center' },
  emptyText: { ...type.bodyMuted, fontSize: 13, textAlign: 'center', lineHeight: 18 },

  // Forms
  formCard: { padding: 18, gap: 16, borderRadius: radius.xl, backgroundColor: color.card },
  formHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  formTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  formIcon: { fontSize: 18 },
  formTitle: { ...type.h3, fontSize: 16 },
  closeBtn: { fontSize: 16, color: color.inkFaint, padding: 4 },

  formSection: { gap: 10, paddingTop: 10, borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  sectionHeader: { ...type.eyebrow, fontSize: 10, color: color.inkSoft, letterSpacing: 0.8 },

  nameInput: {
    ...type.body,
    fontFamily: font.semibold,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: color.surface,
    color: color.ink,
  },

  primaryBtn: {
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnOff: { opacity: 0.4 },
  primaryBtnText: { ...type.button, color: color.onAccent, fontSize: 14 },

  newBtnContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.xl,
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  plusIconBg: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: color.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newBtnPlus: { fontSize: 16, color: color.primaryInk, fontFamily: font.bold, marginTop: -1 },
  newBtnLabel: { ...type.button, fontSize: 14, color: color.ink, fontFamily: font.semibold },
  pressed: { opacity: 0.7 },

  // Cards & Rows
  listCard: { borderRadius: radius.xl, overflow: 'hidden' },
  rowCard: { padding: 16, gap: 12, borderRadius: radius.xl, backgroundColor: color.card },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  triggerBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: color.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  triggerBadgeIcon: { fontSize: 16 },
  routineBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: color.secondaryFixed ?? color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routineBadgeIcon: { fontSize: 16 },
  placeBadge: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  placeBadgeIcon: { fontSize: 15 },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { ...type.body, fontFamily: font.semibold, color: color.ink },
  off: { color: color.inkFaint },
  broken: { color: color.danger },
  heldText: { ...type.small, fontSize: 11, color: color.warn },
  rowFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  rowCount: { ...type.small, fontSize: 12, color: color.inkSoft },
  rowPick: { fontFamily: font.semibold, color: color.primaryInk },
  confirm: { flexDirection: 'row', gap: 12 },
  keep: { ...type.small, fontFamily: font.semibold, color: color.ink },
  delete: { ...type.small, fontFamily: font.semibold, color: color.danger },

  pickStrip: { gap: 6, marginVertical: 4 },
  routineChip: {
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  routineChipOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  routineChipText: { ...type.small, fontSize: 11, color: color.inkSoft },
  routineChipTextOn: { fontFamily: font.semibold, color: color.primaryInk },

  // Questions Pick List
  pickCard: { borderRadius: radius.lg, overflow: 'hidden', marginTop: 6 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  box: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },
  pickText: { ...type.small, flex: 1, color: color.ink },
  pickType: { ...type.small, fontSize: 10, color: color.inkFaint },
  linkOut: { paddingVertical: 8 },
  linkOutText: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.primaryInk },

  // Routines & Places
  routinesSection: { gap: 16 },
  placesSection: { gap: 16 },
  blockLabel: { marginTop: 8 },
  blockCard: { padding: 14, gap: 10, borderRadius: radius.lg, backgroundColor: color.surface, marginTop: 6 },
  breakName: { ...type.body, fontFamily: font.semibold, color: color.ink, flex: 1 },

  newQuestion: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  newQuestionInput: { flex: 1 },
  smallButton: {
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  smallButtonOff: { backgroundColor: color.inkFaint },
  smallButtonText: { ...type.button, fontSize: 12, color: color.onAccent },

  pickTextBlock: { flex: 1, gap: 2 },
  radiusEdit: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  radiusEditInput: {
    ...type.small,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 4,
    width: 44,
    textAlign: 'center',
  },
  radiusUnit: { ...type.small, color: color.inkFaint },
  placeKind: { padding: 8 },
  newPlace: { padding: 16, gap: 12, borderRadius: radius.xl, backgroundColor: color.card },
  radiusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  radiusLabel: { ...type.small, color: color.inkSoft, flex: 1 },
  radiusInput: { width: 70, textAlign: 'center' },
  noteText: { ...type.small, fontSize: 11, color: color.inkFaint },
});
