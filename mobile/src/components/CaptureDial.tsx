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
import { accentOf, color, hairline, radius, type } from '../theme';
import { useStore } from '../store';
import { DIAL_BASICS, PERSONAL_TYPES, TYPE_LABEL, type Domain, type EntryType } from '../types';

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
type Basic = { key: string; label: string; type?: EntryType };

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
 */
function basicsOf(keys: string[]): Basic[] {
  return keys
    .map((key) => DIAL_BASICS.find((b) => b.key === key))
    .filter((b): b is Basic => !!b);
}

/** The arc, in degrees: 180° is due left of the microphone, 90° straight up. */
const FROM = 184;
const TO = 92;

/** Near enough that three words sit under the thumb without reaching. */
const INNER_RADIUS = 132;
/**
 * Far enough out to read as a second ring rather than a crowded first one.
 * The gap between the two is wider than either seat is tall, so a tap can
 * never be ambiguous about which ring it meant.
 */
const OUTER_RADIUS = 226;

/**
 * Inner seats hold one bold word.
 *
 * Wider than they were. As bare text a seat only had to cover the word; as a
 * pill it has to hold it with air on both sides, and "Custom" set bold at 13
 * very nearly filled the old 58.
 */
const SEAT_W = 66;
const SEAT_H = 40;

/**
 * Outer seats hold a question, so they are wider and two lines deep.
 *
 * Sized against the arc rather than the words: at four questions the spacing
 * between centres is about 121 points, so anything past ~100 puts two cards
 * edge to edge and the ring reads as one shape.
 */
const ASK_W = 100;
const ASK_H = 48;

/**
 * The most the outer ring can hold, whatever the setting says.
 *
 * The arc is fixed and so are the cards on it: at four the spacing between
 * centres is about 121 points against a 100-point card, so a fifth would put
 * two of them edge to edge and the ring would read as one shape. The user
 * chooses how many seats up to this; they cannot choose past the geometry.
 */
const MAX_ASKS = 4;

export function CaptureDial({
  open,
  pending,
  onPick,
  onCustom,
  onAsk,
  onClose,
}: {
  open: boolean;
  /** What the day is still waiting on — the outer ring, in the order asked. */
  pending?: Prompt[];
  onPick: (type: EntryType, domain: Domain) => void;
  /** Anything that is not one of the two shortcuts. */
  onCustom: () => void;
  onAsk: (prompt: Prompt) => void;
  onClose: () => void;
}) {
  const { dial } = useStore();
  const basics = React.useMemo(() => basicsOf(dial.basics), [dial.basics]);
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
  const seatAt = (index: number, count: number, radius: number, w: number, h: number) => {
    const degrees =
      count > 1 ? FROM + ((TO - FROM) / (count - 1)) * index : (FROM + TO) / 2;
    const angle = (degrees * Math.PI) / 180;
    return {
      right: centreRight - radius * Math.cos(angle) - w / 2,
      bottom: centreBottom + radius * Math.sin(angle) - h / 2,
    };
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

      {/* ── outer ring: what is still unanswered ── */}
      {asks.map((prompt, index) => (
        <Seat
          key={prompt.id}
          anim={anim}
          position={seatAt(index, asks.length, OUTER_RADIUS, ASK_W, ASK_H)}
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
            position={seatAt(index, basics.length, INNER_RADIUS, SEAT_W, SEAT_H)}
            width={SEAT_W}
            height={SEAT_H}
            onPress={() =>
              basic.type ? onPick(basic.type, domain) : onCustom()
            }
            accessibilityLabel={
              basic.type
                ? `Record ${TYPE_LABEL[basic.type].toLowerCase()}${owed ? ', still to answer today' : ''}`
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
          </Seat>
        );
      })}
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
  accessibilityLabel,
  fill,
  children,
}: {
  anim: Animated.Value;
  position: { right: number; bottom: number };
  width: number;
  height: number;
  onPress: () => void;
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
const LIFT = {
  shadowColor: '#0f172a',
  shadowOpacity: 0.18,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 4,
} as const;

/** Same reason as the microphone's own pin — see `VoiceFab`. */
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
  hit: { alignItems: 'center', justifyContent: 'center' },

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
  askFill: {
    backgroundColor: color.card,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 6,
    ...LIFT,
  },
  label: { ...type.small, fontFamily: 'InterBold', fontSize: 13, textAlign: 'center' },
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
    fontFamily: 'InterMedium',
    fontSize: 11,
    lineHeight: 14,
    color: color.ink,
    textAlign: 'center',
  },
  pressed: { opacity: 0.75 },
});
