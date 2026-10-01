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
 *
 * It floats over the page rather than standing above it, and leaves on a
 * downward read with the rest of the chrome — a name is worth a strip of a
 * small screen while you are deciding what to do, and worth none of it while
 * you are reading. Being out of the page's flow is what makes that possible:
 * sliding a bar that owns layout height either drags the page up with it or
 * leaves a blank band behind. Pages clear it with `headerInset` — see
 * `FloatingChrome`, which also carries it out and back — and `onHeight` is how
 * that figure is measured rather than assumed from the insets and the font.
 */
export function AppHeader({
  onMenu,
  onAccount,
  onHeight,
}: {
  onMenu: () => void;
  onAccount: () => void;
  onHeight: (height: number) => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[styles.bar, { paddingTop: insets.top + 8 }]}
      onLayout={(event) => onHeight(event.nativeEvent.layout.height)}
    >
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

      {/* The name, and what the app is for underneath it.
      
          RA1 is set in a black capsule rather than in the brand orange it
          wore: the mark is a badge, and a badge holds its own ground at any
          size and on any ground. LIFE stands beside it in the interface's own
          ink, and the line under the pair says what the whole thing is in
          service of. Read as one label by anything that speaks the screen
          aloud, which is why the accessible name is on the block rather than
          on any of the three parts. */}
      <View
        style={styles.wordmark}
        accessibilityRole="header"
        accessible
        accessibilityLabel="RA1 Life — Self Mastery"
      >
        <View style={styles.markRow}>
          <View style={styles.badge}>
            <Text style={styles.badgeText} numberOfLines={1}>
              RA1
            </Text>
          </View>
          <Text style={styles.name} numberOfLines={1}>
            LIFE
          </Text>
        </View>
        <Text style={styles.tagline} numberOfLines={1}>
          Self Mastery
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
    // Pinned to the top of the shell rather than being its first child, so the
    // page runs the full height of the viewport and passes underneath — see
    // the note on the component.
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    /**
     * White, like every other surface in the app.
     *
     * It was black — the one inverted surface, so the wordmark had something to
     * be white on — and it was the heaviest thing on every screen, a dark slab
     * over a light app that the eye landed on before the page. The mark keeps
     * its contrast by carrying its own black capsule instead. A hairline is the
     * edge now, where the colour change used to be.
     */
    backgroundColor: color.card,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  // Equal-width flanks keep the wordmark optically centred whatever sits beside
  // it — which now means sizing the left one to a right side carrying two.
  side: { width: 64 },
  right: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 12 },
  wordmark: { alignItems: 'center', gap: 2 },
  markRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  /** The badge: the mark's own ground, so it reads the same on any surface. */
  badge: {
    backgroundColor: color.ink,
    borderRadius: radius.md,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    ...type.h3,
    fontFamily: font.bold,
    fontSize: 15,
    letterSpacing: 0.4,
    color: color.onAccent,
  },
  name: { ...type.h3, fontFamily: font.semibold, fontSize: 15, letterSpacing: 1.6, color: color.ink },
  /** What the app is for, at the size of a caption — it is read once. */
  tagline: { ...type.small, fontSize: 10, letterSpacing: 0.6, color: color.inkFaint },
});
