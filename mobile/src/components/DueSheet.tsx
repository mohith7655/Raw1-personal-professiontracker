import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { clockLabel, dayKey, fromMinutes } from '../lib/date';
import {
  EARLY_OFFSETS,
  END_OF_DAY,
  QUICK_HOURS,
  dayLabel,
  dueAt,
  dueTone,
  earlyLabel,
  hasHour,
  owedLabel,
  splitDue,
} from '../lib/deadline';
import { addMonths, monthGrid, monthLabel, WEEKDAYS } from '../lib/month';
import { color, font, hairline, lift, radius, type } from '../theme';
import {
  PRIORITIES,
  PRIORITY_LABEL,
  MAX_EVERY,
  REPEAT_UNITS,
  REPEATS,
  repeatLabel,
  type Dated,
  type NamedRepeat,
  type Priority,
  type Repeat,
  type RepeatUnit,
} from '../types';
import { TimePicker } from './TimePicker';

/**
 * One sheet for everything a deadline is, opened from everywhere one is set.
 *
 * The app could set a day, and — on one screen — an hour, and that was the
 * whole of it: no way to say "warn me an hour before", no way to say "every
 * weekday", and no way at all to change any of it once the entry was written.
 * Worse, the three places that could ask were three different controls. The
 * composer had two round buttons and a month grid that refused every date in
 * the future, the assistant had four chips, and the spoken intake had four
 * words. Somebody who learnt one of them had learnt none of the others.
 *
 * So there is one control, and it is this. It is opened by the sheet an entry
 * is typed into, by the sheet an entry is edited in afterwards, and by the
 * assistant's review of what it heard — see `EntryComposer`, `EntryActions`
 * and `AssistantScreen`. Whichever way an entry got into the journal, what it
 * is owed by is asked for the same way.
 *
 * ── Why it stages rather than writes ────────────────────────────────────
 * It takes a `Dated` and hands back a `Dated`, and touches no store. Its
 * callers write to three different places — a draft in the composer's state, a
 * record through `setDue`, a row of the assistant's sorted list — and a sheet
 * that knew about any one of them could not be opened by the other two.
 *
 * ── The order of the rows ───────────────────────────────────────────────
 * Day, hour, head start, repeat, priority. Each is meaningless until the one
 * above it has an answer — there is no hour without a day and no early alert
 * without an hour to be early to — so the sheet opens downwards rather than
 * showing five rows the first four of which do nothing.
 */
