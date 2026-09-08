import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { inbox } from '../lib/inbox';
import { useStore } from '../store';
import { color, font, hairline, radius, type } from '../theme';

/**
 * The bar every screen wears: menu left, wordmark centred, account right.
 *
 * The wordmark is the app's name in its own colour, held steady across both
 * halves of the app. It used to take the current horizon's accent and so said
 * which half you were standing in; a name that changes colour is a weaker name
 * than that signal was worth, and the dashboards still differ by accent.
 *
 * The bell is the one thing here that changes with the journal. It sits in the
 * bar rather than on a dashboard because what is unanswered is not the
 * business of any one screen — see `inbox`.
 */
export function AppHeader({
  onMenu,
  onAccount,
  onNotifications,
}: {
  onMenu: () => void;
  onAccount: () => void;
  onNotifications: () => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  // Recomputed only when the journal changes, which is what makes it safe to
  // run in a component that is mounted for the whole life of the app.
  const waiting = React.useMemo(() => inbox(state).length, [state]);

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

      <View style={[styles.side, styles.right]}>
        <Pressable
          onPress={onNotifications}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={
            waiting === 0 ? 'Notifications' : `Notifications, ${waiting} not answered`
          }
          style={styles.bell}
        >
          <Svg width={21} height={21} viewBox="0 0 24 24">
            <Path
              d="M12 4a5.5 5.5 0 0 0-5.5 5.5c0 3.6-1.2 4.9-1.7 5.4a.6.6 0 0 0 .43 1.02h13.54a.6.6 0 0 0 .43-1.02c-.5-.5-1.7-1.8-1.7-5.4A5.5 5.5 0 0 0 12 4z"
              stroke={color.ink}
              strokeWidth={1.6}
              strokeLinejoin="round"
              fill="none"
            />
            <Path
              d="M10.1 18.6a2 2 0 0 0 3.8 0"
              stroke={color.ink}
              strokeWidth={1.6}
              strokeLinecap="round"
              fill="none"
            />
          </Svg>

          {/* A count, not a dot: "something is waiting" and "nine things are
              waiting" are different sentences, and only one of them gets
              acted on. Past nine it stops counting — the exact size of a
              backlog that big is the sheet's job, not the bar's. */}
          {waiting > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{waiting > 9 ? '9+' : waiting}</Text>
            </View>
          ) : null}
        </Pressable>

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
  bell: { position: 'relative' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -5,
    minWidth: 15,
    height: 15,
    paddingHorizontal: 3,
    borderRadius: radius.full,
    backgroundColor: color.overdue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: font.bold,
    fontSize: 9,
    lineHeight: 11,
    color: color.onAccent,
    includeFontPadding: false,
  },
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
