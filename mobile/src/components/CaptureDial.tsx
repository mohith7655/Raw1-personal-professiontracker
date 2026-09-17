import React from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Prompt } from '../lib/prompts';
import { accentOf, color, font, hairline, lift, radius, type } from '../theme';
import { useStore } from '../store';
import {
  ASK_H,
  ASK_W,
  FROM,
  MAX_ASKS,
  SEAT_H,
  TO,
  askRadiusFor,
  cornerBottom,
  ringRadiusFor,
  seatWidthFor,
  spotOn,
} from '../lib/dialLayout';
import {
  MAX_DIAL_HOLD_TAGS,
  PERSONAL_TYPES,
  ringSeats,
  hashed,
  seatTemplate,
  type DialSeat,
  type DialSettings,
  type Domain,
  type EntryType,
  type Tag,
  type Template,
} from '../types';

/**
 * Two arcs around the microphone: what you want to say, and what you were asked.
 *
 * Speaking stays the short press, because it is the thing worth reaching for
 * without thinking. Holding is for when you already know what you are filing,
 * and it opens onto two rings that answer two different questions.
 *
 * ── The inner ring — what you came to file ──────────────────────────────
 * Three, not seven. The dial used to carry every entry type the app has, which
 * made the commonest two — an idea, a feeling — exactly as far from the thumb
 * as the rarest, and turned a gesture into a menu to be read. An idea and a
 * mood are what people actually reach for mid-day; everything else is either
 * asked for on a schedule (the outer ring) or is a considered entry that can
 * afford the sheet Custom opens.
 *
 * ── The outer ring — what the day is still waiting on ───────────────────
 * The same queue the check-in raises, standing where it can be answered
 * without waiting to be interrupted. This is the difference between an app
 * that asks and an app you can answer: the questions were only ever reachable
 * when the app chose to raise them, and a question you remembered at the wrong
 * moment had nowhere to go.
 *
 * The two rings are deliberately different shapes — short bold words inside,
 * the question itself outside — because they are not a list of six options.
 * One is a thing you are doing; the other is a thing you are owed.
 *
 * ── Why an arc rather than a list ───────────────────────────────────────
 * The options belong to the button that opened them, and a sheet sliding up
 * from the bottom would break that: it covers the thumb that is still holding
 * the button, and it reads as a new place rather than the same one opened up.
 * Laid on an arc, everything stays within a thumb's sweep of where the press
 * started, and the corner the app is anchored to is still the corner in use.
 */

/** One seat on the inner ring: a kind to record, or the sheet for anything else. */
type Basic = DialSeat;

/**
 * The inner ring, in the order the user put it in: nearest the thumb is filed
 * most.
 *
 * This was three fixed seats — Idea, Mood, Custom — which are the two things
 * *most* people file mid-day and a door to the rest. Reasonable, and nobody's
 * in particular: someone who logs every meal had the same two shortcuts as
 * someone who never opens the sheet. The seats are chosen in Speak dial now,
 * and the count is still three because that is what the arc holds.
 *
 * Sleep is not offered, and was not before. It is the one entry the app mostly
 * fills in for itself, from Health Connect, and the one nobody reaches for a
 * dial to record — you are asked about last night in the morning check-in.
 *
 * Resolved against the settings rather than against `DIAL_BASICS` alone, so a
 * seat the user renamed arrives under their word and one they made arrives at
 * all. A key that no longer resolves — a made seat since deleted — drops out
 * rather than leaving a hole in the arc.
 *
 * The templates are passed because a template is a seat too: it can be put on
 * the ring under its own name and, tapped, it asks rather than records. A
 * template deleted since it was seated resolves to nothing and drops out the
 * same way a made seat does.
 */
function basicsOf(dial: DialSettings, templates: Template[]): Basic[] {
  return ringSeats(dial, templates);
}

/**
 * Everything a seat files what is said under, as one list.
 *
 * The heading travels in with the labels because a heading *is* a label — a
 * top-level tag — and the sheet on the other end pulls it back out by asking
 * which of them is one. So the dial never has to hold the distinction: it
 * hands over what this recording is filed under, and the two shapes of that
 * are the receiver's problem.
 *
 * `also` is the label picked by holding the seat, which is added to the
 * seat's own rather than replacing them: dropping the seat's would make
 * holding a label on "Gym" file less than tapping it does.
 */
