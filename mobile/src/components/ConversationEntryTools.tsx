import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { owedLabel } from '../lib/deadline';
import type { EntryPlace } from '../lib/entryLocation';
import { OWEABLE } from '../lib/fileEntry';
import { color, font, hairline, radius, type } from '../theme';
import { TYPE_LABEL, type Dated, type EntryType } from '../types';
import { DueSheet } from './DueSheet';
import { LocationGlyph } from './LocationGlyph';
import { PlaceField } from './PlaceField';

/**
 * What an entry can be given besides its words while an interview is
 * collecting it: a deadline, the task toggle, and a place, under the reply
 * field. The place is said on its own line above them — see `PlaceField`.
 *
 * Its filing used to be here too, as a section of its own the interview drew
 * above its header. The filing now shares the header's line — see
 * `ScreenHeader`'s `beside` — so it is `EntryFiling` drawn there directly, and
 * this is the actions alone.
 */
export function ConversationEntryTools({
  kind,
  home,
  onKind,
  owed,
  onOwed,
  place,
  onPlace,
  trailing,
}: {
  kind: EntryType;
  home: EntryType;
  onKind: (next: EntryType) => void;
  owed: Dated;
  onOwed: (next: Dated) => void;
  place: EntryPlace | null;
  onPlace: (next: EntryPlace | null) => void;
  /**
   * What ends the row at its right edge — the interview's tick, Next while it
   * asks and Save on its filing card, on the tools' own line rather than
   * beside the microphone or centred on one under them (the owner's call).
   * With it, the tools start at the left.
   */
  trailing?: React.ReactNode;
}) {
  const [dueOpen, setDueOpen] = React.useState(false);
  /** The saved places on offer above the row — the pin's own toggle. */
  const [placing, setPlacing] = React.useState(false);
  const task = kind === 'task';
  const dated = owed.due !== undefined;

  const tools = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={trailing ? styles.toolsBeside : undefined}
      contentContainerStyle={[styles.row, !!trailing && styles.rowStart]}
    >
      {OWEABLE.has(kind) && (
        <Tool
          glyph="clock"
          value={dated ? owedLabel(owed) : undefined}
          on={dated}
          accessibilityLabel={dated ? `Due ${owedLabel(owed)} — change it` : 'Set when this is owed'}
          onPress={() => setDueOpen(true)}
        />
      )}

      <Tool
        glyph="task"
        on={task}
        accessibilityLabel={
          task
            ? `Filing as a task — file as ${TYPE_LABEL[home].toLowerCase()} instead`
            : 'File this as a task'
        }
        onPress={() => onKind(task ? home : 'task')}
      />

      <Tool
        glyph="pin"
        on={placing || !!place}
        accessibilityLabel={place ? `Location ${place.label} — change it` : 'Add a location'}
        onPress={() => setPlacing(!placing)}
      />
    </ScrollView>
  );

  return (
    <>
      <PlaceField value={place} onChange={onPlace} choosing={placing} onChoosing={setPlacing} />

      {trailing ? (
        <View style={styles.line}>
          {tools}
          {trailing}
        </View>
      ) : (
        tools
      )}

      {dueOpen && <DueSheet value={owed} onChange={onOwed} onClose={() => setDueOpen(false)} />}
    </>
  );
}

function Tool({
  glyph,
  value,
  on,
  accessibilityLabel,
  onPress,
}: {
  glyph: 'clock' | 'task' | 'pin';
  /**
   * The word beside the glyph, where there is one worth printing.
   *
   * These read "Deadline", "Task" and "Place" until now — three words naming
   * the glyph next to them, on a row directly under the field somebody is
   * trying to type in. A clock, a tick and a pin say those three things
   * already; what the words cannot be replaced by is a *value*, so the due
   * date stays and the rest goes. The place's name is said on the line above
   * the row, which has the width for it. The full sentence is on every one of
   * them for a screen reader either way — see `accessibilityLabel`.
   */
  value?: string;
  on: boolean;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const tint = on ? color.primaryInk : color.inkSoft;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.tool,
        !value && styles.toolBare,
        on && styles.toolOn,
        pressed && styles.pressed,
      ]}
    >
      {glyph === 'pin' ? <LocationGlyph size={21} tint={tint} /> : <ToolGlyph name={glyph} tint={tint} />}
      {!!value && (
        <Text style={[styles.toolText, on && styles.toolTextOn]} numberOfLines={1}>
          {value}
        </Text>
      )}
    </Pressable>
  );
}

function ToolGlyph({ name, tint }: { name: 'clock' | 'task'; tint: string }) {
  const stroke = { stroke: tint, strokeWidth: 1.7, fill: 'none' as const };
  return (
    <Svg width={21} height={21} viewBox="0 0 24 24">
      {name === 'clock' ? (
        <>
          <Circle cx={12} cy={12} r={8.5} {...stroke} />
          <Path d="M12 7.5V12l3 2" {...stroke} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <Circle cx={12} cy={12} r={8.5} {...stroke} />
          <Path
            d="M8.5 12.2l2.4 2.4 4.6-5"
            {...stroke}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </Svg>
  );
}

const styles = StyleSheet.create({
  /**
   * Centred, and wide enough to be aimed at.
   *
   * Three round buttons under the reply field, in the middle of the row rather
   * than tucked against its left edge — there is nothing else on this line, so
   * an off-centre cluster reads as the start of a list that never arrives. It
   * still scrolls: a long due date pushes the row past the width it had.
   */
  row: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingHorizontal: 8,
  },
  /** With a trailing control: the tools from the left, the control at the right. */
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toolsBeside: { flex: 1 },
  rowStart: { justifyContent: 'flex-start', paddingHorizontal: 0, gap: 10 },
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  /**
   * No word to make room for: a circle, at the size a thumb is aimed at.
   *
   * 44 is the floor every platform gives a tap target, and these three are the
   * only controls on their line — there is no reason for them to be smaller
   * than the microphone in the field above them.
   */
  toolBare: { width: 44, height: 44, paddingHorizontal: 0 },
  toolOn: { backgroundColor: color.primarySoft, borderColor: color.primary },
  toolText: { ...type.small, fontSize: 12, color: color.inkSoft, maxWidth: 140 },
  toolTextOn: { fontFamily: font.semibold, color: color.primaryInk },
  pressed: { opacity: 0.7 },
});
