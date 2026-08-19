import React from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Card } from '../components/primitives';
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
  TYPE_LABEL,
  type AskAnchor,
  type EntryType,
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
 * trigger, by the check-in and by its own clock, and editing it in Asking
 * changes it everywhere.
 */

const CLOCK = [
  '05:00', '06:00', '07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00',
  '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00', '22:00', '23:00',
];

/** How long after arriving. Zero is the moment the fence reports the crossing. */
const WAITS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120];

/** Metres. Below ~100 a fence misses as often as it fires — see `Place`. */
const RADII = [100, 150, 250, 500, 1000];

const TYPES: EntryType[] = ['idea', 'task', 'meal', 'emotion', 'person', 'meeting'];

const anchorKey = (kind: AskAnchor['kind'], ref: string) => `${kind}:${ref}`;
const NO_ANCHOR = 'none';
const NEW_PLACE = 'new';

export function TriggersScreen({ onBack }: { onBack: () => void }) {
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
  const [draft, setDraft] = React.useState('');
  const [draftType, setDraftType] = React.useState<EntryType>('idea');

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
  const addQuestion = () => {
    const question = draft.trim();
    if (!question) return;
    const ask = actions.addAsk(question, firesAt, draftType);
    setPicked((current) => [...current, ask.id]);
    setDraft('');
  };

  const ready =
    picked.length > 0 && (kind === 'time' || (!!place && placeId !== NEW_PLACE));

  const add = () => {
    if (!ready) return;
    const when: TriggerWhen =
      kind === 'time'
        ? { kind: 'time', time: firesAt, anchor: anchored ? (anchor ?? undefined) : undefined }
        : { kind: 'place', placeId, on, after: wait };

    const named = label.trim() || defaultLabel(kind, when, place, firesAt);
    actions.addTrigger(named, when, picked);

    setLabel('');
    setPicked([]);
    setAnchor(null);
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
          A trigger raises a set of your questions when something happens — at a time you pick, or
          when you get somewhere. The questions come from Asking, and answering one here is the
          same as answering it anywhere else.
        </Text>

        {state.triggers.length > 0 && (
          <>
            <Text style={[type.label, styles.label]}>
              {state.triggers.length} set up
            </Text>
            {state.triggers.map((trigger) => (
              <TriggerRow key={trigger.id} trigger={trigger} onChanged={resync} />
            ))}
          </>
        )}

        <Text style={[type.label, styles.label, styles.gap]}>New trigger</Text>

        <TextInput
          value={label}
          onChangeText={setLabel}
          placeholder="Name it — “After work”, “At the gym”"
          placeholderTextColor={color.textMuted}
          style={styles.input}
        />

        <Select
          label="Raised by"
          title="What sets it off?"
          value={kind}
          options={[
            { value: 'time', label: 'A time of day' },
            { value: 'place', label: 'Getting somewhere' },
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

        <Text style={[type.label, styles.label, styles.gap]}>Questions to raise</Text>

        {state.asks.length === 0 ? (
          <Text style={styles.note}>
            Nothing written yet. Type one below, or set them up in Asking.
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

        <View style={styles.newQuestion}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Or write a new one"
            placeholderTextColor={color.textMuted}
            style={[styles.input, styles.newQuestionInput]}
          />
          <Pressable
            onPress={addQuestion}
            disabled={!draft.trim()}
            accessibilityRole="button"
            accessibilityLabel="Add this question"
            style={[styles.smallButton, !draft.trim() && styles.smallButtonOff]}
          >
            <Text style={styles.smallButtonText}>Add</Text>
          </Pressable>
        </View>

        {!!draft.trim() && (
          <Select
            label="File the answer as"
            title="File the answer as"
            value={draftType}
            options={TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
            onChange={setDraftType}
          />
        )}

        <Pressable
          onPress={add}
          disabled={!ready}
          accessibilityRole="button"
          style={[styles.primary, !ready && styles.primaryOff]}
        >
          <Text style={styles.primaryText}>
            {picked.length === 0
              ? 'Pick at least one question'
              : kind === 'place' && placeId === NEW_PLACE
                ? 'Pick a place'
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

function TriggerRow({ trigger, onChanged }: { trigger: Trigger; onChanged: () => void }) {
  const state = useStore();
  const line = describe(state, trigger);
  const [confirming, setConfirming] = React.useState(false);

  return (
    <Card style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.rowText}>
          <Text style={[styles.rowLabel, !trigger.enabled && styles.off]} numberOfLines={1}>
            {trigger.label}
          </Text>
          <Text style={[type.small, line.broken && styles.broken]} numberOfLines={2}>
            {line.count === 0 ? 'No questions attached' : line.when}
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
        <Text style={styles.rowCount}>
          {line.count} {line.count === 1 ? 'question' : 'questions'}
        </Text>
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

  return (
    <View style={[styles.pick, !first && styles.divided]}>
      <View style={styles.pickTextBlock}>
        <Text style={styles.rowLabel} numberOfLines={1}>
          {place.name}
        </Text>
        <Text style={type.small} numberOfLines={1}>
          {place.address || `${place.latitude.toFixed(4)}, ${place.longitude.toFixed(4)}`} ·{' '}
          {place.radius}m
        </Text>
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
  const [radius, setRadius] = React.useState(DEFAULT_PLACE_RADIUS);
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

      <Select
        label="How close counts"
        title="Radius"
        value={String(radius)}
        options={RADII.map((r) => ({
          value: String(r),
          label: `${r}m`,
          note: r <= 150 ? 'this building' : r <= 500 ? 'this block' : 'this area',
        }))}
        onChange={(next) => setRadius(Number(next))}
      />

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
