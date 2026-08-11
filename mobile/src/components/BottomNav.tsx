import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
 * Which accent a tab wears when it is the active one.
 *
 * Personal is blue and professional is emerald, because that split is the
 * whole premise of the app. Health and Calendar span both horizons, so they
 * take the default blue rather than inventing a third colour for themselves.
 */
const TINT: Record<Tab, string> = {
  personal: color.primary,
  professional: color.secondary,
  health: color.primary,
  calendar: color.primary,
};

const FIXED: Record<Tab, string> = {
  personal: color.primaryFixed,
  professional: color.secondaryFixed,
  health: color.primaryFixed,
  calendar: color.primaryFixed,
};

export function BottomNav({
  active,
  onChange,
}: {
  active: Tab;
  onChange: (tab: Tab) => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {TABS.map(({ key, label }) => {
        const on = key === active;
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={label}
            style={styles.tab}
          >
            {/* The pill sits behind the icon only — a selected tab reads as a
                held position, and the label stays on the baseline either way. */}
            <View style={[styles.pill, on && { backgroundColor: FIXED[key] }]}>
              <TabIcon tab={key} color={on ? TINT[key] : color.inkFaint} />
            </View>
            <Text style={[type.tab, { color: on ? TINT[key] : color.inkFaint }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function TabIcon({ tab, color: stroke }: { tab: Tab; color: string }) {
  const common = { stroke, strokeWidth: 1.8, fill: 'none' } as const;

  if (tab === 'personal') {
    return (
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Circle cx={11} cy={8} r={3.6} {...common} />
        <Path d="M4.5 19.2c0-3.3 2.9-5.6 6.5-5.6 1.2 0 2.3.3 3.2.7" {...common} strokeLinecap="round" />
        <Path d="M15.5 19.5l4.6-4.6a1.4 1.4 0 0 0-2-2l-4.6 4.6v2h2z" {...common} strokeLinejoin="round" />
      </Svg>
    );
  }

  if (tab === 'professional') {
    return (
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Rect x={3} y={7.5} width={18} height={12.5} rx={2.2} {...common} />
        <Path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5" {...common} strokeLinecap="round" />
        <Path d="M3 12.5h18" {...common} />
      </Svg>
    );
  }

  if (tab === 'health') {
    return (
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Path
          d="M12 20s-7-4.4-7-9.2A4 4 0 0 1 12 8a4 4 0 0 1 7-1.2c0 4.8-7 13.2-7 13.2z"
          stroke={stroke}
          strokeWidth={1.8}
          strokeLinejoin="round"
          fill="none"
        />
      </Svg>
    );
  }

  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Rect x={3.5} y={5} width={17} height={15} rx={2.2} {...common} />
      <Path d="M3.5 9.5h17M8.5 3.5v3M15.5 3.5v3" {...common} strokeLinecap="round" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: color.card,
    borderTopWidth: hairline.borderWidth,
    borderTopColor: color.line,
    paddingTop: 8,
    paddingHorizontal: 4,
  },
  tab: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 2 },
  pill: {
    width: 60,
    height: 30,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
