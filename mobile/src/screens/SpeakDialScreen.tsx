import React from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Checkbox } from '../components/Checkbox';
import { Card } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { Select } from '../components/Select';
import { TagGlyph } from '../components/TagGlyph';
import { ThreeDotsMenu } from '../components/ThreeDotsMenu';
import { toast } from '../components/Toast';
import { resyncAll } from '../notify';
import { actions, getState, useStore } from '../store';
import { color, font, hairline, lift, radius, type } from '../theme';
import { askId } from '../lib/prompts';
import {
  DIAL_MIC,
  DIAL_SEATS,
  MAX_DIAL_BASICS,
  MAX_DIAL_HOLD_TAGS,
  TYPE_LABEL,
  dialSeats,
  hashed,
  ringSeats,
  isCategory,
  seatTemplate,
  seatTemplateId,
  tagsIn,
  type DialSeat,
  type EntryType,
  type Tag,
  type Template,
} from '../types';

/** Made seats carry a `seat:` key; the app's own are named for their kind. */
const isMade = (key: string) => key.startsWith('seat:');

/**
 * What a seat can file as, in the picker that makes one.
 *
 * The seven kinds the journal actually keeps, plus the sheet. There is no
 * eighth: a made seat is a route into a bucket the store already has, under a
 * name of the user's choosing — the alternative is a bucket per phrase, and a
 * journal nothing can read back.
 */
const FILES_AS: { value: string; label: string; note?: string }[] = [
  ...(Object.keys(TYPE_LABEL) as EntryType[])
    // Sleep is the one entry the app fills in for itself, and the one nobody
    // reaches for a dial to record — see the note in CaptureDial.
    .filter((type) => type !== 'sleep')
    .map((type) => ({ value: type, label: TYPE_LABEL[type] })),
  { value: 'custom', label: 'Anything', note: 'Opens the capture sheet' },
];

/**
 * Renaming one seat, or making one.
 *
 * Inline under the chips rather than in a sheet. The reason to rename a seat is
 * that you are looking at the word and it is the wrong word, and a sheet that
 * covers the other six takes away the one thing that makes a replacement
 * choosable — what it will be read next to.
 *
 * A built-in seat is a kind, so only its name is up for discussion: "Mood" can
 * become "Feeling" and go on being an emotion, still counting towards what the
 * day is owed, still wearing the personal accent. A made seat is the reverse —
 * nothing about it is fixed, because nothing about it came from the app.
 */
