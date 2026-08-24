import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { color, hairline, type } from '../theme';

/**
 * The bar every screen wears: menu left, wordmark centred, account right.
 *
 * The wordmark is the app's name in its own colour, held steady across both
 * halves of the app. It used to take the current horizon's accent and so said
 * which half you were standing in; a name that changes colour is a weaker name
 * than that signal was worth, and the dashboards still differ by accent.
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

      <Text
        style={styles.wordmark}
        accessibilityRole="header"
        numberOfLines={1}
      >
        RA1 LIFE
      </Text>

      <Pressable
        onPress={onAccount}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Account"
        style={[styles.side, styles.right]}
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
  // Equal-width flanks keep the wordmark optically centred whatever sits beside it.
  side: { width: 40 },
  right: { alignItems: 'flex-end' },
  wordmark: { ...type.h3, fontFamily: 'InterBold', fontSize: 18, color: color.brand },
});
