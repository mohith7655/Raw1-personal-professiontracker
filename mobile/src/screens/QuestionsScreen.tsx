import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenHeader } from '../components/ScreenHeader';
import { toast } from '../components/Toast';
import { minutesOfDay } from '../lib/date';
import { REMINDERS_SUPPORTED, ensurePermission, syncAsks, syncBreaks } from '../notify';
import { actions, getState, useStore } from '../store';
import { color, hairline, type } from '../theme';
import { TYPE_LABEL, WEEKDAY_LABEL, type Ask, type EntryType } from '../types';

/**
 * Questions you set up yourself, each with a time.
 *
 * The built-in check-in asks what the app judged worth asking. This is the
 * other half: your wording, your clock, filed where you say. Each one becomes a
 * daily notification and is also waiting in the check-in, so a missed
 * notification never means a missed question.
 *
 * Times step through a short list rather than opening a picker — the same
 * decision the reminder settings made, for the same reason: a question that
 * fires at 20:00 is no worse for not firing at 20:07.
 */

const TIMES = [
  '06:00', '07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00',
  '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00', '22:00',
];

/** Where an answer can go. Sleep is left out: it wants two numbers, not a line. */
const TYPES: EntryType[] = ['idea', 'task', 'meal', 'emotion', 'person', 'meeting'];

