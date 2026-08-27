import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, font, hairline, radius, type } from '../theme';

export type Segment<T extends string> = {
  key: T;
  label: string;
  /**
   * Shown in brackets after the label.
   *
   * Optional because not every tab holds a countable list — a page of settings
   * is not "Reminders (2)", and a number there would be inviting the reader to
   * work out what it was counting.
   */
  count?: number;
};

/**
 * The row of tabs that splits a screen into two or three whole pages.
 *
 * Used where a screen holds several lists that are each worth arriving at
 * directly — the triggers, the routines and the places; your questions, the
 * app's own and the reminder settings. The alternative these replaced was one
 * long scroll of collapsed sections, where the third thing on the page was
 * reachable only by scrolling past the first two every time.
 *
 * Lives here rather than in either screen because two screens drawing the same
 * control from two copies of the same styles is how the copies stop matching.
 *
 * Generic over the key so the caller's state stays a union of its own tab
 * names, not a bare string: a tab renamed on one side and not the other is
 * then a build error rather than a page that renders nothing.
 */
export function SegmentedTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: Segment<T>[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <View style={styles.container} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const on = tab.key === value;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.tab, on && styles.tabOn]}
          >
            <Text style={[styles.text, on && styles.textOn]} numberOfLines={1}>
              {tab.count === undefined ? tab.label : `${tab.label} (${tab.count})`}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: color.card,
    borderRadius: radius.xl,
    padding: 4,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    borderRadius: radius.lg,
  },
  tabOn: { backgroundColor: color.primaryFixed },
  text: { ...type.small, fontSize: 13, fontFamily: font.medium, color: color.inkSoft },
  textOn: { fontFamily: font.semibold, color: color.primaryInk },
});
