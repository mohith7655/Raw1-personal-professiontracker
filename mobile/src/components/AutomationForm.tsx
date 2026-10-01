import { EntryFiling } from './EntryFiling';
import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionPill } from './ActionPill';
import { AfterFiling } from './AfterFiling';
import { FilterRail } from './FilterRail';
import { PillRow } from './PillRow';
import { TimeField } from './TimeField';
import { toast } from './Toast';
import { chosenCategory, isFiled } from '../lib/filing';
import { actions, useStore } from '../store';
import { color, font, hairline, layout, radius, type } from '../theme';
import {
  AUTOMATION_MEASURES,
  MEASURE_LABEL,
  type Automation,
  type AutomationMeasure,
  type AutomationWhen,
  type EntryType,
} from '../types';
import { VoiceField } from './VoiceField';

/**
 * Writing a rule: WHEN something is so, THEN record this.
 *
 * The third thing the dial offers, and the one that is not a question. A
 * simple question asks you something and a detailed one asks you several;
 * this asks the phone. Sleep has always worked this way — the watch records
 * it, Health Connect hands it over, and there is a night in the journal before
 * anybody is awake to be asked — and the form is that arrangement offered for
 * everything else the phone already knows.
 *
 * Written as a sentence, top to bottom, because that is what it is. The
 * builder reads "when steps is over 10000, file an idea saying Walked {value}
 * steps, under Health" and every control is one clause of it. A page of
 * labelled fields would hold the same settings and would not say what the rule
 * does.
 */
