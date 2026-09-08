import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '../components/primitives';
import { FilterRail } from '../components/FilterRail';
import { ScreenHeader } from '../components/ScreenHeader';
import { SpeedDialFAB } from '../components/SpeedDialFAB';
import { toast } from '../components/Toast';
import { isApiConfigured } from '../ai';
import { hush, say, type Said } from '../speech';
import { actions, useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';
import {
  PROFESSIONAL_TYPES,
  PERSONAL_TYPES,
  TYPE_LABEL,
  VOICES,
  type EntryType,
  type Template,
  type Voice,
} from '../types';

/**
 * The interviews you have written, and the screen that writes them.
 *
 * A template is a list of questions, a kind of record they file as, and a
 * voice that reads them out. It is deliberately not a question on the
 * Questions screen — nothing here is scheduled, and a template carrying an
 * hour it never fires at would be a form asking to be filled in for no reason.
 * See `Template`.
 */

/**
 * Why nothing was read out, in words rather than as a mute question.
 *
 * Both are configuration and neither is a fault of the person holding the
 * phone, so both say what would fix it. A build with no server was never going
 * to speak; a server answering everything else and not this has the app but
 * not the endpoint yet.
 */
const WHY: Record<Exclude<Said, 'spoke'>, string> = {
  'no-server': 'No server set for this build, so nothing can be read out.',
  'no-voice': 'The server has no voice endpoint yet — deploy it and this will speak.',
};

/** The kinds a run can file as. Emotion and sleep answer on their own scales. */
const KINDS: EntryType[] = [...PROFESSIONAL_TYPES, ...PERSONAL_TYPES].filter(
  (kind) => kind !== 'emotion' && kind !== 'sleep',
);

export function TemplatesScreen({
  onBack,
  onRun,
}: {
  onBack: () => void;
  /** Opens the interview. Held by the app, which owns what is on screen. */
  onRun: (template: Template) => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState('');

  React.useEffect(() => () => hush(), []);

  const add = () => {
    const made = actions.addTemplate(draft);
    if (!made) return;
    setDraft('');
    setAdding(false);
    toast(`${made.label} added. Give it some questions.`);
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Templates" onBack={onBack} compact />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 90 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.blurb}>
          A template is a short interview. Its questions are asked in order and read out loud, and
          the answers become one entry.
        </Text>

        {adding && (
          <Card style={styles.formCard}>
            <View style={styles.newRow}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="e.g. New idea, Workout debrief"
                placeholderTextColor={color.inkFaint}
                onSubmitEditing={add}
                returnKeyType="done"
                autoFocus
                style={[styles.nameInput, styles.newRowInput]}
              />
              <Pressable
                onPress={add}
                disabled={!draft.trim()}
                accessibilityRole="button"
                accessibilityLabel="Add this template"
                style={[styles.smallButton, !draft.trim() && styles.smallButtonOff]}
              >
                <Text style={styles.smallButtonText}>Add</Text>
              </Pressable>
            </View>
          </Card>
        )}

        {state.templates.length === 0 && !adding ? (
          <Card style={styles.listCard}>
            <Text style={styles.emptyText}>No templates yet — add one with ⊕.</Text>
          </Card>
        ) : (
          state.templates.map((template) => (
            <TemplateRow key={template.id} template={template} onRun={() => onRun(template)} />
          ))
        )}
      </ScrollView>

      <SpeedDialFAB
        actions={[
          {
            key: 'template',
            label: 'Add Template',
            emoji: '🎙',
            onPress: () => setAdding(true),
          },
        ]}
      />
    </View>
  );
}

function TemplateRow({ template, onRun }: { template: Template; onRun: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  /** Which voice is being previewed, so two taps cannot talk over each other. */
  const [trying, setTrying] = React.useState<Voice | null>(null);

  const count = template.questions.length;
  const inside = [
    count === 0 ? 'No questions yet' : `${count} ${count === 1 ? 'question' : 'questions'}`,
    `files as ${TYPE_LABEL[template.type].toLowerCase()}`,
    template.voice,
  ].join(' · ');

  const addQuestion = () => {
    const asked = draft.trim();
    if (!asked) return;
    actions.addTemplateQuestion(template.id, asked);
    setDraft('');
  };

  /**
   * A voice you can hear before you choose it.
   *
   * Ten names mean nothing read off a list — "ballad" and "sage" are not
   * descriptions of a sound. Choosing one plays it saying the template's own
   * first question, which is the sentence it will actually have to say.
   */
  const tryVoice = async (voice: Voice) => {
    actions.updateTemplate(template.id, { voice });
    setTrying(voice);
    const how = await say(template.questions[0] ?? `This is ${voice}.`, voice);
    setTrying(null);
    if (how !== 'spoke') toast(WHY[how]);
  };

  /**
   * The voice, tried on its own.
   *
   * A run that arrives silent is three questions of guessing at which half is
   * broken — the voice, the network, or the phone. This is one tap that
   * answers it and says which, before anything has been started.
   */
  const testVoice = async () => {
    setTrying(template.voice);
    const how = await say(
      template.questions[0] ?? `This is ${template.voice}, reading ${template.label}.`,
      template.voice,
    );
    setTrying(null);
    toast(how === 'spoke' ? 'That is what a run will sound like.' : WHY[how]);
  };

  return (
    <Card style={styles.rowCard}>
      <View style={styles.rowHead}>
        <View style={styles.badge}>
          <Text style={styles.badgeIcon}>🎙</Text>
        </View>
        <Pressable onPress={() => setOpen((was) => !was)} style={styles.rowText}>
          <Text style={styles.rowLabel} numberOfLines={1}>
            {template.label}
          </Text>
          <Text style={type.small} numberOfLines={2}>
            {inside}
          </Text>
        </Pressable>
        {/* The point of the screen, on every row: a template exists to be run,
            and burying that behind the editor would make writing one the
            common case and using it the rare one. */}
        <Pressable
          onPress={onRun}
          disabled={count === 0}
          accessibilityRole="button"
          accessibilityLabel={`Run ${template.label}`}
          style={[styles.run, count === 0 && styles.runOff]}
        >
          <Text style={styles.runText}>Run</Text>
        </Pressable>
      </View>

      {open && (
        <>
          <Text style={styles.eyebrow}>QUESTIONS, IN THE ORDER THEY ARE ASKED</Text>
          {count === 0 ? (
            <Text style={styles.emptyText}>
              None yet. The first is the one it opens with, so make it the wide one.
            </Text>
          ) : (
            template.questions.map((question, at) => (
              <View key={`q:${at}`} style={styles.questionRow}>
                <Text style={styles.questionNumber}>{at + 1}</Text>
                {/* Emptying the field is how a question is deleted: the row is
                    a text box, and a box you have cleared has been cleared on
                    purpose. A ✕ beside it would say the same thing twice. */}
                <TextInput
                  defaultValue={question}
                  onEndEditing={(e) =>
                    actions.setTemplateQuestion(template.id, at, e.nativeEvent.text)
                  }
                  placeholder="Clear to remove"
                  placeholderTextColor={color.inkFaint}
                  multiline
                  style={styles.questionInput}
                />
                <View style={styles.moveCol}>
                  <Pressable
                    onPress={() => actions.moveTemplateQuestion(template.id, at, -1)}
                    disabled={at === 0}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`Move question ${at + 1} earlier`}
                  >
                    <Text style={[styles.move, at === 0 && styles.moveOff]}>⌃</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => actions.moveTemplateQuestion(template.id, at, 1)}
                    disabled={at === count - 1}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`Move question ${at + 1} later`}
                  >
                    <Text style={[styles.move, at === count - 1 && styles.moveOff]}>⌄</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}

          <View style={styles.newRow}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Ask something…"
              placeholderTextColor={color.inkFaint}
              onSubmitEditing={addQuestion}
              returnKeyType="done"
              style={[styles.nameInput, styles.newRowInput]}
            />
            <Pressable
              onPress={addQuestion}
              disabled={!draft.trim()}
              accessibilityRole="button"
              accessibilityLabel="Add this question"
              style={[styles.smallButton, !draft.trim() && styles.smallButtonOff]}
            >
              <Text style={styles.smallButtonText}>Add</Text>
            </Pressable>
          </View>

          <Text style={styles.eyebrow}>WHAT A RUN FILES AS</Text>
          <FilterRail>
            {KINDS.map((kind) => {
              const on = template.type === kind;
              return (
                <Pressable
                  key={kind}
                  onPress={() => actions.updateTemplate(template.id, { type: kind })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`Files as ${TYPE_LABEL[kind]}`}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{TYPE_LABEL[kind]}</Text>
                </Pressable>
              );
            })}
          </FilterRail>

          <View style={styles.voiceHead}>
            <Text style={styles.eyebrow}>THE VOICE THAT ASKS THEM</Text>
            <Pressable
              onPress={() => void testVoice()}
              disabled={trying !== null}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Hear this template read out"
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <Text style={styles.testVoice}>
                {trying !== null ? 'Speaking…' : 'Hear it →'}
              </Text>
            </Pressable>
          </View>
          <FilterRail>
            {VOICES.map((voice) => {
              const on = template.voice === voice;
              return (
                <Pressable
                  key={voice}
                  onPress={() => void tryVoice(voice)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`Voice ${voice}`}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>
                    {trying === voice ? '🔊 ' : ''}
                    {voice}
                  </Text>
                </Pressable>
              );
            })}
          </FilterRail>
          {!isApiConfigured && <Text style={styles.quiet}>{WHY['no-server']}</Text>}

          <View style={styles.rowFoot}>
            {confirming ? (
              <View style={styles.confirm}>
                <Pressable onPress={() => setConfirming(false)} hitSlop={8}>
                  <Text style={styles.keep}>Keep</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    actions.removeTemplate(template.id);
                    toast(`${template.label} removed.`);
                  }}
                  hitSlop={8}
                >
                  <Text style={styles.delete}>Delete Template</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable onPress={() => setConfirming(true)} hitSlop={8}>
                <Text style={styles.delete}>Delete Template</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 16, gap: 14, flexGrow: 1 },
  blurb: { ...type.small, fontSize: 12, color: color.inkSoft, lineHeight: 17 },

  formCard: { padding: 16, borderRadius: radius.xl, backgroundColor: color.card },
  listCard: { padding: 18, borderRadius: radius.xl },
  emptyText: { ...type.bodyMuted, fontSize: 13, textAlign: 'center', lineHeight: 18 },

  rowCard: { padding: 16, gap: 12, borderRadius: radius.xl, backgroundColor: color.card },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    backgroundColor: color.sunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeIcon: { fontSize: 16 },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { ...type.body, fontFamily: font.semibold, color: color.ink },

  run: {
    backgroundColor: color.primary,
    borderRadius: radius.full,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  runOff: { backgroundColor: color.inkFaint },
  runText: { ...type.button, fontSize: 12, color: color.onAccent },

  eyebrow: { ...type.eyebrow, fontSize: 10, color: color.inkSoft, letterSpacing: 0.8 },

  questionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  /**
   * Tabular figures, so ten questions read as a numbered list rather than as
   * ten rows that happen to start with digits.
   */
  questionNumber: {
    ...type.small,
    fontSize: 11,
    fontFamily: font.bold,
    color: color.inkFaint,
    fontVariant: ['tabular-nums'],
    paddingTop: 12,
    width: 14,
  },
  questionInput: {
    ...type.small,
    fontSize: 13,
    flex: 1,
    color: color.ink,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    paddingHorizontal: 10,
    paddingVertical: 9,
    backgroundColor: color.surface,
  },
  moveCol: { paddingTop: 4 },
  move: { ...type.small, fontSize: 13, color: color.inkSoft, paddingHorizontal: 4 },
  moveOff: { color: color.line },

  newRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  newRowInput: { flex: 1 },
  nameInput: {
    ...type.body,
    fontFamily: font.semibold,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: color.surface,
    color: color.ink,
  },
  smallButton: {
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  smallButtonOff: { backgroundColor: color.inkFaint },
  smallButtonText: { ...type.button, fontSize: 12, color: color.onAccent },

  chip: {
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  chipText: { ...type.small, fontSize: 12, color: color.inkSoft },
  chipTextOn: { color: color.primaryInk, fontFamily: font.semibold },

  quiet: { ...type.small, fontSize: 11, color: color.inkFaint },
  voiceHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  testVoice: { ...type.small, fontSize: 12, fontFamily: font.semibold, color: color.primaryInk },
  pressed: { opacity: 0.7 },

  rowFoot: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 4 },
  confirm: { flexDirection: 'row', gap: 12 },
  keep: { ...type.small, fontFamily: font.semibold, color: color.ink },
  delete: { ...type.small, fontFamily: font.semibold, color: color.danger },
});
