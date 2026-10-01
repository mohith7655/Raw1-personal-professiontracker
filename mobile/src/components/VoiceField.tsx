import React from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { openHash, putHash, startHash } from '../lib/hashtags';
import { joinDraft, joinLine } from '../voice';
import { color, hairline, radius, space } from '../theme';
import type { TagScope } from '../types';
import { HashGlyph } from './HashGlyph';
import { HashRail } from './HashRail';
import { MIC_TARGET, MicButton } from './MicButton';

/**
 * A text field with its microphone beside it, or inside it where it is a box.
 *
 * The owner's call: wherever a sentence can be typed, it can be said. The
 * microphone was on four of the app's forty-odd fields — the talking screens,
 * the composer, a night's note — so whether you could speak depended on which
 * screen you happened to be on, and the fields that asked for the most words
 * (a question's wording, an entry's memo) were the ones with no way to say
 * them.
 *
 * One component rather than a `MicButton` placed by hand beside each field, so
 * every microphone sits in the same place, at the same size, and lands its
 * words the same way: added after what is already typed, never over it — a
 * sentence break for prose (`multiline`), a space for a name. The field keeps
 * every prop and style it was given; the row is laid around it.
 *
 * Not for a number, a date, a time, an email or a password — those keep a
 * bare `TextInput`. Dictation mangles figures, and a password is not
 * something to say out loud.
 *
 * Given the record's filing (`tagging`), it also takes `#`: a row of labels
 * opens under it while a `#word` is being typed, and picking one writes it
 * into the words and files the record under it — see `HashRail`. A `#` button
 * beside the microphone puts the hash in at the caret, the owner's call
 * (1 Oct): a phone's keyboard keeps `#` a page away from the letters, so a
 * person was only ever tagged by whoever knew where to find it.
 *
 * `boxed` draws the field as a box with the microphone floating inside it,
 * in the corner where the typing ends — the owner's call (1 Oct), for every
 * field on every screen that is drawn as a box. A box drawn on the field
 * itself, as hosts did, left the microphone standing outside it, a control
 * that seemed to belong to nothing, and took its width off every box in the
 * column. `'compact'` is the same box at a dense form's size, for a row of
 * small fields — the branches of a question.
 */
export const VoiceField = React.forwardRef<
  TextInput,
  Omit<TextInputProps, 'value' | 'onChangeText'> & {
    value: string;
    onChangeText: (next: string) => void;
    /** What the microphone is called for a screen reader. */
    speakLabel?: string;
    /** Keep the shared growing-field behavior without rendering its own mic. */
    showMicrophone?: boolean;
    /** The row's own layout in its host — a margin, a flex. */
    rowStyle?: StyleProp<ViewStyle>;
    /**
     * A box with the microphone inside it: the host styles the words, the box
     * is this one's. A host that colours the box (a lit border) passes it as
     * `rowStyle`.
     */
    boxed?: boolean | 'compact';
    /**
     * Where the record files, as `EntryFiling` takes it. Given, `#` in the
     * words offers labels, and a label picked there goes on the filing.
     */
    tagging?: { tagIds: string[]; onChange: (ids: string[]) => void; scope?: TagScope };
  }
