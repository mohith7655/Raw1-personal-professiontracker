import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '../components/primitives';
import { DayPicker } from '../components/DayPicker';
import { FilterRail } from '../components/FilterRail';
import { ScreenHeader } from '../components/ScreenHeader';
import { SpeedDialFAB } from '../components/SpeedDialFAB';
import { AfterFiling } from '../components/AfterFiling';
import { EntryFiling } from '../components/EntryFiling';
import { TimeField } from '../components/TimeField';
import { toast } from '../components/Toast';

import { asksAtPlace } from '../lib/asks';
import { isFiled } from '../lib/filing';
import { describe as describeTrigger, spanLabel } from '../lib/triggers';
import { syncAsks, syncBreaks, syncTriggers } from '../notify';
// Both live in `components/NewPlace` now: the check-in offers the same card,
// and one screen owning a control two screens draw is how they drift apart.
import { KindStrip, NewPlace, StarStrip } from '../components/NewPlace';
import { PlaceGlyph } from '../components/PlaceGlyph';
import { kindMenu, kindOfPlace } from '../lib/placeKinds';
import { actions, getState, useStore } from '../store';
import { color, font, hairline, layout, radius, type } from '../theme';
import {
  PLACE_LABEL,
  daysLabel,
  type BreakSlot,
  type Place,
  type PlaceKind,
  type Routine,
} from '../types';
import { VoiceField } from '../components/VoiceField';

