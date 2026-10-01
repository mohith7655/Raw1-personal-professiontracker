import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color, font, hairline, type } from '../theme';

/** Everywhere the four tabs do not go. */
export type Destination =
  | 'timeline'
  | 'questions'
  | 'triggers'
  | 'templates'
  | 'library'
  | 'tags'
  | 'dial'
  | 'calendar'
  | 'sleep'
  | 'account';

/**
 * What the menu offers: the two places you decide what the app asks, and the
 * account behind them.
 *
 * Timeline, the month grid, sleep insights and the account are deliberately
 * absent. Timeline is a tab — a menu row pointing at a lit tab icon is a second
 * door into the room you are standing in. The account has its own control in
 * the top right of every screen, and a thing reachable from everywhere does not
 * also need a row here. The other two are reached from the places that raise
 * them: the calendar from the day header's icon, sleep insights from the
 * Personal horizon. A menu listing everywhere is a table of contents; this one
 * lists the places you decide what the app asks.
 *
 * Tags is absent for the same reason, and it is the newest of them. Making a
 * heading and a label is not deciding what the app asks — it is the vocabulary
 * the asking is filed in, and it is only ever wanted while you are filing
 * something. So it is reached from the screen that raises it: the ⋮ on
 * Questions, beside the questions being filed. `'tags'` stays in the union
 * above, because that is every screen the four tabs do not reach, not every
 * screen this list prints.
 */
export const DESTINATIONS: { key: Destination; label: string; hint: string }[] = [
  {
    key: 'triggers',
    label: 'Triggers',
    hint: 'The parts of your day, and the places a question can be raised at',
  },
  {
    key: 'questions',
    label: 'Questions',
    hint: 'Every question, every nudge, and when each one happens',
  },
  {
    key: 'templates',
    label: 'Templates',
    hint: 'Short interviews the app reads out, for capturing one thing properly',
  },
  {
    key: 'library',
    label: 'Library',
    hint: 'Your questions, templates and routines, and what everyone has shared',
  },
  {
    key: 'dial',
    label: 'Speak dial',
    hint: 'The seats you get for holding the microphone down',
  },
];

/**
 * The rows themselves, without the container.
 *
 * Both the dashboard and the hamburger sheet show this list, and they show it
 * on the same white ground — so the rows are one component rather than two
 * that happen to match today. Whoever adds the sixth screen adds it once.
 */
export function DestinationRows({ onSelect }: { onSelect: (destination: Destination) => void }) {
  return (
    <>
      {DESTINATIONS.map((item, i) => (
        <Pressable
          key={item.key}
          onPress={() => onSelect(item.key)}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.item,
            i > 0 && styles.divided,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.itemText}>
            <Text style={styles.label}>{item.label}</Text>
            <Text style={type.small}>{item.hint}</Text>
          </View>
          <Svg width={18} height={18} viewBox="0 0 24 24">
            <Path
              d="M9 5l7 7-7 7"
              stroke={color.inkFaint}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </Pressable>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 15 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  itemText: { flex: 1 },
  label: { ...type.body, fontFamily: font.semibold },
  pressed: { opacity: 0.6 },
});
