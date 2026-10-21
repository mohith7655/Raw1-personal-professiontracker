import React from 'react';
import * as Notifications from 'expo-notifications';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { discoveryOf, type DiscoveredSpot } from '../lib/discover';
import { clockNow, dayKey } from '../lib/date';
import { placeAt } from '../lib/entryLocation';
import { fileEntry } from '../lib/fileEntry';
import { isFiled } from '../lib/filing';
import { namesSaid } from '../lib/people';
import { REMINDERS_SUPPORTED } from '../notify';
import { actions, getState, useStore } from '../store';
import { color, hairline, layout, radius, space, type } from '../theme';
import { DEFAULT_PLACE_RADIUS, type Domain } from '../types';
import { ActionPill } from './ActionPill';
import { AfterFiling } from './AfterFiling';
import { BottomSheet } from './BottomSheet';
import { EntryFiling } from './EntryFiling';
import { PillRow } from './PillRow';
import { ScreenHeader } from './ScreenHeader';
import { toast } from './Toast';
import { useKeyboardHeight } from './useKeyboardHeight';
import { WordsRow } from './WordsRow';
import { LocationHistorySync } from './LocationHistorySync';

/**
 * A notification offers a conversation, never a write. Keep both warm and cold
 * taps here so accepting a stop always asks the same questions before saving.
 */
export function LocationJournal() {
  const [spot, setSpot] = React.useState<DiscoveredSpot | null>(null);
  const seen = React.useRef(new Set<string>());
  React.useEffect(() => {
    if (!REMINDERS_SUPPORTED) return;
    const receive = (response: Notifications.NotificationResponse) => {
      const found = discoveryOf(response.notification.request.content.data);
      if (!found) return;
      const key = response.notification.request.identifier;
      if (seen.current.has(key)) return;
      seen.current.add(key);
      try { Notifications.clearLastNotificationResponse(); } catch { /* platform may not retain it */ }
      void Notifications.dismissNotificationAsync(key).catch(() => {});
      if (response.actionIdentifier === 'yes' || response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
        setSpot(found);
      }
    };
    const listener = Notifications.addNotificationResponseReceivedListener(receive);
    try {
      const last = Notifications.getLastNotificationResponse();
      if (last) receive(last);
    } catch { /* listener still handles platforms without a retained response */ }
    return () => listener.remove();
  }, []);
  return <><LocationHistorySync />{spot ? <VisitQuestions key={`${spot.latitude}:${spot.longitude}:${spot.since}`} spot={spot} onClose={() => setSpot(null)} /> : null}</>;
}

const QUESTIONS = [
  ['What do you call this place?', 'Name for this location', 'A name you will recognise'],
  ['What is this place about?', 'About this location', 'A cafe, a client office, a friend’s home…'],
  ['Is this visit personal or professional?', '', ''],
  ['What are you doing here?', 'Activity at this location', 'Working, catching up, taking a break…'],
  ['Who did you meet here?', 'People met at this location', 'Names, separated by commas'],
  ['What should you remember or follow up on?', 'Notes about people met', 'Their work, your conversation, a next step…'],
] as const;

