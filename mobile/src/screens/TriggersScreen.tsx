import React from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Card } from '../components/primitives';
import { DayPicker } from '../components/DayPicker';
import { ScreenHeader } from '../components/ScreenHeader';
import { Select } from '../components/Select';
import { toast } from '../components/Toast';
import { OFFSETS, anchorOptions, offsetLabel } from '../lib/asks';
import { fromMinutes, minutesOfDay } from '../lib/date';
import { describe, spanLabel } from '../lib/triggers';
import { REMINDERS_SUPPORTED, syncAsks, syncTriggers } from '../notify';
import {
  PLACES_SUPPORTED,
  findAddress,
  hereNow,
  openPlaceSettings,
  placeAccess,
  requestPlaceAccess,
  type PlaceAccess,
} from '../places';
import { actions, getState, useStore } from '../store';
import { color, hairline, radius, type } from '../theme';
import {
  DEFAULT_PLACE_RADIUS,
  daysLabel,
  TYPE_LABEL,
  type AskAnchor,
  type Place,
  type Trigger,
  type TriggerWhen,
} from '../types';

/**
 * Triggers — a set of your questions, and the thing that raises them.
 *
 * The check-in asks at five fixed times, which is the right shape for a
 * journal and the wrong one for anything tied to a life. This is the other
 * half: ten minutes after work ends, twenty minutes after you get to the gym.
 * Same questions, raised by a moment you named rather than one the app picked.
 *
 * Two kinds, and they are genuinely different mechanisms rather than a setting.
 * A **time** trigger is a daily notification, and can hang off something else
 * that moves — lunch, a break, another question — the same way a single
 * question can. A **place** trigger is a geofence: the OS holds it and wakes
 * the app when the line is crossed, which is the only way it can work with the
 * app closed, and the price is that "when you arrive" means "shortly after".
 *
 * Questions are referenced, never copied. The same question can be raised by a
 * trigger, by the check-in and by its own clock, and editing it in Questions
 * changes it everywhere.
 */

const CLOCK = [
  '05:00', '06:00', '07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00',
  '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00', '22:00', '23:00',
];

/** How long after arriving. Zero is the moment the fence reports the crossing. */
const WAITS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120];

/** Metres. Below ~100 a fence misses as often as it fires — see `Place`. */
/**
 * What a radius is allowed to be, in metres.
 *
 * Not a list of choices — those were five round numbers standing in for a
 * measurement the user is better placed to judge than the app is, and a flat
 * that needs 60m and a campus that needs 800m were both being asked to pick
 * 150. The bounds are the platform's, not a preference: below `MIN_RADIUS` a
 * geofence misses more often than it fires, and Android stops honouring one
 * long before `MAX_RADIUS`.
 */
export const MIN_RADIUS = 50;
export const MAX_RADIUS = 5000;

/** Whatever was typed, brought inside what a geofence can actually do. */
export function clampRadius(metres: number): number {
  if (!Number.isFinite(metres) || metres <= 0) return DEFAULT_PLACE_RADIUS;
  return Math.round(Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, metres)));
}

/** The reading under the field, so a number means something before it is saved. */
function radiusNote(metres: number): string {
  if (!Number.isFinite(metres) || metres <= 0) return 'Metres from the centre';
  if (metres < 100) return `${metres}m — tight; the phone may miss a crossing`;
  if (metres <= 150) return `${metres}m — this building`;
  if (metres <= 500) return `${metres}m — this block`;
  return `${metres}m — this area`;
}


const anchorKey = (kind: AskAnchor['kind'], ref: string) => `${kind}:${ref}`;
const NO_ANCHOR = 'none';
const NEW_PLACE = 'new';

