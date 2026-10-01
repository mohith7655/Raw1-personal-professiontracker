import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { dueTone, owedLabel, splitDue } from '../lib/deadline';
import { saveEntryLocation, type EntryPlace } from '../lib/entryLocation';
import { fileEntry, objectTimelineKindFor } from '../lib/fileEntry';
import { isFiled } from '../lib/filing';
import { armDeadline } from '../notify';
import { actions, useStore } from '../store';
import { color, font, hairline, layout, radius, type } from '../theme';
import { PRIORITY_LABEL, TYPE_LABEL, type Dated, type EntryType } from '../types';
import { ActionPill } from './ActionPill';
import { BottomSheet } from './BottomSheet';
import { DueSheet } from './DueSheet';
import { AfterFiling } from './AfterFiling';
import { EntryFiling } from './EntryFiling';
import { Listener, type ListenerHandle } from './Listener';
import { StopGlyph } from './StopGlyph';
import { LocationGlyph } from './LocationGlyph';
import { MicGlyph } from './MicGlyph';
import { PlaceField } from './PlaceField';
import { PullToClose } from './PullToClose';
import { toast } from './Toast';
import { useKeyboardHeight } from './useKeyboardHeight';
import { joinDraft } from '../voice';
import { VoiceField } from './VoiceField';

/** The most of the uncovered screen the sheet may take before its fields scroll. */
const TALLEST = 0.9;