export function QuestionsScreen({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const { asks } = useStore();

  const [draft, setDraft] = React.useState('');
  const [time, setTime] = React.useState('20:00');
  const [kind, setKind] = React.useState<EntryType>('idea');

  /** Every change rewrites the schedule — the store is the source of truth. */
  const reschedule = React.useCallback(() => {
    void syncAsks(getState().asks);
  }, []);

  const add = async () => {
    const question = draft.trim();
    if (!question) return;

    actions.addAsk(question, time, kind);
    setDraft('');

    if (!REMINDERS_SUPPORTED) {
      toast('Saved. Notifications need the phone app; the check-in will still ask.');
      reschedule();
      return;
    }
    if (!(await ensurePermission())) {
      toast('Saved, but notifications are off for this app.');
      return;
    }
    reschedule();
    toast(`Asking at ${time}, daily.`);
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Questions" onBack={onBack} compact />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.note}>
          A question of your own, asked at a time you pick. It arrives as a notification and waits
          in the check-in either way.
        </Text>

        <Text style={[type.label, styles.label]}>New question</Text>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Did you walk today?"
          placeholderTextColor={color.textMuted}
          multiline
          style={styles.input}
        />

        <Stepper
          label="Ask at"
          value={time}
          onPress={() => setTime(TIMES[(TIMES.indexOf(time) + 1) % TIMES.length])}
        />
        <Stepper
          label="File as"
          value={TYPE_LABEL[kind]}
          onPress={() => setKind(TYPES[(TYPES.indexOf(kind) + 1) % TYPES.length])}
        />

        <Pressable
          onPress={() => void add()}
          style={[styles.primary, !draft.trim() && styles.primaryOff]}
          disabled={!draft.trim()}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>Add question</Text>
        </Pressable>

        <Text style={[type.label, styles.label, styles.listGap]}>
          {asks.length === 0 ? 'Nothing set up yet' : `${asks.length} set up`}
        </Text>

        {asks.map((ask) => (
          <AskRow key={ask.id} ask={ask} onChanged={reschedule} />
        ))}

        {!REMINDERS_SUPPORTED && asks.length > 0 && (
          <Text style={styles.note}>
            These will only pop up on the phone app — a browser cannot schedule notifications. The
            check-in still asks them at the right time of day.
          </Text>
        )}

        <Breaks />
      </ScrollView>
    </View>
  );
}

/** Break lengths worth offering. Stepped, like every other time in this app. */
const LENGTHS = [5, 10, 15, 20, 30, 45, 60];

/**
 * When to stop and when to start again, by day of the week.
 *
 * Each break schedules two notifications rather than one. The stop is the
 * reminder people ask for; the resume is the one that makes it safe to take —
 * a break with no end is why the ten-minute one becomes forty.
 */
function Breaks() {
  const { breaks } = useStore();

  /** Every edit rewrites the whole schedule, same contract as the questions. */
  const reschedule = React.useCallback(() => {
    void syncBreaks(getState().breaks);
  }, []);

  const toggle = async (on: boolean) => {
    actions.setBreaks({ enabled: on });
    if (!on) {
      reschedule();
      toast('Break reminders off.');
      return;
    }
    if (!REMINDERS_SUPPORTED) {
      toast('Saved. Break reminders need the phone app.');
      return;
    }
    if (!(await ensurePermission())) {
      toast('Saved, but notifications are off for this app.');
      return;
    }
    reschedule();
    toast(`${breaks.slots.length} breaks, ${breaks.days.length} days a week.`);
  };

  return (
    <View style={styles.breaksBlock}>
      <View style={styles.breaksHead}>
        <Text style={[type.label, styles.breaksTitle]}>Breaks</Text>
        <Switch
          value={breaks.enabled}
          onValueChange={(on) => void toggle(on)}
          trackColor={{ true: color.primary, false: color.muted }}
          thumbColor={color.surface}
        />
      </View>

      <Text style={styles.note}>
        Two nudges each: one to stop, one to pick the work back up when the break is over.
      </Text>

      <Text style={[type.label, styles.label]}>Days</Text>
      <View style={styles.dayRow}>
        {WEEKDAY_LABEL.map((name, day) => {
          const on = breaks.days.includes(day);
          return (
            <Pressable
              key={day}
              onPress={() => {
                actions.toggleBreakDay(day);
                reschedule();
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={name}
              style={[styles.day, on && styles.dayOn]}
            >
              <Text style={[styles.dayText, on && styles.dayTextOn]}>{name}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[type.label, styles.label]}>
        {breaks.slots.length === 0 ? 'No breaks set' : `${breaks.slots.length} a day`}
      </Text>

      {breaks.slots.map((slot) => (
        <View key={slot.id} style={styles.slotRow}>
          <View style={styles.slotText}>
            <Text style={type.body}>{slot.label}</Text>
            <Text style={styles.slotWhen}>
              {slot.time} – {endOf(slot.time, slot.minutes)} · {slot.minutes} min
            </Text>
          </View>

          <Pressable
            onPress={() => {
              const at = TIMES.indexOf(slot.time);
              const from = at >= 0 ? at : nearestTime(slot.time);
              actions.updateBreakSlot(slot.id, { time: TIMES[(from + 1) % TIMES.length] });
              reschedule();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Change ${slot.label} start time`}
            style={styles.slotBtn}
          >
            <Text style={styles.slotBtnText}>{slot.time}</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              const at = LENGTHS.indexOf(slot.minutes);
              const next = LENGTHS[(at >= 0 ? at + 1 : 0) % LENGTHS.length];
              actions.updateBreakSlot(slot.id, { minutes: next });
              reschedule();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Change ${slot.label} length`}
            style={styles.slotBtn}
          >
            <Text style={styles.slotBtnText}>{slot.minutes}m</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              actions.removeBreakSlot(slot.id);
              reschedule();
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${slot.label}`}
          >
            <Text style={styles.slotRemove}>✕</Text>
          </Pressable>
        </View>
      ))}

      <Pressable
        onPress={() => {
          actions.addBreakSlot('16:00', 15, 'Break');
          reschedule();
        }}
        accessibilityRole="button"
        style={styles.secondary}
      >
        <Text style={styles.secondaryText}>Add a break</Text>
      </Pressable>
    </View>
  );
}

/** "13:00" + 45 -> "13:45". Clamped at the end of the day, never wrapped. */
function endOf(time: string, minutes: number): string {
  const end = Math.min(minutesOfDay(time) + minutes, 24 * 60 - 1);
  return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
}

/** One saved question: its time, where it files, and a switch to silence it. */
function AskRow({ ask, onChanged }: { ask: Ask; onChanged: () => void }) {
  const [confirming, setConfirming] = React.useState(false);

  const stepTime = () => {
    // Snap onto the list first: a time saved before the list changed, or one
    // that never came from it, would otherwise step from nowhere.
    const at = TIMES.indexOf(ask.time);
    const from = at >= 0 ? at : nearestTime(ask.time);
    actions.updateAsk(ask.id, { time: TIMES[(from + 1) % TIMES.length] });
    onChanged();
  };

  return (
    <View style={styles.ask}>
      <View style={styles.askHead}>
        <Text style={styles.askText}>{ask.question}</Text>
        <Switch
          value={ask.enabled}
          onValueChange={(enabled) => {
            actions.updateAsk(ask.id, { enabled });
            onChanged();
          }}
          trackColor={{ true: color.personal, false: color.muted }}
          thumbColor={color.surface}
        />
      </View>

      <View style={styles.askMeta}>
        <Pressable onPress={stepTime} hitSlop={8} accessibilityRole="button">
          <Text style={styles.askTime}>{ask.time}</Text>
        </Pressable>
        <Text style={styles.askKind}>· files as {TYPE_LABEL[ask.type].toLowerCase()}</Text>

        <Pressable
          onPress={() => {
            if (!confirming) {
              setConfirming(true);
              return;
            }
            actions.removeAsk(ask.id);
            onChanged();
          }}
          hitSlop={8}
          accessibilityRole="button"
          style={styles.delete}
        >
          <Text style={styles.deleteText}>{confirming ? 'Sure?' : 'Delete'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Index of the listed time closest to one that is not on the list. */
function nearestTime(value: string): number {
  const target = minutesOfDay(value);
  let best = 0;
  for (let i = 1; i < TIMES.length; i++) {
    if (Math.abs(minutesOfDay(TIMES[i]) - target) < Math.abs(minutesOfDay(TIMES[best]) - target)) {
      best = i;
    }
  }
  return best;
}

function Stepper({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.stepper} accessibilityRole="button">
      <Text style={styles.stepperLabel}>{label}</Text>
      <Text style={styles.stepperValue}>{value}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 20 },

  note: { ...type.body, color: color.textMuted, marginTop: 14 },
  label: { ...type.label, color: color.textMuted, marginTop: 28, marginBottom: 10 },
  listGap: { marginTop: 44 },

  breaksBlock: {
    marginTop: 48,
    paddingTop: 24,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.muted,
  },
  breaksHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  breaksTitle: { ...type.h3, color: color.textDark },

  dayRow: { flexDirection: 'row', gap: 6 },
  day: {
    flex: 1,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    paddingVertical: 10,
    alignItems: 'center',
  },
  dayOn: { backgroundColor: color.primary, borderColor: color.primary },
  dayText: { ...type.dataXs, color: color.textMuted },
  dayTextOn: { color: color.textLight },

  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  slotText: { flex: 1 },
  slotWhen: { ...type.dataXs, marginTop: 2 },
  slotBtn: {
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  slotBtnText: { ...type.dataXs, color: color.textDark },
  slotRemove: { ...type.body, color: color.textMuted },

  secondary: {
    marginTop: 16,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    paddingVertical: 16,
    alignItems: 'center',
  },
  secondaryText: { ...type.button, color: color.textDark },

  input: {
    fontSize: 20,
    lineHeight: 28,
    color: color.textDark,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
    paddingBottom: 10,
    minHeight: 40,
    textAlignVertical: 'top',
  },

  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
  stepperLabel: { ...type.body },
  stepperValue: { ...type.dataSm, color: color.primary },

  primary: {
    backgroundColor: color.primary,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 24,
  },
  primaryOff: { opacity: 0.35 },
  primaryText: { ...type.button, color: color.textLight },

  ask: { paddingVertical: 16, borderBottomWidth: hairline.borderWidth, borderBottomColor: color.muted },
  askHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  askText: { ...type.body, fontSize: 16, flex: 1 },
  askMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  askTime: { ...type.dataSm, color: color.primary },
  askKind: { ...type.dataXs, flex: 1 },
  delete: { paddingHorizontal: 4 },
  deleteText: { ...type.label, color: color.textMuted },
});
