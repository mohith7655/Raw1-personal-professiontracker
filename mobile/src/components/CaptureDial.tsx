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
import { accentOf, color, font, hairline, lift, radius, solid, type } from '../theme';
import { TagGlyph } from './TagGlyph';
import { useStore } from '../store';
import { menuBottom } from '../lib/dialLayout';
import { kindOfFiling } from '../lib/filing';
import {
  MAX_DIAL_HOLD_TAGS,
  PERSONAL_TYPES,
  ringSeats,
  hashed,
  isCategory,
  seatTemplate,
  seatTemplateId,
  type DialSeat,
  type DialSettings,
  type Domain,
  type EntryType,
  type Tag,
  type Template,
} from '../types';

/**
 * The seats around the microphone: what you came to file.
 *
 * Speaking stays the short press, because it is the thing worth reaching for
 * without thinking. Holding is for when you already know what you are filing.
 *
 * Three, not seven. The dial used to carry every entry type the app has, which
 * made the commonest two — an idea, a feeling — exactly as far from the thumb
 * as the rarest, and turned a gesture into a menu to be read. An idea and a
 * mood are what people actually reach for mid-day; everything else is either
 * asked for on a schedule by the check-in or is a considered entry that can
 * afford the sheet Custom opens.
 *
 * ── Why the questions left ──────────────────────────────────────────────
 * The day's unanswered questions used to stand in a stack above the seats, so
 * one remembered at the wrong moment had somewhere to go. The owner took them
 * off, and the dial is the seats alone. The questions are answered where they
 * were always raised — the check-in, and the badge on the seat that opens
 * this. What the day is owed still shows, as the tone of the seat it is owed
 * on.
 *
 * ── Why a column rather than an arc ─────────────────────────────────────
 * It was an arc for a long time, swung out of a microphone that floated in
 * the bottom-right corner, and the argument for it was that everything stayed
 * within a thumb's sweep of where the press started.
 *
 * The microphone moved into the middle of the bottom bar, and the arc did not
 * follow — it went on being drawn around a corner nothing is anchored to any
 * more, which is what a screenshot of it shows: cards scattered across the
 * page with no relation to the button that opened them. Re-centring the arc is
 * not possible; see `lib/dialLayout`, where the arithmetic that used to prove
 * the arc had no collisions now records why a centred one always does.
 *
 * So it rises from the button instead, centred on it, in the shape of the bar
 * it grew out of: the seats on one row like the tabs below them, everything
 * within the width the dock already occupies. The options still belong to the
 * button that opened them, and now they point at it.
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
/**
 * The kind a seat says its template's run is, or nothing.
 *
 * A seat that *is* a kind — Meal, Meeting — files that kind whatever the
 * template it asks is filed under: whatever opens a form says which kind it
 * is (RULES §10). A seat that is a template says nothing, and the run reads
 * its kind off the template's filing — see `kindOfFiling`.
 */
function seatKind(seat: Basic): EntryType | undefined {
  return seatTemplateId(seat.key) ? undefined : seat.type;
}

