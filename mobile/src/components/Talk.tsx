import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { color, font, hairline, lift, radius, type } from '../theme';
import { MicGlyph } from './MicGlyph';

/**
 * The shape of a conversation, wherever the app is having one.
 *
 * Two screens talk: the assistant, which improvises, and an interview, which
 * reads a template's questions in order. They were the same act drawn two
 * completely different ways — the assistant a column of bubbles under a big
 * microphone, the interview a single bordered card with the question inside it
 * and the answers stacked above in grey — so learning one taught you nothing
 * about the other, and the interview's card in particular said nothing about
 * what had already been asked or how much was left.
 *
 * One vocabulary now: a line for each thing said, a microphone that is the
 * page's main control, and a field under it for a room you cannot talk in.
 * Held here rather than copied, because two screens agreeing today is two
 * screens drifting by the next change.
 *
 * What is *not* here is what the two screens do not share. The assistant has a
 * slash menu, a row of kinds and the flows; an interview has one template's
 * questions and a way to stop early. Those stay where they belong.
 */

/** Who said a line, which is the whole of how it is drawn. */
export type Who = 'them' | 'you' | 'filed';

/**
 * One thing said, in the conversation it was said in.
 *
 * The app's own lines are plain, left, and the wider of the two; yours are in
 * the accent on the right, which is the arrangement every messaging app has
 * settled on and the one nobody has to be taught. `filed` is neither: it is a
 * receipt, and the app saying "added that" and the journal actually holding it
 * are two different claims.
 */
export function TalkLine({
  who,
  text,
  mark = 'Filed',
  onPress,
  label,
}: {
  who: Who;
  text: string;
  /** The word on a receipt, where "Filed" is not what happened. */
  mark?: string;
  /**
   * What pressing the line does, where it does anything.
   *
   * The interview hangs "read it out again" off its current question — the
   * commonest thing to want of a spoken run, because the phone was in a pocket
   * or somebody talked over it. On the line itself rather than a speaker badge
   * beside it: the line *is* the question, and a glyph next to it is a second
   * object to explain.
   */
  onPress?: () => void;
  label?: string;
}) {
  const body = (
    <>
      {who === 'filed' && <Text style={styles.filedMark}>{mark}</Text>}
      <Text
        style={[
          styles.text,
          who === 'you' && styles.mineText,
          who === 'filed' && styles.filedText,
        ]}
      >
        {text}
      </Text>
    </>
  );

  const shape = [styles.line, who === 'you' && styles.mine, who === 'filed' && styles.filed];

  return onPress ? (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label ?? text}
      style={({ pressed }) => [...shape, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  ) : (
    <View style={shape}>{body}</View>
  );
}

/**
 * The microphone, as the page's main control.
 *
 * Big, centred and in the accent, because talking is what these screens are
 * for: everything under it is the fallback for a room you cannot talk in. The
 * line beneath says what it is waiting on, which is the one thing a voice
 * cannot say about itself.
 */
export function TalkMic({
  label,
  hint,
  disabled,
  onPress,
}: {
  label: string;
  hint: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled }}
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.talk,
          disabled && styles.talkOff,
          pressed && styles.pressed,
        ]}
      >
        <MicGlyph size={30} tint={color.onAccent} />
      </Pressable>
      <Text style={styles.talkHint}>{hint}</Text>
    </>
  );
}

/**
 * The quiet room's way in: a line to type, and the button that sends it.
 *
 * Under the microphone rather than beside it — a field and a mic sharing a row
 * reads as typing with a voice accessory, which is exactly backwards on a
 * screen whose whole interaction is talking.
 */
export function TalkField({
  value,
  onChange,
  onSend,
  placeholder,
  label,
  send = 'Send',
}: {
  value: string;
  onChange: (next: string) => void;
  onSend: () => void;
  placeholder: string;
  label: string;
  send?: string;
}) {
  return (
    <View style={styles.typed}>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.inkFaint}
        onSubmitEditing={onSend}
        returnKeyType="send"
        accessibilityLabel={label}
        style={styles.input}
      />
      <Pressable
        onPress={onSend}
        accessibilityRole="button"
        accessibilityLabel={send}
        style={({ pressed }) => [styles.send, pressed && styles.pressed]}
      >
        <Text style={styles.sendText}>{send}</Text>
      </Pressable>
    </View>
  );
}

/**
 * The styles both screens are built from.
 *
 * Exported because the two have their own pieces to place between these — the
 * assistant's kinds and flows, the interview's way to stop early — and those
 * have to sit on the same ground as the rest of the footer rather than on a
 * second one that nearly matches.
 */
export const talk = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  body: { flex: 1 },
  bodyInner: { padding: 20, gap: 10 },
  thinking: { paddingVertical: 12, alignItems: 'flex-start' },
  foot: {
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 10,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
    backgroundColor: color.card,
  },
  /** A quiet word at the foot: why the voice is silent, or a way out. */
  aside: { ...type.small, fontSize: 11, color: color.inkFaint },
  quiet: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 16 },
  quietText: { ...type.small, fontFamily: font.semibold, color: color.inkSoft },
});

const styles = StyleSheet.create({
  /** The app's own lines: plain, left, and the wider of the two. */
  line: {
    alignSelf: 'flex-start',
    maxWidth: '88%',
    backgroundColor: color.card,
    borderRadius: radius.lg,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  mine: { alignSelf: 'flex-end', backgroundColor: color.primary, borderColor: color.primary },
  text: { ...type.body, color: color.ink },
  mineText: { color: color.card },
  filed: {
    alignSelf: 'stretch',
    maxWidth: '100%',
    backgroundColor: 'transparent',
    borderStyle: 'dashed',
    gap: 2,
  },
  filedMark: { ...type.small, fontSize: 10, fontFamily: font.bold, color: color.primaryInk },
  filedText: { ...type.small, color: color.inkSoft },

  talk: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.primary,
    ...lift.raised,
  },
  talkOff: { backgroundColor: color.inkFaint },
  talkHint: { ...type.small, fontSize: 11, color: color.inkFaint, alignSelf: 'center' },

  typed: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    ...type.body,
    color: color.ink,
  },
  send: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: radius.lg,
    backgroundColor: color.primary,
  },
  sendText: { ...type.small, fontFamily: font.semibold, color: color.card },

  pressed: { opacity: 0.7 },
});
