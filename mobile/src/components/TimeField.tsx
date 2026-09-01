import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color, hairline, radius, type } from '../theme';
import { TimePicker } from './TimePicker';

/**
 * A clock time, chosen on the platform's spinner rather than picked out of a
 * list.
 *
 * The app had two ways of asking for a time and neither was any good. Most rows
 * offered a `Select` of whole hours, which could not say 18:30 at all: a
 * trigger is a moment the user names, and rounding their moment to the hour is
 * the app deciding it knows better. The obvious repair was a longer list, and
 * it was wrong — every five minutes across a day is 288 rows, which is not a
 * list anyone reads, it is a wheel badly drawn.
 *
 * So: an actual wheel, and the phone's own. `TimePicker` opens whatever the
 * platform uses for this, which is a control the user has already learnt
 * somewhere else.
 *
 * Two shapes, one control. `compact` is the bare time as a button, for a row
 * that already says what the time is for; the default is a labelled row, for a
 * form where it is one field among several.
 */
export function TimeField({
  label,
  value,
  onChange,
  title,
  placeholder,
  compact = false,
}: {
  label: string;
  /** HH:MM, or empty for a time nobody has named yet. */
  value: string;
  onChange: (time: string) => void;
  /**
   * Shown in place of the time while `value` is empty.
   *
   * A form that opens with a time already in it is a form that will be saved
   * with that time, by someone who read it as a value they had chosen. The
   * placeholder says the field is waiting rather than answered.
   */
  placeholder?: string;
  /** Sheet heading. Falls back to the label. */
  title?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const unset = value === '';
  const shown = unset ? (placeholder ?? 'Pick a time') : value;
  /** The picker itself still has to start somewhere; evening is the common case. */
  const from = unset ? '20:00' : value;

  return (
    <>
      {compact ? (
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`${label}. ${shown}.`}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={[styles.buttonText, unset && styles.unset]}>{shown}</Text>
        </Pressable>
      ) : (
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`${label}. ${shown}. Opens a time picker.`}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <Text style={styles.rowLabel}>{label}</Text>
          <View style={styles.rowValue}>
            <Text style={[styles.rowValueText, unset && styles.unset]}>{shown}</Text>
            <Chevron />
          </View>
        </Pressable>
      )}

      {open && (
        <TimePicker
          title={title ?? label}
          value={from}
          onCancel={() => setOpen(false)}
          onConfirm={(time) => {
            setOpen(false);
            onChange(time);
          }}
        />
      )}
    </>
  );
}

// The same chevron the Select rows wear, so the two read as one kind of thing.
const Chevron = () => (
  <Svg width={16} height={16} viewBox="0 0 24 24">
    <Path
      d="M6 9l6 6 6-6"
      stroke={color.primary}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </Svg>
);

const styles = StyleSheet.create({
  // Waiting, not answered — the same weight the placeholder in a text
  // field carries, so the difference is legible without reading it.
  unset: { color: color.inkFaint },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  rowLabel: { ...type.body, color: color.ink },
  rowValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowValueText: { ...type.body, fontFamily: 'InterSemiBold', color: color.primary },

  button: {
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  buttonText: { ...type.small, fontFamily: 'InterSemiBold', color: color.ink },

  pressed: { opacity: 0.6 },
});
