import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { owedLabel } from '../lib/deadline';
import type { EntryPlace } from '../lib/entryLocation';
import { OWEABLE } from '../lib/fileEntry';
import { chosenCategory, makeLabel, offeredTags, withCategory } from '../lib/filing';
import { useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import { categoriesOf, tagsIn, TYPE_LABEL, type Dated, type EntryType } from '../types';
import { DueSheet } from './DueSheet';
import { FilingPicker } from './FilingPicker';
import { LocationGlyph } from './LocationGlyph';

/**
 * The details that belong to an entry while an assistant or interview is
 * collecting it. Filing is intentionally in the default view: an entry's
 * tags remain visible and editable while the conversation continues.
 */
export function ConversationEntryTools({
  kind,
  home,
  onKind,
  owed,
  onOwed,
  tagIds,
  onTagIds,
  place,
  locating,
  onLocate,
  onClearPlace,
  section = 'all',
}: {
  kind: EntryType;
  home: EntryType;
  onKind: (next: EntryType) => void;
  owed: Dated;
  onOwed: (next: Dated) => void;
  tagIds: string[];
  onTagIds: (next: string[]) => void;
  place: EntryPlace | null;
  locating: boolean;
  onLocate: () => void | Promise<void>;
  onClearPlace: () => void;
  /** Filing stays near the conversation; actions can sit beneath its reply field. */
  section?: 'actions' | 'filing' | 'all';
}) {
  const state = useStore();
  const [dueOpen, setDueOpen] = React.useState(false);
  const vocabulary = tagsIn(state.tags, 'question');
  const categories = categoriesOf(vocabulary);
  const categoryId = chosenCategory(state, tagIds);
  const task = kind === 'task';
  const dated = owed.due !== undefined;

  return (
    <>
      {section !== 'filing' && (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.row}
          >
            {OWEABLE.has(kind) && (
              <Tool
                glyph="clock"
                label={dated ? owedLabel(owed) : 'Deadline'}
                on={dated}
                accessibilityLabel={dated ? `Due ${owedLabel(owed)} — change it` : 'Set when this is owed'}
                onPress={() => setDueOpen(true)}
              />
            )}

            <Tool
              glyph="task"
              label="Task"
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
              label={locating ? 'Finding' : place?.label ?? 'Place'}
              on={locating || !!place}
              accessibilityLabel={
                locating
                  ? 'Finding your current location'
                  : place
                    ? `Location ${place.label} saved — clear it`
                    : 'Save your current location'
              }
              onPress={() => {
                if (place) onClearPlace();
                else void onLocate();
              }}
            />
          </ScrollView>

          {dueOpen && <DueSheet value={owed} onChange={onOwed} onClose={() => setDueOpen(false)} />}
        </>
      )}

      {section !== 'actions' && (
        <View style={styles.filing}>
          <FilingPicker
            categories={categories}
            tags={offeredTags(vocabulary)}
            categoryId={categoryId}
            tagIds={tagIds}
            onCategory={(next) => onTagIds(withCategory(state, tagIds, next))}
            onToggleTag={(tagId) =>
              onTagIds(
                tagIds.includes(tagId) ? tagIds.filter((id) => id !== tagId) : [...tagIds, tagId],
              )
            }
            onCreateTag={(label) => makeLabel(label, categoryId)}
            locked={false}
            alwaysOpen
          />
        </View>
      )}
    </>
  );
}

function Tool({
  glyph,
  label,
  on,
  accessibilityLabel,
  onPress,
}: {
  glyph: 'clock' | 'task' | 'pin';
  label: string;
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
      style={({ pressed }) => [styles.tool, on && styles.toolOn, pressed && styles.pressed]}
    >
      {glyph === 'pin' ? <LocationGlyph size={15} tint={tint} /> : <ToolGlyph name={glyph} tint={tint} />}
      <Text style={[styles.toolText, on && styles.toolTextOn]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function ToolGlyph({ name, tint }: { name: 'clock' | 'task'; tint: string }) {
  const stroke = { stroke: tint, strokeWidth: 1.7, fill: 'none' as const };
  return (
    <Svg width={15} height={15} viewBox="0 0 24 24">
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 8 },
  filing: { paddingTop: 6 },
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  toolOn: { backgroundColor: color.primarySoft, borderColor: color.primary },
  toolText: { ...type.small, fontSize: 12, color: color.inkSoft, maxWidth: 140 },
  toolTextOn: { fontFamily: font.semibold, color: color.primaryInk },
  pressed: { opacity: 0.7 },
});
