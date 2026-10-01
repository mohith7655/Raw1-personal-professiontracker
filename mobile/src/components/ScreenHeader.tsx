import React from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { isPullDown, isSwipeBack, pullsBack, pullsDown } from '../lib/pull';
import { color, hairline, layout, radius, space, type } from '../theme';
import { SheetPull } from './SheetPull';

type Props = {
  title: string;
  /**
   * Omitted when the screen is a tab rather than somewhere you were pushed to.
   * A back chevron with nowhere to go is a promise the shell cannot keep.
   */
  onBack?: () => void;
  /** Sleep Insights runs a longer title at a smaller size. */
  compact?: boolean;
  /** Optional trailing control, pinned to the right edge. */
  right?: React.ReactNode;
  /**
   * Something that shares the title's line and takes the room between the
   * title and `right` — the filing on a sheet that files, which the owner
   * wanted on the title's line rather than in a band above it.
   *
   * With it, the header goes back on a pull down only, not on a swipe right:
   * what sits here (a rail of tags) scrolls sideways, and a header that took
   * every rightward drag as "back" would close the sheet on anyone scrolling
   * the rail back to its start.
   */
  beside?: React.ReactNode;
  /**
   * Standing inside a sheet rather than at the top of the screen.
   *
   * The status-bar inset belongs to a header that is actually up there. A
   * sheet begins halfway down the phone, so adding it left a band of empty
   * white above the title as tall as the notch — the interview's run header
   * wore one on every phone with a cutout.
   */
  inSheet?: boolean;
};

/**
 * A line under the header's row, for what sits `beside` the title and does
 * not fit there.
 *
 * The filing on the interview's title line: a category fits beside a title,
 * its tags do not — a third of a phone held two of them and the rest ran off
 * the edge. The owner's call, 30 Sep: the tags go on the line below, the width
 * of the header. Wrapped in the picker's own column instead they stacked five
 * deep beside the title, and splitting the picker in two would have split the
 * one piece of state its tags share (adding, naming a new one). So the header
 * offers the line and the picker puts its tags on it — see `FilingPicker`'s
 * `tagsBelow`. Null anywhere outside a header's `beside`.
 */
export const HeaderBelow = React.createContext<((line: React.ReactNode) => void) | null>(null);

/** Sticky screen header: back chevron, left-aligned title, 1px rule. */
export function ScreenHeader({ title, onBack, compact, right, inSheet, beside }: Props) {
  const insets = useSafeAreaInsets();

  /**
   * Pulling the header down or swiping right goes back, the same as the chevron.
   *
   * The chevron stays and this is added beside it, not instead of it: a
   * gesture nobody has been told about is not a way out on its own, and the
   * top-left corner is a long reach on a tall phone. Two ways to the same
   * place, and the visible one still works.
   *
   * Claimed on move rather than on touch-down, so a tap still reaches whatever
   * it landed on — the chevron, the ⋮ menu, a calendar button.
   *
   * At the top of a conversation sheet the header is the sheet's handle
   * instead — see `SheetPull`: up fills the screen, down brings it back a
   * size, and down from its own size goes back as it always did.
   */
  const sheet = React.useContext(SheetPull);
  const swipes = !beside;
  const pull = React.useMemo(() => {
    if (sheet) return sheet.grab(onBack);
    if (!onBack) return null;

    const claims = (gesture: { dx: number; dy: number }) =>
      isPullDown(gesture) || (swipes && isSwipeBack(gesture));
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => claims(gesture),
      onMoveShouldSetPanResponderCapture: (_, gesture) => claims(gesture),
      // Once it is the gesture it stays the gesture: a drag begun over the
      // title otherwise hands the responder away the moment the platform
      // decides it might be selecting text.
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, gesture) => {
        if (swipes ? pullsBack(gesture) : pullsDown(gesture)) onBack();
      },
    });
  }, [sheet, onBack, swipes]);

  /** What `beside` put on the line under the row — see `HeaderBelow`. */
  const [below, setBelow] = React.useState<React.ReactNode>(null);

  const row = (
    <>
      {onBack ? (
        <Pressable onPress={onBack} hitSlop={14} accessibilityRole="button" accessibilityLabel="Back">
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Path d="M15 5l-7 7 7 7" stroke={color.ink} strokeWidth={1.25} fill="none" />
          </Svg>
        </Pressable>
      ) : null}
      <Text
        style={[compact ? type.h3 : type.h2, styles.title, !!beside && styles.titleBeside]}
        numberOfLines={1}
      >
        {title}
      </Text>
      {beside ? (
        <View style={styles.beside}>
          <HeaderBelow.Provider value={setBelow}>{beside}</HeaderBelow.Provider>
        </View>
      ) : null}
      {right ? <View style={[styles.right, !!beside && styles.rightBeside]}>{right}</View> : null}
    </>
  );

  return (
    <View
      {...(pull?.panHandlers ?? {})}
      accessibilityHint={
        sheet
          ? sheet.full
            ? 'Pull this header down to make the sheet smaller.'
            : 'Pull this header up to fill the screen, or down to go back.'
          : onBack
            ? 'Pull this header down to go back.'
            : undefined
      }
      style={[
        styles.header,
        compact && styles.compactHeader,
        !!beside && styles.stacked,
        { paddingTop: (inSheet ? 0 : insets.top) + (compact ? space(2) : layout.pageTop) },
      ]}
    >
      {beside ? (
        <>
          <View style={[styles.row, compact && styles.compactRow]}>{row}</View>
          {below ? <View style={styles.below}>{below}</View> : null}
        </>
      ) : (
        row
      )}
    </View>
  );
}

/** Trailing header control that opens the month view. */
export function CalendarButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel="Open calendar"
      style={styles.calendarBtn}
    >
      <Svg width={16} height={16} viewBox="0 0 24 24">
        <Path
          d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4"
          stroke={color.ink}
          strokeWidth={1.25}
          fill="none"
        />
      </Svg>
      <Text style={styles.calendarLabel}>Month</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: layout.pageGutter,
    paddingBottom: layout.pageTop,
    backgroundColor: color.surface,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  /** Interview runs keep the question and answer controls in view on a phone. */
  compactHeader: { gap: layout.controlGap, paddingBottom: layout.controlGap },
  /** With something beside the title: the row, then the line under it. */
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: space(1) },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  compactRow: { gap: 10 },
  /** The header's width, so a line of tags wraps across all of it. */
  below: { gap: space(2) },
  // Lets a long title give way to the trailing control rather than push it off.
  title: { flexShrink: 1 },
  /** Sharing the line: the title keeps its word, and gives up past a third. */
  titleBeside: { flexShrink: 0, maxWidth: '34%' },
  /** The room between the title and the trailing control, all of it. */
  beside: { flex: 1, minWidth: 0 },
  right: { marginLeft: 'auto', paddingLeft: 12 },
  rightBeside: { marginLeft: 0, paddingLeft: 0 },
  calendarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    borderRadius: radius.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  calendarLabel: { ...type.eyebrow, color: color.ink },
});