export function DueSheet({
  value,
  title = 'When is it owed?',
  onChange,
  onClose,
}: {
  value: Dated;
  /** What the sheet is about, for the heading and the screen reader. */
  title?: string;
  /** The whole deadline, every time. Cleared is an empty object. */
  onChange: (next: Dated) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();

  /**
   * Staged, so Cancel is a real cancel.
   *
   * Writing each tap straight through would make the day, the hour, the head
   * start and the repeat four separate edits with no way back from any of
   * them — and this sheet is most often opened to *change* a deadline, which
   * is exactly when changing your mind halfway has to be free.
   */
  const [draft, setDraft] = React.useState<Dated>(() => justDue(value));
  const [open, setOpen] = React.useState<'early' | 'repeat' | 'priority' | null>(null);
  const [clock, setClock] = React.useState(false);

  const set = (patch: Partial<Dated>) => setDraft((had) => ({ ...had, ...patch }));

  const day = draft.due !== undefined ? splitDue(draft.due).date : null;
  const time = draft.due !== undefined ? splitDue(draft.due).time : END_OF_DAY;
  const timed = hasHour(draft);

  /**
   * Moves the day, keeping whatever hour is already on it.
   *
   * `timed` is written out even when it is false, because false is an answer
   * here: a day with no hour resolves to six in the evening so that something
   * can be scheduled against it, and this is the field that stops the app
   * reading that six back as an hour somebody chose. See `hasHour`.
   */
  const onDay = (next: string) => set({ due: dueAt(next, timed ? time : undefined), timed });

  /**
   * Moves the hour, settling the day on today if none was chosen.
   *
   * An hour with no day is half a deadline, and the half somebody means by it
   * is nearly always today — "remind me at nine", said in the morning.
   */
  const onTime = (next: string) => set({ due: dueAt(day ?? dayKey(), next), timed: true });

  /**
   * All day, as the switch reads it.
   *
   * On means no hour, which lands the deadline at the end of the day — see
   * `dueAt`. Turning it off does not invent an hour either: it opens the
   * picker, so the hour that ends up on the record is one somebody chose.
   */
  const onAllDay = (allDay: boolean) => {
    if (!allDay) {
      setClock(true);
      return;
    }
    setDraft((had) => ({
      ...had,
      due: dueAt(day ?? dayKey()),
      timed: false,
      // A head start measured against an hour nobody set is a nudge at an
      // arbitrary time, so it goes with the hour it was measured from.
      early: undefined,
    }));
  };

  const tone = draft.due !== undefined ? dueTone(draft.due) : null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.scrim}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close without changing the deadline"
        />

        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
          <View style={styles.grip} />

          <View style={styles.head}>
            <Text style={styles.title}>{title}</Text>
            {draft.due !== undefined && (
              <Pressable
                onPress={() => setDraft({})}
                accessibilityRole="button"
                accessibilityLabel="Clear the deadline"
                style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
              >
                <Text style={styles.clearText}>Clear</Text>
              </Pressable>
            )}
          </View>

          {/* What has been chosen, said back in the words the row in the list
              will use — so the sheet and the journal never phrase one deadline
              two different ways. See `owedLabel`. */}
          <View style={styles.summaryRow}>
            <Text
              style={[styles.summary, tone ? styles[`summary_${tone}`] : null]}
              accessibilityLabel={
                draft.due === undefined ? 'No deadline set' : `Due ${owedLabel(draft)}`
              }
            >
              {draft.due === undefined ? 'No deadline' : owedLabel(draft)}
            </Text>
            {!!draft.early && <Text style={styles.summaryNote}>· {earlyLabel(draft.early)}</Text>}
            {!!draft.repeat && (
              <Text style={styles.summaryNote}>· {repeatLabel(draft.repeat)}</Text>
            )}
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {/* The days people actually pick, then the calendar for the rest. */}
            <View style={styles.chips}>
              {DAYS.map(([label, days]) => {
                const key = dayKey(new Date(Date.now() + days * 86_400_000));
                const on = day === key;
                return (
                  <Pressable
                    key={label}
                    onPress={() => onDay(key)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`Due ${label}`}
                    style={({ pressed }) => [
                      styles.chip,
                      on && styles.chipOn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {/* The month, always on screen rather than behind a chip.
                "Pick a day…" was a door in front of the commonest thing this
                sheet is opened for — a date that is not one of the four above
                — and a door you have to open to find out what is behind it is
                a door most people never open. The four chips stay because
                "tomorrow" is still faster than finding tomorrow on a grid; the
                grid is what they were a shortcut past. */}
            <Ahead selected={day} onSelect={onDay} />

            {/* Everything below needs a day to hang off. A head start on
                nothing is a reminder with no hour to be early to. */}
            {day !== null && (
              <>
                <View style={styles.row}>
                  {/* A whole day, so the day's own glyph. The clock on this
                      sheet belongs to the one control that opens a clock. */}
                  <Glyph name="calendar" />
                  <Text style={styles.rowLabel}>All day</Text>
                  <Switch
                    value={!timed}
                    onValueChange={onAllDay}
                    accessibilityLabel="All day"
                    trackColor={{ true: color.primaryFixed, false: color.line }}
                    thumbColor={!timed ? color.primary : color.card}
                  />
                </View>

                {/* The day the grid above settled on, read back — and it is a
                    statement, not a button.

                    It used to be one press target wearing a calendar, and
                    pressing any of it opened a *clock*. A row iconed for the
                    date that answers with the time is the control saying one
                    thing and doing another, and there was nothing else on the
                    sheet that looked like a way to pick an hour of your own.
                    The clock now lives at the end of the hours below, where
                    hours are chosen and where it is the only thing wearing a
                    clock. */}
                <View style={styles.row}>
                  <Glyph name="calendar" />
                  <Text style={styles.rowLabel}>{dayLabel(day)}</Text>
                  <Text style={[styles.rowValue, !timed && styles.rowValueOff]}>
                    {timed ? clockLabel(time) : 'No hour'}
                  </Text>
                </View>

                {/* The hours somebody actually names, one tap each — and the
                    one that is not a fixed hour at all. A deadline an hour from
                    now is among the commonest things anybody sets, and the one
                    a clock face is worst at. */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.chips}
                >
                  <Pressable
                    onPress={() => {
                      const at = new Date(Date.now() + 3_600_000);
                      setDraft((had) => ({
                        ...had,
                        due: dueAt(dayKey(at), fromMinutes(at.getHours() * 60 + at.getMinutes())),
                        timed: true,
                      }));
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Due an hour from now"
                    style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
                  >
                    <Text style={styles.chipText}>1 hour from now</Text>
                  </Pressable>
                  {QUICK_HOURS.map((hour) => {
                    const on = timed && time === hour;
                    return (
                      <Pressable
                        key={hour}
                        onPress={() => onTime(hour)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={`Due at ${clockLabel(hour)}`}
                        style={({ pressed }) => [
                          styles.chip,
                          on && styles.chipOn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>
                          {clockLabel(hour)}
                        </Text>
                      </Pressable>
                    );
                  })}

                  {/* An hour of your own, on the platform's clock dial.
                      Last, after the five that are one tap, because it is the
                      way past them rather than one of them — and wearing the
                      clock, which is the one glyph on this sheet that means
                      "pick a time". */}
                  <Pressable
                    onPress={() => setClock(true)}
                    accessibilityRole="button"
                    accessibilityLabel={
                      timed ? `Due at ${clockLabel(time)}. Pick another time.` : 'Pick a time'
                    }
                    style={({ pressed }) => [
                      styles.chip,
                      styles.chipClock,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Glyph name="clock" tint={color.primaryInk} />
                    <Text style={[styles.chipText, styles.chipClockText]}>Pick a time</Text>
                  </Pressable>
                </ScrollView>

                {/* A head start, and only where there is an hour to be early
                    to. On an all-day deadline it would be measured against six
                    in the evening, which is an hour the app picked rather than
                    one anybody agreed to. */}
                <Fold
                  glyph="bell"
                  label={earlyLabel(draft.early)}
                  muted={!draft.early}
                  disabled={!timed}
                  hint={timed ? undefined : 'Set an hour first'}
                  open={open === 'early'}
                  onPress={() => setOpen(open === 'early' ? null : 'early')}
                >
                  <View style={styles.chips}>
                    {EARLY_OFFSETS.map((mins) => {
                      const on = (draft.early ?? 0) === mins;
                      return (
                        <Pressable
                          key={mins}
                          onPress={() => {
                            set({ early: mins || undefined });
                            setOpen(null);
                          }}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                          accessibilityLabel={earlyLabel(mins)}
                          style={({ pressed }) => [
                            styles.chip,
                            on && styles.chipOn,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text style={[styles.chipText, on && styles.chipTextOn]}>
                            {earlyLabel(mins)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </Fold>

                {/* How often it comes back. Ticking a repeating task off does
                    not un-tick it — the one you did stays done and a new one
                    lands on the next date. See `toggleTask`. */}
                <Fold
                  glyph="repeat"
                  label={repeatLabel(draft.repeat)}
                  muted={!draft.repeat}
                  open={open === 'repeat'}
                  onPress={() => setOpen(open === 'repeat' ? null : 'repeat')}
                >
                  <View style={styles.chips}>
                    {([undefined, ...REPEATS] as (NamedRepeat | undefined)[]).map((every) => {
                      const on = draft.repeat === every;
                      const label = repeatLabel(every);
                      return (
                        <Pressable
                          key={label}
                          onPress={() => {
                            set({ repeat: every });
                            setOpen(null);
                          }}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                          accessibilityLabel={label}
                          style={({ pressed }) => [
                            styles.chip,
                            on && styles.chipOn,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* An interval nobody has a word for.
                      The five above are what people *say*; a fortnightly
                      one-to-one and a quarterly review are what people *do*,
                      and neither is on that list. The alternative was a weekly
                      repeat with half of them dismissed, which is a reminder
                      that teaches you to dismiss reminders. */}
                  <Every value={draft.repeat} onChange={(next) => set({ repeat: next })} />
                </Fold>
              </>
            )}

            {/* How much it matters, which is the one row that means something
                without a deadline above it: a task nobody has dated can still
                be the one that has to happen. */}
            <Fold
              glyph="flag"
              label={draft.priority ? PRIORITY_LABEL[draft.priority] : 'No priority'}
              muted={!draft.priority}
              open={open === 'priority'}
              onPress={() => setOpen(open === 'priority' ? null : 'priority')}
            >
              <View style={styles.chips}>
                {([undefined, ...PRIORITIES] as (Priority | undefined)[]).map((level) => {
                  const on = draft.priority === level;
                  const label = level ? PRIORITY_LABEL[level] : 'None';
                  return (
                    <Pressable
                      key={label}
                      onPress={() => {
                        set({ priority: level });
                        setOpen(null);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${label} priority`}
                      style={({ pressed }) => [
                        styles.chip,
                        on && styles.chipOn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </Fold>
          </ScrollView>

          <View style={styles.foot}>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onChange(draft);
                onClose();
              }}
              accessibilityRole="button"
              accessibilityLabel="Set the deadline"
              style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            >
              <Text style={styles.primaryText}>Done</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {clock && (
        <TimePicker
          title="The hour it is owed"
          value={timed ? time : '09:00'}
          // The dial matches the text that opened it — see `clockLabel`.
          hour12
          onCancel={() => setClock(false)}
          onConfirm={(next) => {
            setClock(false);
            onTime(next);
          }}
        />
      )}
    </Modal>
  );
}

/**
 * The deadline fields of whatever was handed in, and nothing else.
 *
 * Callers pass the record they have. The composer's is already a bare `Dated`;
 * the assistant's is a whole `Segment`, with an id, a kind and the words on it
 * — and a draft that carried those would hand them straight back out through
 * `onChange`, making this sheet a thing that quietly rewrites the row it was
 * opened from. The contract is a `Dated` in and a `Dated` out, so it is
 * enforced here rather than at three call sites.
 *
 * The notification ids are dropped with the rest: they belong to the deadline
 * that is being replaced, and it is the caller that has to take them back.
 */
const justDue = (value: Dated): Dated => ({
  ...(value.due !== undefined ? { due: value.due } : {}),
  ...(value.timed !== undefined ? { timed: value.timed } : {}),
  ...(value.priority ? { priority: value.priority } : {}),
  ...(value.early ? { early: value.early } : {}),
  ...(value.repeat ? { repeat: value.repeat } : {}),
});

/** The days a deadline lands on often enough to be worth one tap. */
const DAYS: [string, number][] = [
  ['Today', 0],
  ['Tomorrow', 1],
  ['In 3 days', 3],
  ['Next week', 7],
];

/**
 * A month grid that looks forward.
 *
 * `MonthPicker` exists and is the wrong calendar for this: it is the journal's
 * own, it draws how much of each day's check-in got done, and it refuses every
 * date after today — because looking back is what it is for. A deadline is by
 * definition ahead, so opening that one from the composer's "pick a day" meant
 * a calendar on which every useful day was greyed out.
 *
 * This one refuses the past for the mirror-image reason, and draws nothing in
 * a cell but its number: there is no history on a day that has not happened.
 */
function Ahead({
  selected,
  onSelect,
}: {
  selected: string | null;
  onSelect: (day: string) => void;
}) {
  const today = dayKey();
  const [cursor, setCursor] = React.useState(() => {
    const at = new Date(`${selected ?? today}T12:00:00`);
    return { year: at.getFullYear(), month: at.getMonth() };
  });

  const weeks = React.useMemo(() => monthGrid(cursor.year, cursor.month), [cursor]);
  const back = addMonths(cursor.year, cursor.month, -1);
  const now = new Date();
  // Nothing before this month: every day in it is already behind.
  const canGoBack =
    back.year > now.getFullYear() ||
    (back.year === now.getFullYear() && back.month >= now.getMonth());

  return (
    <View style={styles.calendar}>
      <View style={styles.nav}>
        <Pressable
          onPress={() => canGoBack && setCursor(back)}
          disabled={!canGoBack}
          hitSlop={14}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canGoBack }}
          accessibilityLabel="Previous month"
        >
          <Arrow direction="left" faded={!canGoBack} />
        </Pressable>
        <Text style={styles.month}>{monthLabel(cursor.year, cursor.month)}</Text>
        <Pressable
          onPress={() => setCursor(addMonths(cursor.year, cursor.month, 1))}
          hitSlop={14}
          accessibilityRole="button"
          accessibilityLabel="Next month"
        >
          <Arrow direction="right" />
        </Pressable>
      </View>

      <View style={styles.week}>
        {WEEKDAYS.map((d, i) => (
          <View key={i} style={styles.slot}>
            <Text style={styles.weekday}>{d}</Text>
          </View>
        ))}
      </View>

      {weeks.map((row, wi) => (
        <View key={wi} style={styles.week}>
          {row.map((cell, ci) => {
            if (!cell) return <View key={ci} style={styles.slot} />;
            const gone = cell.key < today;
            const on = cell.key === selected;
            return (
              <View key={ci} style={styles.slot}>
                <Pressable
                  onPress={() => !gone && onSelect(cell.key)}
                  disabled={gone}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: gone }}
                  accessibilityLabel={`${cell.day} ${monthLabel(cursor.year, cursor.month)}`}
                  style={({ pressed }) => [
                    styles.cell,
                    cell.key === today && styles.cellToday,
                    on && styles.cellOn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.cellDay, gone && styles.cellGone, on && styles.cellDayOn]}>
                    {cell.day}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/**
 * Every N days, weeks, months or years.
 *
 * A stepper and four units, rather than a text field: the number is between
 * one and thirty and a keyboard for that is a keyboard over the sheet you are
 * reading. Pressing a unit is what turns the interval on, so the row is inert
 * until somebody means it — landing on "every 1 day" by tapping a ＋ would be
 * a repeat nobody asked for.
 *
 * The named five above and this are one answer, not two: choosing here clears
 * whichever word was chosen there, because they set the same field.
 */
function Every({
  value,
  onChange,
}: {
  value: Repeat | undefined;
  onChange: (next: Repeat | undefined) => void;
}) {
  /** The interval being shown, whether or not it is the one that is on. */
  const custom = typeof value === 'object' ? value : undefined;
  const [every, setEvery] = React.useState(custom?.every ?? 2);
  const unit = custom?.unit;

  const step = (by: number) => {
    const next = Math.min(MAX_EVERY, Math.max(1, every + by));
    setEvery(next);
    // Only where an interval is already the answer. Stepping the number on a
    // row nobody has turned on is somebody reading it, not setting it.
    if (unit) onChange({ every: next, unit });
  };

  return (
    <View style={styles.every}>
      <Text style={styles.everyLead}>Or every</Text>

      <View style={styles.stepper}>
        <Pressable
          onPress={() => step(-1)}
          disabled={every <= 1}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityState={{ disabled: every <= 1 }}
          accessibilityLabel="Fewer"
          style={({ pressed }) => [styles.step, every <= 1 && styles.stepOff, pressed && styles.pressed]}
        >
          <Text style={styles.stepMark}>−</Text>
        </Pressable>
        <Text style={styles.everyCount} accessibilityLabel={`Every ${every}`}>
          {every}
        </Text>
        <Pressable
          onPress={() => step(1)}
          disabled={every >= MAX_EVERY}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityState={{ disabled: every >= MAX_EVERY }}
          accessibilityLabel="More"
          style={({ pressed }) => [
            styles.step,
            every >= MAX_EVERY && styles.stepOff,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.stepMark}>＋</Text>
        </Pressable>
      </View>

      {REPEAT_UNITS.map((each: RepeatUnit) => {
        const on = unit === each;
        return (
          <Pressable
            key={each}
            // Pressing the unit that is already on takes the repeat off, the
            // same way pressing a chosen chip anywhere else in the app does.
            onPress={() => onChange(on ? undefined : { every, unit: each })}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`Every ${every} ${each}${every === 1 ? '' : 's'}`}
            style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>
              {each}
              {every === 1 ? '' : 's'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * A row that says what it is set to, and opens onto the ways to change it.
 *
 * The three settings under the hour are all the same shape — a current answer
 * in a word, and a short list behind it — and drawing all three open would make
 * this a form. Closed, the sheet is five lines that read as sentences about the
 * deadline.
 */
function Fold({
  glyph,
  label,
  muted,
  hint,
  disabled,
  open,
  onPress,
  children,
}: {
  glyph: GlyphName;
  label: string;
  /** Nothing chosen here — drawn quiet, like a placeholder. */
  muted?: boolean;
  /** Why it cannot be opened, when it cannot. */
  hint?: string;
  disabled?: boolean;
  open: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <>
      <Pressable
        onPress={() => !disabled && onPress()}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ expanded: open, disabled: !!disabled }}
        accessibilityLabel={hint ? `${label}. ${hint}.` : label}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <Glyph name={glyph} tint={disabled ? color.line : undefined} />
        <Text
          style={[styles.rowLabel, muted && styles.rowLabelMuted, disabled && styles.rowLabelOff]}
        >
          {label}
        </Text>
        {!!hint && <Text style={styles.rowHint}>{hint}</Text>}
      </Pressable>
      {open && <View style={styles.fold}>{children}</View>}
    </>
  );
}

type GlyphName = 'calendar' | 'clock' | 'bell' | 'repeat' | 'flag';

const Glyph = ({ name, tint = color.inkSoft }: { name: GlyphName; tint?: string }) => {
  const line = { stroke: tint, strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round' as const };
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      {name === 'calendar' && (
        <Path
          d="M4 7.5h16M4 7.5a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 20 7.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM8 3.5v4M16 3.5v4"
          {...line}
        />
      )}
      {name === 'clock' && (
        <Path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2" {...line} />
      )}
      {/* A bell, which is what an early alert is: the deadline's own nudge is
          the hour arriving, and this is the app speaking before it. */}
      {name === 'bell' && (
        <Path
          d="M12 3.5a5.5 5.5 0 0 0-5.5 5.5c0 5-2 6.5-2 6.5h15s-2-1.5-2-6.5A5.5 5.5 0 0 0 12 3.5zM10.3 19a2 2 0 0 0 3.4 0"
          {...line}
        />
      )}
      {name === 'repeat' && (
        <Path
          d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19m0 0l-3-3m3 3l-3 3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5m0 0l3 3m-3-3l3-3"
          {...line}
        />
      )}
      {name === 'flag' && <Path d="M6 20.5V4.5h11l-2 3.5 2 3.5H6" {...line} />}
    </Svg>
  );
};

const Arrow = ({ direction, faded }: { direction: 'left' | 'right'; faded?: boolean }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24">
    <Path
      d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}
      stroke={faded ? color.line : color.inkSoft}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </Svg>
);

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(17,24,39,0.42)' },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 8,
    maxHeight: '86%',
    ...lift.float,
  },
  grip: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: color.line,
    marginBottom: 10,
  },

  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { ...type.body, fontFamily: font.semibold, color: color.ink, flex: 1 },
  clear: { paddingHorizontal: 10, paddingVertical: 6 },
  clearText: { ...type.small, fontFamily: font.semibold, color: color.danger },

  summaryRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 6,
    paddingVertical: 8,
  },
  summary: { ...type.h2, color: color.inkFaint },
  summary_overdue: { color: color.overdue },
  summary_today: { color: color.late },
  summary_soon: { color: color.primary },
  summary_later: { color: color.ink },
  summaryNote: { ...type.small, color: color.inkSoft },

  body: { flexGrow: 0 },
  bodyContent: { paddingBottom: 12 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingVertical: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.sunken,
  },
  chipOn: { backgroundColor: color.primary, borderColor: color.primary },
  /** The way past the five fixed hours: outlined in the accent, never filled. */
  chipClock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderColor: color.primary,
    backgroundColor: color.card,
  },
  chipClockText: { color: color.primaryInk, fontFamily: font.semibold },
  chipText: { ...type.small, fontFamily: font.medium, color: color.ink },
  chipTextOn: { color: color.onAccent },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  rowLabel: { ...type.body, color: color.ink, flex: 1 },
  rowLabelMuted: { color: color.inkFaint },
  rowLabelOff: { color: color.line },
  rowValue: { ...type.body, fontFamily: font.semibold, color: color.primary },
  rowValueOff: { color: color.inkFaint, fontFamily: font.regular },
  rowHint: { ...type.small, fontSize: 11, color: color.inkFaint },
  fold: { paddingBottom: 6 },

  /** The interval row: a lead word, a stepper, and the four units. */
  every: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingTop: 2 },
  everyLead: { ...type.small, fontSize: 11, color: color.inkFaint },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.sunken,
  },
  step: { paddingHorizontal: 9, paddingVertical: 5 },
  stepOff: { opacity: 0.35 },
  stepMark: { ...type.small, fontSize: 13, fontFamily: font.semibold, color: color.ink },
  everyCount: {
    ...type.small,
    fontSize: 13,
    fontFamily: font.semibold,
    color: color.ink,
    minWidth: 18,
    textAlign: 'center',
  },

  calendar: { paddingVertical: 6 },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  month: { ...type.small, fontFamily: font.semibold, color: color.ink },
  week: { flexDirection: 'row' },
  slot: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  weekday: { ...type.small, fontSize: 10, color: color.inkFaint },
  cell: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellToday: { borderWidth: hairline.borderWidth, borderColor: color.primary },
  cellOn: { backgroundColor: color.primary },
  cellDay: { ...type.small, color: color.ink },
  cellDayOn: { color: color.onAccent, fontFamily: font.semibold },
  cellGone: { color: color.line },

  foot: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
  },
  secondary: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 13,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  secondaryText: { ...type.body, fontFamily: font.medium, color: color.inkSoft },
  primary: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 13,
    borderRadius: radius.lg,
    backgroundColor: color.primary,
  },
  primaryText: { ...type.body, fontFamily: font.semibold, color: color.onAccent },

  pressed: { opacity: 0.6 },
});
