import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KIND_DOMAIN, type TimelineEvent } from '../lib/timeline';
import { color, hairline, radius, type } from '../theme';

/**
 * What a day's questions actually got answered with.
 *
 * The counts above the rail say how many; this is the other half of the same
 * tap — the records themselves, read back. It exists because a number is not an
 * answer: "7 answered" is only worth showing if the seven can be looked at, and
 * until now the only way to see them was to scroll the whole day's timeline
 * looking for which rows were responses.
 *
 * A sheet rather than a section that unfolds. The counts sit directly above the
 * check-in rail, and anything expanding in place would push the rail — the
 * thing you were looking at — down the page to make room for itself.
 */
export function ResponsesSheet({
  events,
  title,
  onClose,
}: {
  /** The day's filed records, in the order the day had them. */
  events: TimelineEvent[];
  /** Which day these are, said plainly — the sheet can be opened from any. */
  title: string;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.scrim}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />

        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.grip} />
          <Text style={styles.title}>{title}</Text>

          {events.length === 0 ? (
            <Text style={styles.empty}>
              Nothing recorded yet. Answers filed today land here, whether they came from a
              check-in, the microphone, or the sheet.
            </Text>
          ) : (
            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
            >
              {events.map((event) => (
                <View key={event.id} style={styles.row}>
                  {/* An all-day entry has no clock time — a dash rather than a
                      blank, so the column still reads as a column. */}
                  <Text style={styles.time}>{event.time || '—'}</Text>
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle}>{event.title}</Text>
                    {event.detail ? (
                      <Text style={styles.rowDetail} numberOfLines={2}>
                        {event.detail}
                      </Text>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.kind,
                      { color: KIND_DOMAIN[event.kind] === 'personal' ? color.personal : color.professional },
                    ]}
                  >
                    {event.kind}
                  </Text>
                </View>
              ))}
            </ScrollView>
          )}

          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={({ pressed }) => [styles.done, pressed && styles.pressed]}
          >
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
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
    maxHeight: '78%',
  },
  grip: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: color.line,
    alignSelf: 'center',
    marginBottom: 10,
  },
  title: { ...type.body, fontFamily: 'InterSemiBold', textAlign: 'center', marginBottom: 6 },
  empty: { ...type.small, lineHeight: 18, paddingVertical: 18 },

  list: { flexGrow: 0 },
  listContent: { paddingBottom: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 11,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  time: { ...type.dataXs, color: color.inkSoft, width: 44 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { ...type.body, fontSize: 14, color: color.ink },
  rowDetail: { ...type.small, fontSize: 11, color: color.inkFaint },
  kind: { ...type.small, fontSize: 10, fontFamily: 'InterSemiBold' },

  done: {
    marginTop: 12,
    paddingVertical: 13,
    borderRadius: radius.md,
    alignItems: 'center',
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  doneText: { ...type.button, fontSize: 15, color: color.ink },
  pressed: { opacity: 0.75 },
});