function filingOf(seat: Basic, also?: string): string[] {
  const ids = [seat.categoryId, ...(seat.tagIds ?? []), also];
  return [...new Set(ids.filter((id): id is string => !!id))];
}

/**
 * Every radius and size the dial is drawn at lives in `lib/dialLayout`, with
 * the arithmetic that proves none of them lands on another — see the tests
 * beside it. It was all here, and a fourth seat on the ring was found sitting
 * across a question card by looking at a screenshot.
 */

/**
 * The layer that opens under a held seat.
 *
 * A short arc of its own, swung out from the seat rather than from the
 * microphone: the labels belong to the seat that was held, and drawing them on
 * the dial's own arc would put them among the other seats as a fourth and
 * fifth option at the same level.
 *
 * Tucked just inside the seat's own radius, so the layer reads as coming out
 * from under it rather than as another ring.
 */
const HOLD_RADIUS = 58;
const HOLD_W = 84;
const HOLD_H = 34;
/** The sweep the labels are spread across, centred on the seat's own angle. */
const HOLD_SWEEP = 70;

export function CaptureDial({
  open,
  pending,
  onPick,
  onInterview,
  onCustom,
  onAsk,
  onAssistant,
  onClose,
  onEdit,
}: {
  open: boolean;
  /** What the day is still waiting on — the outer ring, in the order asked. */
  pending?: Prompt[];
  /** `tagIds` are the labels chosen by holding the seat rather than tapping it. */
  onPick: (type: EntryType, domain: Domain, tagIds?: string[]) => void;
  /**
   * A seat that asks rather than records — the template run as an interview.
   *
   * Same seat, same tap, same filing: what changes is that the questions are
   * read out and answered one at a time instead of the microphone opening on
   * nothing. Which seats do this is `seatTemplate`'s answer, not the dial's.
   *
   * Optional, so a caller with nowhere to put an interview simply does not
   * offer one and every seat records as it always did.
   */
  onInterview?: (template: Template, tagIds?: string[]) => void;
  /** Anything that is not one of the two shortcuts. */
  onCustom: () => void;
  onAsk: (prompt: Prompt) => void;
  /**
   * The way in to the assistant — the one door that goes the other way.
   *
   * Every seat on this dial records something *at* the journal. This is the
   * one that talks *to* it: what is still waiting, read my questions out, take
   * this down. It belongs on the dial because the dial is already the gesture
   * for "my hands are full and I want to say something", and everywhere else
   * that gesture ends in a recording.
   *
   * Optional, so a caller with nowhere to put a conversation simply does not
   * offer one.
   */
  onAssistant?: () => void;
  onClose: () => void;
  /**
   * The way to change which kinds sit on the ring.
   *
   * Here rather than only in a settings screen: the moment you notice that the
   * three words under your thumb are the wrong three is the moment you are
   * holding the button looking at them. The screen it opens has always
   * existed; nothing on the dial pointed at it, so the seats read as fixed.
   */
  onEdit?: () => void;
}) {
  const state = useStore();
  const { dial } = state;
  const basics = React.useMemo(() => basicsOf(dial, state.templates), [dial, state.templates]);
  /**
   * The ring's positions: the assistant, then the kinds.
   *
   * The assistant is always the first of them and is not one of the kinds —
   * it cannot be taken off, reordered, or edited away, because it is the one
   * seat that does not record anything. It was a capsule in the corner, down
   * among the tab bar, which is the part of the screen a thumb holding the
   * microphone can least reach.
   */
  const talks = !!onAssistant;
  const seats = basics.length + (talks ? 1 : 0);
  const ringRadius = ringRadiusFor(seats);
  const ringSeatW = seatWidthFor(seats);
  /**
   * The questions ride out with the seats.
   *
   * Both arcs run between the same two angles but hold different numbers of
   * things, so a question rarely sits directly above a seat — it sits between
   * two of them, and what matters is the diagonal rather than the difference
   * in radius. A four-seat ring at 136 ran through questions at 188 by
   * nineteen points while the radii looked fifty apart.
   */
  const askRadius = askRadiusFor(seats);
  /** Where a kind sits, once the assistant has taken the first position. */
  const seatIndex = (index: number) => index + (talks ? 1 : 0);
  /**
   * The seat whose layer is open, by index, or null while none is.
   *
   * One at a time: two open layers on the same short arc would overlap, and
   * the point of the layer is that it belongs to the seat under it.
   */
  const [held, setHeld] = React.useState<number | null>(null);
  /**
   * The labels the layer offers, resolved against the journal.
   *
   * Resolved rather than stored on the dial: a label renamed or recoloured has
   * to change here too, and one deleted has to leave rather than sit under the
   * thumb as an id nothing answers to.
   */
  const holdTags = React.useMemo(() => {
    const chosen = dial.holdTagIds ?? [];
    return chosen
      .map((id) => state.tags.find((tag) => tag.id === id))
      .filter((tag): tag is Tag => !!tag)
      .slice(0, MAX_DIAL_HOLD_TAGS);
  }, [dial.holdTagIds, state.tags]);
  /**
   * Which seats ask rather than record, resolved against the templates.
   *
   * Resolved here rather than stored on the seat, for the same reason the hold
   * labels are: a template renamed, emptied or deleted has to change what the
   * seat does the next time the dial opens, and an id held on the arc would go
   * on promising an interview that no longer exists.
   */
  const asking = React.useMemo(() => {
    const found = new Map<string, Template>();
    if (!onInterview) return found;
    for (const seat of basics) {
      const template = seatTemplate(dial, state.templates, seat);
      if (template) found.set(seat.key, template);
    }
    return found;
  }, [basics, dial, onInterview, state.templates]);

  const insets = useSafeAreaInsets();
  const anim = React.useRef(new Animated.Value(0)).current;
  /**
   * Kept mounted for the fade out, so the seats do not vanish mid-animation.
   * Cleared once the closing run has finished rather than when `open` flips.
   */
  const [shown, setShown] = React.useState(open);

  React.useEffect(() => {
    if (open) setShown(true);
    Animated.timing(anim, {
      toValue: open ? 1 : 0,
      duration: open ? 190 : 130,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !open) setShown(false);
    });
    // A layer left open would be the first thing seen next time the dial is
    // held, under a seat the user has since forgotten choosing.
    if (!open) setHeld(null);
  }, [anim, open]);

  if (!shown) return null;

  const asks = (pending ?? []).slice(0, Math.min(dial.seats, MAX_ASKS));
  // Which of the inner three the day has also asked for, so a shortcut can say
  // that it is owed rather than merely available.
  const due = new Set((pending ?? []).map((prompt) => prompt.type));

  // The microphone's centre, in the same right/bottom terms the button uses.
  const fabBottom = 20 + Math.max(insets.bottom, 10) + 62;
  const centreRight = 18 + 29;
  const centreBottom = fabBottom + 29;

  /**
   * Where the nth of `count` seats sits on an arc of the given radius.
   *
   * `right` grows leftwards and `bottom` grows upwards, which is why the x
   * term is subtracted and the y term added. A single seat is put at the
   * middle of the arc rather than at its start — one option pinned to the far
   * left of a sweep it does not fill reads as the first of several missing.
   */
  /**
   * One card's corner, from the offset `spotOn` works out.
   *
   * The arithmetic is shared with the tests that prove nothing overlaps; all
   * this adds is the microphone's own position on the screen.
   */
  const seatAt = (index: number, count: number, radius: number, w: number, h: number) => {
    const spot = spotOn(index, count, radius, w, h);
    return { right: centreRight + spot.x - w / 2, bottom: centreBottom + spot.y - h / 2 };
  };

  return (
    <View style={[StyleSheet.absoluteFill, WEB_PIN]} pointerEvents="box-none">
      {/* Anywhere else closes it. A dial you can only leave by choosing is a
          dial that has to be chosen from. */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: anim }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close capture options"
        />
      </Animated.View>

      {/* ── outer ring: what is still unanswered ──

          Stood down while a seat is held. The layer of labels fans out from
          the seat rather than from the microphone, so it crosses the arc the
          questions are on and lands square across them — and unlike the rings,
          those two are never being chosen between: you are holding one seat,
          picking what to file it under, and a question you cannot reach is
          just a card in the way of the one you can. It comes back when the
          hold ends. */}
      {held === null &&
        asks.map((prompt, index) => (
          <Seat
            key={prompt.id}
            anim={anim}
            position={seatAt(index, asks.length, askRadius, ASK_W, ASK_H)}
            width={ASK_W}
            height={ASK_H}
            onPress={() => onAsk(prompt)}
            accessibilityLabel={`Answer: ${prompt.question}`}
            fill={styles.askFill}
          >
            {/* The question itself, not its type. A ring of kinds would be the
                inner ring again — what makes this one worth reading is the
                words the app is actually waiting on. */}
            <Text style={styles.ask} numberOfLines={2}>
              {prompt.question}
            </Text>
          </Seat>
        ))}

      {/* Out of the fan, in the corner the seats never reach: the way to change
          what the seats are is not one of the things being chosen between, so
          it does not sit among them.

          It is the only thing down here now. "Ask me" shared this corner for a
          while and it was the wrong place for it — hard against the tab bar,
          in the part of the screen a thumb holding the microphone can least
          reach, for the one thing on this dial somebody opens it to do. It is
          a seat on the ring above. */}
      {onEdit && (
        <Animated.View
          style={[styles.editWrap, { opacity: anim, bottom: cornerBottom(insets.bottom) }]}
        >
          <Pressable
            onPress={onEdit}
            accessibilityRole="button"
            accessibilityLabel="Edit what the dial offers"
            style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
          >
            <Text style={styles.editText}>✎ Edit</Text>
          </Pressable>
        </Animated.View>
      )}

      {/* ── the assistant, first on the ring ──

          Nearest the thumb, and permanent. Every other seat here records
          something *at* the journal; this one talks *to* it, which is why it
          is neither a kind nor editable — and why it is drawn in the accent
          filled rather than outlined, so a ring read without looking has one
          seat that is plainly not another kind of entry. */}
      {onAssistant && (
        <Seat
          anim={anim}
          position={seatAt(0, seats, ringRadius, ringSeatW, SEAT_H)}
          width={ringSeatW}
          height={SEAT_H}
          onPress={onAssistant}
          accessibilityLabel="Talk to the assistant"
          fill={styles.talkFill}
        >
          <Text style={styles.talkLabel} numberOfLines={1}>
            Ask me
          </Text>
        </Seat>
      )}

      {/* ── inner ring: the basics ── */}
      {basics.map((basic, index) => {
        const domain: Domain =
          basic.type && !PERSONAL_TYPES.includes(basic.type) ? 'professional' : 'personal';
        const owed = basic.type !== undefined && due.has(basic.type);
        /**
         * Outstanding beats which half of the app it belongs to.
         *
         * The accent says where a record files, which is a fact you already
         * know by the time you are holding the button — you picked the word.
         * What you cannot know by looking is which of them the day has asked
         * for and not been given, and a dot in the corner is not an answer to
         * that. So a kind that is waiting takes the overdue tone outright.
         */
        const tone = owed
          ? color.overdue
          : accentOf(domain === 'personal' ? 'primary' : 'secondary').ink;

        return (
          <Seat
            key={basic.key}
            anim={anim}
            position={seatAt(seatIndex(index), seats, ringRadius, ringSeatW, SEAT_H)}
            width={ringSeatW}
            height={SEAT_H}
            onPress={() => {
              // A seat with its layer open is a seat you are choosing a label
              // from, so tapping it again shuts the layer rather than filing
              // something unlabelled out from under the choice being made.
              if (held === index) {
                setHeld(null);
                return;
              }
              // A made seat carries its own filing, so the kind and the labels
              // are both settled by the tap — the bargain the hold layer
              // offers, moved onto the seat for the handful of things filed
              // the same way every time. A seat with none stays a bare tap:
              // filing nothing is what every seat did before this, and it
              // should still look like it from the other side of the call.
              const filing = filingOf(basic);
              // A seat with a template behind it asks its questions instead of
              // opening on silence. The filing goes with it either way — where
              // a thing lands is a fact about the seat, not about which of the
              // two ways in was taken.
              const template = asking.get(basic.key);
              if (!basic.type) onCustom();
              else if (template) onInterview?.(template, filing.length ? filing : undefined);
              else if (filing.length) onPick(basic.type, domain, filing);
              else onPick(basic.type, domain);
            }}
            onLongPress={
              // Only where there is something to open. A hold that did nothing
              // reads as a hold that failed.
              basic.type && holdTags.length > 0 ? () => setHeld(index) : undefined
            }
            accessibilityLabel={
              basic.type
                ? // The seat's own word, not the kind's: a seat renamed to
                  // "Gym" is read out as the reader named it, which is the
                  // whole point of having renamed it. And what the tap does,
                  // because a seat that starts talking is not the same
                  // gesture as one that starts listening.
                  `${asking.has(basic.key) ? 'Answer questions about' : 'Record'} ${basic.label.toLowerCase()}${
                    owed ? ', still to answer today' : ''
                  }${holdTags.length > 0 ? '. Hold to file it under a label.' : ''}`
                : 'Any other kind of entry'
            }
            fill={[styles.basicFill, { borderColor: tone }]}
          >
            {/* The word carries the colour and nothing else does — the same
                rule the tags follow. The seat around it stays the size of a
                thumb whether or not anything is drawn there: a target you can
                see is not the same as a target you can hit. */}
            <Text style={[styles.label, { color: tone }]} numberOfLines={1}>
              {basic.label}
            </Text>

            {/* A seat that talks back says so before it is pressed.
                Two seats reading "Idea" and "Mood" that behave differently —
                one opening a microphone, one starting to ask — is the dial
                becoming unpredictable at the exact moment it is being used
                without looking. Sat above the pill rather than beside the
                word: the arc is tight enough that a glyph inline would take
                the room the word needs. */}
            {asking.has(basic.key) && (
              <View style={[styles.asks, { borderColor: tone }]} pointerEvents="none">
                <Text style={styles.asksMark}>🔊</Text>
              </View>
            )}
          </Seat>
        );
      })}

      {/* ── the layer under a held seat: what to file it under ── */}
      {held !== null && basics[held]?.type
        ? holdTags.map((tag, at) => {
            // Centred on the seat's own angle so the labels fan out from under
            // it, rather than from the microphone like the rings do.
            const seatAngle =
              seats > 1
                ? FROM + ((TO - FROM) / (seats - 1)) * seatIndex(held)
                : (FROM + TO) / 2;
            const spread =
              holdTags.length > 1
                ? seatAngle - HOLD_SWEEP / 2 + (HOLD_SWEEP / (holdTags.length - 1)) * at
                : seatAngle;
            const radians = (spread * Math.PI) / 180;
            const seatPos = seatAt(seatIndex(held), seats, ringRadius, 0, 0);

            const type = basics[held].type!;
            const domain: Domain = PERSONAL_TYPES.includes(type) ? 'personal' : 'professional';
            // The seat's own filing, then the label just chosen — see `filingOf`.
            const filing = filingOf(basics[held], tag.id);

            return (
              <Seat
                key={`hold:${tag.id}`}
                anim={anim}
                position={{
                  right: seatPos.right - HOLD_RADIUS * Math.cos(radians) - HOLD_W / 2,
                  bottom: seatPos.bottom + HOLD_RADIUS * Math.sin(radians) - HOLD_H / 2,
                }}
                width={HOLD_W}
                height={HOLD_H}
                onPress={() => {
                  const template = asking.get(basics[held].key);
                  if (template) onInterview?.(template, filing);
                  else onPick(type, domain, filing);
                }}
                accessibilityLabel={`File it under ${tag.label}`}
                fill={[styles.holdFill, { borderColor: tag.color }]}
              >
                <Text style={[styles.holdLabel, { color: tag.color }]} numberOfLines={1}>
                  {hashed(tag.label)}
                </Text>
              </Seat>
            );
          })
        : null}
    </View>
  );
}

