import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { Select } from '../components/Select';
import { actions, useStore } from '../store';
import { color, hairline, radius, type } from '../theme';
import { ALL_BUILT_INS } from '../lib/builtIns';
import { askId } from '../lib/prompts';
import { DIAL_BASICS, DIAL_SEATS, MAX_DIAL_BASICS, TYPE_LABEL } from '../types';

/**
 * What the two rings hold when the microphone is held down.
 *
 * Both were decided in code: three fixed shortcuts on the inner ring, and on
 * the outer one whatever four things the day was still waiting on. Both were
 * reasonable and neither was anyone's in particular — someone who logs every
 * meal had the same two shortcuts as someone who never opens the sheet, and a
 * ring meant to show what you owe was equally happy showing the app's
 * questions as your own.
 *
 * The two rings are edited differently, because they are different kinds of
 * thing. The inner ring is a set of doors you chose, and a door is either there
 * or it is not — so it is picked seat by seat, in order.
 *
 * The outer ring stays a queue whatever is done to it. Both of its controls
 * shape *eligibility*, never residency: seats says how much of the queue to
 * show, and fill says which questions may join it — everything due, only your
 * own, or only the ones you tick. What none of them can do is put a question on
 * the ring that is not actually waiting to be answered, because a card you tap
 * to be told there is nothing to say is worse than an empty seat.
 */