export function TriggersScreen({
  onBack,
  onOpenQuestions,
}: {
  onBack: () => void;
  /** Questions live on their own screen; this is the way to it. */
  onOpenQuestions?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const [label, setLabel] = React.useState('');
  const [kind, setKind] = React.useState<'time' | 'place'>('time');

  // time
  const [time, setTime] = React.useState('18:00');
  const [anchor, setAnchor] = React.useState<AskAnchor | null>(null);

  // place
  const [placeId, setPlaceId] = React.useState<string>(NEW_PLACE);
  const [on, setOn] = React.useState<'arrive' | 'leave'>('arrive');
  const [wait, setWait] = React.useState(20);

  // questions
  const [picked, setPicked] = React.useState<string[]>([]);
  /** How the saved trigger will be recognised in the list. */
  const [days, setDays] = React.useState<number[] | undefined>(undefined);

  const options = React.useMemo(() => anchorOptions(state), [state]);
  const anchored = anchor
    ? options.find((o) => o.kind === anchor.kind && o.ref === anchor.ref)
    : undefined;

  // What the trigger would actually fire at, so the choice is not made blind.
  const firesAt = anchored
    ? fromMinutes(Math.max(0, Math.min(1439, minutesOfDay(anchored.time) + (anchor?.offset ?? 0))))
    : time;

  const place = state.places.find((p) => p.id === placeId);

  const resync = React.useCallback(() => {
    void syncTriggers(getState());
    // A question a trigger owns stops carrying its own daily nudge, so the
    // questions' schedule has to be rewritten whenever a trigger changes.
    void syncAsks(getState());
  }, []);

  const toggleQuestion = (id: string) =>
    setPicked((current) =>
      current.includes(id) ? current.filter((q) => q !== id) : [...current, id],
    );

  /** Writes the typed question into the journal and ticks it for this trigger. */

  /**
   * A trigger needs a moment, not a question.
   *
   * Questions used to be required, which made the commonest thing you might
   * want — a nudge at six, a nudge when you get to the gym — impossible to
   * build. A trigger with none is a notification that says its own name; the
   * questions are what it carries when it has some.
   */
  const ready = kind === 'time' || (!!place && placeId !== NEW_PLACE);

  const add = () => {
    if (!ready) return;
    const when: TriggerWhen =
      kind === 'time'
        ? { kind: 'time', time: firesAt, anchor: anchored ? (anchor ?? undefined) : undefined }
        : { kind: 'place', placeId, on, after: wait };

    const named = label.trim() || defaultLabel(kind, when, place, firesAt);
    actions.addTrigger(named, when, picked, { days });

    setLabel('');
    setPicked([]);
    setAnchor(null);
    setDays(undefined);
    resync();

    toast(
      kind === 'time'
        ? REMINDERS_SUPPORTED
          ? `Asking at ${firesAt}, daily.`
          : 'Saved. Notifications need the phone app; the check-in will still ask.'
        : PLACES_SUPPORTED
          ? `Watching ${place?.name}. ${wait > 0 ? `Asking ${spanLabel(wait)} after you ${on}.` : 'Asking when you get there.'}`
          : 'Saved. Watching a place needs the phone app.',
    );
  };

  /**
   * The two halves said back as sentences.
   *
   * A summary under each heading, so the form reads as the thing it is
   * building rather than as a set of fields — and so an unfinished half says
   * what it is still missing instead of going quiet.
   */
  const ifLine =
    kind === 'time'
      ? `${daysLabel(days)} at ${firesAt}`
      : placeId && placeId !== NEW_PLACE
        ? `${wait > 0 ? `${spanLabel(wait)} after ` : 'On '}${on === 'arrive' ? 'arriving at' : 'leaving'} ${state.places.find((p) => p.id === placeId)?.name ?? 'a place'}`
        : 'Pick a place';

  const thenLine =
    picked.length === 0
      ? 'Just nudge me — pick questions below to ask something'
      : `Ask ${picked.length} ${picked.length === 1 ? 'question' : 'questions'}`;

  return (
    <View style={styles.root}>
      <ScreenHeader title="Triggers" onBack={onBack} compact />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.note}>
          A trigger is a sentence: <Text style={styles.strong}>if</Text> something happens,{' '}
          <Text style={styles.strong}>then</Text> ask these. The something is a time you pick or a
          place you reach; the questions are ones you have written, and answering one here is the same
          as answering it anywhere else.
        </Text>

        {state.triggers.length > 0 && (
          <>
            <Text style={[type.label, styles.label]}>
              {state.triggers.length} set up
            </Text>
            {state.triggers.map((trigger) => (
              <TriggerRow
                key={trigger.id}
                trigger={trigger}
                onChanged={resync}
                onOpenQuestions={onOpenQuestions}
              />
            ))}
          </>
        )}

        <Text style={[type.label, styles.label, styles.gap]}>New trigger</Text>

        {/* If, then. Borrowed from the shape phone routines have settled on,
            because a trigger is the same sentence: something happens, and then
            something is asked. Two named halves make the sentence visible —
            without them this was one long column of controls, and which of
            them were the condition and which the consequence had to be worked
            out from their names. */}
        <Section step="If" summary={ifLine} />

        <Select
          label="Raised by"
          title="What sets it off?"
          value={kind}
          options={[
            { value: 'time', label: 'A time of day' },
            { value: 'place', label: 'Location' },
          ]}
          onChange={(next) => setKind(next as 'time' | 'place')}
        />

        {kind === 'time' ? (
          <>
            {!anchored && (
              <Select
                label="At"
                title="What time?"
                value={time}
                options={CLOCK.map((t) => ({ value: t, label: t }))}
                onChange={setTime}
              />
            )}

            {options.length > 0 && (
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
                onChange={(key) => {
                  if (key === NO_ANCHOR) return setAnchor(null);
                  const hit = options.find((o) => anchorKey(o.kind, o.ref) === key);
                  if (hit) setAnchor({ kind: hit.kind, ref: hit.ref, offset: anchor?.offset ?? 0 });
                }}
              />
            )}

            {anchored && (
              <>
                <Select
                  label="How long after"
                  title={`How far from ${anchored.label}?`}
                  value={String(anchor?.offset ?? 0)}
                  options={OFFSETS.map((o) => ({
                    value: String(o),
                    label: offsetLabel(o),
                    note: fromMinutes(Math.max(0, Math.min(1439, minutesOfDay(anchored.time) + o))),
                  }))}
                  onChange={(next) => setAnchor({ ...anchor!, offset: Number(next) })}
                />
                <Text style={styles.note}>
                  Firing at {firesAt} today. Move {anchored.label} and this moves with it.
                </Text>
              </>
            )}
          </>
        ) : (
          <>
            <LocationAccess />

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

            <Select
              label="Ask after"
              title="How long after?"
              value={String(wait)}
              options={WAITS.map((w) => ({ value: String(w), label: spanLabel(w) }))}
              onChange={(next) => setWait(Number(next))}
            />

            <Text style={styles.note}>
              The phone reports a crossing when it notices one, not the instant it happens — a few
              minutes either way, and nothing at all while location is off. Every place trigger is
              &ldquo;shortly after&rdquo;.
            </Text>
          </>
        )}

        <DayPicker days={days} onChange={setDays} />

        <Section step="Then" summary={thenLine} />

        {state.asks.length === 0 ? (
          <Text style={styles.note}>
            Nothing written yet. A trigger picks from questions you have written.
          </Text>
        ) : (
          <Card style={styles.pickCard}>
            {state.asks.map((ask, i) => {
              const chosen = picked.includes(ask.id);
              return (
                <Pressable
                  key={ask.id}
                  onPress={() => toggleQuestion(ask.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: chosen }}
                  accessibilityLabel={ask.question}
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

        {/* Written on the Questions screen, chosen here. A second place to write one
            meant two ways in to the same list, and a question typed here that
            fires at the trigger's own time is not the same object as one given
            a time of its own — which is what the other screen is for. */}
        <Pressable
          onPress={onOpenQuestions}
          accessibilityRole="button"
          style={({ pressed }) => [styles.linkOut, pressed && styles.pressed]}
        >
          <Text style={styles.linkOutText}>Write a new question →</Text>
        </Pressable>

        {/* Named last, and given a face. A routine is recognised in a list by
            its icon and its colour long before its name is read, which is why
            phone routines ask for all three at the point of saving rather than
            opening with a blank name field. */}
        <Section step="Call it" summary={label.trim() || 'Unnamed trigger'} />

        <TextInput
          value={label}
          onChangeText={setLabel}
          placeholder="“After work”, “At the gym”"
          placeholderTextColor={color.textMuted}
          style={styles.input}
        />


        <Pressable
          onPress={add}
          disabled={!ready}
          accessibilityRole="button"
          style={[styles.primary, !ready && styles.primaryOff]}
        >
          <Text style={styles.primaryText}>
            {kind === 'place' && placeId === NEW_PLACE
              ? 'Pick a place'
              : picked.length === 0
                ? 'Add trigger · just a nudge'
                : `Add trigger · ${picked.length} ${picked.length === 1 ? 'question' : 'questions'}`}
          </Text>
        </Pressable>

        {state.places.length > 0 && (
          <>
            <Text style={[type.label, styles.label, styles.gap]}>Saved places</Text>
            <Card style={styles.pickCard}>
              {state.places.map((p, i) => (
                <PlaceRow key={p.id} place={p} first={i === 0} onChanged={resync} />
              ))}
            </Card>
            <Text style={styles.note}>
              Deleting a place deletes the triggers that watched it. A fence with no coordinates is
              not a trigger that fires late — it is one that can never fire.
            </Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}

/** A name for a trigger the user did not name, read off what it does. */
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

// ── existing triggers ───────────────────────────────────────────────────

/**
 * One half of the sentence: the step, and what it currently says.
 *
 * The word is the anchor — "If" and "Then" are what make a column of controls
 * legible as a rule — and the line under it is that half read back, so the two
 * can be checked against each other without scrolling between them.
 */
function Section({ step, summary }: { step: string; summary: string }) {
  return (
    <View style={styles.step}>
      <Text style={styles.stepWord}>{step}</Text>
      <Text style={styles.stepLine} numberOfLines={2}>
        {summary}
      </Text>
    </View>
  );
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
  const [confirming, setConfirming] = React.useState(false);
  /**
   * Whether the question list is open on this row.
   *
   * A trigger is worth building before you know what it should ask — "when I
   * get to the flat" is a real thing to have written down, and the questions
   * come later. Until now the count on this row was a statement of fact with
   * nothing to do about it: a trigger saved with none could only be given
   * questions from the Questions screen, one at a time, which is the
   * wrong way round when the thing you are holding is the trigger.
   */
  const [picking, setPicking] = React.useState(false);

  return (
    <Card style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.rowText}>
          <Text style={[styles.rowLabel, !trigger.enabled && styles.off]} numberOfLines={1}>
            {trigger.label}
          </Text>
          <Text style={[type.small, line.broken && styles.broken]} numberOfLines={2}>
            {line.broken ? 'Its questions are gone' : line.when}
          </Text>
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

      <View style={styles.rowFoot}>
        <Pressable
          onPress={() => setPicking((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel={`${line.count} questions. Choose what ${trigger.label} asks.`}
          hitSlop={8}
        >
          <Text style={styles.rowCount}>
            {line.count} {line.count === 1 ? 'question' : 'questions'}
            <Text style={styles.rowPick}>{picking ? ' · Done' : ' · Change'}</Text>
          </Text>
        </Pressable>
        {confirming ? (
          <View style={styles.confirm}>
            <Pressable onPress={() => setConfirming(false)} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.keep}>Keep</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                actions.removeTrigger(trigger.id);
                onChanged();
              }}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={styles.delete}>Delete</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={() => setConfirming(true)}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${trigger.label}`}
            hitSlop={8}
          >
            <Text style={styles.delete}>Delete</Text>
          </Pressable>
        )}
      </View>

      {/* Written on the Questions screen, ticked here — the same list the form
          offers, and the same one edited from a question's own row. Three ways
          into one link, because a trigger and its questions get built in
          whichever order the day happens to supply them. */}
      {picking &&
        (state.asks.length === 0 ? (
          <Pressable
            onPress={onOpenQuestions}
            disabled={!onOpenQuestions}
            accessibilityRole="button"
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
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: chosen }}
                  accessibilityLabel={ask.question}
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
  /**
   * The radius, editable in place.
   *
   * A radius is a guess until you have stood at the edge of it and watched
   * whether the phone noticed — which is exactly the point at which the app
   * used to offer no way to change it. Committed on blur rather than per
   * keystroke, so half-typed numbers never reach the saved fence.
   */
  const [radiusText, setRadiusText] = React.useState(String(place.radius));

  const commitRadius = () => {
    const next = clampRadius(Number(radiusText));
    setRadiusText(String(next));
    if (next !== place.radius) {
      actions.updatePlace(place.id, { radius: next });
      // The fences carry the old radius until they are rewritten.
      onChanged();
      toast(`${place.name} is now ${next}m`);
    }
  };

  return (
    <View style={[styles.pick, !first && styles.divided]}>
      <View style={styles.pickTextBlock}>
        <Text style={styles.rowLabel} numberOfLines={1}>
          {place.name}
        </Text>
        <Text style={type.small} numberOfLines={1}>
          {place.address || `${place.latitude.toFixed(4)}, ${place.longitude.toFixed(4)}`}
        </Text>
      </View>

      <View style={styles.radiusEdit}>
        <TextInput
          value={radiusText}
          onChangeText={setRadiusText}
          onBlur={commitRadius}
          onSubmitEditing={commitRadius}
          keyboardType="number-pad"
          returnKeyType="done"
          style={styles.radiusEditInput}
          accessibilityLabel={`Radius for ${place.name}, in metres`}
        />
        <Text style={styles.radiusUnit}>m</Text>
      </View>
      {confirming ? (
        <View style={styles.confirm}>
          <Pressable onPress={() => setConfirming(false)} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.keep}>Keep</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              actions.removePlace(place.id);
              onChanged();
            }}
            accessibilityRole="button"
            hitSlop={8}
          >
            <Text style={styles.delete}>Delete</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => setConfirming(true)}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${place.name}`}
          hitSlop={8}
        >
          <Text style={styles.delete}>Delete</Text>
        </Pressable>
      )}
    </View>
  );
}

// ── location ────────────────────────────────────────────────────────────

/**
 * What the app is currently allowed to know about where you are.
 *
 * Stated rather than assumed, because the difference between the two granted
 * states is the difference between a trigger that fires and one that does not:
 * with foreground-only permission Android will not report a crossing while the
 * app is closed, which is every crossing that matters.
 */
function LocationAccess() {
  const [access, setAccess] = React.useState<PlaceAccess | null>(null);

  /**
   * Takes the new answer, and arms the fences the moment it becomes `ready`.
   *
   * Without this a permission granted here would sit unused until the next
   * cold start, because `syncGeofences` bails on anything short of `ready` and
   * nothing re-runs it when the answer changes.
   */
  const settle = React.useCallback((next: PlaceAccess) => {
    setAccess(next);
    if (next === 'ready') void syncTriggers(getState());
  }, []);

  React.useEffect(() => {
    let alive = true;
    void placeAccess().then((next) => alive && settle(next));

    // Granting "all the time" happens in Settings, outside the app — so the
    // answer changes while this screen is backgrounded, and re-reading it on
    // the way back is the only way to notice.
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void placeAccess().then((next) => alive && settle(next));
    });

    return () => {
      alive = false;
      sub.remove();
    };
  }, [settle]);

  if (!PLACES_SUPPORTED) {
    return (
      <Text style={styles.note}>
        A browser cannot watch a place. Set this up in the phone app — the triggers themselves sync
        either way.
      </Text>
    );
  }

  if (access === null) return null;
  if (access === 'ready') {
    return <Text style={styles.note}>Location is on, including in the background.</Text>;
  }

  /**
   * Ask, and fall through to Settings when asking cannot help.
   *
   * On Android 11 and up the background half is not grantable from a prompt at
   * all, so a request that comes back `foreground` is not a refusal — it is the
   * platform saying this has to happen somewhere else.
   */
  const grant = async () => {
    const next = await requestPlaceAccess();
    settle(next);
    if (next === 'foreground') await openPlaceSettings();
  };

  return (
    <Pressable
      onPress={() => void grant()}
      accessibilityRole="button"
      style={styles.grant}
    >
      <Text style={styles.grantText}>
        {access === 'foreground'
          ? 'Allow location all the time'
          : 'Allow location'}
      </Text>
      <Text style={styles.grantHint}>
        {access === 'foreground'
          ? 'Places are not being watched yet. This opens Settings — choose Permissions, then Location, then “Allow all the time”.'
          : 'Needed to recognise a place at all. Android asks twice: while using the app, then always.'}
      </Text>
    </Pressable>
  );
}

/**
 * Saving a place.
 *
 * Standing in it is the first option and the accurate one: an address
 * geocodes to the front of a building that may be a hundred metres from where
 * the phone actually sits, and a fence centred on the wrong side of it fires
 * late or not at all. The search is there for the place you are not at.
 */
function NewPlace({ onSaved }: { onSaved: (placeId: string) => void }) {
  const [name, setName] = React.useState('');
  const [query, setQuery] = React.useState('');
  /**
   * Held as text, not as a number.
   *
   * A numeric field parsed on every keystroke cannot be cleared — deleting the
   * last digit gives NaN, which falls back to a default that reappears under
   * the cursor. The text is what the user is typing; `radius` is what it means
   * once it is worth reading.
   */
  const [radiusText, setRadiusText] = React.useState(String(DEFAULT_PLACE_RADIUS));
  const radius = clampRadius(Number(radiusText));
  const [busy, setBusy] = React.useState(false);

  const save = (address: string, latitude: number, longitude: number) => {
    const place = actions.addPlace(name.trim() || address || 'Place', address, latitude, longitude, radius);
    onSaved(place.id);
    setName('');
    setQuery('');
    toast(`Saved ${place.name}.`);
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
        placeholder="What do you call it? “Gym”"
        placeholderTextColor={color.textMuted}
        style={styles.input}
      />

      <View style={styles.radiusRow}>
        <Text style={styles.radiusLabel}>How close counts</Text>
        <TextInput
          value={radiusText}
          onChangeText={setRadiusText}
          keyboardType="number-pad"
          placeholder={String(DEFAULT_PLACE_RADIUS)}
          placeholderTextColor={color.textMuted}
          style={[styles.input, styles.radiusInput]}
          accessibilityLabel="Radius in metres"
        />
        <Text style={styles.radiusUnit}>m</Text>
      </View>
      <Text style={styles.note}>{radiusNote(radius)}</Text>

      <Pressable
        onPress={() => void useHere()}
        disabled={busy || !PLACES_SUPPORTED}
        accessibilityRole="button"
        style={[styles.primary, (busy || !PLACES_SUPPORTED) && styles.primaryOff]}
      >
        {busy ? <ActivityIndicator color={color.onAccent} /> : (
          <Text style={styles.primaryText}>Use where I am now</Text>
        )}
      </Pressable>

      <View style={styles.newQuestion}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="…or search an address"
          placeholderTextColor={color.textMuted}
          onSubmitEditing={() => void search()}
          style={[styles.input, styles.newQuestionInput]}
        />
        <Pressable
          onPress={() => void search()}
          disabled={busy || query.trim().length < 3}
          accessibilityRole="button"
          accessibilityLabel="Search for this address"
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

const Tick = () => (
  <Svg width={12} height={12} viewBox="0 0 24 24">
    <Path
      d="M5 13l4 4L19 7"
      stroke={color.onAccent}
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </Svg>
);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 10 },
  pressed: { opacity: 0.6 },

  label: { marginTop: 2 },

  // ── if / then ─────────────────────────────────────────────────────────
  strong: { fontFamily: 'InterSemiBold', color: color.ink },
  radiusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  radiusLabel: { ...type.body, flex: 1 },
  radiusInput: { width: 92, textAlign: 'right' },
  radiusUnit: { ...type.small, color: color.inkSoft },
  radiusEdit: { flexDirection: 'row', alignItems: 'center', gap: 3, marginRight: 10 },
  radiusEditInput: {
    ...type.small,
    minWidth: 46,
    textAlign: 'right',
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    color: color.ink,
  },
  step: { marginTop: 14, gap: 2 },
  stepWord: { ...type.h3, fontSize: 17, color: color.ink },
  stepLine: { ...type.small, color: color.inkSoft },
  lookRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  lookName: { flex: 1 },
  look: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  lookSwatch: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lookLetter: { ...type.body, fontFamily: 'InterBold', fontSize: 16 },
  gap: { marginTop: 10 },
  note: { ...type.small, lineHeight: 18 },

  input: {
    ...type.body,
    backgroundColor: color.card,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },

  primary: {
    backgroundColor: color.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryOff: { backgroundColor: color.inkFaint },
  primaryText: { ...type.button, color: color.onAccent },

  linkOut: { paddingVertical: 10 },
  linkOutText: { ...type.small, fontFamily: 'InterSemiBold', color: color.primaryInk },
  newQuestion: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  newQuestionInput: { flex: 1, minWidth: 0 },
  smallButton: {
    backgroundColor: color.primary,
    borderRadius: radius.md,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  smallButtonOff: { backgroundColor: color.inkFaint },
  smallButtonText: { ...type.button, fontSize: 13, color: color.onAccent },

  // one trigger
  row: { padding: 14, gap: 10 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { ...type.body, fontFamily: 'InterSemiBold' },
  off: { color: color.inkFaint },
  broken: { color: color.warn },
  rowFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
    paddingTop: 10,
  },
  rowCount: { ...type.small, fontSize: 12 },
  // The affordance, not the fact: the count is a statement, "Change" is the
  // part that says you may.
  rowPick: { color: color.primaryInk, fontFamily: 'InterSemiBold' },
  confirm: { flexDirection: 'row', gap: 16 },
  keep: { ...type.small, fontSize: 12, fontFamily: 'InterSemiBold', color: color.inkSoft },
  delete: { ...type.small, fontSize: 12, fontFamily: 'InterSemiBold', color: color.warn },

  // picking questions, and listing places
  pickCard: { paddingHorizontal: 14 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  pickText: { ...type.body, fontSize: 14, flex: 1 },
  pickTextBlock: { flex: 1, gap: 2 },
  pickType: { ...type.small, fontSize: 11 },
  box: {
    width: 20,
    height: 20,
    borderRadius: radius.sm,
    borderWidth: 1.6,
    borderColor: color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },

  grant: {
    backgroundColor: color.primaryFixed,
    borderRadius: radius.md,
    padding: 14,
    gap: 4,
  },
  grantText: { ...type.body, fontFamily: 'InterSemiBold', color: color.primaryInk },
  grantHint: { ...type.small, fontSize: 12 },

  newPlace: { padding: 14, gap: 10 },
});
