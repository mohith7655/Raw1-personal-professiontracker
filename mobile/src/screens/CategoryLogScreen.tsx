import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarIcon, MonthPicker } from '../components/MonthPicker';
import { FilterRail } from '../components/FilterRail';
import { ScreenHeader } from '../components/ScreenHeader';
import { TagWord } from '../components/TagWord';
import { Card, EmptyState } from '../components/primitives';
import {
  categoryLog,
  categoryOf,
  dayLabel,
  logCount,
  RANGE_LABEL,
  type LogRange,
} from '../lib/categoryLog';
import { dayKey } from '../lib/date';
import { useStore } from '../store';
import { color, font, hairline, layout, radius, type } from '../theme';

/**
 * One heading, read back over time.
 *
 * The Timeline answers "what did I record on Tuesday": a week strip picks one
 * day and the chips narrow it. That is the wrong shape for the other question
 * a heading exists to answer — "what has Health ever held" — because the
 * answer is spread across every day there is and the page could only ever show
 * one of them. You file under a heading for months in order to be able to read
 * it back; until now there was nowhere that did.
 *
 * So this is the same journal with everything outside one heading taken out,
 * running backwards from today. It is a page of its own rather than a mode of
 * the Timeline: the Timeline's whole shape is one day, and a screen that
 * silently stopped being about a day when a chip was tapped would be two
 * screens wearing one name.
 */
export function CategoryLogScreen({
  categoryId,
  onBack,
}: {
  categoryId: string;
  onBack: () => void;
}) {
  const state = useStore();
  const insets = useSafeAreaInsets();

  const [range, setRange] = React.useState<LogRange>('all');
  /** A single day picked out of the calendar, which is its own kind of range. */
  const [onDate, setOnDate] = React.useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = React.useState(false);

  const heading = categoryOf(state, categoryId);
  const days = React.useMemo(
    () => categoryLog(state, categoryId, onDate ? 'all' : range),
    [state, categoryId, range, onDate],
  );
  /** The calendar narrows to exactly one day, which no named window can. */
  const shown = React.useMemo(
    () => (onDate ? days.filter((day) => day.date === onDate) : days),
    [days, onDate],
  );
  const count = logCount(shown);

  /** Picking a named window clears a day picked out of the calendar, and back. */
  const pickRange = (next: LogRange) => {
    setOnDate(null);
    setRange(next);
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title={heading?.label ?? 'Category'} onBack={onBack} compact />

      <View style={styles.filters}>
        <View style={styles.filterRow}>
          <FilterRail>
            {(['today', 'thisWeek', 'last7', 'all'] as LogRange[]).map((option) => {
              const on = !onDate && range === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => pickRange(option)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Show ${RANGE_LABEL[option]}`}
                  style={({ pressed }) => [
                    styles.chip,
                    on && styles.chipOn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>
                    {RANGE_LABEL[option]}
                  </Text>
                </Pressable>
              );
            })}
          </FilterRail>

          {/* The calendar, for a day too far back to be worth naming a window
              for — the same control and the same icon the Timeline uses, so
              "open the calendar" is one gesture wherever you are. */}
          <Pressable
            onPress={() => setCalendarOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Pick a day from the calendar"
            hitSlop={10}
            style={({ pressed }) => [styles.calendarBtn, pressed && styles.pressed]}
          >
            <CalendarIcon />
          </Pressable>
        </View>

        {/* What the page is currently showing, said once. A count is the
            difference between an empty window and an empty category, which is
            the one thing a blank page cannot say for itself. */}
        <View style={styles.summary}>
          {heading && <TagWord tag={heading} heading size={12} />}
          <Text style={styles.summaryText}>
            {onDate
              ? `${dayLabel(onDate)} · ${count} ${count === 1 ? 'entry' : 'entries'}`
              : `${RANGE_LABEL[range]} · ${count} ${count === 1 ? 'entry' : 'entries'}`}
          </Text>
          {onDate && (
            <Pressable
              onPress={() => pickRange('all')}
              accessibilityRole="button"
              accessibilityLabel="Clear the day and show everything"
              hitSlop={8}
            >
              <Text style={styles.clear}>Clear</Text>
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]}
        showsVerticalScrollIndicator={false}
      >
        {shown.length === 0 ? (
          <Card style={styles.emptyCard}>
            <EmptyState>
              {range === 'all' && !onDate
                ? `Nothing filed under ${heading?.label ?? 'this heading'} yet.`
                : `Nothing under ${heading?.label ?? 'this heading'} in this stretch.`}
            </EmptyState>
          </Card>
        ) : (
          shown.map((day) => (
            <View key={day.date} style={styles.day}>
              {/* The day names itself and says how much it holds. Scrolling a
                  year of a heading, the headings are the only thing that says
                  where you are. */}
              <View style={styles.dayHead}>
                {/* Named for the test as well as the reader: "Today" is also a
                    chip in the row above, and a day heading has to be findable
                    as a heading rather than as whichever "Today" came first. */}
                <Text style={styles.dayLabel} testID={`log-day-${day.date}`}>
                  {dayLabel(day.date)}
                </Text>
                <Text style={styles.dayCount}>
                  {day.events.length} {day.events.length === 1 ? 'entry' : 'entries'}
                </Text>
              </View>

              <Card style={styles.dayCard}>
                {day.events.map((event, i) => (
                  <View key={event.id} style={[styles.row, i > 0 && styles.divided]}>
                    <Text style={styles.rowTime}>{event.time || '—'}</Text>
                    <View style={styles.rowBody}>
                      <Text style={styles.rowTitle}>{event.title}</Text>
                      {!!event.detail && <Text style={styles.rowDetail}>{event.detail}</Text>}
                      {!!event.aside && <Text style={styles.rowAside}>✎ {event.aside}</Text>}
                    </View>
                  </View>
                ))}
              </Card>
            </View>
          ))
        )}
      </ScrollView>

      {calendarOpen && (
        <MonthPicker
          selected={onDate ?? dayKey()}
          onSelect={(date) => {
            setOnDate(date);
            setCalendarOpen(false);
          }}
          onClose={() => setCalendarOpen(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  filters: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  calendarBtn: {
    padding: 8,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
  chipOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  chipText: { ...type.small, fontSize: 12, color: color.inkSoft },
  chipTextOn: { fontFamily: font.semibold, color: color.primaryInk },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryText: { ...type.small, color: color.inkSoft, flex: 1 },
  clear: { ...type.small, color: color.primary, fontFamily: font.semibold },
  scroll: { flex: 1 },
  content: { paddingHorizontal: layout.pageGutter, paddingTop: layout.pageTop, paddingBottom: layout.pageGutter, gap: layout.sectionGap },
  emptyCard: { padding: 18 },
  day: { gap: 6 },
  dayHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  dayLabel: { ...type.eyebrow, color: color.ink, fontFamily: font.semibold },
  dayCount: { ...type.small, fontSize: 11, color: color.inkFaint },
  dayCard: { paddingHorizontal: 14, paddingVertical: 2 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 11 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  rowTime: { ...type.small, fontSize: 11, color: color.inkFaint, width: 42, paddingTop: 2 },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: { ...type.body },
  rowDetail: { ...type.small, color: color.inkSoft },
  rowAside: { ...type.small, fontSize: 11, color: color.inkFaint },
  pressed: { opacity: 0.6 },
});
