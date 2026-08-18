import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { color, hairline, radius, type } from '../theme';

/** The app's four places. Timeline and Health read across both horizons. */
export type Tab = 'timeline' | 'personal' | 'professional' | 'health';

/**
 * Chronology first.
 *
 * The month grid used to hold this slot, and it was the odd one out: every
 * other tab is something you read, and that one was somewhere you navigated.
 * It has not gone — it is on the dashboard's own list, which is where a place
 * you visit occasionally belongs. What replaced it is the timeline, which is
 * the same journal the other three tabs slice up, read end to end.
 */
export const TABS: { key: Tab; label: string }[] = [
  { key: 'timeline', label: 'Timeline' },
  { key: 'personal', label: 'Personal' },
  { key: 'professional', label: 'Professional' },
  { key: 'health', label: 'Health' },
];

/**
 * The bottom bar — a floating capsule rather than a full-width shelf.
 *
 * Detached from the edges on purpose. A bar welded to the bottom of the screen
 * reads as part of the chrome; one that floats above the page reads as a
 * control sitting on top of it, and the content scrolling visibly past its
 * sides is what tells you there is more page down there. The active tab takes a
 * filled pill around the icon and its label together, so the selected item is
 * one shape rather than an icon with a highlight behind it.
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
  style?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();

  return (
    // The outer view carries the safe-area gap; the capsule inside is what is
    // actually painted, so the bar floats clear of the gesture bar rather than
    // padding itself into a taller rectangle.
    <View
      style={[styles.dock, { paddingBottom: Math.max(insets.bottom, 8) + 14 }, style]}
      pointerEvents="box-none"
    >
      <View style={styles.bar}>
        {TABS.map(({ key, label }) => {
          const on = key === active;
          const tint = on ? '#ffffff' : color.navSurfaceIdle;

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
                <Text
                  style={[styles.label, { color: tint }, on && styles.labelOn]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Every tab glyph is drawn at this size. */
const ICON = 19;

function TabIcon({ tab, tint }: { tab: Tab; tint: string }) {
  const line = { stroke: tint, strokeWidth: 1.9, fill: 'none' } as const;

  if (tab === 'timeline') {
    // A line with events on it — the same figure the dashboard's check-in rail
    // draws, so the tab and the thing it opens are recognisably one idea.
    return (
      <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
        <Path d="M4 12h16" {...line} strokeLinecap="round" />
        <Circle cx={8} cy={12} r={2.4} {...line} />
        <Circle cx={16} cy={12} r={2.4} {...line} />
        <Path d="M8 5.5v4M16 14.5v4" {...line} strokeLinecap="round" />
      </Svg>
    );
  }

  if (tab === 'personal') {
    // A person and a pencil: this is the half of the app you write yourself.
    return (
      <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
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
      <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
        <Rect x={3} y={7} width={18} height={13} rx={2.4} {...line} />
        <Path d="M9 7V5.6A1.6 1.6 0 0 1 10.6 4h2.8A1.6 1.6 0 0 1 15 5.6V7" {...line} strokeLinecap="round" />
      </Svg>
    );
  }

  // A trace, not a heart: this screen is measurements, not affection.
  return (
    <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
      <Path
        d="M2.5 12h4L9 6.5l4 11 2.5-5.5h6"
        {...line}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** The active tab's indicator. Kept here because its radius derives from it. */
const PILL_H = 44;

const styles = StyleSheet.create({
  // Transparent, and box-none: this spans the width only to centre the capsule,
  // and must not swallow taps either side of it.
  dock: { alignItems: 'center', paddingHorizontal: 12 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 2,
    backgroundColor: color.navSurface,
    borderRadius: radius.full,
    paddingHorizontal: 5,
    paddingVertical: 5,
    // No hairline: the fill is the edge. A border on a dark capsule reads as a
    // seam rather than a boundary.
    shadowColor: '#0f172a',
    shadowOpacity: 0.26,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  tab: { alignItems: 'center', justifyContent: 'center' },
  /**
   * Icon over label, and every tab keeps its name.
   *
   * Hiding the idle labels saved width but cost the thing a tab bar is for:
   * four unlabelled glyphs are a puzzle, and the reference this is modelled on
   * labels all of them. The pill is sized to the widest word instead.
   */
  pill: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    height: PILL_H,
    minWidth: 64,
    paddingHorizontal: 6,
    // Half the height, not radius.full. A radius of 999 on a box this size
    // renders with square corners on the Android release build — the value is
    // dropped rather than clamped to the stadium it asks for — so the active
    // tab came out as a mint rectangle. Half the height is in range and means
    // the same thing.
    borderRadius: PILL_H / 2,
  },
  // The radius is repeated here so the paint and the shape always arrive
  // together, the way Card and the capture button already declare theirs.
  pillOn: { backgroundColor: color.navSurfacePill, borderRadius: PILL_H / 2 },
  label: { ...type.tab, fontSize: 10 },
  labelOn: { fontFamily: 'InterSemiBold' },
});
