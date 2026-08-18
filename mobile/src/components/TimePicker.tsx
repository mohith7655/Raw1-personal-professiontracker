import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fromMinutes, minutesOfDay } from '../lib/date';
import { color, hairline, radius, type } from '../theme';

/**
 * Any minute of the day, rather than the seven the app used to allow.
 *
 * The reminder times were picked by tapping through a fixed list — seven
 * morning options ending at 10:00, seven evening ones starting at 18:00. That
 * is fine until your day does not look like that, and then it is a wall: a
 * shift worker cannot ask to be reminded at 04:15, and nobody could set 08:45
 * because it simply was not on the list.
 *
 * Hours and minutes are two columns rather than a wheel because a wheel needs
 * momentum scrolling to feel right and gets fiddly on a small target; a column
 * you tap is unambiguous, and the current value stays visible while you choose.
 *
 * Hosted in a Modal, which is load-bearing rather than tidiness. This is opened
 * from a row inside a card inside a scroll view, and an absolutely placed sheet
 * is still that card's child: Android draws a child outside its parent's bounds
 * but will not dispatch touches to it there, so the sheet appeared in full and
 * every column below the card's edge was dead to the touch. A modal gets its
 * own window, and the whole sheet is live wherever it lands.
 */
export function TimePicker({
  title,
  value,
  onCancel,
  onConfirm,
}: {
  title: string;
  /** HH:MM */
  value: string;
  onCancel: () => void;
  onConfirm: (time: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const [minutes, setMinutes] = React.useState(() => minutesOfDay(value));

  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.root}>
        <Pressable
          style={styles.scrim}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel"
        />

        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.grip} />
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.preview}>{fromMinutes(minutes)}</Text>

          <View style={styles.columns}>
            <Column
              label="Hour"
              values={HOURS}
              selected={hour}
              format={(h) => String(h).padStart(2, '0')}
              onSelect={(h) => setMinutes(h * 60 + minute)}
            />
            <Column
              label="Minute"
              values={MINUTES}
              selected={minute}
              format={(m) => String(m).padStart(2, '0')}
              onSelect={(m) => setMinutes(hour * 60 + m)}
            />
          </View>

          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              accessibilityRole="button"
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => onConfirm(fromMinutes(minutes))}
              accessibilityRole="button"
              style={({ pressed }) => [styles.button, styles.confirm, pressed && styles.pressed]}
            >
              <Text style={styles.confirmText}>Set time</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
/** Five-minute steps: finer than anyone schedules a reminder to, and scrollable. */
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);

function Column({
  label,
  values,
  selected,
  format,
  onSelect,
}: {
  label: string;
  values: number[];
  selected: number;
  format: (value: number) => string;
  onSelect: (value: number) => void;
}) {
  return (
    <View style={styles.column}>
      <Text style={styles.columnLabel}>{label}</Text>
      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        {values.map((v) => {
          // The nearest step, so a time already set to 08:32 still shows 30 as
          // the live choice rather than nothing at all.
          const on = values.reduce((best, c) =>
            Math.abs(c - selected) < Math.abs(best - selected) ? c : best,
          ) === v;
          return (
            <Pressable
              key={v}
              onPress={() => onSelect(v)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[styles.cell, on && styles.cellOn]}
            >
              <Text style={[styles.cellText, on && styles.cellTextOn]}>{format(v)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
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
  title: { ...type.body, fontFamily: 'InterSemiBold', textAlign: 'center' },
  preview: {
    ...type.body,
    fontFamily: 'InterBold',
    fontSize: 34,
    color: color.primary,
    textAlign: 'center',
    marginVertical: 8,
  },

  columns: { flexDirection: 'row', gap: 12 },
  column: { flex: 1 },
  columnLabel: { ...type.small, textAlign: 'center', marginBottom: 6 },
  list: { height: 208, borderWidth: hairline.borderWidth, borderColor: color.line, borderRadius: radius.lg },
  listContent: { paddingVertical: 4 },
  cell: { paddingVertical: 11, alignItems: 'center' },
  cellOn: { backgroundColor: color.primaryFixed },
  cellText: { ...type.body },
  cellTextOn: { fontFamily: 'InterBold', color: color.primaryInk },

  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  button: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: radius.md,
    alignItems: 'center',
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  confirm: { backgroundColor: color.primary, borderColor: color.primary },
  cancelText: { ...type.button, fontSize: 15, color: color.ink },
  confirmText: { ...type.button, fontSize: 15, color: color.onAccent },
  pressed: { opacity: 0.75 },
});
