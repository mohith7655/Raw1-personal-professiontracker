import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { dayKey } from '../lib/date';
import { addMonths, isFutureMonth, monthGrid, monthLabel, WEEKDAYS } from '../lib/month';
import { dayCheckIns } from '../lib/prompts';
import { useStore } from '../store';
import { color, hairline, radius, type } from '../theme';

/**
 * The month, over the day.
 *
 * The week strip answers "how has the last week gone" and steps a week at a
 * time, which is the right size for a journal you are keeping but the wrong
 * one for finding the Tuesday three months back that you actually want. This
 * is the whole month at once, in a sheet you dismiss — the day view stays put
 * underneath, and picking a date is the only thing that closes it.
 *
 * Each day carries the same fact the strip's columns carry: how much of that
 * day's check-in got done. Same source, same meaning, drawn small enough that
 * a month of them reads as a pattern rather than thirty separate figures.
 */

/** The calendar glyph on the button that opens this. */
export function CalendarIcon({ tint = color.inkSoft }: { tint?: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Rect
        x={3}
        y={5}
        width={18}
        height={16}
        rx={3}
        stroke={tint}
        strokeWidth={2}
        fill="none"
      />
      <Path d="M3 10h18M8 3v4M16 3v4" stroke={tint} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function MonthPicker({
  selected,
  onSelect,
  onClose,
}: {
  /** The day the timeline is showing — where the sheet opens, and what it rings. */
  selected: string;
  onSelect: (date: string) => void;
  onClose: () => void;
}) {
  const state = useStore();
  const today = dayKey();

  const [cursor, setCursor] = React.useState(() => {
    const at = new Date(`${selected}T12:00:00`);
    return { year: at.getFullYear(), month: at.getMonth() };
  });

  const weeks = React.useMemo(() => monthGrid(cursor.year, cursor.month), [cursor]);
  const next = addMonths(cursor.year, cursor.month, 1);
  const canGoForward = !isFutureMonth(next.year, next.month);

  /**
   * Check-ins answered that day, out of what was set — the strip's measure.
   *
   * Out of the user's own questions rather than five fixed slots, which is
   * what the rest of the app counts now. A day with nothing set has nothing to
   * be short of, so its cell reads as empty rather than as a failure.
   */
  const doneOn = (date: string) => dayCheckIns(state, date);

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {/* Anywhere outside the sheet dismisses it without choosing a day. */}
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close the calendar">
        {/* Swallows the tap so a press inside the sheet never closes it. */}
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.nav}>
            <Pressable
              onPress={() => setCursor(addMonths(cursor.year, cursor.month, -1))}
              hitSlop={14}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
            >
              <Chevron direction="left" />
            </Pressable>

            <Text style={styles.month}>{monthLabel(cursor.year, cursor.month)}</Text>

            <Pressable
              onPress={() => canGoForward && setCursor(next)}
              disabled={!canGoForward}
              hitSlop={14}
              accessibilityRole="button"
              accessibilityLabel="Next month"
            >
              <Chevron direction="right" faded={!canGoForward} />
            </Pressable>
          </View>

          <View style={styles.row}>
            {WEEKDAYS.map((d, i) => (
              <View key={i} style={styles.slot}>
                <Text style={styles.weekday}>{d}</Text>
              </View>
            ))}
          </View>

          {weeks.map((week, wi) => (
            <View key={wi} style={styles.row}>
              {week.map((cell, ci) => {
                if (!cell) return <View key={ci} style={styles.slot} />;

                // Days that have not happened hold their place in the grid but
                // are not a choice: there is nothing recorded on them to show.
                const ahead = cell.key > today;
                const on = cell.key === selected;
                const counted = ahead ? { done: 0, total: 0 } : doneOn(cell.key);
                const done = counted.done;
                const fill = counted.total > 0 ? done / counted.total : 0;

                return (
                  <View key={ci} style={styles.slot}>
                    <Pressable
                      onPress={() => !ahead && onSelect(cell.key)}
                      disabled={ahead}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on, disabled: ahead }}
                      accessibilityLabel={`${cell.day} ${monthLabel(cursor.year, cursor.month)}. ${done} of ${counted.total} check-ins.`}
                      style={({ pressed }) => [
                        styles.cell,
                        cell.key === today && styles.cellToday,
                        on && styles.cellOn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.day,
                          ahead && styles.dayAhead,
                          cell.key === today && styles.dayToday,
                          on && styles.dayOn,
                        ]}
                      >
                        {cell.day}
                      </Text>
                      {/* The fill, not a figure: the number of check-ins is
                          only ever 0–5, and five widths read faster than five
                          digits when thirty of them are on screen at once. */}
                      <View style={styles.gauge}>
                        {done > 0 && (
                          <View
                            style={[
                              styles.gaugeFill,
                              { width: `${fill * 100}%` },
                              on && styles.gaugeFillOn,
                            ]}
                          />
                        )}
                      </View>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ))}

          <Pressable
            onPress={() => onSelect(today)}
            accessibilityRole="button"
            style={styles.todayRow}
          >
            <Text style={styles.todayText}>Go to today</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Chevron({ direction, faded }: { direction: 'left' | 'right'; faded?: boolean }) {
  return (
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
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.35)',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    backgroundColor: color.card,
    borderRadius: radius.xl,
    padding: 14,
    gap: 6,
  },
  pressed: { opacity: 0.6 },

  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingBottom: 6,
  },
  month: { ...type.body, fontFamily: 'InterSemiBold', fontSize: 15 },

  row: { flexDirection: 'row' },
  slot: { flex: 1, padding: 2 },
  weekday: { ...type.small, fontSize: 10, textAlign: 'center', color: color.inkFaint },

  cell: {
    borderRadius: radius.sm,
    paddingTop: 5,
    paddingBottom: 4,
    paddingHorizontal: 3,
    gap: 3,
    borderWidth: hairline.borderWidth,
    borderColor: 'transparent',
  },
  cellToday: { borderColor: color.primary },
  cellOn: { backgroundColor: color.primary, borderColor: color.primary },
  day: { ...type.small, fontSize: 11.5, textAlign: 'center', color: color.ink },
  dayAhead: { color: color.inkFaint },
  dayToday: { color: color.primary, fontFamily: 'InterSemiBold' },
  dayOn: { color: color.onAccent, fontFamily: 'InterSemiBold' },

  gauge: { height: 3, borderRadius: radius.full, backgroundColor: color.line, overflow: 'hidden' },
  gaugeFill: { height: 3, borderRadius: radius.full, backgroundColor: color.secondaryFixed },
  gaugeFillOn: { backgroundColor: color.onAccent },

  todayRow: { alignItems: 'center', paddingTop: 10, paddingBottom: 2 },
  todayText: { ...type.small, fontFamily: 'InterSemiBold', fontSize: 12, color: color.primary },
});