>(function VoiceField({
  value,
  onChangeText,
  speakLabel,
  showMicrophone = true,
  rowStyle,
  boxed = false,
  tagging,
  style,
  onContentSizeChange,
  scrollEnabled,
  onSelectionChange,
  onFocus,
  onBlur,
  ...field
}, ref) {
  const named = field.accessibilityLabel ?? field.placeholder;
  const input = React.useRef<TextInput | null>(null);
  const hold = (node: TextInput | null) => {
    input.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  };
  /**
   * Where the caret is, and whether it is in here at all — the `#word` that
   * matters is the one being typed. Unknown until the field reports it, which
   * is read as the end of the words.
   */
  const [caret, setCaret] = React.useState<number | null>(null);
  const [focused, setFocused] = React.useState(false);
  const hash =
    tagging && focused && field.editable !== false ? openHash(value, caret ?? value.length) : null;

  const canTag = !!tagging && field.editable !== false;
  /** Puts a `#` in at the caret, and the field and its labels open on it. */
  const startTag = () => {
    const put = startHash(value, caret ?? value.length);
    onChangeText(put.text);
    setCaret(put.caret);
    setFocused(true);
    input.current?.focus();
    // After the new words have landed, or the caret goes back to the old end.
    requestAnimationFrame(() => input.current?.setSelection?.(put.caret, put.caret));
  };

  const pick = (word: string, tagId?: string) => {
    if (!hash || !tagging) return;
    const put = putHash(value, hash, word);
    onChangeText(put.text);
    setCaret(put.caret);
    input.current?.setSelection?.(put.caret, put.caret);
    if (tagId && !tagging.tagIds.includes(tagId)) tagging.onChange([...tagging.tagIds, tagId]);
  };
  const { height: viewportHeight } = useWindowDimensions();
  const declared = StyleSheet.flatten(style) ?? {};
  const canGrow = !!field.multiline && declared.height == null;
  const minHeight =
    (typeof declared.minHeight === 'number' && declared.minHeight) || space(10);
  const viewportLimit = Math.round(viewportHeight * 0.5);
  const maxHeight = Math.max(
    minHeight,
    Math.min(
      viewportLimit,
      typeof declared.maxHeight === 'number' ? declared.maxHeight : viewportLimit,
    ),
  );
  const [contentHeight, setContentHeight] = React.useState(minHeight);

  React.useEffect(() => {
    if (!value) setContentHeight(minHeight);
  }, [minHeight, value]);

  const measure = (event: Parameters<NonNullable<TextInputProps['onContentSizeChange']>>[0]) => {
    onContentSizeChange?.(event);
    if (!canGrow) return;
    const measured = event.nativeEvent.contentSize.height;
    setContentHeight((current) => {
      const next = Math.min(maxHeight, Math.max(minHeight, measured));
      return Math.abs(current - next) < 1 ? current : next;
    });
  };

  /** The `#` and the microphone: how many, and the room they take on one line. */
  const tools = Number(canTag) + Number(showMicrophone);
  const toolsWidth = tools * MIC_TARGET + Math.max(0, tools - 1) * TOOL_GAP;

  const row = (
    <View
      style={[
        styles.row,
        field.multiline && styles.rowTall,
        boxed && styles.box,
        boxed === 'compact' && styles.boxCompact,
        !tagging && rowStyle,
      ]}
    >
      <TextInput
        ref={hold}
        value={value}
        onChangeText={onChangeText}
        {...field}
        onSelectionChange={(event) => {
          onSelectionChange?.(event);
          if (tagging) setCaret(event.nativeEvent.selection.end);
        }}
        onFocus={(event) => {
          onFocus?.(event);
          if (tagging) setFocused(true);
        }}
        onBlur={(event) => {
          onBlur?.(event);
          if (tagging) setFocused(false);
        }}
        onContentSizeChange={measure}
        scrollEnabled={scrollEnabled ?? (canGrow ? contentHeight >= maxHeight : undefined)}
        style={[
          style,
          styles.field,
          boxed && (boxed === 'compact' ? styles.inBoxCompact : styles.inBox),
          boxed && tools > 0 && (field.multiline ? styles.inBoxOverFoot : { paddingRight: toolsWidth + space(3) }),
          canGrow && { height: contentHeight },
        ]}
      />
      {tools > 0 && (
        <View
          style={[
            styles.tools,
            boxed && (field.multiline ? styles.toolsAtFoot : styles.toolsAtSide),
          ]}
        >
          {canTag && (
            <Pressable
              onPress={startTag}
              accessibilityRole="button"
              accessibilityLabel={named ? `Tag someone or something in ${named}` : 'Tag someone or something'}
              style={({ pressed }) => [styles.tool, pressed && styles.pressed]}
            >
              <HashGlyph tint={color.primaryInk} />
            </Pressable>
          )}
          {showMicrophone && (
            <MicButton
              iconOnly
              disabled={field.editable === false}
              label={speakLabel ?? (named ? `Say it: ${named}` : 'Say it out loud')}
              onText={(spoken) =>
                onChangeText(field.multiline ? joinDraft(value, spoken) : joinLine(value, spoken))
              }
            />
          )}
        </View>
      )}
    </View>
  );

  if (!tagging) return row;
  return (
    <View style={[styles.tagging, rowStyle]}>
      {row}
      {hash && (
        <HashRail query={hash.query} tagIds={tagging.tagIds} scope={tagging.scope} onPick={pick} />
      )}
    </View>
  );
});

/** Between the `#` and the microphone. */
const TOOL_GAP = space(1);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  /** The field's row, and the labels `#` offers under it. */
  tagging: { gap: space(1) },
  /** A box that grows keeps its microphone at the foot, where the typing ends. */
  rowTall: { alignItems: 'flex-end' },
  /** Whatever width the host gave the field, it now shares the row. */
  field: { flex: 1, minWidth: 0, alignSelf: 'auto', width: undefined },
  box: { ...hairline, borderRadius: radius.lg, backgroundColor: color.surface },
  inBox: { paddingHorizontal: space(4), paddingVertical: space(3.5) },
  boxCompact: { borderRadius: radius.md },
  /** As tall as the microphone inside it, and no taller. */
  inBoxCompact: { paddingHorizontal: space(3), paddingVertical: space(1.5), minHeight: MIC_TARGET },
  /**
   * A box of several lines keeps a strip at its foot for the `#` and the
   * microphone, so the words have the box's whole width and never run under
   * them.
   */
  inBoxOverFoot: { paddingBottom: MIC_TARGET + space(2) },
  tools: { flexDirection: 'row', alignItems: 'center', gap: TOOL_GAP },
  /** At the foot of a growing box, in the corner where the typing ends. */
  toolsAtFoot: { position: 'absolute', right: space(1.5), bottom: space(1) },
  /** One line: at the end of it, in the middle of the box's height. */
  toolsAtSide: { position: 'absolute', right: space(1.5), top: 0, bottom: 0 },
  /** The `#`, on the microphone's own target. */
  tool: {
    width: MIC_TARGET,
    height: MIC_TARGET,
    borderRadius: MIC_TARGET / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.75 },
});
