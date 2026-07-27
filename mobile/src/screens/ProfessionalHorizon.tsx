import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gauge } from '../components/Gauge';
import { MeetingRow } from '../components/MeetingRow';
import { Card, DayHeading, EmptyState, SectionLabel } from '../components/primitives';
import { CalendarButton, ScreenHeader } from '../components/ScreenHeader';
import { clockNow } from '../lib/date';
import { groupByDay } from '../lib/group';
import {
  actions,
  meetingsByTime,
  nextMeeting,
  productivityScore,
  todayMeetings,
  tsDay,
  useStore,
} from '../store';
import { color, hairline, type } from '../theme';

/** Professional Horizon — dense, mono-forward, and organised by day. */
export function ProfessionalHorizon({
  onBack,
  onOpenCalendar,
}: {
  onBack: () => void;
  onOpenCalendar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();

  const score = productivityScore(state);
  const upNext = nextMeeting(state);

  // The three append-only logs all get the same date spine, so an entry's age
  // is readable at a glance instead of inferred from its position.
  const meetingDays = React.useMemo(
    () => groupByDay(meetingsByTime(state), (m) => m.date),
    [state.meetings],
  );
  const taskDays = React.useMemo(() => groupByDay(state.tasks, (t) => tsDay(t.ts)), [state.tasks]);
  const ideaDays = React.useMemo(() => groupByDay(state.ideas, (i) => tsDay(i.ts)), [state.ideas]);

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Professional"
        onBack={onBack}
        right={<CalendarButton onPress={onOpenCalendar} />}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 48 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── Productivity (today only — it is a daily score) ── */}
        <SectionLabel>Productivity · Today</SectionLabel>
        <Card style={styles.gaugeCard}>
          {score === null ? (
            <EmptyState>Not enough signal to score today.</EmptyState>
          ) : (
            <>
              <Gauge value={score} />
              <Text style={styles.gaugeCaption}>Tasks · meetings · project progress</Text>
            </>
          )}
        </Card>

        {/* ── Projects ── */}
        <SectionLabel style={styles.sectionGap}>Active Projects</SectionLabel>
        {state.projects.length === 0 ? (
          <Card style={styles.pad}>
            <EmptyState>No active projects.</EmptyState>
          </Card>
        ) : (
          state.projects.map((project) => (
            <View key={project.id} style={styles.projectBlock}>
              <View style={styles.projectHead}>
                <Text style={type.body}>{project.name}</Text>
                <Text style={styles.projectPct}>{project.progress}%</Text>
              </View>
              <View style={styles.projectTrack}>
                <View style={[styles.projectFill, { width: `${project.progress}%` }]} />
              </View>
            </View>
          ))
        )}

        {/* ── Meetings, by day ── */}
        <SectionLabel style={styles.sectionGap}>Meetings</SectionLabel>
        {meetingDays.length === 0 ? (
          <Card style={styles.pad}>
            <EmptyState>No meetings scheduled.</EmptyState>
          </Card>
        ) : (
          <>
            {meetingDays.map((day) => (
              <View key={day.key} style={styles.dayBlock}>
                <DayHeading label={day.label} count={day.items.length} />
                <View style={styles.meetingList}>
                  {day.items.map((meeting) => (
                    <MeetingRow
                      key={meeting.id}
                      meeting={meeting}
                      isNext={upNext?.id === meeting.id}
                      onAttend={actions.markAttended}
                    />
                  ))}
                </View>
              </View>
            ))}
            {todayMeetings(state).some((m) => !m.attended) && (
              <Text style={styles.hint}>Swipe a row left to mark attended</Text>
            )}
          </>
        )}

        {/* ── Tasks, by day ── */}
        <SectionLabel style={styles.sectionGap}>Tasks</SectionLabel>
        {taskDays.length === 0 ? (
          <Card style={styles.pad}>
            <EmptyState>Nothing queued.</EmptyState>
          </Card>
        ) : (
          taskDays.map((day) => (
            <View key={day.key} style={styles.dayBlock}>
              <DayHeading
                label={day.label}
                count={`${day.items.filter((t) => t.done).length}/${day.items.length}`}
              />
              <Card>
                {day.items.map((task, i) => (
                  <Pressable
                    key={task.id}
                    onPress={() => actions.toggleTask(task.id)}
                    style={[styles.taskRow, i > 0 && styles.divider]}
                  >
                    <View style={[styles.checkbox, task.done && styles.checkboxOn]}>
                      {task.done && <Text style={styles.checkmark}>✓</Text>}
                    </View>
                    <Text style={[type.body, styles.taskText, task.done && styles.taskDone]}>
                      {task.text}
                    </Text>
                    <Text style={styles.rowTime}>{clockNow(new Date(task.ts))}</Text>
                  </Pressable>
                ))}
              </Card>
            </View>
          ))
        )}

        {/* ── Ideas, by day ── */}
        <SectionLabel style={styles.sectionGap}>Ideas Log</SectionLabel>
        {ideaDays.length === 0 ? (
          <Card style={styles.pad}>
            <EmptyState>No ideas captured.</EmptyState>
          </Card>
        ) : (
          ideaDays.map((day) => (
            <View key={day.key} style={styles.dayBlock}>
              <DayHeading label={day.label} count={day.items.length} />
              <Card>
                {day.items.map((idea, i) => (
                  <IdeaRow
                    key={idea.id}
                    id={idea.id}
                    text={idea.text}
                    time={clockNow(new Date(idea.ts))}
                    divided={i > 0}
                  />
                ))}
              </Card>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

/** Tap an idea to edit it in place; blur or submit commits. */
function IdeaRow({
  id,
  text,
  time,
  divided,
}: {
  id: string;
  text: string;
  time: string;
  divided: boolean;
}) {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(text);

  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    if (next && next !== text) actions.updateIdea(id, next);
    else setDraft(text);
  };

  if (editing) {
    return (
      <TextInput
        value={draft}
        onChangeText={setDraft}
        onBlur={commit}
        onSubmitEditing={commit}
        autoFocus
        multiline
        style={[styles.ideaText, styles.ideaInput, divided && styles.divider]}
      />
    );
  }

  return (
    <Pressable onPress={() => setEditing(true)} style={[styles.ideaRow, divided && styles.divider]}>
      <Text style={[styles.rowTime, styles.ideaTime]}>{time}</Text>
      <Text style={[styles.ideaText, styles.ideaBody]}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 24 },
  pad: { padding: 16 },
  sectionGap: { marginTop: 40 },
  dayBlock: { marginBottom: 20 },
  divider: { borderTopWidth: hairline.borderWidth, borderTopColor: color.muted },

  gaugeCard: { paddingVertical: 24, alignItems: 'center' },
  gaugeCaption: { ...type.label, color: 'rgba(26,29,32,0.35)', marginTop: 16, fontSize: 10 },

  projectBlock: { marginBottom: 20 },
  projectHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  projectPct: { ...type.dataXs, color: 'rgba(26,29,32,0.55)' },
  projectTrack: {
    height: 24,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    backgroundColor: 'transparent',
  },
  projectFill: { height: '100%', backgroundColor: color.professional },

  meetingList: { borderTopWidth: hairline.borderWidth, borderTopColor: color.muted },
  hint: { ...type.label, fontSize: 10, color: 'rgba(26,29,32,0.3)', marginTop: 4 },

  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  checkbox: {
    width: 16,
    height: 16,
    borderWidth: hairline.borderWidth,
    borderColor: color.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: color.professional, borderColor: color.professional },
  checkmark: { color: color.textLight, fontSize: 10, lineHeight: 12 },
  taskText: { flex: 1 },
  taskDone: { color: 'rgba(26,29,32,0.35)', textDecorationLine: 'line-through' },
  rowTime: { ...type.dataXs, fontSize: 11, color: 'rgba(26,29,32,0.4)' },
  // Nudged onto the first baseline of a wrapping idea.
  ideaTime: { marginTop: 3 },

  ideaRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, padding: 16 },
  ideaBody: { flex: 1 },
  ideaText: { ...type.dataSm, lineHeight: 22, color: color.textDark },
  ideaInput: { padding: 16, textAlignVertical: 'top' },
});
