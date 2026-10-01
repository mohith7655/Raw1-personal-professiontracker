import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { color, font, hairline, layout, radius, space, type } from '../theme';
import { ActionPill } from './ActionPill';
import { MicGlyph } from './MicGlyph';
import { StopGlyph } from './StopGlyph';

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
 * One row for both ways of answering: type it, say it, send it.
 *
 * The microphone used to be a 64-point accent circle above this, with "Tap to
 * talk" under it, on the argument that talking is what these screens are for
 * and a mic beside a field reads as an accessory to typing. The argument was
 * right about the priority and wrong about the cost: the circle and its
 * caption took a third of the screen on a phone, and what it pushed off was
 * the conversation — the questions and answers so far, which are the reason
 * you are looking at the page at all. A control you press once per turn does
 * not need to outrank the thing it is producing.
 *
 * So it is small, and it sits inside the line you would type, at its end —
 * the other way to fill that same line, the owner's call (1 Oct) — with the
 * send after it. Standing beside the line it read as a third control on the
 * row, competing with the send.
 *
 * The send is the tick every sheet ends on — an `ActionPill`. It was a blue
 * "Next" or "Send" box, the one button in these footers that still said its
 * job in a word; the word is on its label now, where a screen reader finds it.
 *
 * A footer with a row of its own under the field can end that row on the tick
 * instead (`tick={false}`), leaving the line alone with its microphone: the
 * interview's does, at the end of its deadline, task and place — the owner's
 * call, the way its filing card ends the same row on Save.
 */
export function TalkField({
  value,
  onChange,
  onSend,
  placeholder,
  label,
  send = 'Send',
  tick = true,
  onMic,
  micLabel,
  micDisabled,
  micStop,
  hint,
}: {
  value: string;
  onChange: (next: string) => void;
  /** The tick, and the keyboard's own send key, which stays when the tick is drawn elsewhere. */
  onSend: () => void;
  placeholder: string;
  label: string;
  /** What the tick does, for a screen reader — "Next", "Send". Not printed. */
  send?: string;
  /** Whether the tick ends this row. Off where the caller ends a row below it with one. */
  tick?: boolean;
  /** Opens the ear. Omitted on a screen with no voice to offer. */
  onMic?: () => void;
  micLabel?: string;
  /** Busy: the voice is reading, or the assistant is still thinking. */
  micDisabled?: boolean;
  /**
   * A turn is being listened to, and this button ends it.
   *
   * One control rather than two. The listener above this row used to carry its
   * own stop button, which meant a footer with a microphone on it and a second
   * square beside the waveform that did the other half of the same job — and
   * neither of them said which one the other was. The microphone that opened
   * the ear is the thing that closes it.
   */
  micStop?: boolean;
  /**
   * What the voice is doing, where that is worth a word.
   *
   * It was the caption under the big microphone. Kept because "Thinking…" and
   * "Reading it out…" are the two states a mic cannot report about itself, and
   * a screen that goes quiet with no explanation reads as broken. Idle needs
   * no line: the microphone is its own invitation.
   */
  hint?: string;
}) {
  return (
    <>
      {!!hint && <Text style={styles.talkHint}>{hint}</Text>}
      <View style={styles.typed}>
        {/* The microphone inside the bar, at its end — the owner's call
            (1 Oct): beside it, it read as a second control competing with
            the tick rather than as the other way to fill this one. */}
        <View style={styles.bar}>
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
          {onMic && (
            <Pressable
              onPress={onMic}
              disabled={micDisabled}
              accessibilityRole="button"
              accessibilityState={{ disabled: !!micDisabled }}
              accessibilityLabel={micLabel ?? 'Answer out loud'}
              style={({ pressed }) => [
                styles.mic,
                micDisabled && styles.micOff,
                micStop && styles.micLive,
                pressed && styles.pressed,
              ]}
            >
              {micStop ? (
                <StopGlyph size={17} tint={color.onAccent} />
              ) : (
                <MicGlyph size={17} tint={color.onAccent} weight={2} />
              )}
            </Pressable>
          )}
        </View>
        {tick && <ActionPill onPress={onSend} accessibilityLabel={send} />}
      </View>
    </>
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
  bodyInner: { padding: layout.pageGutter, gap: layout.controlGap },
  thinking: { paddingVertical: 12, alignItems: 'flex-start' },
  foot: {
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 8,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
    backgroundColor: color.card,
  },
  /** A quiet word at the foot: why the voice is silent, or a way out. */
  aside: { ...type.small, fontSize: 11, color: color.inkFaint },
  quiet: { alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 12 },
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

  /** What the voice is doing, on its own line above the row it belongs to. */
  talkHint: { ...type.small, fontSize: 11, color: color.inkFaint, alignSelf: 'center' },

  /**
   * The microphone, sized to the row rather than to the page.
   *
   * A circle beside the send's pill, and solid in the accent from the start
   * where the send is a wash until there is something to send: between two
   * verbs on one row, shape and colour are what say which one the screen is
   * really for. Square-ish to the field's height so the row reads as one
   * control rather than three stacked sizes.
   */
  mic: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.primary,
  },
  micOff: { backgroundColor: color.inkFaint },
  /** Listening: the same circle in the state colour, so stopping is one tap on
      the control that started it rather than a second button appearing. */
  micLive: { backgroundColor: color.overdue },

  typed: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  /** The field's box, with the microphone floating at its end. */
  bar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1),
    paddingLeft: space(3),
    paddingRight: space(1),
    paddingVertical: space(1),
    ...hairline,
    borderRadius: radius.lg,
    backgroundColor: color.surface,
  },
  input: { ...type.body, flex: 1, minWidth: 0, paddingVertical: space(1), color: color.ink },
  pressed: { opacity: 0.7 },
});