/** One target on either ring — the arc maths and the entrance are shared. */
function Seat({
  anim,
  position,
  width,
  height,
  onPress,
  onLongPress,
  accessibilityLabel,
  fill,
  children,
}: {
  anim: Animated.Value;
  position: { right: number; bottom: number };
  width: number;
  height: number;
  onPress: () => void;
  /** Held rather than tapped. Absent on a seat with nothing under it. */
  onLongPress?: () => void;
  accessibilityLabel: string;
  /** The ground under the words — see `basicFill`. */
  fill?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  return (
    <Animated.View
      style={[
        styles.seat,
        position,
        { width, height },
        {
          opacity: anim,
          transform: [
            {
              // Out of the button rather than into place: the seats read as
              // the microphone opening, not as a menu arriving.
              scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
            },
          ],
        },
      ]}
    >
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [
          styles.hit,
          { width, height },
          fill,
          pressed && styles.pressed,
        ]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

/**
 * A shadow, so a seat reads as sitting above the page rather than printed on
 * it. The only shadow in the app, and it earns its place: these float over
 * arbitrary content, where a border alone can land on a line of the same
 * weight and disappear into it.
 */
const LIFT = lift.raised;

/**
 * `position: fixed` on web, so the dial stays put while the page behind it
 * scrolls. The floating microphone carried the same pin until it moved into
 * the bottom bar — see `BottomNav` — and this is the last copy of it.
 */
const WEB_PIN: ViewStyle | null =
  Platform.OS === 'web' ? ({ position: 'fixed' } as unknown as ViewStyle) : null;

const styles = StyleSheet.create({
  /**
   * Darker than it was, because the seats now sit on top of it.
   *
   * At 28% the page underneath still read as a page — cards, headings and
   * numbers competing with the words in front of them. The dial is a thing you
   * are inside for a second, and what is behind it only has to stay
   * recognisable, not legible.
   */
  scrim: { backgroundColor: 'rgba(15,23,42,0.45)' },
  seat: { position: 'absolute' },
  /**
   * The way in to the dial's own settings, at the far corner from the thumb.
   *
   * Quieter than everything else on the scrim, because it is the one control
   * here that does not file anything: it belongs to the dial rather than to
   * the day being recorded.
   */
  /**
   * The corner both capsules share.
   *
   * A row rather than a stack, and it wraps: two words plus two words is
   * comfortable at any width the phone comes in, but a renamed one need only
   * be a little longer before the pair would otherwise run under the
   * microphone.
   */
  /**
   * The corner control's box. Its `bottom` is given at the point of use, from
   * `cornerBottom` — it depends on the phone's gesture inset, which a
   * stylesheet cannot see. It used to be a flat 34, which put it inside the
   * tab bar on every device: the capsule rendered behind the bar and poked out
   * along the bottom edge of the screen.
   */
  editWrap: { position: 'absolute', left: 20 },
  /**
   * The assistant's seat: filled, where every other seat is outlined.
   *
   * The one seat on this ring that does not record anything, and a ring read
   * without looking needs that to be visible before it is read.
   */
  talkFill: { backgroundColor: color.primary, borderColor: color.primary },
  talkLabel: {
    ...type.small,
    fontSize: 13,
    fontFamily: font.bold,
    color: color.onAccent,
    textAlign: 'center',
  },
  edit: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: hairline.borderWidth,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  editText: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.onAccent },
  hit: { alignItems: 'center', justifyContent: 'center' },

  /**
   * The mark on a seat that asks: a speaker on a chip of its own.
   *
   * Pinned to the seat's top-right corner and outside the pressable's flow, so
   * it changes nothing about where the word sits — a seat that gained a glyph
   * inline would be a seat whose word suddenly had less room to fit in, and
   * "Meeting" only just fits as it is.
   */
  asks: {
    position: 'absolute',
    top: -6,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.card,
    borderWidth: 1.5,
  },
  asksMark: { fontSize: 9, lineHeight: 12 },

  /**
   * A ground under every seat, which they used to do without.
   *
   * Words alone were right when the dial held six of them over a dimmed page
   * and each was a single short label. Two rings of them — one carrying whole
   * questions — put text over text, and no amount of colour rescues a sentence
   * printed across a card underneath it. So each seat gets an opaque card of
   * its own, and the colour goes back to doing what it does everywhere else in
   * the app: the word carries it, the border echoes it, the fill stays white.
   */
  basicFill: {
    backgroundColor: color.card,
    borderRadius: radius.full,
    borderWidth: 1.5,
    ...LIFT,
  },
  // The layer under a held seat. Lighter than a seat and outlined in the
  // label's own colour — it is a label, and labels are outlined everywhere
  // else in the app.
  holdFill: {
    backgroundColor: color.card,
    borderRadius: radius.full,
    borderWidth: 1.5,
    paddingHorizontal: 4,
    ...LIFT,
  },
  askFill: {
    backgroundColor: color.card,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 6,
    ...LIFT,
  },
  label: { ...type.small, fontFamily: font.bold, fontSize: 13, textAlign: 'center' },
  holdLabel: { ...type.small, fontFamily: font.semibold, fontSize: 11, textAlign: 'center' },
  /**
   * Quieter than the ring inside it, but still ink.
   *
   * The outer ring holds more words and sits further from the thumb, so making
   * it as loud as the basics would invert what the dial is for: these are
   * things you may answer, not the thing you came to do. Quieter means a
   * softer grey and a lighter weight — not a lighter colour. The scrim behind
   * this is 28% dark over a near-white page, which stays light: white words
   * there would be invisible rather than subtle.
   */
  ask: {
    ...type.small,
    fontFamily: font.medium,
    fontSize: 11,
    lineHeight: 14,
    color: color.ink,
    textAlign: 'center',
  },
  pressed: { opacity: 0.75 },
});
