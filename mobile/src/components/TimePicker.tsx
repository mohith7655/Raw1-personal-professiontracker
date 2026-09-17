import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import React from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fromMinutes, minutesOfDay } from '../lib/date';
import { color, font, hairline, radius, type } from '../theme';

/**
 * The platform's own time picker — the wheel of numbers you scroll.
 *
 * This used to be two columns of tappable numbers, built in-app. It worked, and
 * it was still the wrong control: setting a time is the one interaction every
 * phone has already settled, and a hand-made version of it is a thing the user
 * has to read before they can use it. The spinner they already know takes no
 * reading at all.
 *
 * Two shapes behind one contract, because the two platforms disagree about what
 * a picker *is*:
 *
 * - **Android** hands over a whole dialog. There is nothing to render and no
 *   sheet to put it in — the component draws nothing and opens the dialog on
 *   mount, which is why it must only ever be mounted when the picker is wanted.
 *   `display: 'clock'` asks for the dial face the platform's own clock app
 *   uses, which is the control this interaction is named after.
 * - **iOS** hands over an inline view, so it needs the sheet, the scrim and a
 *   confirm button — and it needs them because the iOS wheel reports every
 *   value it passes on the way. Without a Set button, scrolling from 08:00 to
 *   20:00 would file six times on the way past.
 *
 * `value` and `onConfirm` speak HH:MM; the picker speaks `Date`. The conversion
 * is here rather than at the two call sites, so nothing else in the app has to
 * hold a Date it does not want.
 *
 * Web resolves `TimePicker.web.tsx` instead — see the note there.
 */
export function TimePicker({
  title,
  value,
  hour12 = false,
  onCancel,
  onConfirm,
}: {
  title: string;
  /** HH:MM */
  value: string;
  /**
   * Whether the dial carries an AM/PM switch.
   *
   * It follows the text that opened it rather than the device, because the two
   * have to agree: a 12-hour dial over a row reading 20:00 is the same moment
   * written two ways in one glance. The deadline sheet prints `clockLabel` and
   * asks for this; everything else in the app prints 24-hour and does not.
   *
   * `value` and `onConfirm` speak 24-hour `HH:MM` either way — this changes
   * the face, never the number that comes back.
   */
  hour12?: boolean;
  onCancel: () => void;
  onConfirm: (time: string) => void;
}) {
  return Platform.OS === 'android' ? (
    <AndroidTimePicker
      value={value}
      hour12={hour12}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  ) : (
    <IosTimePicker title={title} value={value} onCancel={onCancel} onConfirm={onConfirm} />
  );
}

/** Today's date carrying the given clock time. The day part is never read. */
function dateOf(hhmm: string): Date {
  const minutes = minutesOfDay(hhmm);
  const at = new Date();
  at.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return at;
}

/** Back to the only part of a Date this app stores. */
const hhmmOf = (at: Date) => fromMinutes(at.getHours() * 60 + at.getMinutes());

/**
 * The Android dialog, opened once on mount.
 *
 * Imperative rather than declarative: the module exposes `open`, and a second
 * call while the dialog is up stacks a second dialog. The ref guard is what
 * keeps a re-render — a parent's state change, a keyboard appearing — from
 * doing that.
 *
 * The title is dropped, and deliberately: the platform dialog has its own
 * header and no room for ours, and the row that opened it is still on screen
 * behind. There is nothing here for the caller's title to say.
 */
function AndroidTimePicker({
  value,
  hour12,
  onCancel,
  onConfirm,
}: {
  value: string;
  hour12: boolean;
  onCancel: () => void;
  onConfirm: (time: string) => void;
}) {
  // Read through refs so the effect can stay mount-only without going stale.
  const settle = React.useRef({ onCancel, onConfirm });
  settle.current = { onCancel, onConfirm };

  React.useEffect(() => {
    let answered = false;

    DateTimePickerAndroid.open({
      value: dateOf(value),
      mode: 'time',
      // The wheel, not the dial face.
      //
      // The dial is the prettier of the two and the worse one to use: every
      // minute that is not a multiple of five is a drag to a spot with nothing
      // printed on it, and a mis-drag is a different hour rather than a
      // near-miss. The wheel scrolls, snaps to the minute, and is the control
      // the platform's own alarm clock uses.
      display: 'spinner',
      // Matched to the text that opened it — see `hour12`. A dial and a row
      // disagreeing about how to say four in the afternoon is the same moment
      // written two ways in one glance.
      is24Hour: !hour12,
      onChange: (event, picked) => {
        // 'set' is the only outcome that carries a time; a dismissal and the
        // neutral button both mean the row keeps the value it had.
        if (answered) return;
        answered = true;
        if (event.type === 'set' && picked) settle.current.onConfirm(hhmmOf(picked));
        else settle.current.onCancel();
      },
    });

    // Backing out of the screen with the dialog still up would otherwise leave
    // it over whatever comes next, answering into a component that is gone.
    return () => {
      answered = true;
      void DateTimePickerAndroid.dismiss('time');
    };
    // Mount-only: this component exists exactly as long as the dialog should.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

/**
 * The iOS wheel, in the app's own sheet.
 *
 * Same sheet the rest of the app opens choices in — scrim, grip, title, two
 * buttons — with the platform's spinner where the hand-made columns used to be.
 */
function IosTimePicker({
  title,
  value,
  onCancel,
  onConfirm,
}: {
  title: string;
  value: string;
  onCancel: () => void;
  onConfirm: (time: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const [at, setAt] = React.useState(() => dateOf(value));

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

          <DateTimePicker
            value={at}
            mode="time"
            display="spinner"
            // See the Android note: the app writes 24-hour times everywhere.
            locale="en-GB"
            onChange={(_event, picked) => picked && setAt(picked)}
            style={styles.wheel}
          />

          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              accessibilityRole="button"
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => onConfirm(hhmmOf(at))}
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
  title: { ...type.body, fontFamily: font.semibold, textAlign: 'center' },
  wheel: { marginVertical: 4 },

  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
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