function basicsOf(dial: DialSettings, templates: Template[], tags: Tag[]): Basic[] {
  return ringSeats(dial, templates, (template) => kindOfFiling(tags, template.tagIds));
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
 * The measurements the dial stands on live in `lib/dialLayout`: how tall the
 * bar below it is, and so where its lowest row starts. It used to hold every
 * radius and angle of the two rings as well, with the arithmetic proving none
 * of them landed on another — a fourth seat was once found sitting across a
 * question card by looking at a screenshot. A column needs no such proof.
 */

/**
 * The labels that open when a seat is held take the row directly above it —
 * see `holdSeat`. They were a short arc swung out from under the seat, on a
 * dial that was itself an arc; on a column the row above is what "out from
 * under it" means.
 */

export function CaptureDial({
  open,
  pending,
  onPick,
  onInterview,
  onCustom,
  onAssistant,
  onClose,
  onEdit,
}: {
  open: boolean;
  /**
   * What the day is still waiting on. Never drawn as questions — see the note
   * at the top — only read for which seats are owed one.
   */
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
  onInterview?: (template: Template, tagIds?: string[], kind?: EntryType) => void;
  /** Anything that is not one of the two shortcuts. */
  onCustom: () => void;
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
  const basics = React.useMemo(
    () => basicsOf(dial, state.templates, state.tags),
    [dial, state.templates, state.tags],
  );
  /**
   * The ring's positions: the assistant, then the kinds.
   *
   * The assistant is always the first of them and is not one of the kinds —
   * it cannot be taken off, reordered, or edited away, because it is the one
   * seat that does not record anything. It was a capsule in the corner, down
   * among the tab bar, which is the part of the screen a thumb holding the
   * microphone can least reach.
   */
  /**
   * The seat whose labels are open, by index, or null while none is.
   *
   * One at a time: the labels take the row above the seats, and two seats'
   * worth of them would be a row that no longer belongs to either.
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

  // Which of the seats the day has also asked for, so a shortcut can say that
  // it is owed rather than merely available.
  const due = new Set((pending ?? []).map((prompt) => prompt.type));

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

      {/* Everything the dial offers, stacked over the button that opened it:
          the labels of a held seat, then the seats themselves nearest the
          thumb. */}
      <View style={[styles.menu, { bottom: menuBottom(insets.bottom) }]} pointerEvents="box-none">
      {/* ── what a held seat files under: the row above the seats ── */}
      {held !== null && basics[held]?.type ? (
        <View style={styles.row} pointerEvents="box-none">
          {holdTags.map((tag) => {
            const type = basics[held].type!;
            const domain: Domain = PERSONAL_TYPES.includes(type) ? 'personal' : 'professional';
            // The seat's own filing, then the label just chosen — see `filingOf`.
            const filing = filingOf(basics[held], tag.id);
            // A heading is solid in its own colour, as it is everywhere; a
            // label keeps the white card and says itself in its own ink.
            const head = isCategory(state.tags, tag);
            const ink = head ? color.onAccent : tag.color;

            return (
              <Seat
                key={`hold:${tag.id}`}
                anim={anim}
                style={[
                  styles.holdSeat,
                  styles.holdFill,
                  head ? solid(tag.color) : { borderColor: tag.color },
                ]}
                onPress={() => {
                  const template = asking.get(basics[held].key);
                  if (template) onInterview?.(template, filing, seatKind(basics[held]));
                  else onPick(type, domain, filing);
                }}
                accessibilityLabel={`File it under ${tag.label}`}
              >
                <TagGlyph name={tag.icon} color={ink} size={13} />
                <Text style={[styles.holdLabel, { color: ink }]} numberOfLines={1}>
                  {head ? tag.label : hashed(tag.label)}
                </Text>
              </Seat>
            );
          })}
        </View>
      ) : null}
      {/* The way to change what the seats are, on its own line under them.

          Not among the seats, because it is not one of the things being chosen
          between — and no longer pinned to the bottom-left corner either. That
          corner was the last piece of the dial still anchored to where the
          microphone used to float, and once the menu stood on the bar it
          landed on top of the lowest seat. */}
      {/* The seats themselves, on one row nearest the thumb — the shape of
          the bar this grew out of. They size to their own words now: an
          arc had to give every seat the same 66 points whatever it was
          called, and a renamed seat was a truncated word. */}
      <View style={styles.row} pointerEvents="box-none">
        {/* ── the assistant, first on the ring ──

            Nearest the thumb, and permanent. Every other seat here records
            something *at* the journal; this one talks *to* it, which is why it
            is neither a kind nor editable — and why it is drawn in the accent
            filled rather than outlined, so a ring read without looking has one
            seat that is plainly not another kind of entry. */}
        {onAssistant && (
          <Seat
            anim={anim}
            style={[styles.seat, styles.talkFill]}
            onPress={onAssistant}
            accessibilityLabel="Talk to the assistant"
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
              style={[styles.seat, styles.basicFill, { borderColor: tone }]}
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
                else if (template) onInterview?.(template, filing.length ? filing : undefined, seatKind(basic));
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
      </View>

      {onEdit && (
        <Seat
          anim={anim}
          style={[styles.editSeat, styles.edit]}
          onPress={onEdit}
          accessibilityLabel="Edit what the dial offers"
        >
          <Text style={styles.editText}>✎ Edit</Text>
        </Seat>
      )}
      </View>
    </View>
  );
}

/** One target anywhere on the menu — the ground and the entrance are shared. */
function Seat({
  anim,
  style,
  onPress,
  onLongPress,
  accessibilityLabel,
  children,
}: {
  anim: Animated.Value;
  /** The shape this target takes on its row — see `seat` and `holdSeat`. */
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
  /** Held rather than tapped. Absent on a seat with nothing under it. */
  onLongPress?: () => void;
  accessibilityLabel: string;
  children: React.ReactNode;
}) {
  return (
    <Animated.View
      style={[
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
        style={({ pressed }) => [styles.hit, style, pressed && styles.pressed]}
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
  /**
   * The menu itself: a column standing on the bar, centred on the microphone.
   *
   * Anchored bottom rather than laid out from the top, so it grows upward out
   * of the button as more is offered — a held seat's labels arrive above the
   * seats and push nothing.
   */
  menu: {
    position: 'absolute',
    left: 12,
    right: 12,
    alignItems: 'center',
    gap: 8,
  },
  /**
   * One row of the menu, and the reason the seats can be any width.
   *
   * It wraps: four seats and the assistant fit a phone at their own widths,
   * and a seat renamed to something long takes the next line down rather than
   * squeezing the rest.
   */
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  /** A seat: the size of its own word, with a thumb's height around it. */
  seat: { minHeight: 44, minWidth: 72, paddingHorizontal: 16 },
  /** A label under a held seat — smaller, because it is a label. */
  holdSeat: { minHeight: 36, paddingHorizontal: 12 },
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
  /** The ✎ row: quieter than a seat, and shorter, because it files nothing. */
  editSeat: { minHeight: 32, paddingHorizontal: 14 },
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
   * and each was a single short label. Laid over the page they put text over
   * text, and no amount of colour rescues a word printed across a card
   * underneath it. So each seat gets an opaque card of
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
  // label's own colour; white because it floats over a dimmed page and a word
  // needs a ground there. A heading replaces the white with its own colour,
  // solid, as headings are drawn everywhere else.
  holdFill: {
    backgroundColor: color.card,
    borderRadius: radius.full,
    borderWidth: 1.5,
    ...LIFT,
  },
  label: { ...type.small, fontFamily: font.bold, fontSize: 13, textAlign: 'center' },
  holdLabel: { ...type.small, fontFamily: font.semibold, fontSize: 11, textAlign: 'center' },
  pressed: { opacity: 0.75 },
});