export function AutomationForm({
  /** The rule being changed, or undefined to write a new one. */
  editing,
  onClose,
}: {
  editing?: Automation;
  onClose: () => void;
}) {
  const state = useStore();
  const insets = useSafeAreaInsets();

  const [label, setLabel] = React.useState(editing?.label ?? '');
  const [measure, setMeasure] = React.useState<AutomationMeasure>(
    editing?.when.kind === 'metric' ? editing.when.measure : 'steps',
  );
  const [test, setTest] = React.useState<'recorded' | 'over' | 'under'>(
    editing?.when.kind === 'metric' ? editing.when.test : 'recorded',
  );
  const [value, setValue] = React.useState(
    editing?.when.kind === 'metric' && editing.when.test !== 'recorded'
      ? String(editing.when.value)
      : '',
  );
  const [doing, setDoing] = React.useState<'entry' | 'ask'>(editing?.then.kind ?? 'entry');
  const [files, setFiles] = React.useState<EntryType>(
    editing?.then.kind === 'entry' ? editing.then.type : 'idea',
  );
  const [text, setText] = React.useState(
    editing?.then.kind === 'entry'
      ? editing.then.text
      : editing?.then.kind === 'ask'
        ? editing.then.question
        : '',
  );
  const [at, setAt] = React.useState(editing?.at ?? '');
  const [tagIds, setTagIds] = React.useState<string[]>(editing?.tagIds ?? []);

  const categoryId = chosenCategory(state, tagIds);
  /** A comparison needs a number; "was it recorded at all" does not. */
  const needsValue = test !== 'recorded';
  const ready = label.trim().length > 0 && text.trim().length > 0 && (!needsValue || value.trim() !== '');

  const save = () => {
    if (!ready) return;
    const when: AutomationWhen =
      test === 'recorded'
        ? { kind: 'metric', measure, test }
        : { kind: 'metric', measure, test, value: Number(value) };
    const then =
      doing === 'entry'
        ? ({ kind: 'entry', type: files, text: text.trim() } as const)
        : ({ kind: 'ask', question: text.trim() } as const);
    const patch = {
      label: label.trim(),
      when,
      then,
      ...(at ? { at } : {}),
      ...(tagIds.length ? { tagIds } : {}),
      ...(categoryId ? { categoryId } : {}),
    };

    if (editing) {
      actions.updateAutomation(editing.id, patch);
      toast(`${patch.label} updated.`);
    } else {
      actions.addAutomation(patch);
      toast(`${patch.label} will run on its own now.`);
    }
    onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.root}
      >
        {/* Filing first, above even the title, and everything under it faded
            until it is filed — see `AfterFiling`. */}
        <View style={styles.filing}>
          <EntryFiling tagIds={tagIds} onChange={setTagIds} />
        </View>

        <AfterFiling filed={isFiled(state, tagIds)} style={styles.rest}>
        <View style={styles.head}>
          <Text style={type.h3}>{editing ? 'Edit automation' : 'New automation'}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
            <Text style={styles.close}>✕</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.blurb}>
            A rule the phone runs for you. It reads what your watch already recorded and writes the
            answer in, the way sleep arrives on its own.
          </Text>

          <Text style={styles.eyebrow}>WHAT TO CALL IT</Text>
          <VoiceField
            value={label}
            onChangeText={setLabel}
            placeholder="e.g. Long walk"
            placeholderTextColor={color.inkFaint}
            accessibilityLabel="What to call this automation"
            boxed
            style={styles.input}
          />

          <Text style={styles.eyebrow}>WHEN THIS</Text>
          <FilterRail>
            {AUTOMATION_MEASURES.map((option) => {
              const on = measure === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => setMeasure(option)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Watch ${MEASURE_LABEL[option]}`}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>
                    {MEASURE_LABEL[option]}
                  </Text>
                </Pressable>
              );
            })}
          </FilterRail>

          <View style={styles.testRow}>
            {(
              [
                ['recorded', 'is recorded'],
                ['over', 'is over'],
                ['under', 'is under'],
              ] as const
            ).map(([option, said]) => {
              const on = test === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => setTest(option)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`When it ${said}`}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{said}</Text>
                </Pressable>
              );
            })}

            {needsValue && (
              <TextInput
                value={value}
                onChangeText={setValue}
                keyboardType="number-pad"
                placeholder="10000"
                placeholderTextColor={color.inkFaint}
                accessibilityLabel="The number to compare against"
                style={styles.number}
              />
            )}
          </View>

          <Text style={styles.eyebrow}>THEN</Text>
          <View style={styles.testRow}>
            {(
              [
                ['entry', 'File an entry'],
                ['ask', 'Ask me about it'],
              ] as const
            ).map(([option, said]) => {
              const on = doing === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => setDoing(option)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={said}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{said}</Text>
                </Pressable>
              );
            })}
          </View>

          <VoiceField
            value={text}
            onChangeText={setText}
            multiline
            placeholder={
              doing === 'entry' ? 'Walked {value} steps' : 'How was the walk?'
            }
            placeholderTextColor={color.inkFaint}
            accessibilityLabel={doing === 'entry' ? 'What the entry says' : 'The question to ask'}
            boxed
            style={[styles.input, styles.multiline]}
          />
          {doing === 'entry' && (
            <Text style={styles.hint}>
              {'{value}'} is replaced by the figure when it files — "Walked 8,432 steps".
            </Text>
          )}

          {doing === 'entry' && (
            <>
              <Text style={styles.eyebrow}>AS A</Text>
              <View style={styles.testRow}>
                {(['idea', 'task', 'meal', 'meeting'] as EntryType[]).map((option) => {
                  const on = files === option;
                  return (
                    <Pressable
                      key={option}
                      onPress={() => setFiles(option)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`File it as ${option}`}
                      style={[styles.chip, on && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>
                        {option[0].toUpperCase() + option.slice(1)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}



          {/* The second of the two passes. Left blank, a rule is decided the
              moment its condition is true; given an hour, it waits until then,
              because a day's totals are not finished until the day is. */}
          <Text style={styles.eyebrow}>CHECK AGAIN AT (OPTIONAL)</Text>
          <TimeField
            compact
            value={at || '21:00'}
            label="Check again at"
            title="Check this rule again at"
            onChange={setAt}
          />
          <Text style={styles.hint}>
            Without an hour, it runs as soon as the figure arrives. With one, it waits — which is
            what a rule about a day's total wants, since the total is not settled until evening.
          </Text>
        </ScrollView>

        <View style={[styles.foot, { paddingBottom: insets.bottom + 14 }]}>
          {/* What is still missing, said beside the tick rather than on it —
              the button is the same tick every sheet ends on, and a tick
              cannot say "name this rule". Gone once there is nothing missing. */}
          <PillRow style={styles.footRow}>
            {!ready && (
              <Text style={styles.missing}>
                {!label.trim()
                  ? 'Name this rule'
                  : !text.trim()
                    ? doing === 'entry'
                      ? 'Say what it files'
                      : 'Write the question'
                    : 'Give it a number'}
              </Text>
            )}
            <ActionPill
              disabled={!ready}
              onPress={save}
              accessibilityLabel={editing ? 'Save changes' : 'Add Automation'}
            />
          </PillRow>
        </View>
        </AfterFiling>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  /** The filing, standing where the header's top edge used to. */
  filing: { paddingHorizontal: layout.pageGutter, paddingTop: layout.pageTop },
  /** The header, the rule and its foot: everything that waits on filing. */
  rest: { flex: 1 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.pageGutter,
    paddingTop: layout.controlGap,
    paddingBottom: layout.controlGap,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  close: { ...type.body, color: color.inkSoft, fontSize: 18 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: layout.pageGutter, paddingTop: layout.pageTop, gap: layout.controlGap, paddingBottom: layout.pageGutter },
  blurb: { ...type.small, color: color.inkSoft, marginBottom: 4 },
  eyebrow: { ...type.eyebrow, fontSize: 10, color: color.inkFaint, marginTop: 10 },
  input: { ...type.body, color: color.ink },
  multiline: { minHeight: 68, textAlignVertical: 'top' },
  hint: { ...type.small, fontSize: 11, color: color.inkFaint },
  testRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  number: {
    ...type.body,
    minWidth: 90,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.md,
    backgroundColor: color.card,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  chipOn: { borderColor: color.primary, backgroundColor: color.primaryFixed },
  chipText: { ...type.small, fontSize: 12, color: color.inkSoft },
  chipTextOn: { fontFamily: font.semibold, color: color.primaryInk },
  foot: {
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
    backgroundColor: color.card,
  },
  /** The foot's own padding already spaces it from the hairline above. */
  footRow: { paddingTop: 0 },
  missing: { ...type.small, color: color.inkSoft },
});
