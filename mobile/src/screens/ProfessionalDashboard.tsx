import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Card } from '../components/ui';
import { clockNow } from '../lib/date';
import { actions, meetingsByTime, tsDay, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import { byUrgency, dueLabel, dueTone } from '../lib/deadline';
import { cancelDeadline } from '../notify';
import { PRIORITY_LABEL, PRIORITY_MARK } from '../types';
import { dayKey } from '../lib/date';

/**
 * Professional Horizon — capture, what is open, and what has moved.
 *
 * Emerald throughout: this is the other half of the app, and the colour is the
 * fastest way to know which half you are standing in without reading a word.
 *
 * The order is deliberate. Capture sits at the top because an idea that has to
 * wait for a scroll is an idea that gets lost; the timeline sits at the bottom
 * because it is the only part you read rather than act on.
 */
export function ProfessionalDashboard({ onOpenAccount }: { onOpenAccount: () => void }) {
  const state = useStore();
  const [draft, setDraft] = React.useState('');

  const today = dayKey();
  const tasks = React.useMemo(
    () => [...state.tasks].sort((a, b) => Number(a.done) - Number(b.done)).slice(0, 6),
    [state.tasks],
  );

  // Today first, then the most recent days behind it.
  const meetings = React.useMemo(
    () => meetingsByTime(state).filter((m) => m.date <= today).slice(-4).reverse(),
    [state, today],
  );

  /** Ideas and finished tasks, newest first — the day's actual movement. */
  const timeline = React.useMemo(() => {
    const events = [
      ...state.ideas.map((i) => ({ id: i.id, ts: i.ts, text: i.text, kind: 'Idea' })),
      ...state.tasks
        .filter((t) => t.done)
        .map((t) => ({ id: t.id, ts: t.ts, text: t.text, kind: 'Done' })),
    ];
    return events.sort((a, b) => b.ts - a.ts).slice(0, 6);
  }, [state.ideas, state.tasks]);

  const save = () => {
    const text = draft.trim();
    if (!text) return;
    actions.addIdea(text);
    setDraft('');
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Card style={styles.panel}>
        <Text style={type.eyebrow}>Quick capture</Text>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Any new project ideas?"
          placeholderTextColor={color.inkFaint}
          multiline
          style={styles.input}
        />
        <View style={styles.saveRow}>
          <Pressable
            onPress={save}
            disabled={!draft.trim()}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.save,
              !draft.trim() && styles.saveOff,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.saveText}>Save idea</Text>
          </Pressable>
        </View>
      </Card>

      <Card style={styles.panel}>
        <Text style={type.eyebrow}>Active tasks</Text>
        {tasks.length === 0 ? (
          <Text style={styles.empty}>Nothing queued. Speak or type a task to add one.</Text>
        ) : (
          [...tasks].sort(byUrgency).map((task, i) => (
            <Pressable
              key={task.id}
              onPress={() => {
                // Ticking it off retires the nudge that was going to announce
                // its deadline: a reminder for something already done is the
                // one reminder nobody forgives.
                if (!task.done) void cancelDeadline(task.remindId);
                actions.toggleTask(task.id);
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: task.done }}
              accessibilityLabel={`${task.text}${
                task.due !== undefined ? `, due ${dueLabel(task.due)}` : ''
              }${task.priority ? `, ${PRIORITY_LABEL[task.priority]} priority` : ''}`}
              style={[styles.taskRow, i > 0 && styles.divided]}
            >
              <View style={[styles.box, task.done && styles.boxOn]}>
                {task.done && (
                  <Svg width={12} height={12} viewBox="0 0 24 24">
                    <Path
                      d="M5 12.5l4.5 4.5L19 7.5"
                      stroke={color.onAccent}
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  </Svg>
                )}
              </View>

              <View style={styles.taskBody}>
                <Text style={[styles.taskText, task.done && styles.taskDone]}>{task.text}</Text>

                {/* What the row could not say before: when it is owed, how
                    much it matters, and whether the phone will say so.

                    Drawn only where there is something to draw — a line of
                    empty markers under every task is a list describing its own
                    schema. A task that was typed in a hurry with no deadline
                    reads exactly as it always did. */}
                {!task.done && (task.due !== undefined || task.priority || task.remindId) && (
                  <View style={styles.marks}>
                    {task.priority && (
                      <Text
                        style={[
                          styles.priority,
                          task.priority === 'high' && styles.priorityHigh,
                        ]}
                      >
                        {PRIORITY_MARK[task.priority]}
                      </Text>
                    )}
                    {task.due !== undefined && (
                      <Text style={[styles.due, styles[`due_${dueTone(task.due)}`]]}>
                        {dueLabel(task.due)}
                      </Text>
                    )}
                    {/* A bell means the phone will say so at the hour. Without
                        it a deadline is a note to yourself, which is a
                        different promise. */}
                    {task.remindId && <Text style={styles.bell}>🔔</Text>}
                  </View>
                )}
              </View>
            </Pressable>
          ))
        )}
      </Card>

      <Card style={styles.panel}>
        <Text style={type.eyebrow}>Project progress</Text>
        {state.projects.length === 0 ? (
          <Text style={styles.empty}>No projects yet.</Text>
        ) : (
          state.projects.map((project) => (
            <View key={project.id} style={styles.project}>
              <View style={styles.projectHead}>
                <Text style={styles.projectName}>{project.name}</Text>
                <Text style={styles.projectPct}>{project.progress}%</Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.min(100, project.progress)}%` }]} />
              </View>
            </View>
          ))
        )}
      </Card>

      <Card style={styles.panel}>
        <Text style={type.eyebrow}>Recent meetings</Text>
        {meetings.length === 0 ? (
          <Text style={styles.empty}>Nothing scheduled.</Text>
        ) : (
          meetings.map((meeting, i) => (
            <Pressable
              key={meeting.id}
              onPress={() => {
                if (!meeting.attended) actions.markAttended(meeting.id);
              }}
              accessibilityRole="button"
              accessibilityLabel={
                meeting.attended ? `${meeting.title}, attended` : `Mark ${meeting.title} attended`
              }
              style={[styles.meeting, i > 0 && styles.divided]}
            >
              <View style={styles.avatar}>
                <Svg width={20} height={20} viewBox="0 0 24 24">
                  <Circle cx={9} cy={9} r={3.2} stroke={color.inkSoft} strokeWidth={1.7} fill="none" />
                  <Path
                    d="M3.5 19c0-2.9 2.5-4.8 5.5-4.8s5.5 1.9 5.5 4.8"
                    stroke={color.inkSoft}
                    strokeWidth={1.7}
                    strokeLinecap="round"
                    fill="none"
                  />
                  <Path
                    d="M16 6.4a3 3 0 0 1 0 5.6M17.5 14.6c2 .6 3.3 2.2 3.3 4.4"
                    stroke={color.inkSoft}
                    strokeWidth={1.7}
                    strokeLinecap="round"
                    fill="none"
                  />
                </Svg>
              </View>
              <View style={styles.meetingText}>
                <Text style={[styles.meetingTitle, meeting.attended && styles.taskDone]}>
                  {meeting.title}
                </Text>
                {/* No duration is stored, so none is shown. */}
                <Text style={type.small}>
                  {meeting.date === today ? 'Today' : whenLabel(meeting.date)}, {meeting.time}
                </Text>
              </View>
              {meeting.attended && <Text style={styles.attended}>Attended</Text>}
            </Pressable>
          ))
        )}
      </Card>

      <Card style={styles.panel}>
        <Text style={type.eyebrow}>Timeline</Text>
        {timeline.length === 0 ? (
          <Text style={styles.empty}>Nothing captured yet today.</Text>
        ) : (
          timeline.map((event, i) => {
            const last = i === timeline.length - 1;
            return (
              <View key={event.id} style={styles.event}>
                <View style={styles.spine}>
                  <View style={[styles.node, i === 0 && styles.nodeLead]} />
                  {!last && <View style={styles.line} />}
                </View>
                <View style={styles.eventBody}>
                  <Text style={styles.eventTime}>{clockNow(new Date(event.ts))}</Text>
                  <Text style={styles.eventText}>{event.text}</Text>
                </View>
              </View>
            );
          })
        )}
      </Card>
    </ScrollView>
  );
}

/** "Yesterday" or a short date — the meeting row's only time claim. */
function whenLabel(date: string): string {
  const days = Math.round((Date.parse(dayKey()) - Date.parse(date)) / 86400e3);
  if (days === 1) return 'Yesterday';
  const [, m, d] = date.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${months[m - 1]}`;
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: color.surface },
  content: { padding: 16, gap: 12, paddingBottom: 120 },
  panel: { padding: 16, gap: 12 },
  empty: { ...type.small, color: color.inkFaint },
  pressed: { opacity: 0.75 },

  input: {
    ...type.body,
    fontSize: 17,
    color: color.ink,
    minHeight: 64,
    padding: 0,
    textAlignVertical: 'top',
  },
  saveRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  save: {
    backgroundColor: color.secondary,
    borderRadius: radius.md,
    paddingVertical: 11,
    paddingHorizontal: 20,
  },
  saveOff: { backgroundColor: color.inkFaint },
  saveText: { ...type.button, fontSize: 14, color: color.onAccent },

  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  box: {
    width: 21,
    height: 21,
    borderRadius: radius.sm,
    borderWidth: 1.6,
    borderColor: color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: color.secondary, borderColor: color.secondary },
  taskBody: { flex: 1, minWidth: 0, gap: 3 },
  /** The row's second line: when, how much, and whether it will be announced. */
  marks: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  due: { ...type.small, fontSize: 11, fontFamily: font.semibold, color: color.inkFaint },
  /** Late is the only one that takes a colour. The rest are facts, not alarms. */
  due_overdue: { color: color.overdue },
  due_today: { color: color.primaryInk },
  due_soon: { color: color.inkSoft },
  due_later: { color: color.inkFaint },
  priority: { ...type.small, fontSize: 12, fontFamily: font.bold, color: color.inkFaint },
  priorityHigh: { color: color.overdue },
  bell: { fontSize: 10 },
  taskText: { ...type.body, flex: 1 },
  taskDone: { color: color.inkFaint, textDecorationLine: 'line-through' },

  project: { gap: 8, paddingVertical: 4 },
  projectHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  projectName: { ...type.body, fontFamily: font.semibold },
  projectPct: { ...type.body, fontFamily: font.bold, color: color.secondary },
  track: { height: 8, borderRadius: radius.full, backgroundColor: color.sunken, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full, backgroundColor: color.secondary },

  meeting: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: radius.lg,
    backgroundColor: color.sunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meetingText: { flex: 1 },
  meetingTitle: { ...type.body, fontFamily: font.semibold },
  attended: { ...type.small, fontSize: 12, color: color.secondary },

  event: { flexDirection: 'row', gap: 12 },
  spine: { width: 12, alignItems: 'center' },
  node: {
    width: 10,
    height: 10,
    borderRadius: radius.full,
    backgroundColor: color.line,
    marginTop: 5,
  },
  /** The newest event is the live one; the rest are history. */
  nodeLead: { backgroundColor: color.secondary },
  line: { flex: 1, width: 1.5, backgroundColor: color.line, marginTop: 2 },
  eventBody: { flex: 1, paddingBottom: 16 },
  eventTime: { ...type.small, fontFamily: font.semibold, color: color.secondary },
  eventText: { ...type.body, marginTop: 2 },
});
