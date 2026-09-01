import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '../components/primitives';
import { DayPicker } from '../components/DayPicker';
import { ScreenHeader } from '../components/ScreenHeader';
import { SegmentedTabs } from '../components/SegmentedTabs';
import { SpeedDialFAB } from '../components/SpeedDialFAB';
import { TagManager } from '../components/TagManager';
import { TagRow } from '../components/TagRow';
import { ThreeDotsMenu } from '../components/ThreeDotsMenu';
import { TimeField } from '../components/TimeField';
import { toast } from '../components/Toast';

import { syncAsks, syncBreaks, syncTriggers } from '../notify';
// Both live in `components/NewPlace` now: the check-in offers the same card,
// and one screen owning a control two screens draw is how they drift apart.
import { KindStrip, NewPlace } from '../components/NewPlace';
import { actions, getState, useStore } from '../store';
import { color, font, hairline, nav, navDockPadding, radius, type } from '../theme';
import {
  DEFAULT_PLACE_RADIUS,
  PLACE_FALLBACK,
  daysLabel,
  type AskAnchor,
  type BreakSlot,
  type Place,
  type Routine,
} from '../types';

const anchorKey = (kind: AskAnchor['kind'], ref: string) => `${kind}:${ref}`;

export function TriggersScreen({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const [activeTab, setActiveTab] = React.useState<'routines' | 'places'>('routines');
  const [tagManagerOpen, setTagManagerOpen] = React.useState(false);

  const resync = React.useCallback(() => {
    void syncTriggers(getState());
    void syncAsks(getState());
    void syncBreaks(getState());
  }, []);

  const headerMenuItems = React.useMemo(
    () => [
      {
        key: 'tags',
        label: 'Manage Tags & Categories',
        emoji: '🏷️',
        onPress: () => setTagManagerOpen(true),
      },
      {
        key: 'resync',
        label: 'Resync Triggers & Fences',
        emoji: '🔄',
        onPress: () => {
          resync();
          toast('Triggers and geofences re-synced.');
        },
      },
    ],
    [resync],
  );

  const speedDialActions = React.useMemo(() => {
    if (activeTab === 'routines') {
      return [
        {
          key: 'routine',
          label: 'Add Routine Block',
          emoji: '🎯',
          onPress: () => {
            const made = actions.addRoutine('New Routine');
            if (made) toast(`Created ${made.label}`);
          },
        },
        {
          key: 'break',
          label: 'Add Break / Schedule Slot',
          emoji: '☕',
          onPress: () => {
            // addBreakSlot(time, minutes, label, routineId?, kind?)
            actions.addBreakSlot('15:30', 30, 'Coffee Break', undefined, 'break');
            toast('Added Coffee Break slot');
          },
        },
        {
          key: 'tags',
          label: 'Manage Tags & Categories',
          emoji: '🏷️',
          onPress: () => setTagManagerOpen(true),
        },
      ];
    }
    return [
      {
        key: 'place',
        label: 'Add New Place',
        emoji: '📍',
        onPress: () => {
          // addPlace(name, address, latitude, longitude, radius, kind). A place
          // made from a menu has no coordinates yet — it is named here and
          // given its position from the place editor, so 0,0 stands for
          // "not located" rather than for the Atlantic.
          const made = actions.addPlace(
            'New Location',
            '',
            0,
            0,
            DEFAULT_PLACE_RADIUS,
            PLACE_FALLBACK,
          );
          toast(`Added ${made.name}`);
        },
      },
      {
        key: 'tags',
        label: 'Manage Tags & Categories',
        emoji: '🏷️',
        onPress: () => setTagManagerOpen(true),
      },
    ];
  }, [activeTab]);

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Triggers & Places"
        onBack={onBack}
        compact
        right={<ThreeDotsMenu items={headerMenuItems} />}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + nav.scrollClearance + 60 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >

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
              Saved locations (e.g. Home, Office, Gym). A question set to be raised at a place watches the ones kept here.
            </Text>
            <Places onChanged={resync} />
          </View>
        )}
      </ScrollView>

      <SpeedDialFAB actions={speedDialActions} />

      {/* Floating Bottom Menu Dock */}
      <View
        style={[styles.bottomMenuDock, { paddingBottom: navDockPadding(insets.bottom) }]}
        pointerEvents="box-none"
      >
        <SegmentedTabs
          tabs={[
            { key: 'routines', label: 'Routines', count: state.routines.length },
            { key: 'places', label: 'Places', count: state.places.length },
          ]}
          value={activeTab}
          onChange={setActiveTab}
          variant="floating"
        />
      </View>

      {tagManagerOpen && (
        <TagManager onClose={() => setTagManagerOpen(false)} />
      )}
    </View>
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
  /** Whether the optional label controls are open. Shut to begin with. */
  const [tagging, setTagging] = React.useState(false);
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

  /** The labels already on it, for the shut header — see `optionalNote`. */
  const worn = (routine.tagIds ?? [])
    .map((id) => state.tags.find((t) => t.id === id)?.label)
    .filter((label): label is string => !!label);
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
              {/* Opt-in, like the same controls on a question. A routine works
                  perfectly well carrying no labels at all, and this sat open
                  above the thing people actually come here for — what the
                  routine asks. */}
              <Pressable
                onPress={() => setTagging((was) => !was)}
                accessibilityRole="button"
                accessibilityState={{ expanded: tagging }}
                accessibilityLabel="Tags on everything it raises, optional"
                style={({ pressed }) => [styles.optionalHead, pressed && styles.pressed]}
              >
                <Text style={styles.sectionHeader}>TAGS ON EVERYTHING IT RAISES</Text>
                <Text style={styles.optionalNote} numberOfLines={1}>
                  {worn.length > 0 ? worn.join(' · ') : 'Optional'}
                </Text>
                <Text style={styles.optionalChevron}>{tagging ? '⌃' : '⌄'}</Text>
              </Pressable>

              {tagging && (
                <TagRow
                  tags={state.tags}
                  chosen={routine.tagIds ?? []}
                  onToggle={(tagId) => {
                    actions.toggleTagOn({ kind: 'routine', id: routine.id }, tagId);
                    onChanged();
                  }}
                />
              )}
            </View>
          )}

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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  // The same dock the root BottomNav uses — centred, transparent, and clear of
  // taps either side of the capsule. Only the pinning is this screen's own.
  bottomMenuDock: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 8,
    backgroundColor: 'transparent',
    zIndex: 100,
  },
  scroll: { flex: 1 },
  // flexGrow, not flex: the container still grows past the viewport when the
  // list is long — it only claims the *spare* room when the page is short, so
  // there is something for the button below to be pushed to the bottom of.
  content: { paddingHorizontal: 16, paddingTop: 16, gap: 16, flexGrow: 1 },

  tabContent: { gap: 16, flexGrow: 1 },
  routineTags: { gap: 8, marginTop: 4 },
  tabSubtext: { ...type.small, color: color.inkSoft, paddingHorizontal: 4, lineHeight: 18 },

  // Empty State
  emptyText: { ...type.bodyMuted, fontSize: 13, textAlign: 'center', lineHeight: 18 },

  // Forms
  formCard: { padding: 18, gap: 16, borderRadius: radius.xl, backgroundColor: color.card },
  formTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  formIcon: { fontSize: 18 },
  formTitle: { ...type.h3, fontSize: 16 },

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
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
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
  rowFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  rowCount: { ...type.small, fontSize: 12, color: color.inkSoft },
  confirm: { flexDirection: 'row', gap: 12 },
  keep: { ...type.small, fontFamily: font.semibold, color: color.ink },
  delete: { ...type.small, fontFamily: font.semibold, color: color.danger },


  // Questions Pick List
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },

  // Triggers & Places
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
  routineQuestionDrop: { ...type.small, fontSize: 11, color: color.textMuted },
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
});
