import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { uuid } from '../lib/uuid';
import { color, space, type } from '../theme';
import type { ChecklistItem } from '../types';
import { Checkbox } from './Checkbox';
import { CrossGlyph } from './CrossGlyph';
import { PlusGlyph } from './PlusGlyph';
import { VoiceField } from './VoiceField';

/**
 * Lines that get ticked off, inside an entry, and the ＋ that adds one.
 *
 * Lifted out of the entry editor so the interview's filing card could have
 * it too — the owner's call (1 Oct): a ＋ inside the fields to add more to
 * what was said. An idea's next steps and a meeting's actions are a list,
 * and the only place one could be written was the editor, after the entry
 * was already filed.
 *
 * With nothing on it, it is the ＋ alone, so a form can always offer it and
 * pay one glyph's room for it. The new line takes the keyboard, and Next on
 * the keyboard adds the line after it — a list is typed down, not tapped out.
 * Empty lines are the store's to drop — see `setEntryChecklist` — so a ＋
 * pressed and left blank files nothing.
 */
export function ChecklistField({
  items,
  onChange,
}: {
  items: ChecklistItem[];
  onChange: (next: ChecklistItem[]) => void;
}) {
  /** The line just added, which takes the keyboard as it mounts. */
  const [fresh, setFresh] = React.useState<string | null>(null);

  const change = (id: string, patch: Partial<ChecklistItem>) =>
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  const add = (after?: string) => {
    const line: ChecklistItem = { id: uuid(), text: '', checked: false };
    const at = after ? items.findIndex((item) => item.id === after) + 1 : items.length;
    onChange([...items.slice(0, at), line, ...items.slice(at)]);
    setFresh(line.id);
  };

  return (
    <View style={styles.list}>
      {items.map((item) => (
        <View key={item.id} style={styles.item}>
          <Pressable
            onPress={() => change(item.id, { checked: !item.checked })}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: item.checked }}
            accessibilityLabel={`${item.checked ? 'Uncheck' : 'Check'} ${item.text || 'checklist item'}`}
            hitSlop={8}
          >
            <Checkbox on={item.checked} tint={color.primary} size={20} />
          </Pressable>
          <VoiceField
            value={item.text}
            onChangeText={(text) => change(item.id, { text })}
            accessibilityLabel="Checklist item"
            placeholder="List item"
            placeholderTextColor={color.inkFaint}
            autoFocus={item.id === fresh}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => {
              if (item.text.trim()) add(item.id);
            }}
            rowStyle={styles.field}
            style={[styles.input, item.checked && styles.done]}
          />
          <Pressable
            onPress={() => onChange(items.filter((other) => other.id !== item.id))}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${item.text || 'checklist item'}`}
            hitSlop={8}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <CrossGlyph size={16} tint={color.inkFaint} />
          </Pressable>
        </View>
      ))}
      <Pressable
        onPress={() => add()}
        accessibilityRole="button"
        accessibilityLabel="Add checklist item"
        hitSlop={8}
        style={({ pressed }) => [styles.add, pressed && styles.pressed]}
      >
        <PlusGlyph size={20} tint={color.primaryInk} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space(1) },
  item: { flexDirection: 'row', alignItems: 'center', gap: space(2), minHeight: space(9) },
  field: { flex: 1 },
  input: { ...type.body, paddingVertical: space(1), color: color.ink },
  done: { color: color.inkSoft, textDecorationLine: 'line-through' },
  /** Under the boxes, so the ＋ reads as the next one. */
  add: { alignSelf: 'flex-start', paddingVertical: space(1) },
  pressed: { opacity: 0.75 },
});
