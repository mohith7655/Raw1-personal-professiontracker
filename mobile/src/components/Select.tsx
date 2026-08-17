import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { color, hairline, radius, type } from '../theme';

/**
 * A labelled row that opens a list to choose from.
 *
 * The settings rows used to advance one step per tap, which suits a choice of
 * three and falls apart past that: picking "an hour before" out of nineteen
 * offsets meant tapping nineteen times, past every wrong answer, with no way to
 * see what was coming or to go back. A list shows the whole choice at once and
 * takes two taps whatever its length.
 *
 * Same sheet as the time picker — scrim, grip, rounded top — so a choice always
 * arrives from the same place regardless of what is being chosen.
 */

export type SelectOption<T extends string> = {
  value: T;
  label: string;
  /** The right-hand column: a time, a consequence, whatever qualifies the label. */
  note?: string;
};

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  title,
}: {
  label: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  /** Sheet heading. Falls back to the row's own label. */
  title?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const insets = useSafeAreaInsets();
  const current = options.find((o) => o.value === value);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}. ${current?.label ?? 'none'}. Opens a list.`}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <Text style={styles.rowLabel}>{label}</Text>
        <View style={styles.rowValue}>
          <Text style={styles.rowValueText} numberOfLines={1}>
            {current?.label ?? '—'}
          </Text>
          <Chevron />
        </View>
      </Pressable>

      {/* A Modal rather than an absolutely-placed View, because these rows sit
          inside a ScrollView: an absolute child positions against the scrolled
          content, so the sheet was pinned to the bottom of the whole form and
          landed off-screen. A modal is hosted above the app instead, and lands
          on the viewport wherever the row happens to be. */}
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.root}>
          <Pressable
            style={styles.scrim}
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />

          <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.grip} />
            <Text style={styles.title}>{title ?? label}</Text>

            {/* Bounded rather than full-height: the anchor list grows with every
                break and question, and a sheet that swallows the screen loses
                the context the choice is being made in. */}
            <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
              {options.map((option) => {
                const on = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    onPress={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={({ pressed }) => [
                      styles.option,
                      on && styles.optionOn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.optionText, on && styles.optionTextOn]} numberOfLines={2}>
                      {option.label}
                    </Text>
                    {option.note ? (
                      <Text style={[styles.note, on && styles.noteOn]}>{option.note}</Text>
                    ) : null}
                    {on ? <Tick /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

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

const Tick = () => (
  <Svg width={16} height={16} viewBox="0 0 24 24">
    <Path
      d="M5 12.5l4.5 4.5L19 7"
      stroke={color.primaryInk}
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </Svg>
);

const styles = StyleSheet.create({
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
  rowValue: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  rowValueText: { ...type.body, fontFamily: 'InterSemiBold', color: color.primary, flexShrink: 1 },
  pressed: { opacity: 0.6 },

  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { flex: 1, backgroundColor: 'rgba(17,24,39,0.35)' },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  grip: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: color.line,
    alignSelf: 'center',
    marginBottom: 10,
  },
  title: { ...type.body, fontFamily: 'InterSemiBold', textAlign: 'center', marginBottom: 8 },

  list: { maxHeight: 340 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  optionOn: { backgroundColor: color.primaryFixed },
  optionText: { ...type.body, flex: 1 },
  optionTextOn: { fontFamily: 'InterSemiBold', color: color.primaryInk },
  note: { ...type.small, fontSize: 12.5 },
  noteOn: { color: color.primaryInk },
});
