import React from 'react';
import { StyleSheet, View } from 'react-native';
import { color, hairline, radius, space, type } from '../theme';
import { TickGlyph } from './TickGlyph';
import { VoiceField } from './VoiceField';

/**
 * Keep the growing field and its status circle in one place. The caller owns
 * the check: daily answers advance through scales; a location may save a visit.
 */
export function WordsRow({ value, answered, placeholder, label, multiline = true, onChange, advance }: {
  value: string;
  answered: boolean;
  placeholder: string;
  label?: string;
  multiline?: boolean;
  onChange: (text: string) => void;
  advance: React.ReactNode;
}) {
  return (
    <View style={styles.row}>
      <View style={[styles.marker, answered && styles.marked]}>
        {answered && <TickGlyph size={14} tint={color.onAccent} weight={2.5} />}
      </View>
      <VoiceField value={value} onChangeText={onChange} accessibilityLabel={label}
        placeholder={placeholder} placeholderTextColor={color.inkSoft} multiline={multiline}
        style={styles.input} rowStyle={styles.words} />
      {advance}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(1.5) },
  input: { ...type.body, color: color.ink, padding: 0, minHeight: space(10), textAlignVertical: 'center', flex: 1, minWidth: 0 },
  words: { flex: 1, minWidth: 0 },
  marker: { width: space(5), height: space(5), borderRadius: radius.full, ...hairline, borderColor: color.inkFaint, alignItems: 'center', justifyContent: 'center' },
  marked: { backgroundColor: color.primary, borderColor: color.primary },
});
