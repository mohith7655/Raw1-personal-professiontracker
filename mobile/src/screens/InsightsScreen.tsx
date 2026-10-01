import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFloatingChromeScroll } from '../components/FloatingChrome';
import { color, layout, type } from '../theme';

/**
 * Insights — the fourth seat, deliberately empty.
 *
 * The seat exists before the page does, which is the wrong order and is worth
 * saying out loud rather than hiding: the dock needed its fourth tab settled
 * so the other three stop moving under the thumb every time this one lands.
 *
 * What it does not do is show a mock. A page of invented charts is the one
 * thing worse than an empty one here — every other number in this app was
 * measured or answered, and a placeholder trend would be the first that was
 * neither. So it says what it is and what will be on it, and nothing else.
 */
export function InsightsScreen() {
  const { onScroll, headerInset } = useFloatingChromeScroll();

  return (
    <ScrollView
      style={styles.scroll}
      /* Starts below the floating header and scrolls up under it — see
         `FloatingChrome`. */
      contentContainerStyle={[styles.content, { paddingTop: headerInset + layout.pageTop }]}
      showsVerticalScrollIndicator={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
    >
      <View style={styles.blank}>
        <Text style={type.h2}>Insights</Text>
        <Text style={styles.line}>
          Nothing here yet. This is where the weeks behind you will be read back — what your
          days have in common, and what changed.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: color.surface },
  // Top padding is set where the page is rendered — it carries the header.
  content: { paddingHorizontal: layout.pageGutter, paddingBottom: 120 },
  blank: { paddingTop: 48, gap: 6 },
  line: { ...type.body, color: color.inkSoft },
});
