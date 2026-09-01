import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, font, navBar, navPill, navTint, radius, type } from '../theme';

export type Segment<T extends string> = {
  key: T;
  label: string;
  /**
   * Shown as a badge above the label, in the slot the root bar gives its icon.
   */
  count?: number;
  /**
   * Optional icon glyph, drawn beside the count on the tab's top line.
   */
  icon?: string;
};

/**
 * A screen's own sub-views, in the bar at the bottom of the screen.
 *
 * The same object as the root `BottomNav` — dark capsule, floated clear of the
 * edge, one filled pill around the selected tab — because it lands in the same
 * place on the screen and is pressed the same way. It was a white bar with a
 * blue active tab, which made the bottom of the app change identity depending
 * on how deep you had navigated: two bars in one slot, in two colours, doing
 * one job. Everything structural here comes from the shared `nav*` tokens, so
 * the two cannot drift apart again.
 *
 * The count sits *above* the label rather than after it. Beside the word it
 * competed with the label for the same line and pushed every tab to a
 * different width; above it, it takes the slot the root bar uses for its icon,
 * the tabs stay aligned, and the number reads as the tab's value rather than
 * as a suffix to its name.
 */
export function SegmentedTabs<T extends string>({
  tabs,
  value,
  onChange,
  variant = 'floating',
}: {
  tabs: Segment<T>[];
  value: T;
  onChange: (key: T) => void;
  /**
   * `inline` drops the shadow for a bar placed inside the page rather than
   * floating over it. The tone does not change — only whether it lifts.
   */
  variant?: 'floating' | 'inline';
}) {
  return (
    <View
      style={[styles.bar, variant === 'inline' && styles.barInline]}
      accessibilityRole="tablist"
    >
      {tabs.map((tab) => {
        const on = tab.key === value;
        const tint = navTint(on);
        // Read out as one phrase — "Routines, 2" — rather than leaving the
        // badge to be announced as a stray number after the tab's name.
        const label = tab.count === undefined ? tab.label : `${tab.label}, ${tab.count}`;

        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={label}
            style={styles.tab}
          >
            {/* collapsable={false} for the same reason the root bar pins its
                pill: an idle pill is a box with size and no paint, which
                Android may flatten into its parent, and the tab that becomes
                active later then applies its corners to a view that is no
                longer there — the indicator renders as a rectangle. */}
            <View collapsable={false} style={[styles.pill, on && styles.pillOn]}>
              <View style={styles.top}>
                {tab.icon ? <Text style={styles.icon}>{tab.icon}</Text> : null}
                {tab.count !== undefined && (
                  <View style={[styles.badge, on && styles.badgeOn]}>
                    <Text style={[styles.badgeText, { color: tint }]}>{tab.count}</Text>
                  </View>
                )}
              </View>
              <Text
                style={[styles.label, { color: tint }, on && styles.labelOn]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: navBar,
  // Shadow off, ground kept: an inline bar sits on the page rather than over
  // it, so it should not cast onto what it is part of.
  barInline: { shadowOpacity: 0, elevation: 0 },
  tab: { alignItems: 'center', justifyContent: 'center' },
  pill: navPill,
  pillOn: {
    backgroundColor: color.navSurfacePill,
    // Repeated with the paint so a fill never arrives without its shape.
    borderRadius: navPill.borderRadius,
  },
  /** The icon-and-count line, holding the label's baseline steady beneath it. */
  top: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 16 },
  icon: { fontSize: 12 },
  /**
   * A ring rather than a filled chip. On a dark bar a solid badge is a second
   * pill inside the pill; an outline reads as a count on the tab.
   */
  badge: {
    minWidth: 18,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: color.navSurfaceIdle,
  },
  badgeOn: { backgroundColor: 'rgba(255,255,255,0.18)', borderColor: 'transparent' },
  badgeText: { fontSize: 10, lineHeight: 13, fontFamily: font.bold },
  label: { ...type.tab, fontSize: 10 },
  labelOn: { fontFamily: font.semibold },
});
