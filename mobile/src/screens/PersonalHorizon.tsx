import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, EmptyState, Rule, SectionLabel } from '../components/primitives';
import { CalendarButton, ScreenHeader } from '../components/ScreenHeader';
import { SleepBars } from '../components/SleepBars';
import { agoLabel, hoursLabel } from '../lib/date';
import { cancelFollowUp } from '../notify';
import { actions, todayEmotions, todayMeals, todayNight, useStore } from '../store';
import { color, hairline, radius, type } from '../theme';
import { EMOTIONS, MEAL_LABEL } from '../types';

type Props = {
  onBack: () => void;
  onOpenSleep: () => void;
  onLogSleep: () => void;
  onOpenCalendar: () => void;
};

/** Personal Horizon — sleep, emotion and diet, in that order of weight. */
export function PersonalHorizon({ onBack, onOpenSleep, onLogSleep, onOpenCalendar }: Props) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const night = todayNight(state);
  const active = todayEmotions(state);
  const meals = todayMeals(state);
  const recent = state.nights.slice(-14);
  // Newest first, and only as far back as the follow-up window stays useful.
  const people = state.people.slice(0, 6);

  // Capture can mint tags outside the canonical eight; show those too so a
  // saved emotion is never invisible.
  const canonical: readonly string[] = EMOTIONS;
  const tags = [...canonical, ...active.filter((t) => !canonical.includes(t))];

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Personal"
        onBack={onBack}
        right={<CalendarButton onPress={onOpenCalendar} />}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Sleep ── */}
        <SectionLabel>Sleep</SectionLabel>
        <Pressable onPress={onOpenSleep}>
          <Card style={styles.card}>
            <View style={styles.cardHead}>
              <View>
                <Text style={type.data}>{night ? `${night.total.toFixed(1)}h` : '—'}</Text>
                <Text style={styles.caption}>
                  {night ? `${hoursLabel(night.deep)} deep` : 'Not logged today'}
                </Text>
              </View>
              <Text style={styles.link}>Insights →</Text>
            </View>

            <View style={styles.chartWrap}>
              {recent.length > 0 ? (
                <SleepBars nights={recent} height={200} />
              ) : (
                <EmptyState>No sleep history yet.</EmptyState>
              )}
            </View>

            <Rule />
            <View style={styles.legend}>
              <Legend swatch={color.muted} label="Total" />
              <Legend swatch={color.personal} label="Deep" />
              <Text style={styles.captionRight}>{recent.length} nights</Text>
            </View>
          </Card>
        </Pressable>

        <Pressable onPress={onLogSleep} style={styles.primaryBtn}>
          <Text style={styles.primaryBtnText}>Log Sleep</Text>
        </Pressable>

        {/* ── Emotion ── */}
        <SectionLabel style={styles.sectionGap}>Emotion</SectionLabel>
        <View style={styles.grid}>
          {tags.map((tag) => {
            const on = active.includes(tag);
            return (
              <Pressable
                key={tag}
                onPress={() => actions.toggleEmotion(tag)}
                style={[styles.tag, on && styles.tagActive]}
              >
                <Text style={[styles.tagText, on && styles.tagTextActive]}>{tag}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* ── People ── */}
        <SectionLabel style={styles.sectionGap}>People</SectionLabel>
        <Card>
          {people.length === 0 ? (
            <View style={styles.emptyBox}>
              <EmptyState>No one recorded yet. Capture &quot;met …&quot; to start.</EmptyState>
            </View>
          ) : (
            people.map((person, i) => (
              <View key={person.id} style={[styles.personRow, i > 0 && styles.mealDivider]}>
                <View style={styles.personText}>
                  <Text style={type.body}>{person.name}</Text>
                  <Text style={styles.caption} numberOfLines={2}>
                    Met {agoLabel(person.date)}
                    {person.followUpAt !== null && person.followUpAt <= Date.now()
                      ? ' · follow-up due'
                      : ''}{' '}
                    · {person.note}
                  </Text>
                </View>
                {person.followedUp ? (
                  <Text style={styles.personDone}>✓</Text>
                ) : person.followUpAt === null ? null : (
                  <Pressable
                    onPress={() => {
                      void cancelFollowUp(person.reminderId);
                      actions.closeFollowUp(person.id, true);
                    }}
                    style={[
                      styles.personBtn,
                      person.followUpAt <= Date.now() && styles.personBtnDue,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Mark ${person.name} as followed up`}
                  >
                    <Text style={styles.personBtnText}>Followed up</Text>
                  </Pressable>
                )}
              </View>
            ))
          )}
        </Card>

        {/* ── Diet ── */}
        <SectionLabel style={styles.sectionGap}>Meals</SectionLabel>
        <Card>
          {meals.length === 0 ? (
            <View style={styles.emptyBox}>
              <EmptyState>No meals logged today.</EmptyState>
            </View>
          ) : (
            meals.map((meal, i) => (
              <View key={meal.id} style={[styles.mealRow, i > 0 && styles.mealDivider]}>
                <View style={styles.mealMeta}>
                  <Text style={styles.mealTime}>{meal.time}</Text>
                  {meal.kind && <Text style={styles.mealKind}>{MEAL_LABEL[meal.kind]}</Text>}
                </View>
                <Text style={styles.mealText} numberOfLines={2}>
                  {meal.text}
                </Text>
              </View>
            ))
          )}
        </Card>
      </ScrollView>
    </View>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { borderColor: swatch }]} />
      <Text style={styles.caption}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 24 },

  card: { padding: 16 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  chartWrap: { marginTop: 20, marginBottom: 12 },
  caption: { ...type.dataXs, color: 'rgba(26,29,32,0.45)', marginTop: 4 },
  captionRight: { ...type.dataXs, color: 'rgba(26,29,32,0.45)', marginLeft: 'auto' },
  link: { ...type.button, color: color.primary },

  legend: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingTop: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendSwatch: { width: 12, height: 12, borderWidth: 1 },

  primaryBtn: {
    marginTop: 16,
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryBtnText: { ...type.button, color: color.textLight },

  sectionGap: { marginTop: 40 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    backgroundColor: 'transparent',
  },
  tagActive: { backgroundColor: color.personal, borderColor: color.personal },
  tagText: { ...type.label, color: 'rgba(26,29,32,0.6)' },
  tagTextActive: { color: color.textLight },

  emptyBox: { padding: 16 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  personText: { flex: 1 },
  personDone: { ...type.dataXs, color: 'rgba(26,29,32,0.35)' },
  personBtn: {
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    borderRadius: radius.sm,
    paddingVertical: 7,
    paddingHorizontal: 11,
  },
  /** A due follow-up carries the sage edge; the rest stay hairline-neutral. */
  personBtnDue: { borderColor: color.personal, backgroundColor: 'rgba(163,177,155,0.16)' },
  personBtnText: { ...type.label, fontSize: 9, color: color.textDark },
  mealRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, padding: 16 },
  mealDivider: { borderTopWidth: hairline.borderWidth, borderTopColor: color.muted },
  mealMeta: { width: 52 },
  mealTime: { ...type.dataXs, color: 'rgba(26,29,32,0.55)', marginTop: 3 },
  mealKind: { ...type.label, fontSize: 9, color: 'rgba(26,29,32,0.38)', marginTop: 3 },
  mealText: { ...type.body, flex: 1 },
});