export function EntryComposer({
  kind: opening = 'idea',
  /** Prefilled from whatever raised the sheet — see "make a task from this". */
  seed,
  onClose,
  onSpeakAll,
}: {
  kind?: EntryType;
  seed?: { title?: string; body?: string; tagIds?: string[]; from?: string };
  onClose: () => void;
  /**
   * Hands over to the open microphone — see `VoiceEntry`.
   *
   * The mic beside the memo dictates into one field. That is a different thing
   * from saying a whole day out loud and having it split into a meal, a mood
   * and two ideas, which is what the recorder does, and there would be nowhere
   * left to reach it from if this sheet did not offer it.
   */
  onSpeakAll?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const { height: viewport } = useWindowDimensions();
  const keyboard = useKeyboardHeight();

  const kind = opening;
  const [title, setTitle] = React.useState(seed?.title ?? '');
  const [body, setBody] = React.useState(seed?.body ?? '');

  /**
   * What the entry is owed by, whole.
   *
   * A day, an hour, a head start, a repeat and a priority, all set in one
   * sheet and held as one object — see `DueSheet`. It was four pieces of state
   * and three drawers, which is how an entry came to be something you
   * assembled rather than something you described.
   */
  const [owed, setOwed] = React.useState<Dated>({});
  const [tagIds, setTagIds] = React.useState<string[]>(seed?.tagIds ?? []);
  /** A saved place, or a fresh coordinate that will become one with this entry. */
  const [place, setPlace] = React.useState<EntryPlace | null>(null);
  /** The saved places on offer under the place line — the pin's own toggle. */
  const [placing, setPlacing] = React.useState(false);
  const [asking, setAsking] = React.useState(false);
  /** A fresh assistant-style listener opens for each microphone press. */
  const [ear, setEar] = React.useState<number | null>(null);
  /** The open turn, so this row's microphone can end it — see `Listener`. */
  const listener = React.useRef<ListenerHandle>(null);

  /** The day the entry files under: the one it is owed on, where there is one. */
  const on = owed.due !== undefined ? splitDue(owed.due).date : undefined;

  const shutDue = !asking && (owed.due !== undefined || !!owed.priority);

  const save = async () => {
    const words = title.trim();
    const memo = body.trim();
    if (!words && !memo) {
      toast('Nothing to file yet.');
      return;
    }
    // The title is the entry; the memo is what was added under it. One of them
    // on its own is still an entry, so whichever exists leads.
    const text = words || memo;
    const aside = words && memo ? memo : undefined;
    /** The saved record receives the captured location. */
    let parent: string | undefined;
    if (kind === 'task') {
      const task = actions.addTask(text, on, tagIds, undefined, aside, owed);
      void armDeadline(task);
      parent = task.id;
    } else if (kind === 'meeting') {
      parent = actions.addMeeting(
        // A meeting's own clock is the hour chosen in the due sheet, which is
        // what `addMeeting` would otherwise go looking for inside the words.
        // Only where one was actually chosen: the end-of-day hour a bare date
        // resolves to is not a time anybody said the meeting happened at.
        owed.due !== undefined && owed.timed ? `${splitDue(owed.due).time} ${text}` : text,
        on,
        tagIds,
        undefined,
        aside,
      ).id;
    } else if (kind === 'idea') {
      const idea = actions.addIdea(text, on, tagIds, undefined, aside, owed);
      void armDeadline(idea);
      parent = idea.id;
    } else {
      // Meals and people, which have their own homes in the journal and no
      // deadline to carry — a meal is a thing that happened, and a person's
      // own nudge is the follow-up `fileEntry` arms.
      parent = fileEntry(kind, text, { on, tagIds, aside });
    }

    const savedPlaceId =
      place && 'id' in place
        ? place.id
        : place
          ? saveEntryLocation(state.places, place.pending, text).id
          : undefined;
    if (parent && savedPlaceId) {
      actions.setEntryPlace(objectTimelineKindFor(kind), parent, savedPlaceId);
    }

    toast(`${TYPE_LABEL[kind]} saved.`);
    onClose();
  };

  return (
    /* As tall as what it holds, and no taller. It sat in the conversation
       sheet, which keeps a fixed share of the screen free for exchanges still
       to come — an entry has none, so the share was empty space under the
       memo, and it grew a step the moment the first word or tag went in, which
       made the sheet jump under the finger choosing it. The keyboard lifts it
       and takes its room from the ceiling, as it does the conversations. */
    <BottomSheet
      onClose={onClose}
      closeLabel="Dismiss capture"
      sheetStyle={[
        styles.sheet,
        {
          paddingBottom: Math.max(insets.bottom, 12) + 8,
          marginBottom: keyboard,
          maxHeight: Math.round(Math.max(viewport - keyboard, 240) * TALLEST),
        },
      ]}
    >
      {/* The top row is the sheet's top edge, so it pulls the sheet closed —
          see `PullToClose`. */}
      <PullToClose onClose={onClose} style={styles.top}>
        <View style={styles.filing}>
          <EntryFiling tagIds={tagIds} onChange={setTagIds} />
        </View>
        <Pressable
          onPress={onClose}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        >
          <Text style={styles.closeMark}>✕</Text>
        </Pressable>
      </PullToClose>

      {/* Everything after the filing, faded until it is filed. */}
      <AfterFiling filed={isFiled(state, tagIds)} style={styles.body}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={styles.fields}
          contentContainerStyle={styles.bodyContent}
        >
          <VoiceField
            value={title}
            onChangeText={setTitle}
            placeholder="Title"
            placeholderTextColor={color.inkFaint}
            accessibilityLabel="Title"
            style={styles.title}
          />

          <View style={styles.memoRow}>
            <VoiceField
              value={body}
              onChangeText={setBody}
              placeholder="Memo"
              placeholderTextColor={color.inkFaint}
              multiline
              accessibilityLabel="Memo"
              rowStyle={styles.memoField}
              style={styles.memo}
            />
            {/* Stays while the room is being listened to, because it is what
                stops it: the listener below has no button of its own any
                more, and a memo being recorded with nothing to end it but
                five seconds of silence is a memo you cannot finish on
                purpose. See `Listener`. */}
            <Pressable
              onPress={() =>
                ear === null ? setEar((open) => (open ?? 0) + 1) : listener.current?.stop()
              }
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={ear === null ? 'Talk to add to this entry' : 'Stop recording'}
              style={({ pressed }) => [
                styles.talk,
                ear !== null && styles.talkLive,
                pressed && styles.pressed,
              ]}
            >
              {ear === null ? (
                <MicGlyph size={17} tint={color.onAccent} />
              ) : (
                <StopGlyph size={17} tint={color.onAccent} />
              )}
            </Pressable>
          </View>

          {ear !== null && (
            <Listener
              ref={listener}
              key={ear}
              onHeard={(said) => {
                setEar(null);
                if (said) setBody((had) => joinDraft(had, said));
              }}
            />
          )}

          <PlaceField
            value={place}
            onChange={setPlace}
            choosing={placing}
            onChoosing={setPlacing}
          />

          {/* What has been chosen so far, said back. Only what was chosen —
              a row of empty chips is a form describing itself.

              And only what is *shut*. Every chip here is the closed form of a
              panel, so while that panel is open the chip stands down: the
              filing picker draws the heading and the labels itself, and a row
              of the same words directly above it was the same fact said twice
              on one sheet, with two ✕s that did the same thing and no way to
              tell which one you were about to press. */}
          {shutDue && (
            <View style={styles.chips}>
              {/* The deadline, said back the way the row in the list will say
                  it — and a tap opens the sheet again rather than clearing it.
                  Clearing is inside, next to everything else it would clear:
                  a chip that threw away an hour, a head start and a repeat on
                  one tap is a mistake nothing here could undo. */}
              {shutDue && owed.due !== undefined && (
                <Pressable
                  onPress={() => setAsking(true)}
                  accessibilityRole="button"
                  accessibilityLabel={`Due ${owedLabel(owed)} — change it`}
                  style={[styles.chip, styles[`chip_${dueTone(owed.due)}`]]}
                >
                  <Text style={styles.chipText}>{owedLabel(owed)}</Text>
                </Pressable>
              )}
              {shutDue && owed.priority && (
                <Pressable
                  onPress={() => setAsking(true)}
                  accessibilityRole="button"
                  accessibilityLabel={`${PRIORITY_LABEL[owed.priority]} priority — change it`}
                  style={[styles.chip, styles.chipPriority]}
                >
                  <Text style={styles.chipText}>{PRIORITY_LABEL[owed.priority]}</Text>
                </Pressable>
              )}
            </View>
          )}
        </ScrollView>

        {/* This rail scrolls on narrow phones; Save stays put at the edge. */}
        <View style={styles.tools}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            accessibilityLabel="Entry actions"
            accessibilityHint="Swipe sideways for more actions."
            contentContainerStyle={styles.toolRail}
            style={styles.toolScroller}
          >
          {/* One button where there were three. A day, an hour and a
              priority were three drawers you opened in turn, none of which
              could say "warn me an hour before" or "every weekday". */}
          <Tool
            label="When it is owed"
            word="When"
            on={asking}
            marked={owed.due !== undefined || !!owed.priority}
            onPress={() => setAsking(!asking)}
            glyph="calendar"
          />
          <Tool
            label={place ? `Location ${place.label} — change it` : 'Add a location'}
            word="Place"
            on={placing}
            marked={!!place}
            onPress={() => setPlacing(!placing)}
            glyph="pin"
          />
          {/* The other way to say a lot at once. Quiet and at the end of the
              row, because typing is what this sheet is for — but a whole day
              spoken in one go is worth keeping a door to. */}
          {onSpeakAll && (
            <Pressable
              onPress={onSpeakAll}
              accessibilityRole="button"
              accessibilityLabel="Say it all out loud instead"
              style={({ pressed }) => [styles.speakAll, pressed && styles.pressed]}
            >
              <Text style={styles.speakAllText}>Say it all</Text>
            </Pressable>
          )}

          </ScrollView>
          <ActionPill onPress={() => void save()} accessibilityLabel="Save it" />
        </View>
      </AfterFiling>

      {asking && (
        <DueSheet
          title="When is it owed?"
          value={owed}
          onChange={setOwed}
          onClose={() => setAsking(false)}
        />
      )}
    </BottomSheet>
  );
}

/**
 * One round button under the fields.
 *
 * `marked` is a dot rather than a filled button: the button says what it
 * opens, and the dot says whether anything has been chosen there — two facts
 * that a single "on" state would have to take turns describing.
 */
function Tool({
  label,
  word,
  on,
  marked,
  onPress,
  glyph,
}: {
  /** The whole sentence, for a screen reader. */
  label: string;
  /** The one word on the button itself. */
  word: string;
  on: boolean;
  marked: boolean;
  onPress: () => void;
  glyph: 'calendar' | 'pin';
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: on }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.tool, on && styles.toolOn, pressed && styles.pressed]}
    >
      {glyph === 'pin' ? (
        <LocationGlyph tint={on ? color.onAccent : color.inkSoft} />
      ) : (
        <Glyph name={glyph} tint={on ? color.onAccent : color.inkSoft} />
      )}
      <Text style={[styles.toolWord, on && styles.toolWordOn]}>{word}</Text>
      {marked && <View style={[styles.dot, on && styles.dotOn]} />}
    </Pressable>
  );
}