function SeatEditor({
  seat,
  headings,
  labels,
  templates,
  onClose,
}: {
  /** The seat being changed, or undefined while one is being made. */
  seat?: DialSeat;
  /** The headings a seat may file under — top-level tags. */
  headings: Tag[];
  /** The labels it may wear, which are everything under a heading. */
  labels: Tag[];
  /** The interviews written so far, as things a seat could ask. */
  templates: Template[];
  onClose: () => void;
}) {
  const made = !!seat && isMade(seat.key);
  /** Making one, or changing one that came with the app. */
  const fresh = !seat;
  const [name, setName] = React.useState(seat?.label ?? '');
  const [kind, setKind] = React.useState<string>(seat?.type ?? 'custom');
  const [tagIds, setTagIds] = React.useState<string[]>(seat?.tagIds ?? []);
  const [categoryId, setCategoryId] = React.useState<string | undefined>(seat?.categoryId);
  /**
   * What the seat asks: `auto`, `mic`, or a template id.
   *
   * `auto` is the absent entry rather than a stored value — see
   * `setDialSeatTemplate` — and is written back as one.
   */
  const [asks, setAsks] = React.useState<string>(
    (seat && getState().dial.seatTemplates?.[seat.key]) ?? 'auto',
  );
  const [error, setError] = React.useState<string | null>(null);

  const chosen = new Set(tagIds);
  /**
   * What the name match finds for the name being typed, right now.
   *
   * Against `name` rather than the saved label, so renaming a seat to "Idea"
   * shows the interview it is about to start asking before the seat is saved —
   * which is the moment the answer is surprising if it is going to be.
   */
  const matched = seatTemplate(
    { ...getState().dial, seatTemplates: {} },
    templates,
    { key: seat?.key ?? 'new', label: name.trim(), type: kind === 'custom' ? undefined : (kind as EntryType) },
  );
  const toggleTag = (id: string) =>
    setTagIds((current) =>
      current.includes(id) ? current.filter((t) => t !== id) : [...current, id],
    );

  const save = () => {
    const next = name.trim();
    if (!next) {
      setError('A seat needs a word on it.');
      return;
    }
    const type = kind === 'custom' ? undefined : (kind as EntryType);

    if (fresh) {
      const created = actions.addDialSeat(next, type);
      if (!created) {
        setError('There is already a seat called that.');
        return;
      }
      actions.setDialSeatFiling(created.key, { categoryId, tagIds });
      actions.setDialSeatTemplate(created.key, asks === 'auto' ? undefined : asks);
      // Made, not seated. The ring holds three and `toggleDialBasic` drops the
      // oldest to make room — doing that as a side effect of naming something
      // would take a seat away without ever having said so.
      toast(`“${next}” made. Tap it to put it on the ring.`);
      onClose();
      return;
    }

    // A rename is only a clash against the *other* seats; a seat keeping its
    // own name while its tags change is not a duplicate of itself.
    const clash = dialSeats(getState().dial, getState().templates).some(
      (other) => other.key !== seat!.key && other.label.toLowerCase() === next.toLowerCase(),
    );
    if (clash) {
      setError('There is already a seat called that.');
      return;
    }

    actions.renameDialSeat(seat!.key, next);
    // The kind is a made seat's to change; the filing is every seat's.
    if (made) actions.updateDialSeat(seat!.key, { type });
    actions.setDialSeatFiling(seat!.key, { categoryId, tagIds });
    actions.setDialSeatTemplate(seat!.key, asks === 'auto' ? undefined : asks);
    onClose();
  };

  return (
    <View style={styles.editor}>
      <Text style={[type.eyebrow, styles.editorTitle]}>
        {fresh ? 'New seat' : made ? 'This seat' : `“${seat!.label}” · the app calls it a kind`}
      </Text>

      <TextInput
        value={name}
        onChangeText={(next) => {
          setName(next);
          setError(null);
        }}
        placeholder="Gym, Feeling, Who I saw…"
        placeholderTextColor={color.inkFaint}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
        style={styles.input}
        accessibilityLabel="What the seat is called"
      />

      {/* Only where it is actually a choice. A built-in seat's kind is the
          reason it exists, and a picker offering to change it would be
          offering to turn Meal into Task — which is not a rename, it is a
          different seat, and there is a button for making one of those. */}
      {fresh || made ? (
        <Select
          label="Files as"
          title="What does this seat record?"
          value={kind}
          options={FILES_AS}
          onChange={setKind}
        />
      ) : (
        <Text style={styles.hint}>
          Files as {TYPE_LABEL[seat!.type as EntryType]}, and will go on doing so — renaming
          changes the word, not the kind.
        </Text>
      )}

      {/* What the tap does, for a seat that records something.
          A seat is a shortcut to the microphone; a template is the same entry
          arrived at by being asked. Offered per seat rather than per template
          because the question is "what happens when I press this", and that is
          a fact about the seat under the thumb. */}
      {kind !== 'custom' && (
        <>
          <Select
            label="Asks with"
            title="What happens when this seat is tapped?"
            value={asks}
            options={[
              {
                value: 'auto',
                label: 'The template of the same name',
                note: matched ? `Asks “${matched.label}”` : 'None written — opens the mic',
              },
              { value: DIAL_MIC, label: 'Just the microphone', note: 'Records, asks nothing' },
              ...templates.map((template) => ({
                value: template.id,
                label: template.label,
                note:
                  template.questions.length === 0
                    ? 'No questions yet'
                    : `${template.questions.length} question${template.questions.length === 1 ? '' : 's'}`,
              })),
            ]}
            onChange={setAsks}
          />
          <Text style={styles.hint}>
            A template is read out one question at a time, and the answers are written up as one
            entry. The microphone is the short way: you say it, it files.
          </Text>
        </>
      )}

      {/* Every seat, the app's own included. Filing used to be something only
          a made seat could carry, on the reasoning that the app's seats are
          kinds and a kind has no opinion about headings. But the heading is
          exactly what the user has an opinion about — Mood under Health, every
          time — and the kind being the app's does not make where it lands the
          app's too. */}
      {headings.length > 0 && (
        <>
          <Text style={[type.eyebrow, styles.editorTitle]}>Files it under</Text>
          <Text style={styles.hint}>
            Attached to whatever is said through this seat, every time — so the kind and the
            filing are both settled before a word of it.
          </Text>
          <View style={styles.seats}>
            {headings.map((cat) => {
              const on = categoryId === cat.id;
              return (
                <Pressable
                  key={cat.id}
                  // Tapping the chosen one clears it: "actually, nowhere" is an
                  // answer, and a radio group with no way out is a trap.
                  onPress={() => setCategoryId(on ? undefined : cat.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={on ? `${cat.label}, filed under` : `File under ${cat.label}`}
                  style={({ pressed }) => [
                    styles.seat,
                    on && styles.seatOn,
                    pressed && styles.pressed,
                  ]}
                >
                  <TagGlyph name={cat.icon} color={on ? cat.color : color.inkFaint} size={12} />
                  <Text style={[styles.seatText, on && styles.seatTextOn]}>{cat.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      {labels.length > 0 && (
        <>
          <Text style={[type.eyebrow, styles.editorTitle]}>And wears</Text>
          <View style={styles.seats}>
            {labels.map((tag) => {
              const on = chosen.has(tag.id);
              return (
                <Pressable
                  key={tag.id}
                  onPress={() => toggleTag(tag.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={on ? `${tag.label}, worn` : `Wear ${tag.label}`}
                  style={({ pressed }) => [
                    styles.seat,
                    on && styles.seatOn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.seatText, on && styles.seatTextOn]}>
                    {hashed(tag.label)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.editorRow}>
        <Pressable
          onPress={save}
          accessibilityRole="button"
          accessibilityLabel={fresh ? 'Make the seat' : 'Save the seat'}
          style={({ pressed }) => [styles.save, pressed && styles.pressed]}
        >
          <Text style={styles.saveText}>{fresh ? 'Make' : 'Save'}</Text>
        </Pressable>

        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Leave it as it is"
          style={({ pressed }) => [styles.quiet, pressed && styles.pressed]}
        >
          <Text style={styles.quietText}>Cancel</Text>
        </Pressable>

        <View style={styles.spacer} />

        {/* Deleting is only ever a made seat. One of the app's is put back to
            its own word instead — there is nothing to delete, and a seat you
            simply do not want is unticked. */}
        {made && (
          <Pressable
            onPress={() => {
              actions.removeDialSeat(seat!.key);
              toast(`“${seat!.label}” deleted.`);
              onClose();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${seat!.label}`}
            style={({ pressed }) => [styles.quiet, pressed && styles.pressed]}
          >
            <Text style={styles.dangerText}>Delete</Text>
          </Pressable>
        )}

        {!fresh && !made && getState().dial.labels?.[seat!.key] && (
          <Pressable
            onPress={() => {
              actions.renameDialSeat(seat!.key, '');
              onClose();
            }}
            accessibilityRole="button"
            accessibilityLabel="Use the app’s word again"
            style={({ pressed }) => [styles.quiet, pressed && styles.pressed]}
          >
            <Text style={styles.quietText}>Reset</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function SpeakDialScreen({
  onBack,
  onOpenTriggers,
  onOpenQuestions,
  onOpenAssistant,
}: {
  onBack: () => void;
  onOpenTriggers?: () => void;
  onOpenQuestions?: () => void;
  /**
   * The assistant, which is the dial's other half and not a seat on it.
   *
   * Every seat here is a way of saying something *at* the journal. The
   * assistant is the way of talking *to* it — what is still waiting, read my
   * questions out, take this down — so it is described on this page rather
   * than hidden behind a capsule on a dial nobody has held yet.
   */
  onOpenAssistant?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const { dial } = state;
  /** The seat whose editor is open, by key, or null while none is. */
  const [editing, setEditing] = React.useState<string | null>(null);
  /** Whether the editor below the chips is making a seat rather than changing one. */
  const [making, setMaking] = React.useState(false);

  /**
   * Every seat on offer: the app's own under whatever they are called, then
   * the made ones, then the templates.
   *
   * A template is a seat in its own right — it already carries a name, a kind
   * and its filing, which is the whole of what a seat is. See `dialSeats`.
   */
  const seats = React.useMemo(() => dialSeats(dial, state.templates), [dial, state.templates]);
  /**
   * Where each chosen seat sits on the ring, by key.
   *
   * Read off the arrangement rather than off `basics`, because the arrangement
   * is the order now — the number in a chip's corner is its place among the
   * chosen ones in the row you can rearrange, so moving a chip moves its
   * number with it.
   */
  const ringAt = React.useMemo(() => {
    const at = new Map<string, number>();
    ringSeats(dial, state.templates).forEach((seat, i) => at.set(seat.key, i));
    return at;
  }, [dial, state.templates]);

  /**
   * Resolved rather than held, so a seat deleted from under an open editor
   * closes it instead of leaving a form editing something that is gone.
   */
  const editingSeat = editing ? seats.find((seat) => seat.key === editing) : undefined;

  /**
   * Rearranging the seats by hand.
   *
   * Held down first, then dragged. A chip is already two targets — the word
   * puts it on the ring, the pencil renames it — so a drag that began on touch
   * would have to win a race against both, and the loser would be whichever
   * the thumb actually meant. A hold says "not that, this" before anything
   * moves.
   *
   * `armed` is mirrored into a ref because the gesture callbacks are built
   * from the seat list and must read the value as it is now, not as it was
   * when they were made.
   */
  const [armed, setArmed] = React.useState<string | null>(null);
  const armedRef = React.useRef<string | null>(null);
  const arm = (key: string | null) => {
    armedRef.current = key;
    setArmed(key);
  };

  /**
   * How far the held chip has moved, as an animated value rather than state.
   *
   * State meant a re-render on every frame of the drag, which rebuilt the
   * responders the drag was running on. Here the transform is driven straight
   * from the gesture and React is not involved until it ends.
   */
  const pan = React.useRef(new Animated.ValueXY()).current;

  /**
   * Where each chip sits inside the grid, filled in by layout.
   *
   * A ref: it is read inside a gesture that must not re-render to see it, and
   * it only changes when the row wraps differently.
   */
  const rects = React.useRef<Record<string, { x: number; y: number; w: number; h: number }>>({});

  /**
   * The slot the held chip was let go over.
   *
   * By the chip's own centre against the others' boxes, rather than by
   * distance travelled: the chips are different widths and the row wraps, so
   * a step measured in points would be right on one line and wrong on the
   * next. Landing on nothing means the drag was abandoned — see `moveDialSeat`.
   */
  const dropAt = React.useCallback(
    (key: string, dx: number, dy: number) => {
      const list = dialSeats(getState().dial, getState().templates);
      const from = list.findIndex((seat) => seat.key === key);
      const me = rects.current[key];
      if (from < 0 || !me) return;
      const cx = me.x + me.w / 2 + dx;
      const cy = me.y + me.h / 2 + dy;
      let to = from;
      list.forEach((seat, i) => {
        const r = rects.current[seat.key];
        if (r && cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h) to = i;
      });
      actions.moveDialSeat(from, to);
    },
    [],
  );

  /**
   * One responder per seat, made once per arrangement rather than per frame.
   *
   * Rebuilding them on every render was the bug: each drag frame set state,
   * the state rebuilt the responder the gesture was mid-way through, and the
   * gesture restarted — so the chip jittered around its start and `dx` was
   * back near zero by the time it was released. Nothing here changes while a
   * drag is running.
   */
  const responders = React.useMemo(() => {
    const map = new Map<string, ReturnType<typeof PanResponder.create>>();
    for (const seat of seats) {
      const key = seat.key;
      const end = () => {
        pan.setValue({ x: 0, y: 0 });
        arm(null);
      };
      map.set(
        key,
        PanResponder.create({
          // Capture, so the hold beats the two Pressables underneath: a child
          // holding the responder will not give it back on a plain move.
          onMoveShouldSetPanResponderCapture: (_e, g) =>
            armedRef.current === key && (Math.abs(g.dx) > 3 || Math.abs(g.dy) > 3),
          /**
           * And nobody takes it off us again.
           *
           * The scroller this grid sits in asks for the responder on every
           * move, and the default answer is yes — so the drag was being
           * terminated and re-granted over and over, each grant starting `dx`
           * again from zero. That is what the shaking was: a chip snapping
           * back to where it started several times a second, and landing
           * there when it was let go.
           */
          onPanResponderTerminationRequest: () => false,
          onShouldBlockNativeResponder: () => true,
          onPanResponderGrant: () => pan.setValue({ x: 0, y: 0 }),
          onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], {
            useNativeDriver: false,
          }),
          onPanResponderRelease: (_e, g) => {
            dropAt(key, g.dx, g.dy);
            end();
          },
          onPanResponderTerminate: end,
        }),
      );
    }
    return map;
  }, [seats, pan, dropAt]);

  const full = dial.basics.length >= MAX_DIAL_BASICS;
  /** Already offered on hold, for the ticks below. */
  const holding = new Set(dial.holdTagIds ?? []);
  /**
   * The labels that can be offered: the question vocabulary, headings and all.
   *
   * Headings included on purpose — "Work" is exactly the sort of thing filed
   * under in one gesture, and the layer is about reach rather than about the
   * distinction between a heading and a label under it.
   */
  const offerable = React.useMemo(() => tagsIn(state.tags, 'question'), [state.tags]);
  /**
   * The vocabulary split the way a seat files by: one heading, many labels.
   *
   * `offerable` holds both — the hold layer below takes either, since what it
   * offers under a thumb is whatever you file by most. A seat's filing is the
   * two separately: a heading is picked once and everything under it is read
   * against it, and the labels beside it can be taken many at a time.
   */
  const headings = React.useMemo(
    () => offerable.filter((tag) => isCategory(state.tags, tag)),
    [offerable, state.tags],
  );
  const labels = React.useMemo(
    () => offerable.filter((tag) => !isCategory(state.tags, tag)),
    [offerable, state.tags],
  );
  const picked = new Set(dial.questionIds ?? []);

  const headerMenuItems = React.useMemo(
    () => [
      ...(onOpenQuestions
        ? [
            {
              key: 'questions',
              label: 'Questions Screen',
              emoji: '❓',
              onPress: onOpenQuestions,
            },
          ]
        : []),
      ...(onOpenTriggers
        ? [
            {
              key: 'triggers',
              label: 'Triggers Screen',
              emoji: '🎯',
              onPress: onOpenTriggers,
            },
          ]
        : []),
      {
        key: 'resync',
        label: 'Resync Notifications',
        emoji: '🔔',
        onPress: () => {
          void resyncAll(getState());
          toast('Notifications re-synced.');
        },
      },
    ],
    [onOpenQuestions, onOpenTriggers],
  );

  /**
   * Everything that could ever take a seat, in the order the day meets them.
   */
  const choices = React.useMemo(
    () => [
      ...state.asks.map((ask) => ({
        id: askId(ask.id),
        question: ask.question,
        note: TYPE_LABEL[ask.type],
      })),
    ],
    [state.asks],
  );

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Speak dial"
        onBack={onBack}
        compact
        right={<ThreeDotsMenu items={headerMenuItems} />}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        showsVerticalScrollIndicator={false}
        /* A held chip is not a scroll. */
        scrollEnabled={!armed}
      >
        <Text style={styles.note}>
          A short press on the microphone starts recording. Holding it opens two rings: what you
          came to file, and what the day is still waiting on.
        </Text>

        {onOpenAssistant && (
          <>
            <Text style={[type.eyebrow, styles.label]}>Ask me · talking back</Text>
            <Text style={styles.note}>
              The seats record. This answers. Ask what is still waiting, have your questions read
              out and answer them out loud, or say “remind me to call the dentist” and it takes it
              down — asking you for whatever it still needs. It is on the dial too, in the corner.
            </Text>
            <Card style={styles.card}>
              <Pressable
                onPress={onOpenAssistant}
                accessibilityRole="button"
                accessibilityLabel="Talk to the assistant"
                style={({ pressed }) => [styles.talk, pressed && styles.pressed]}
              >
                <Text style={styles.talkMark}>🗣</Text>
                <View style={styles.talkBody}>
                  <Text style={styles.talkTitle}>Talk to it</Text>
                  <Text style={styles.talkNote} numberOfLines={2}>
                    “Ask me my pending questions” · “What are my tasks”
                  </Text>
                </View>
                <Text style={styles.talkGo}>→</Text>
              </Pressable>
            </Card>
          </>
        )}

        <Text style={[type.eyebrow, styles.label]}>Inner ring · what you file</Text>
        <Text style={styles.note}>
          Up to {MAX_DIAL_BASICS}, nearest the thumb first. The limit is the arc, not a preference —
          a fourth seat would either overlap its neighbours or sit out past the thumb still holding
          the button down.
        </Text>
        <Text style={styles.note}>
          The words are yours. ✎ renames one — “Mood” is the app’s word for a feeling, not
          necessarily anybody’s — and a new seat is one you make outright, filing a kind under a
          name and a set of labels you choose.
        </Text>

        <Card style={styles.card}>
          <View style={styles.seats}>
            {seats.map((basic, index) => {
              const at = ringAt.get(basic.key) ?? -1;
              const on = at >= 0;
              const held = armed === basic.key;
              /** Whether this seat is a template, which asks rather than records. */
              const asks = seatTemplateId(basic.key) !== undefined;
              const gesture = responders.get(basic.key);

              return (
                /* Two targets in one pill: the word puts the seat on the ring,
                   the pencil changes what the word is. Siblings rather than
                   one nested in the other, so neither has to guess which of
                   the two a press in the middle meant. */
                <Animated.View
                  key={basic.key}
                  onLayout={(e) => {
                    const { x, y, width, height } = e.nativeEvent.layout;
                    rects.current[basic.key] = { x, y, w: width, h: height };
                  }}
                  {...(gesture?.panHandlers ?? {})}
                  style={[
                    styles.seatGroup,
                    on && styles.seatOn,
                    held && styles.seatHeld,
                    // Over its neighbours while it is being carried, or it
                    // slides under the chip it is being dragged towards.
                    held ? { zIndex: 2, transform: pan.getTranslateTransform() } : null,
                  ]}
                >
                  <Pressable
                    onPress={() => actions.toggleDialBasic(basic.key)}
                    onLongPress={() => arm(basic.key)}
                    delayLongPress={250}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={
                      on ? `${basic.label}, seat ${at + 1}` : `Add ${basic.label} to the dial`
                    }
                    /* A drag has no name and nothing to announce, so the same
                       move is offered as something that can be asked for. */
                    accessibilityActions={[
                      { name: 'moveEarlier', label: `Move ${basic.label} earlier` },
                      { name: 'moveLater', label: `Move ${basic.label} later` },
                    ]}
                    onAccessibilityAction={(e) => {
                      if (e.nativeEvent.actionName === 'moveEarlier') {
                        actions.moveDialSeat(index, index - 1);
                      } else if (e.nativeEvent.actionName === 'moveLater') {
                        actions.moveDialSeat(index, index + 1);
                      }
                    }}
                    style={({ pressed }) => [styles.seatMain, pressed && styles.pressed]}
                  >
                    {/* The seat number, not a tick. Which one is nearest the
                        thumb is the thing that matters about this ring, and a
                        tick says only that it is on. */}
                    {on && <Text style={styles.seatNumber}>{at + 1}</Text>}
                    <Text style={[styles.seatText, on && styles.seatTextOn]}>
                      {/* Which seats ask and which record, said on the chip.
                          It is the one fact about a seat you cannot work out
                          from its word, and it changes what pressing it does. */}
                      {asks ? '🎙 ' : ''}
                      {basic.label}
                    </Text>
                  </Pressable>

                  {/* A template seat has no editor here, and should not: its
                      name, its kind and where it files are all the template's,
                      and a second place to change them is a second answer to
                      disagree with the first. It is edited on Templates; the
                      dial only decides whether it is on the ring. */}
                  {!asks && (
                    <Pressable
                      onPress={() => {
                        setMaking(false);
                        setEditing((current) => (current === basic.key ? null : basic.key));
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${basic.label}`}
                      style={({ pressed }) => [styles.seatEdit, pressed && styles.pressed]}
                    >
                      <Text style={[styles.seatEditGlyph, on && styles.seatTextOn]}>✎</Text>
                    </Pressable>
                  )}
                </Animated.View>
              );
            })}

            {/* Last, and quieter than the seats themselves — this makes one,
                it is not one of the things being chosen between. */}
            <Pressable
              onPress={() => {
                setEditing(null);
                setMaking((open) => !open);
              }}
              accessibilityRole="button"
              accessibilityLabel="Make a new seat"
              accessibilityState={{ expanded: making }}
              style={({ pressed }) => [styles.seat, styles.newSeat, pressed && styles.pressed]}
            >
              <Text style={styles.newSeatText}>{making ? '− New seat' : '+ New seat'}</Text>
            </Pressable>
          </View>

          {making && (
            <SeatEditor
              headings={headings}
              labels={labels}
              templates={state.templates}
              onClose={() => setMaking(false)}
            />
          )}
          {editingSeat && (
            <SeatEditor
              // Keyed by seat, so moving from one pencil to the next reloads
              // the fields rather than editing the first seat's name into the
              // second's box.
              key={editingSeat.key}
              seat={editingSeat}
              headings={headings}
              labels={labels}
              templates={state.templates}
              onClose={() => setEditing(null)}
            />
          )}

          <Text style={styles.hint}>
            {dial.basics.length === 0
              ? 'Empty — holding the microphone will show only questions.'
              : full
                ? 'Full. Picking another drops the one you added first.'
                : `${MAX_DIAL_BASICS - dial.basics.length} seat${
                    MAX_DIAL_BASICS - dial.basics.length === 1 ? '' : 's'
                  } free.`}
          </Text>
        </Card>

        <Text style={[type.eyebrow, styles.label]}>Outer ring · what you are owed</Text>
        <Text style={styles.note}>
          This ring fills itself from whatever is still outstanding, so it is never a list you have
          to keep up to date. What you choose is its shape.
        </Text>

        <Card style={styles.card}>
          <Select
            label="Seats"
            title="How many questions?"
            value={String(dial.seats)}
            options={DIAL_SEATS.map((n) => ({
              value: String(n),
              label: n === 1 ? '1 question' : `${n} questions`,
            }))}
            onChange={(next) => actions.setDial({ seats: Number(next) })}
          />

          <Select
            label="Fill with"
            title="Which questions?"
            value={dial.fill}
            options={[
              { value: 'all', label: 'Everything due', note: 'Yours and the app’s' },
              { value: 'mine', label: 'Only my questions', note: 'The ones you wrote' },
              { value: 'picked', label: 'Only the ones I pick', note: 'Chosen below' },
            ]}
            onChange={(next) => actions.setDial({ fill: next as 'all' | 'mine' | 'picked' })}
          />

          {/* Said out loud, because the way to choose the questions was a
              third option inside a closed dropdown labelled "Fill with", and
              a setting nobody can see is a setting nobody has. */}
          {dial.fill !== 'picked' && (
            <Text style={styles.hint}>
              To choose the questions yourself rather than take what is due, set this to “Only the
              ones I pick” — the list to tick them from appears here.
            </Text>
          )}
        </Card>

        {/* Picked by hand, the same way the inner ring is — but this stays a
            queue: ticking a question makes it *eligible* for a seat, not
            resident in one. A question that is not due has nothing to answer,
            and a ring holding it would be four cards you tap to be told
            nothing is waiting. */}
        {dial.fill === 'picked' && (
          <>
            <Text style={styles.note}>
              {picked.size === 0
                ? 'Nothing picked yet, so the ring is still showing everything due. Tick the ones you want within reach.'
                : `${picked.size} picked. Whichever of them is due takes a seat, up to ${dial.seats}.`}
            </Text>

            {choices.length === 0 ? (
              <Text style={styles.note}>No questions yet.</Text>
            ) : (
              <Card style={styles.pickCard}>
                {choices.map((choice, i) => {
                  const on = picked.has(choice.id);
                  return (
                    <Pressable
                      key={choice.id}
                      onPress={() => actions.toggleDialQuestion(choice.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={choice.question}
                      style={({ pressed }) => [
                        styles.pick,
                        i > 0 && styles.divided,
                        pressed && styles.pressed,
                      ]}
                    >
                      {/* The personal accent, because the dial is what the
                          phone offers you rather than work you owe. */}
                      <Checkbox on={on} tint={color.primary} size={18} />
                      <Text style={styles.pickText} numberOfLines={2}>
                        {choice.question}
                      </Text>
                      <Text style={styles.pickNote}>{choice.note}</Text>
                    </Pressable>
                  );
                })}
              </Card>
            )}
          </>
        )}

        <Text style={[type.eyebrow, styles.label]}>Holding a seat · what you file it under</Text>
        <Text style={styles.note}>
          Tapping a seat files what you say as that kind. Holding one opens a layer of labels
          underneath it, so “a work idea” is one gesture rather than a recording you go back and
          file afterwards. Up to {MAX_DIAL_HOLD_TAGS} — the arc under one seat is short, and past
          that it is a menu rather than a reach.
        </Text>

        {offerable.length === 0 ? (
          <Text style={styles.note}>
            No labels yet. Make some in Tags and they will be offered here.
          </Text>
        ) : (
          <>
            <Card style={styles.card}>
              <View style={styles.seats}>
                {offerable.map((tag) => {
                  const on = holding.has(tag.id);
                  return (
                    <Pressable
                      key={tag.id}
                      onPress={() => actions.toggleDialHoldTag(tag.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={
                        on ? `${tag.label}, offered on hold` : `Offer ${tag.label} on hold`
                      }
                      style={({ pressed }) => [
                        styles.seat,
                        on && styles.seatOn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.seatText, on && styles.seatTextOn]}>
                        {hashed(tag.label)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.hint}>
                {holding.size === 0
                  ? 'Nothing chosen, so holding a seat does nothing.'
                  : holding.size >= MAX_DIAL_HOLD_TAGS
                    ? 'Full. Picking another drops the one you added first.'
                    : `${MAX_DIAL_HOLD_TAGS - holding.size} free.`}
              </Text>
            </Card>
          </>
        )}

        <Text style={styles.note}>
          Nothing here changes what the app asks or when — only what is within reach of the thumb
          already holding the button. The check-in still asks everything.
        </Text>
      </ScrollView>

    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 10 },
  card: { padding: 14, gap: 10 },

  label: { ...type.eyebrow, color: color.ink, marginTop: 18 },
  note: { ...type.small, lineHeight: 18 },
  hint: { ...type.small, fontSize: 11, color: color.inkFaint },

  pickCard: { paddingHorizontal: 14 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  pickText: { ...type.body, fontSize: 14, flex: 1 },
  pickNote: { ...type.small, fontSize: 11 },

  seats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  seat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  seatOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  seatNumber: {
    ...type.small,
    fontSize: 10,
    fontFamily: font.bold,
    color: color.onAccent,
    backgroundColor: color.primary,
    borderRadius: radius.full,
    width: 16,
    height: 16,
    textAlign: 'center',
    lineHeight: 16,
  },
  seatText: { ...type.small, fontSize: 13, color: color.inkSoft },
  seatTextOn: { color: color.primaryInk, fontFamily: font.semibold },

  // The pill, when it holds a word and a pencil rather than only a word. The
  // border lives here so the two targets inside read as one control.
  seatGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    overflow: 'hidden',
  },
  seatMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 9,
    paddingVertical: 8,
  },
  seatEdit: {
    paddingHorizontal: 9,
    paddingVertical: 8,
    alignSelf: 'stretch',
    justifyContent: 'center',
    borderLeftWidth: hairline.borderWidth,
    borderLeftColor: color.line,
  },
  seatEditGlyph: { ...type.small, fontSize: 12, color: color.inkFaint },
  /** Picked up: lifted off the row so the thumb can see what it is carrying. */
  seatHeld: { borderColor: color.primaryInk, backgroundColor: color.card, ...lift.card },


  newSeat: { borderColor: color.primary, borderStyle: 'dashed' },
  newSeatText: {
    ...type.small,
    fontSize: 13,
    color: color.primaryInk,
    fontFamily: font.semibold,
  },

  editor: {
    gap: 8,
    marginTop: 4,
    paddingTop: 12,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  editorTitle: { fontSize: 10, color: color.inkFaint },
  editorRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  spacer: { flex: 1 },
  input: {
    ...type.body,
    fontSize: 14,
    color: color.ink,
    borderRadius: radius.sm,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  error: { ...type.small, fontSize: 12, color: color.dangerInk },
  save: {
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  saveText: { ...type.button, fontSize: 13, color: color.onAccent },
  quiet: { paddingHorizontal: 10, paddingVertical: 9 },
  quietText: { ...type.small, fontSize: 13, color: color.inkSoft },
  dangerText: { ...type.small, fontSize: 13, color: color.dangerInk },

  pressed: { opacity: 0.7 },
  /** The assistant's row: one target, read left to right like a destination. */
  talk: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  talkMark: { fontSize: 22 },
  talkBody: { flex: 1, minWidth: 0, gap: 2 },
  talkTitle: { ...type.body, fontFamily: font.semibold, color: color.ink },
  talkNote: { ...type.small, fontSize: 12, color: color.inkFaint },
  talkGo: { ...type.body, fontFamily: font.semibold, color: color.primaryInk },
});
