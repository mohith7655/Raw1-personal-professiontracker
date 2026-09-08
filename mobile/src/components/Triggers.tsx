import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { triggerLines } from '../lib/triggers';
import { useStore } from '../store';
import { color, font, hairline, type } from '../theme';
import { ThreeDotsMenu } from './ThreeDotsMenu';
import { Card } from './ui';

/**
 * The dashboard's list of what raises questions, and when.
 *
 * The two kinds are deliberately in one list rather than split by heading. From
 * the reading side they are the same thing — something happens, the app asks —
 * and the difference between a clock and a doorway is a detail of how, which
 * the line itself already says.
 */
export function Triggers({ onManage }: { onManage: () => void }) {
  const state = useStore();
  const lines = triggerLines(state);

  return (
    <>
      <View style={styles.head}>
        <Text style={type.eyebrow}>Triggers</Text>
        <ThreeDotsMenu
          size="sm"
          label="Trigger options"
          items={[
            {
              key: 'manage',
              label: lines.length === 0 ? 'Set a trigger up' : 'Manage triggers',
              emoji: '⚡',
              onPress: onManage,
            },
          ]}
        />
      </View>

      {lines.length === 0 ? (
        <Card style={styles.empty}>
          <Text style={type.small}>
            Nothing set up. A trigger asks a set of your questions at a time, or when you get
            somewhere — twenty minutes after you reach the gym, say.
          </Text>
        </Card>
      ) : (
        <Card style={styles.card}>
          {lines.map((line, i) => (
            <Pressable
              key={line.trigger.id}
              onPress={onManage}
              accessibilityRole="button"
              accessibilityLabel={`${line.trigger.label}. ${line.when}. ${line.count} questions.`}
              style={({ pressed }) => [styles.row, i > 0 && styles.divided, pressed && styles.pressed]}
            >
              {line.trigger.when.kind === 'time' ? <ClockIcon /> : <PinIcon />}
              <View style={styles.text}>
                <Text
                  style={[styles.label, !line.trigger.enabled && styles.off]}
                  numberOfLines={1}
                >
                  {line.trigger.label}
                </Text>
                <Text style={[type.small, line.broken && styles.broken]} numberOfLines={1}>
                  {line.broken ? 'Its questions are gone' : line.when}
                </Text>
              </View>
              <Text style={styles.count}>
                {line.count} {line.count === 1 ? 'question' : 'questions'}
              </Text>
            </Pressable>
          ))}
        </Card>
      )}
    </>
  );
}

const ClockIcon = () => (
  <Svg width={16} height={16} viewBox="0 0 24 24">
    <Circle cx={12} cy={12} r={9} stroke={color.primary} strokeWidth={1.9} fill="none" />
    <Path d="M12 7v5.2l3.2 2" stroke={color.primary} strokeWidth={1.9} strokeLinecap="round" fill="none" />
  </Svg>
);

const PinIcon = () => (
  <Svg width={16} height={16} viewBox="0 0 24 24">
    <Path
      d="M12 21s6.5-6.1 6.5-10.5a6.5 6.5 0 1 0-13 0C5.5 14.9 12 21 12 21z"
      stroke={color.secondary}
      strokeWidth={1.9}
      strokeLinejoin="round"
      fill="none"
    />
    <Circle cx={12} cy={10.3} r={2.3} stroke={color.secondary} strokeWidth={1.9} fill="none" />
  </Svg>
);

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  empty: { padding: 14 },
  card: { paddingHorizontal: 14, paddingVertical: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13 },
  divided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  text: { flex: 1 },
  label: { ...type.body, fontFamily: font.semibold },
  off: { color: color.inkFaint },
  broken: { color: color.warn },
  count: { ...type.small, fontSize: 12 },
  pressed: { opacity: 0.6 },
});