const Glyph = ({ name, tint }: { name: string; tint: string }) => {
  const line = { stroke: tint, strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round' as const };
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      {name === 'calendar' && (
        <Path d="M4 7.5h16M4 7.5a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 20 7.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM8 3.5v4M16 3.5v4" {...line} />
      )}
    </Svg>
  );
};

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: layout.pageGutter },
  /** Filing stays first and visible while the entry scrolls below it. */
  filing: { flex: 1, minWidth: 0 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  /** Bounded so the rail gives the ✕ its place rather than running under it. */
  close: { paddingHorizontal: 6, paddingVertical: 4 },
  closeMark: { ...type.body, fontSize: 18, color: color.inkSoft },

  /** What gives when the sheet meets its ceiling: the fields, never the tools. */
  body: { flexShrink: 1 },
  fields: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { paddingBottom: layout.controlGap },
  title: { ...type.body, fontFamily: font.semibold, color: color.ink, paddingVertical: 8 },
  memoRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  /** The memo takes the row, so both microphones sit at its end. */
  memoField: { flex: 1 },
  memo: {
    ...type.body,
    color: color.ink,
    textAlignVertical: 'top',
    paddingVertical: 6,
  },
  talk: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: color.primary,
  },
  /** Listening: the same circle in the state colour — see `TalkField`. */
  talkLive: { backgroundColor: color.overdue },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 8 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  chipText: { ...type.small, fontSize: 11.5, fontFamily: font.semibold, color: color.inkSoft },
  /** The marks a task row wears beside its deadline: a bell, a repeat, a rank. */
  chip_overdue: { borderColor: color.overdue },
  chip_today: { borderColor: color.primary },
  chip_soon: { borderColor: color.line },
  chip_later: { borderColor: color.line },
  chipPriority: { borderColor: color.primaryInk },

  tools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  /** The variable actions scroll; the Save button beside this rail stays put. */
  toolScroller: { flex: 1, flexShrink: 1 },
  toolRail: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 8 },
  /**
   * A tool, with its own name on it.
   *
   * It was a round glyph and nothing else, and the thing that said what the
   * glyphs were was a menu you had to know to summon by typing a slash. A
   * control whose label is hidden behind a keyboard shortcut is a control most
   * people never find — so the word is on the button, and the shortcut is
   * gone. Wider than it is tall now, because it holds a word.
   */
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 11,
    borderRadius: radius.full,
    justifyContent: 'center',
    backgroundColor: color.surface,
  },
  toolOn: { backgroundColor: color.primary },
  toolWord: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.inkSoft },
  toolWordOn: { color: color.onAccent },
  dot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: color.primary,
  },
  dotOn: { backgroundColor: color.onAccent },
  speakAll: { paddingHorizontal: 10, paddingVertical: 8 },
  speakAllText: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.primaryInk },
  pressed: { opacity: 0.6 },
});
