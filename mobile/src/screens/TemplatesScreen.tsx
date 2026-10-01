import { EntryFiling } from '../components/EntryFiling';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AfterFiling } from '../components/AfterFiling';
import { Card } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { SpeedDialFAB } from '../components/SpeedDialFAB';
import { TagWord } from '../components/TagWord';
import { toast } from '../components/Toast';
import { chosenCategory, isFiled } from '../lib/filing';
import { actions, useStore } from '../store';
import { color, font, hairline, layout, radius, type } from '../theme';
import { tagsIn, type Template } from '../types';
import { VoiceField } from '../components/VoiceField';

/**
 * The interviews you have written, and the screen that writes them.
 *
 * A template is a list of questions and the heading they file under, read
 * out in the app's one voice. What a run becomes is read off that filing —
 * see `kindOfFiling` — rather than chosen again beside it. It is deliberately
 * not a question on the Questions screen — nothing here is scheduled, and a
 * template carrying an hour it never fires at would be a form asking to be
 * filled in for no reason. See `Template`.
 */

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
              <VoiceField
                value={draft}
                onChangeText={setDraft}
                placeholder="e.g. New idea, Workout debrief"
                placeholderTextColor={color.inkFaint}
                onSubmitEditing={add}
                returnKeyType="done"
                autoFocus
                boxed
                rowStyle={styles.newRowInput}
                style={styles.nameInput}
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
  // The headings and labels to pick from live in the store, and this row is
  // the only part of the screen that reads them.
  const state = useStore();
  const [open, setOpen] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [draft, setDraft] = React.useState('');

  /** What it files under now, and the heading found among those labels. */
  const filed = template.tagIds ?? [];
  const filedUnder = chosenCategory(state, filed);

  /**
   * The filing, in the words it was chosen by.
   *
   * On the shut row rather than only inside the editor, because filing is the
   * one setting here whose effect lands somewhere else — the questions and the
   * voice both show up during the run itself, and where the entry ended up
   * does not. A row saying only how many questions it holds is a template you
   * have to open to find out where its runs have been going.
   *
   * The heading first and bare, its labels after and hashed, each beside its
   * icon: the same order and the same shapes the picker below draws them in,
   * so the shut row and the open one are recognisably about the same thing.
   * It was a line of grey words in the summary once, the one place in the app
   * a label was met without its icon or its colour.
   *
   * Resolved against the pool the picker offers rather than against the ids
   * alone, so a label deleted from the Tags screen simply stops being listed
   * instead of showing as a dead id.
   */
  const filedIn = React.useMemo(() => {
    const pool = tagsIn(state.tags, 'question');
    const named = (template.tagIds ?? [])
      .map((id) => pool.find((tag) => tag.id === id))
      .filter((tag): tag is (typeof pool)[number] => tag !== undefined);
    // The heading to the front, wherever it happens to sit in the list.
    return named.sort((a, b) => Number(b.id === filedUnder) - Number(a.id === filedUnder));
  }, [filedUnder, state.tags, template.tagIds]);

  const count = template.questions.length;
  const inside = [
    count === 0 ? 'No questions yet' : `${count} ${count === 1 ? 'question' : 'questions'}`,
  ]
    .filter(Boolean)
    .join(' · ');

  /** The same list with one label taken on or off it. */


  const addQuestion = () => {
    const asked = draft.trim();
    if (!asked) return;
    actions.addTemplateQuestion(template.id, asked);
    setDraft('');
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
          {/* Said here again, because it is asked again. This is the one
              setting on the card whose effect is invisible until a run has
              already filed, and the row whose whole job is to be skimmed is
              the cheapest place to notice it is pointed at the wrong list.
              Left out entirely when nothing is filed, rather than said as
              "nowhere": an unfiled template is the ordinary case, not a gap
              to be reported. */}
          {!open && filedIn.length > 0 && (
            <View style={styles.filedLine}>
              {filedIn.map((tag) => (
                <TagWord key={tag.id} tag={tag} heading={tag.id === filedUnder} />
              ))}
            </View>
          )}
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
          <View style={styles.editorSection}>
          <EntryFiling tagIds={filed} onChange={(tagIds) => actions.updateTemplate(template.id, { tagIds })} />
          </View>

          {/* Everything under the filing, faded until it is filed. */}
          <AfterFiling filed={isFiled(state, filed)} style={styles.editorRest}>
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
            <VoiceField
              value={draft}
              onChangeText={setDraft}
              placeholder="Ask something…"
              placeholderTextColor={color.inkFaint}
              onSubmitEditing={addQuestion}
              returnKeyType="done"
              boxed
              rowStyle={styles.newRowInput}
              style={styles.nameInput}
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
          </AfterFiling>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  scroll: { flex: 1 },
  content: { paddingHorizontal: layout.pageGutter, paddingTop: layout.pageTop, gap: layout.controlGap, flexGrow: 1 },
  blurb: { ...type.small, fontSize: 12, color: color.inkSoft, lineHeight: 17 },

  formCard: { padding: 16, borderRadius: radius.xl, backgroundColor: color.card },
  listCard: { padding: 18, borderRadius: radius.xl },
  emptyText: { ...type.bodyMuted, fontSize: 13, textAlign: 'center', lineHeight: 18 },

  rowCard: { padding: 14, gap: 12, borderRadius: radius.xl, backgroundColor: color.card },
  /** The editor under its filing, spaced as the card is. */
  editorRest: { gap: 12 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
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
  filedLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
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
  /** One divider per decision: questions, record kind, filing, then voice. */
  editorSection: { gap: 8, paddingTop: 12, borderTopWidth: hairline.borderWidth, borderTopColor: color.line },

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
  nameInput: { ...type.body, fontFamily: font.semibold, color: color.ink },
  smallButton: {
    backgroundColor: color.primary,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  smallButtonOff: { backgroundColor: color.inkFaint },
  smallButtonText: { ...type.button, fontSize: 12, color: color.onAccent },

  rowFoot: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 4 },
  confirm: { flexDirection: 'row', gap: 12 },
  keep: { ...type.small, fontFamily: font.semibold, color: color.ink },
  delete: { ...type.small, fontFamily: font.semibold, color: color.danger },
});