export function TriggersScreen({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  /**
   * Which half of the page is showing. `all` is the default and the point:
   * a routine and a place are both things that raise a question, so the page
   * they are read on is one page. The filter narrows it; it does not split it.
   */
  const [activeTab, setActiveTab] = React.useState<'all' | 'routines' | 'places'>('all');
  /** Which creator the ⊕ opened, if either. Nothing is created uninvited. */
  const [adding, setAdding] = React.useState<'routine' | 'place' | null>(null);

  const resync = React.useCallback(() => {
    void syncTriggers(getState());
    void syncAsks(getState());
    void syncBreaks(getState());
  }, []);

  const speedDialActions = React.useMemo(
    () => [
      {
        key: 'routine',
        label: 'Add Routine',
        emoji: '🔄',
        onPress: () => {
          setActiveTab('all');
          setAdding('routine');
        },
      },
      {
        key: 'place',
        label: 'Add Place',
        emoji: '📍',
        onPress: () => {
          setActiveTab('all');
          setAdding('place');
        },
      },
    ],
    [],
  );

  return (
    <View style={styles.root}>
      {/* No menu of its own. Tags are managed where questions are written,
          and the resync it used to offer runs on its own whenever a trigger,
          a place or a routine changes — a button for it was asking the reader
          to know when the app had failed to do its own bookkeeping. */}
      <ScreenHeader title="Triggers" onBack={onBack} compact />

      <View style={styles.topFilterWrapper}>
        <View style={styles.filterContainer}>
          <FilterRail>
            {[
              { key: 'all', label: 'All', count: state.routines.length + state.places.length },
              { key: 'routines', label: 'Routines', count: state.routines.length },
              { key: 'places', label: 'Places', count: state.places.length },
            ].map((tab) => (
              <RailChip
                key={tab.key}
                role="tab"
                label={tab.label}
                count={tab.count}
                on={activeTab === tab.key}
                onPress={() => setActiveTab(tab.key as 'all' | 'routines' | 'places')}
                accessibilityLabel={`${tab.label}, ${tab.count}`}
              />
            ))}
          </FilterRail>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 90 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {activeTab !== 'places' && (
          <View style={styles.tabContent}>
            <Text style={styles.sectionHeader}>ROUTINES</Text>
            <Routines
              adding={adding === 'routine'}
              onDone={() => setAdding(null)}
            />
          </View>
        )}

        {/* Directly under the routines when 'all' is selected */}
        {activeTab !== 'routines' && (
          <View style={styles.tabContent}>
            <Text style={styles.sectionHeader}>PLACES</Text>
            <Places
              onChanged={resync}
              adding={adding === 'place'}
              onDone={() => setAdding(null)}
            />
          </View>
        )}
      </ScrollView>

      <SpeedDialFAB actions={speedDialActions} />

    </View>
  );
}

function Routines({ adding, onDone }: { adding: boolean; onDone: () => void }) {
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

  /**
   * And the triggers, which this screen only ever drew under a routine.
   *
   * One outside every routine was firing and invisible — there is no heading
   * here for the ungrouped, so the moment deciding when a question is asked
   * was the one thing you could not find to change. Its own routine rather
   * than the blocks' "My day", because that one inherits the breaks' switch
   * and is usually off, and a trigger in a switched-off routine is a silenced
   * trigger. See `adoptTriggers`.
   */
  const looseTriggers = state.triggers.filter((t) => !t.routineId).length;
  React.useEffect(() => {
    if (looseTriggers === 0) return;
    if (actions.adoptTriggers('My triggers')) resync();
  }, [looseTriggers, resync]);

  const add = () => {
    // The field was summoned for one routine; it goes when that is made.
    const made = actions.addRoutine(draft);
    if (!made) return;
    setDraft('');
    onDone();
    toast(`${made.label} added. Give it times, and put triggers in it from their own rows.`);
  };

  return (
    <View style={styles.routinesSection}>
      {state.routines.map((routine) => (
        <RoutineRow key={routine.id} routine={routine} onChanged={resync} />
      ))}

      {/* Only when the dial asked for one. A routine is made by naming it —
          there is nowhere to rename one afterwards, so creating it unnamed
          and leaving "New Routine" on the list is not the same thing. */}
      {adding && (
        <Card style={styles.formCard}>
          <View style={styles.newQuestion}>
            <VoiceField
              value={draft}
              onChangeText={setDraft}
              placeholder="e.g. Workday, Weekend, Exercise Routine"
              placeholderTextColor={color.inkFaint}
              onSubmitEditing={add}
              returnKeyType="done"
              autoFocus
              boxed
              rowStyle={styles.newQuestionInput}
              style={styles.nameInput}
            />
            <Pressable
              onPress={add}
              disabled={!draft.trim()}
              accessibilityRole="button"
              accessibilityLabel="Add this routine"
              style={[styles.smallButton, !draft.trim() && styles.smallButtonOff]}
            >
              <Text style={styles.smallButtonText}>Add</Text>
            </Pressable>
          </View>
        </Card>
      )}

      {state.routines.length === 0 && !adding && (
        <Card style={styles.listCard}>
          <Text style={styles.emptyText}>No routines yet — add one with ⊕.</Text>
        </Card>
      )}
    </View>
  );
}

function RoutineRow({ routine, onChanged }: { routine: Routine; onChanged: () => void }) {
  const state = useStore();
  const [confirming, setConfirming] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  /** Whether the optional label controls are open. Shut to begin with. */
  const [draft, setDraft] = React.useState('');

  const held = state.triggers.filter((t) => t.routineId === routine.id);
  const times = state.breaks.slots.filter((s) => s.routineId === routine.id);

  /**
   * The app's own questions assigned to this routine, and which of the four
   * daily meals are not in it yet.
   *
   * Read off the questions rather than held on the routine: a question belongs
   * to at most one routine, so the link lives on the question, and reading it
   * from here keeps the two from disagreeing about which.
   */
  const asked = state.asks.filter((ask) => ask.routineId === routine.id);

  const inside =
    held.length === 0 && times.length === 0 && asked.length === 0
      ? 'Nothing in it yet — add a time slot below'
      : [
          times.length > 0 ? `${times.length} ${times.length === 1 ? 'slot' : 'slots'}` : null,
          held.length > 0 ? `${held.length} ${held.length === 1 ? 'trigger' : 'triggers'}` : null,
          // Questions count as contents now: a routine holding four meal
          // questions and nothing else was reading "nothing in it yet".
          asked.length > 0
            ? `${asked.length} ${asked.length === 1 ? 'question' : 'questions'}`
            : null,
          daysLabel(routine.days),
          routine.enabled ? null : 'all quiet',
        ]
          .filter(Boolean)
          .join(' · ');

  /**
   * What the delete takes with it, named rather than counted in the abstract.
   *
   * The questions are not on this list: a question filed to a routine outlives
   * it and goes back to being asked by the clock — see `routineSilences`. The
   * triggers and the time slots do not outlive it, and a control that says
   * "Delete Routine" while deleting seven triggers has to say so first.
   */
  const going = [
    held.length > 0 ? `${held.length} ${held.length === 1 ? 'trigger' : 'triggers'}` : null,
    times.length > 0 ? `${times.length} ${times.length === 1 ? 'time slot' : 'time slots'}` : null,
  ].filter((part): part is string => !!part);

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
          <EntryFiling scope="routine" tagIds={routine.tagIds ?? []}
            onChange={(tagIds) => { actions.updateRoutine(routine.id, { tagIds }); onChanged(); }} />
          {/* Everything under the filing, faded until it is filed. */}
          <AfterFiling filed={isFiled(state, routine.tagIds ?? [], 'routine')} style={styles.editorRest}>
          <DayPicker
            label="Runs on"
            days={routine.days}
            onChange={(days) => {
              actions.updateRoutine(routine.id, { days });
              onChanged();
            }}
          />

          <View style={styles.routineTags}>
            <Text style={styles.sectionHeader}>QUESTIONS IT ASKS</Text>
            {asked.length === 0 ? (
              <Text style={styles.emptyText}>
                None yet. A question in here is asked only while the routine is on — one switch
                over all of them.
              </Text>
            ) : (
              asked.map((q) => (
                <View key={q.id} style={styles.routineQuestion}>
                  <Text style={styles.routineQuestionText} numberOfLines={2}>
                    {q.question}
                  </Text>
                  <Pressable
                    onPress={() => {
                      actions.updateAsk(q.id, { routineId: undefined });
                      onChanged();
                      toast(`“${q.question}” taken out of ${routine.label}.`);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Take ${q.question} out of ${routine.label}`}
                  >
                    <Text style={styles.routineQuestionDrop}>Remove</Text>
                  </Pressable>
                </View>
              ))
            )}
          </View>

          {/* The largest thing in most routines, and until now the only one
              of its three kinds of contents with no section of its own. Eight
              of them were a comma-joined line in the footer — clipped at the
              card's edge, and pressed up against the delete control, which is
              how a confirmation you cannot read ends up next to a button you
              cannot miss. The header counts them; this is where they are. */}
          <View style={styles.routineTags}>
            <Text style={styles.sectionHeader}>TRIGGERS IN IT</Text>
            {held.length === 0 ? (
              <Text style={styles.emptyText}>
                None in it. A trigger is a moment — an hour, or arriving somewhere — and one
                in here only fires while the routine is on.
              </Text>
            ) : (
              held.map((trigger) => {
                // The same line the dashboard's list reads, from the same
                // place, so a trigger does not describe itself two ways.
                const line = describeTrigger(state, trigger);
                return (
                  <View key={trigger.id} style={styles.routineQuestion}>
                    <View style={styles.routineTriggerBody}>
                      <Text
                        style={[styles.routineTriggerName, !trigger.enabled && styles.off]}
                        numberOfLines={1}
                      >
                        {trigger.label}
                      </Text>
                      <Text
                        style={[styles.routineTriggerWhen, line.broken && styles.routineTriggerBroken]}
                        numberOfLines={1}
                      >
                        {line.broken ? 'Its questions are gone' : line.when}
                        {trigger.enabled ? '' : ' · switched off'}
                      </Text>
                    </View>
                    <Text style={styles.routineQuestionDrop}>
                      {line.count} {line.count === 1 ? 'question' : 'questions'}
                    </Text>
                  </View>
                );
              })
            )}
          </View>

          {times.length > 0 && (
            <Text style={[type.eyebrow, styles.blockLabel]}>
              {times.length === 1 ? 'Time Slot' : 'Time Slots'}
            </Text>
          )}
          {times.map((slot) => (
            <BlockRow key={slot.id} slot={slot} onChanged={onChanged} />
          ))}

          <View style={styles.newQuestion}>
            <VoiceField
              value={draft}
              onChangeText={setDraft}
              placeholder="e.g. Work time, Lunch break, Workout"
              placeholderTextColor={color.inkFaint}
              onSubmitEditing={addTime}
              returnKeyType="done"
              boxed
              rowStyle={styles.newQuestionInput}
              style={styles.nameInput}
            />
            <Pressable
              onPress={addTime}
              style={styles.smallButton}
            >
              <Text style={styles.smallButtonText}>Add Time Slot</Text>
            </Pressable>
          </View>

          {/* Nothing but the delete control. It used to share this row with
              every trigger's name, and a `Text` with no width in a
              space-between row grows to its content — so the list pushed
              "Keep" and "Delete Routine" off the edge of the card, leaving a
              confirmation whose safe answer could not be reached.

              The confirmation names what goes with it, because the triggers
              and time slots inside now go too — see `removeRoutine`. A count
              read off the card the reader is already looking at is the only
              honest version of a control that deletes more than its label. */}
          <View style={styles.rowFoot}>
            {confirming ? (
              <View style={styles.confirmBlock}>
                {going.length > 0 && (
                  <Text style={styles.confirmNote}>
                    {going.join(' and ')} in it will go too.
                  </Text>
                )}
                <View style={styles.confirm}>
                  <Pressable onPress={() => setConfirming(false)} hitSlop={8}>
                    <Text style={styles.keep}>Keep</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      actions.removeRoutine(routine.id);
                      onChanged();
                      toast(
                        going.length > 0
                          ? `${routine.label} removed, with ${going.join(' and ')} in it.`
                          : `${routine.label} removed.`,
                      );
                    }}
                    hitSlop={8}
                  >
                    <Text style={styles.delete}>Delete Routine</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable onPress={() => setConfirming(true)} hitSlop={8}>
                <Text style={styles.delete}>Delete Routine</Text>
              </Pressable>
            )}
          </View>
          </AfterFiling>
        </>
      )}
    </Card>
  );
}

/**
 * One named stretch of the day: what it is called, when it starts, and — if it
 * is a stretch rather than a moment — when it ends.
 *
 * It no longer asks which questions ride on it. That is a decision about the
 * questions, made where they are written; see the note further down.
 */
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

      <TimeField
        label="Start time"
        title={`When does ${slot.label} start?`}
        value={slot.startTime ?? slot.time}
        onChange={(startTime) => {
          actions.updateBreakSlot(slot.id, { startTime, time: startTime });
          onChanged();
        }}
      />

      {/* When it ends, for the blocks that are a stretch rather than a moment.
          Optional, and blank until answered: "Dinner" is a point in the day
          and has no end worth naming, while "Work time" is the whole of one
          and reads as unfinished without it.

          No check that it falls after the start, because the ones that do not
          are real: sleep runs 22:30 to 06:30 and is not a mistake.

          Only the start is scheduled. An end time describes the block; it does
          not add a second notification — a routine of four blocks that each
          fired twice was eight notifications a day, and the closing one always
          arrived at an hour nobody had really chosen. */}
      <TimeField
        label="End time"
        title={`When does ${slot.label} end?`}
        value={slot.hasEndTime ? (slot.endTime ?? '') : ''}
        placeholder="Optional"
        onChange={(endTime) => {
          actions.updateBreakSlot(slot.id, { endTime, hasEndTime: true });
          onChanged();
        }}
      />

      {slot.hasEndTime && (
        <Pressable
          onPress={() => {
            actions.updateBreakSlot(slot.id, { hasEndTime: false, endTime: undefined });
            onChanged();
          }}
          accessibilityRole="button"
          accessibilityLabel={`Clear the end time for ${slot.label}`}
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <Text style={styles.clearEnd}>Clear end time</Text>
        </Pressable>
      )}

      {/* What it asks is deliberately not asked for here.

          A time slot says when part of the day happens; which questions ride
          on it is a decision about the questions, and it is made where they
          are — a question is filed to a routine as it is written. Asking for
          both in this card made naming a stretch of the day into a setup task
          you had to finish before the name would stick.

          Anything already chosen still fires: `askIds` is untouched on the
          stored shape and still read by `prompts` and `notify`. It is no
          longer edited from here. */}
    </Card>
  );
}

function Places({
  onChanged,
  adding,
  onDone,
}: {
  onChanged: () => void;
  adding: boolean;
  onDone: () => void;
}) {
  const state = useStore();
  /** The kind the menu has narrowed the list to, or `all`. */
  const [narrow, setNarrow] = React.useState<PlaceKind | 'all'>('all');
  const menu = kindMenu(state.places);
  // A kind whose last place was moved to another has nothing left to show,
  // so the list goes back to all of them rather than to an empty card.
  const lit = menu.some((row) => row.kind === narrow) ? narrow : 'all';
  const shown = state.places.filter((place) => lit === 'all' || kindOfPlace(place) === lit);

  return (
    <View style={styles.placesSection}>
      {/* The full editor, not a stub row: a place is an address and a radius,
          and one created without them is a fence around the Atlantic. */}
      {adding && (
        <NewPlace
          onSaved={() => {
            // Back to all of them, or a new place of another kind is saved
            // out of sight.
            setNarrow('all');
            onChanged();
            onDone();
          }}
        />
      )}

      {/* The kinds as a menu, once there are two to tell apart — a menu of
          one kind has nothing to choose. A mark and a count each; the lit one
          says its word, so the list says what it has been narrowed to. */}
      {menu.length > 1 && (
        <FilterRail bare>
          <RailChip
            role="radio"
            label="All"
            count={state.places.length}
            on={lit === 'all'}
            onPress={() => setNarrow('all')}
            accessibilityLabel={`All places, ${state.places.length}`}
          />
          {menu.map(({ kind, count }) => (
            <RailChip
              key={kind}
              role="radio"
              kind={kind}
              label={lit === kind ? PLACE_LABEL[kind] : undefined}
              count={count}
              on={lit === kind}
              onPress={() => setNarrow(lit === kind ? 'all' : kind)}
              accessibilityLabel={`${PLACE_LABEL[kind]}, ${count} ${count === 1 ? 'place' : 'places'}`}
            />
          ))}
        </FilterRail>
      )}

      <Card style={styles.listCard}>
        {state.places.length === 0 ? (
          <Text style={styles.emptyText}>No saved places yet — add one with ⊕.</Text>
        ) : (
          shown.map((place, i) => (
            <PlaceRow
              key={place.id}
              place={place}
              first={i === 0}
              onChanged={onChanged}
              // A place given another kind while the list is narrowed takes
              // the menu with it, rather than vanishing from under the thumb
              // that moved it.
              onKind={(kind) => {
                if (lit !== 'all') setNarrow(kind);
              }}
            />
          ))
        )}
      </Card>
    </View>
  );
}

/**
 * One chip on either of this screen's rails — the three lists at the top, and
 * the kinds over the places: a word or a kind's mark, and how many it holds.
 */
function RailChip({
  role,
  kind,
  label,
  count,
  on,
  onPress,
  accessibilityLabel,
}: {
  role: 'tab' | 'radio';
  kind?: PlaceKind;
  label?: string;
  count: number;
  on: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={{ selected: on }}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.filterChip, on && styles.filterChipActive, pressed && styles.pressed]}
    >
      {kind && <PlaceGlyph kind={kind} color={on ? color.ink : color.inkSoft} />}
      {label && <Text style={[styles.filterChipText, on && styles.filterChipTextActive]}>{label}</Text>}
      <Text style={[styles.chipCount, on && styles.chipCountActive]}>{count}</Text>
    </Pressable>
  );
}

function PlaceRow({
  place,
  first,
  onChanged,
  onKind,
}: {
  place: Place;
  first: boolean;
  onChanged: () => void;
  /** Told when the place is given another kind, so the menu can follow it. */
  onKind: (kind: PlaceKind) => void;
}) {
  const state = useStore();
  const [confirming, setConfirming] = React.useState(false);
  const [open, setOpen] = React.useState(false);

  const worn = (place.tagIds ?? [])
    .map((id) => state.tags.find((t) => t.id === id)?.label)
    .filter((label): label is string => !!label);

  /** The questions this place raises — assigned to it, or hung on its fence. */
  const asked = asksAtPlace(state, place.id);

  return (
    <View style={!first && styles.divided}>
      <View style={styles.pick}>
        <View style={styles.placeBadge}>
          <PlaceGlyph kind={kindOfPlace(place)} color={color.inkSoft} />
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
            {/* What it actually raises, said the way a routine says it two
                sections above. A place with an address and nothing else on the
                row gives no way to tell the one that asks four questions from
                the one that has been sitting there since it was made. */}
            {asked.length > 0
              ? ` · ${asked.length} ${asked.length === 1 ? 'question' : 'questions'}`
              : ''}
            {/* On the closed row, because a timer you have to expand a place to
                see is one you will not remember setting. */}
            {place.stayMinutes ? ` · ⏱ ${spanLabel(place.stayMinutes)}` : ''}
            {/* Drawn rather than counted: four stars is read at a glance where
                "4/5" is read as a number and then converted. */}
            {place.rating ? ` · ${'★'.repeat(place.rating)}` : ''}
            {worn.length > 0 ? ` · ${worn.join(' · ')}` : ''}
          </Text>
        </Pressable>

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
          <EntryFiling scope="place" tagIds={place.tagIds ?? []}
            onChange={(tagIds) => { actions.updatePlace(place.id, { tagIds }); onChanged(); }} />
          <AfterFiling filed={isFiled(state, place.tagIds ?? [], 'place')}>
          <KindStrip
            name={place.name}
            value={kindOfPlace(place)}
            onChange={(kind) => {
              actions.updatePlace(place.id, { kind });
              onChanged();
              onKind(kind);
            }}
          />

          {/* No resync: a rating is an opinion about the place and changes
              nothing about when the phone watches it. */}
          <View style={styles.placeStay}>
            <Text style={styles.sectionHeader}>WHAT I MAKE OF IT</Text>
            <StarStrip
              name={place.name}
              value={place.rating}
              onChange={(rating) => actions.updatePlace(place.id, { rating })}
            />
          </View>
          </AfterFiling>
        </View>
      )}
    </View>
  );
}

/** The filter pill's height, and the radius that follows from it. */
const FILTER_H = 30;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  topFilterWrapper: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: color.surface,
  },
  /**
   * One capsule of three, built like the day's tally and the tab bar.
   *
   * The chosen tab used to be a solid accent pill, which made this the loudest
   * thing on a screen whose job is to list what is set up — a filter announcing
   * itself over the routines and places it filters. Lifted out in white on the
   * sunken ground instead: the same switch the check-in card uses, and the same
   * one at the foot of the app, so a segmented control reads as a segmented
   * control wherever it turns up.
   */
  filterContainer: {
    backgroundColor: color.sunken,
    borderRadius: radius.full,
    padding: 4,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    // Half the pill's height rather than `radius.full`: a radius of 999 on a
    // box this small is dropped on the Android release build and the pill
    // comes out square — the same reason the tally and the nav pill say 15.
    borderRadius: FILTER_H / 2,
    borderWidth: hairline.borderWidth,
    borderColor: 'transparent',
    backgroundColor: 'transparent',
    height: FILTER_H,
    paddingHorizontal: 14,
  },
  filterChipActive: {
    backgroundColor: color.card,
    borderColor: color.line,
  },
  filterChipText: {
    ...type.small,
    fontSize: 12,
    fontFamily: font.medium,
    color: color.inkSoft,
  },
  filterChipTextActive: {
    fontFamily: font.semibold,
    color: color.ink,
  },
  chipCount: {
    ...type.small,
    fontSize: 10,
    fontFamily: font.semibold,
    color: color.inkFaint,
  },
  // The count on the chosen tab, which now sits on white rather than on the
  // accent: it goes back to the accent's own ink, which is what a number
  // beside a word reads as everywhere else in the app.
  chipCountActive: {
    color: color.primary,
  },
  scroll: { flex: 1 },
  // flexGrow, not flex: the container still grows past the viewport when the
  // list is long — it only claims the *spare* room when the page is short, so
  // there is something for the button below to be pushed to the bottom of.
  content: { paddingHorizontal: layout.pageGutter, paddingTop: layout.pageTop, gap: layout.sectionGap, flexGrow: 1 },

  tabContent: { gap: layout.sectionGap, flexGrow: 1 },
  routineTags: { gap: 8, marginTop: 4 },

  // Empty State
  emptyText: { ...type.bodyMuted, fontSize: 13, textAlign: 'center', lineHeight: 18 },

  // Forms
  formCard: { padding: layout.pageGutter, gap: layout.sectionGap, borderRadius: radius.xl, backgroundColor: color.card },

  sectionHeader: { ...type.eyebrow, fontSize: 10, color: color.inkSoft, letterSpacing: 0.8 },

  nameInput: { ...type.body, fontFamily: font.semibold, color: color.ink },


  /**
   * Sits just above the bottom bar, not stranded under the last card.
   *
   * `marginTop: 'auto'` rather than a spacer view: it absorbs whatever room is
   * left over, so on a near-empty page the button settles against the nav
   * instead of floating in the middle of the screen — and on a full one it
   * keeps the ordinary 16px gap after the last row rather than the doubled gap
   * a zero-height spacer would leave inside a `gap`-spaced column.
   */
  pressed: { opacity: 0.7 },
  // Quiet: undoing an optional field should not read as loud as the field.
  clearEnd: { ...type.small, color: color.inkSoft, marginTop: -4 },

  // Cards & Rows
  listCard: { borderRadius: radius.xl, overflow: 'hidden' },
  rowCard: { padding: 16, gap: 12, borderRadius: radius.xl, backgroundColor: color.card },
  /** A routine's editor under its filing, spaced as the card is. */
  editorRest: { gap: 12 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  routineBadge: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    backgroundColor: color.secondaryFixed ?? color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routineBadgeIcon: { fontSize: 16 },
  placeBadge: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { ...type.body, fontFamily: font.semibold, color: color.ink },
  off: { color: color.inkFaint },
  // Right-aligned rather than spread: the only thing on it is the delete
  // control, and space-between over one child is a rule with nothing to space.
  rowFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: 8 },
  confirm: { flexDirection: 'row', gap: 12 },
  // The warning above the pair rather than beside it: the two answers sit at
  // the right edge of the card, and a sentence sharing that row is a sentence
  // competing with them for the same few points of width.
  confirmBlock: { alignItems: 'flex-end', gap: 6, flex: 1 },
  confirmNote: { ...type.small, fontSize: 11, color: color.inkSoft, textAlign: 'right' },
  keep: { ...type.small, fontFamily: font.semibold, color: color.ink },
  delete: { ...type.small, fontFamily: font.semibold, color: color.danger },


  // Questions Pick List
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },

  // Triggers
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
  optionalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  optionalNote: { ...type.small, fontSize: 11, color: color.inkFaint, flex: 1 },
  optionalChevron: { ...type.small, fontSize: 12, color: color.inkFaint },
  routineQuestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  routineQuestionText: { ...type.small, fontSize: 12, flex: 1, color: color.ink },
  routineQuestionDrop: { ...type.small, fontSize: 11, color: color.inkSoft },
  /**
   * A trigger's two lines: what it is called, and what it does.
   *
   * `flex: 1` on the wrapper rather than on the text inside it — a `Text` that
   * flexes inside a column stretches down the row instead of along it, and the
   * width is what has to be claimed here so the count on the right cannot be
   * pushed off the card.
   */
  routineTriggerBody: { flex: 1, gap: 1 },
  routineTriggerName: { ...type.small, fontSize: 12, color: color.ink, fontFamily: font.semibold },
  routineTriggerWhen: { ...type.small, fontSize: 11, color: color.inkSoft },
  routineTriggerBroken: { color: color.warn },
  routineAdd: {
    marginTop: 8,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.primary,
  },
  routineAddText: { ...type.small, fontSize: 12, color: color.primary },
  pressedRow: { opacity: 0.6 },
  placeKind: { padding: 8 },
  placeStay: { gap: 8, marginTop: 4 },
});
