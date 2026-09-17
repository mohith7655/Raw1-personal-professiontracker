import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { color, font, hairline, radius, type } from '../theme';

/**
 * The bar every screen wears: menu left, wordmark centred, account right.
 *
 * The wordmark is the app's name in its own colour, held steady across both
 * halves of the app. It used to take the current horizon's accent and so said
 * which half you were standing in; a name that changes colour is a weaker name
 * than that signal was worth, and the dashboards still differ by accent.
 *
 * Nothing here changes with the journal any more. The bell did, and it has
 * moved to the seat it shares with capture in the bottom bar — see `BottomNav`.
 * What is left is fixed on every screen, which is why this can render once and
 * never subscribe to anything.
 */
export function AppHeader({
  onMenu,
  onAccount,
}: {
  onMenu: () => void;
  onAccount: () => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingTop: insets.top + 8 }]}>
      <Pressable
        onPress={onMenu}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Switch horizon"
        style={styles.side}
      >
        <Svg width={22} height={22} viewBox="0 0 24 24">
          <Path
            d="M4 7h16M4 12h16M4 17h16"
            stroke={color.ink}
            strokeWidth={1.8}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      </Pressable>

      {/* Two faces, one word. RA1 is the app in its own voice — the same face
          the rest of the interface is set in — and Life is the part that is
          not an interface at all, so it gets a script and a lean. Read as one
          label by anything that speaks the screen aloud, which is why the
          accessible name is on the row rather than on either half. */}
      <View
        style={styles.wordmark}
        accessibilityRole="header"
        accessible
        accessibilityLabel="RA1 Life"
      >
        <Text style={styles.mark} numberOfLines={1}>
          RA1
        </Text>
        <Text style={styles.script} numberOfLines={1}>
          Life
        </Text>
      </View>

      {/* The bell has gone to the bar. What is waiting and the way to say
          something were a badge up here and a floating button down there, for
          one question — what now? They share a seat in the bottom bar now, and
          a count in two places is a count that will disagree. See `BottomNav`
          and `ActionHub`. */}
      <View style={[styles.side, styles.right]}>
        <Pressable
          onPress={onAccount}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Account"
        >
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Circle cx={12} cy={12} r={9} stroke={color.ink} strokeWidth={1.6} fill="none" />
            <Circle cx={12} cy={10} r={3.1} stroke={color.ink} strokeWidth={1.6} fill="none" />
            <Path
              d="M6.4 18.6a6 6 0 0 1 11.2 0"
              stroke={color.ink}
              strokeWidth={1.6}
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: color.card,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  // Equal-width flanks keep the wordmark optically centred whatever sits beside
  // it — which now means sizing the left one to a right side carrying two.
  side: { width: 64 },
  right: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 12 },
  wordmark: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  mark: { ...type.h3, fontFamily: font.bold, fontSize: 18, color: color.brand },
  script: {
    fontFamily: 'Script',
    fontSize: 23,
    color: color.brand,
    // Leaning right, and lifted to sit on the baseline it is rotated off.
    // A script face already carries its own slant, so this is a few degrees
    // rather than the tilt of a signature — enough to read as handwritten
    // beside the block letters, not so much that it reads as broken.
    transform: [{ rotate: '-9deg' }],
    marginBottom: 2,
    // Descenders on this face fall below the box Android gives it.
    includeFontPadding: false,
  },
});