export function SpeakDialScreen({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const { dial } = state;

  const full = dial.basics.length >= MAX_DIAL_BASICS;
  const picked = new Set(dial.questionIds ?? []);

  /**
   * Everything that could ever take a seat, in the order the day meets them.
   *
   * Both kinds, listed together and told apart by their note rather than by
   * being split into two lists: the ring does not care which is which, and a
   * user choosing what to have within reach is thinking about the question,
   * not about who wrote it.
   */
  const choices = React.useMemo(
    () => [
      ...state.asks.map((ask) => ({
        id: askId(ask.id),
        question: ask.question,
        note: TYPE_LABEL[ask.type],
      })),
      ...ALL_BUILT_INS.map((q) => ({
        id: q.id,
        question: q.question,
        note: TYPE_LABEL[q.type],
      })),
    ],
    [state.asks],
  );

  return (
    <View style={styles.root}>
      <ScreenHeader title="Speak dial" onBack={onBack} compact />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.note}>
          A short press on the microphone starts recording. Holding it opens two rings: what you
          came to file, and what the day is still waiting on.
        </Text>

        <Text style={[type.label, styles.label]}>Inner ring · what you file</Text>
        <Text style={styles.note}>
          Up to {MAX_DIAL_BASICS}, nearest the thumb first. The limit is the arc, not a preference —
          a fourth seat would either overlap its neighbours or sit out past the thumb still holding
          the button down.
        </Text>

        <Card style={styles.card}>
          <View style={styles.seats}>
            {DIAL_BASICS.map((basic) => {
              const at = dial.basics.indexOf(basic.key);
              const on = at >= 0;
              return (
                <Pressable
                  key={basic.key}
                  onPress={() => actions.toggleDialBasic(basic.key)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={
                    on ? `${basic.label}, seat ${at + 1}` : `Add ${basic.label} to the dial`
                  }
                  style={({ pressed }) => [
                    styles.seat,
                    on && styles.seatOn,
                    pressed && styles.pressed,
                  ]}
                >
                  {/* The seat number, not a tick. Which one is nearest the
                      thumb is the thing that matters about this ring, and a
                      tick says only that it is on. */}
                  {on && <Text style={styles.seatNumber}>{at + 1}</Text>}
                  <Text style={[styles.seatText, on && styles.seatTextOn]}>{basic.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.hint}>
            {dial.basics.length === 0
              ? 'Empty — holding the microphone will show only questions.'
              : full
                ? 'Full. Picking another drops the one you added first.'
                : `${MAX_DIAL_BASICS - dial.basics.length} seat${
                    MAX_DIAL_BASICS - dial.basics.length === 1 ? '' : 's'
                  } free.`}
          </Text>
        </Card>

        <Text style={[type.label, styles.label]}>Outer ring · what you are owed</Text>
        <Text style={styles.note}>
          This ring fills itself from whatever is still outstanding, so it is never a list you have
          to keep up to date. What you choose is its shape.
        </Text>

        <Card style={styles.card}>
          <Select
            label="Seats"
            title="How many questions?"
            value={String(dial.seats)}
            options={DIAL_SEATS.map((n) => ({
              value: String(n),
              label: n === 1 ? '1 question' : `${n} questions`,
            }))}
            onChange={(next) => actions.setDial({ seats: Number(next) })}
          />

          <Select
            label="Fill with"
            title="Which questions?"
            value={dial.fill}
            options={[
              { value: 'all', label: 'Everything due', note: 'Yours and the app’s' },
              { value: 'mine', label: 'Only my questions', note: 'The ones you wrote' },
              { value: 'picked', label: 'Only the ones I pick', note: 'Chosen below' },
            ]}
            onChange={(next) => actions.setDial({ fill: next as 'all' | 'mine' | 'picked' })}
          />
        </Card>

        {/* Picked by hand, the same way the inner ring is — but this stays a
            queue: ticking a question makes it *eligible* for a seat, not
            resident in one. A question that is not due has nothing to answer,
            and a ring holding it would be four cards you tap to be told
            nothing is waiting. */}
        {dial.fill === 'picked' && (
          <>
            <Text style={styles.note}>
              {picked.size === 0
                ? 'Nothing picked yet, so the ring is still showing everything due. Tick the ones you want within reach.'
                : `${picked.size} picked. Whichever of them is due takes a seat, up to ${dial.seats}.`}
            </Text>

            {choices.length === 0 ? (
              <Text style={styles.note}>No questions yet.</Text>
            ) : (
              <Card style={styles.pickCard}>
                {choices.map((choice, i) => {
                  const on = picked.has(choice.id);
                  return (
                    <Pressable
                      key={choice.id}
                      onPress={() => actions.toggleDialQuestion(choice.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={choice.question}
                      style={({ pressed }) => [
                        styles.pick,
                        i > 0 && styles.divided,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={[styles.box, on && styles.boxOn]} />
                      <Text style={styles.pickText} numberOfLines={2}>
                        {choice.question}
                      </Text>
                      <Text style={styles.pickNote}>{choice.note}</Text>
                    </Pressable>
                  );
                })}
              </Card>
            )}
          </>
        )}

        <Text style={styles.note}>
          Nothing here changes what the app asks or when — only what is within reach of the thumb
          already holding the button. The check-in still asks everything.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 10 },
  card: { padding: 14, gap: 10 },

  label: { ...type.label, color: color.ink, marginTop: 18 },
  note: { ...type.small, lineHeight: 18 },
  hint: { ...type.small, fontSize: 11, color: color.inkFaint },

  pickCard: { paddingHorizontal: 14 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  pickText: { ...type.body, fontSize: 14, flex: 1 },
  pickNote: { ...type.small, fontSize: 11 },
  box: {
    width: 18,
    height: 18,
    borderRadius: radius.sm,
    borderWidth: 1.6,
    borderColor: color.line,
  },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },

  seats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  seat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  seatOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  seatNumber: {
    ...type.small,
    fontSize: 10,
    fontFamily: 'InterBold',
    color: color.onAccent,
    backgroundColor: color.primary,
    borderRadius: radius.full,
    width: 16,
    height: 16,
    textAlign: 'center',
    lineHeight: 16,
  },
  seatText: { ...type.small, fontSize: 13, color: color.inkSoft },
  seatTextOn: { color: color.primaryInk, fontFamily: 'InterSemiBold' },

  pressed: { opacity: 0.7 },
});