function VisitQuestions({ spot, onClose }: { spot: DiscoveredSpot; onClose: () => void }) {
  const state = useStore();
  const [step, setStep] = React.useState(0);
  const [answers, setAnswers] = React.useState<string[]>([spot.name, '', '', '', '', '']);
  const [tagIds, setTagIds] = React.useState<string[]>([]);
  const [purpose, setPurpose] = React.useState<Domain | 'both' | undefined>();
  const saving = React.useRef(false);
  const keyboard = useKeyboardHeight();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const names = namesSaid(answers[4], 50);
  const last = step === 5 || (step === 4 && !names.length);
  const [question, label, placeholder] = QUESTIONS[step];
  const close = () => { Keyboard.dismiss(); onClose(); };

  const save = () => {
    if (saving.current) return;
    saving.current = true;
    const journal = getState();
    const name = answers[0].trim() || spot.name || 'New place';
    const place = placeAt(journal.places, spot) ?? actions.addPlace(
      name, spot.name, spot.latitude, spot.longitude, DEFAULT_PLACE_RADIUS,
    );
    const filed = tagIds.filter((id) => journal.tags.some((tag) => tag.id === id));
    if (filed.length) actions.updatePlace(place.id, { tagIds: [...new Set([...(place.tagIds ?? []), ...filed])] });
    const note = [
      answers[1].trim(), answers[3].trim(),
      names.length ? `Met ${names.join(', ')}.` : answers[4].trim() ? 'Nobody met.' : '',
      names.length ? answers[5].trim() : '',
    ].filter(Boolean).join('\n');
    const when = new Date(spot.since);
    const personIds = names.map((person) => {
      const id = fileEntry('person', `Met ${person} at ${place.name}.\n${[
        purpose === 'both' ? 'Personal & professional' : purpose, answers[1].trim(), answers[3].trim(), answers[5].trim(),
      ].filter(Boolean).join('\n')}`, { on: `${dayKey(when)}T${clockNow(when)}` });
      actions.setEntryPlace('Person', id, place.id);
      return id;
    });
    actions.arriveAt(place, when, {
      ...(purpose ? { purpose } : {}), journalNote: note, personIds, tagIds: filed,
      recordedAt: Date.now(),
    });
    close();
    toast(`Added ${place.name} to your journal${names.length ? ` · ${names.length} ${names.length === 1 ? 'person' : 'people'} kept for follow-up` : ''}.`);
  };

  const advance = () => {
    if (step === 0 && !answers[0].trim()) return;
    if (step === 4 && answers[4].trim() && !names.length && !/^(nobody|no one|none|alone|just me)[.!]*$/i.test(answers[4].trim())) {
      toast('Enter names separated by commas, or choose Nobody.');
      return;
    }
    Keyboard.dismiss();
    if (last) save();
    else setStep(step + 1);
  };

  return (
    <BottomSheet onClose={close} closeLabel="Dismiss location journal" sheetStyle={{
      marginBottom: keyboard || insets.bottom,
      maxHeight: Math.max(240, height - (keyboard || insets.bottom) - insets.top - space(3)),
    }}>
      <View style={styles.filing}><EntryFiling scope="place" tagIds={tagIds} onChange={setTagIds} /></View>
      <ScreenHeader title="This stop" inSheet onBack={step ? () => setStep(step - 1) : close}
        right={<Text style={type.small}>{step + 1}/{names.length ? 6 : 5}</Text>} />
      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <AfterFiling filed={isFiled(state, tagIds, 'place')}>
          <Text style={type.h2} accessibilityRole="header">{question}</Text>
          {step === 2 ? (
            <View style={styles.choices}>
              {(['personal', 'professional', 'both'] as const).map((value) => (
                <Pressable key={value} accessibilityRole="radio" accessibilityLabel={value === 'both' ? 'Personal and professional visit' : `${value} visit`}
                  accessibilityState={{ selected: purpose === value }} onPress={() => setPurpose(value)}
                  style={[styles.choice, purpose === value && styles.chosen]}>
                  <Text style={type.small}>{value === 'both' ? 'Both' : value === 'personal' ? 'Personal' : 'Professional'}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <WordsRow key={step} value={answers[step]} answered={!!answers[step].trim()} label={label} placeholder={placeholder}
              onChange={(text) => setAnswers((current) => current.map((answer, index) => index === step ? text : answer))}
              multiline={step !== 0} advance={<ActionPill compact disabled={step === 0 && !answers[0].trim()} onPress={advance}
                accessibilityLabel={last ? 'Save location journal' : 'Next location question'} />} />
          )}
          {step === 4 && <Pressable accessibilityRole="button" accessibilityLabel="Nobody met here"
            onPress={() => { setAnswers((current) => current.map((answer, index) => index === 4 ? 'Nobody' : answer)); }} style={styles.choice}>
            <Text style={type.small}>Nobody</Text>
          </Pressable>}
          {step === 5 && names.length > 0 && state.reminders.followUpDays > 0 &&
            <Text style={styles.hint}>{names.join(' · ')} · Follow-up in {state.reminders.followUpDays} days</Text>}
        </AfterFiling>
      </ScrollView>
      <PillRow style={styles.footer}>
        <ActionPill kind="cancel" onPress={close} accessibilityLabel="Cancel location journal" />
        {step > 0 && step !== 4 && <Pressable accessibilityRole="button" accessibilityLabel="Skip location question"
          onPress={() => { Keyboard.dismiss(); if (last) save(); else setStep(step + 1); }} style={styles.choice}>
          <Text style={type.small}>Skip</Text>
        </Pressable>}
        {step === 2 && <ActionPill onPress={advance} accessibilityLabel="Next location question" />}
      </PillRow>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  filing: { paddingHorizontal: layout.pageGutter },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { padding: layout.pageGutter },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: layout.controlGap, marginTop: layout.sectionGap },
  choice: { alignSelf: 'flex-start', paddingHorizontal: space(3), paddingVertical: space(2), borderRadius: radius.full, ...hairline },
  chosen: { backgroundColor: color.primaryFixed, borderColor: color.primary },
  hint: { ...type.small, color: color.inkSoft, marginTop: layout.controlGap },
  footer: { paddingBottom: layout.sectionGap },
});
