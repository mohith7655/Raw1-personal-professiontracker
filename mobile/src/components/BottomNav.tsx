import React from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { color, hairline, radius, type } from '../theme';

/** The app's four places. Health and Calendar read across both horizons. */
export type Tab = 'personal' | 'professional' | 'health' | 'calendar';

export const TABS: { key: Tab; label: string }[] = [
  { key: 'personal', label: 'Personal' },
  { key: 'professional', label: 'Professional' },
  { key: 'health', label: 'Health' },
  { key: 'calendar', label: 'Calendar' },
];

/**
 * The bottom bar.
 *
 * One active tone for all four tabs rather than the horizon accents used above
 * it: this bar is the one element present on every screen, and a colour that
 * changed underfoot would make the most fixed thing on screen the least
 * predictable. Idle tabs are dark, not grey — they are destinations, and a
 * faded tab reads as a disabled one.
 */
export function BottomNav({
  active,
  onChange,
  style,
}: {
  active: Tab;
  onChange: (tab: Tab) => void;
  /** The caller pins this to the bottom of the viewport. */
  style?: ViewStyle;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }, style]}>
      {TABS.map(({ key, label }) => {
        const on = key === active;
        const tint = on ? color.navActive : color.navIdle;

        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={label}
            style={styles.tab}
          >
            {/* The pill sits behind the icon only, so the label keeps its
                baseline whether or not the tab is the active one.

                collapsable={false} is load-bearing. An inactive tab's pill is a
                box with size and no paint, which Android is free to flatten
                away into its parent; the tab that later becomes active then had
                its corners applied to a view that no longer existed, and the
                indicator rendered as a mint rectangle. Pinning the view keeps
                it a real one for the whole of its life. */}
            <View collapsable={false} style={[styles.pill, on && styles.pillOn]}>
              <TabIcon tab={key} tint={tint} />
            </View>
            <Text style={[styles.label, { color: tint }, on && styles.labelOn]} numberOfLines={1}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function TabIcon({ tab, tint }: { tab: Tab; tint: string }) {
  const line = { stroke: tint, strokeWidth: 1.8, fill: 'none' } as const;

  if (tab === 'personal') {
    // A person and a pencil: this is the half of the app you write yourself.
    return (
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Circle cx={10.5} cy={7.5} r={3.5} {...line} />
        <Path
          d="M4 19.5c0-3.2 2.9-5.5 6.5-5.5 1 0 1.9.2 2.7.5"
          {...line}
          strokeLinecap="round"
        />
        <Path
          d="M14.8 20.2l4.8-4.8a1.45 1.45 0 0 0-2.05-2.05l-4.8 4.8v2.05h2.05z"
          {...line}
          strokeLinejoin="round"
        />
      </Svg>
    );
  }

  if (tab === 'professional') {
    return (
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Rect x={3} y={7} width={18} height={13} rx={2.4} {...line} />
        <Path d="M9 7V5.6A1.6 1.6 0 0 1 10.6 4h2.8A1.6 1.6 0 0 1 15 5.6V7" {...line} strokeLinecap="round" />
      </Svg>
    );
  }

  if (tab === 'health') {
    // A trace, not a heart: this screen is measurements, not affection.
    return (
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Path
          d="M2.5 12h4L9 6.5l4 11 2.5-5.5h6"
          {...line}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }

  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Rect x={3.5} y={5} width={17} height={15.5} rx={2.4} {...line} />
      <Path d="M3.5 9.5h17M8.5 3.2v3.4M15.5 3.2v3.4" {...line} strokeLinecap="round" />
    </Svg>
  );
}

/** The active tab's indicator. Kept here because its radius derives from it. */
const PILL_W = 62;
const PILL_H = 32;

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: color.card,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
    paddingTop: 8,
    paddingHorizontal: 4,
  },
  tab: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 2 },
  pill: {
    width: PILL_W,
    height: PILL_H,
    // Half the height, not radius.full. A radius of 999 on a box this size
    // renders with square corners on the Android release build — the value is
    // dropped rather than clamped to the stadium it asks for — so the active
    // tab came out as a mint rectangle. Half the height is in range, means the
    // same thing, and is what the reference nav actually shows.
    borderRadius: PILL_H / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The radius is repeated here so the paint and the shape always arrive
  // together, the way Card and the capture button already declare theirs.
  pillOn: { backgroundColor: color.navActiveFixed, borderRadius: PILL_H / 2 },
  label: { ...type.tab, fontSize: 11.5 },
  labelOn: { fontFamily: 'InterSemiBold' },
});
