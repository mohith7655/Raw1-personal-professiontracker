import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { inbox } from '../lib/inbox';
import { useStore } from '../store';
import { color, font, navBar, navDockPadding, navPill, navTint, radius, type } from '../theme';
import { MicGlyph } from './MicGlyph';

/** The app's four places. Timeline reads across both horizons. */
export type Tab = 'timeline' | 'personal' | 'professional' | 'insights';

export const TABS: { key: Tab; label: string }[] = [
  { key: 'timeline', label: 'Timeline' },
  { key: 'personal', label: 'Personal' },
  { key: 'professional', label: 'Professional' },
  { key: 'insights', label: 'Insights' },
];

/**
 * The compact floating dock, with capture at its physical centre.
 */
export function BottomNav({
  active,
  onChange,
  onVoice,
  onFlows,
  style,
}: {
  active: Tab;
  onChange: (tab: Tab) => void;
  /** Opens everything still waiting to be answered. */
  onVoice?: () => void;
  /** Held: opens the complete capture dial. */
  onFlows: () => void;
  /** The caller pins this to the bottom of the viewport. */
  style?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const waiting = React.useMemo(() => inbox(state).length, [state]);
  return (
    <View
      style={[styles.dock, { paddingBottom: navDockPadding(insets.bottom) }, style]}
      pointerEvents="box-none"
    >
      <View style={styles.bar} accessibilityRole="tablist">
        {TABS.slice(0, 2).map(({ key, label }) => (
          <TabSeat
            key={key}
            tab={key}
            label={label}
            active={key === active}
            onPress={() => onChange(key)}
          />
        ))}

        <Pressable
          onPress={() => (onVoice ? onVoice() : onFlows())}
          onLongPress={onFlows}
          delayLongPress={260}
          accessibilityRole="button"
          accessibilityLabel={
            waiting > 0 ? `Show ${waiting} pending questions` : 'Show pending questions'
          }
          accessibilityHint="Hold for the full voice capture menu"
          style={styles.micSeat}
        >
          <View style={styles.micAction}>
            <MicGlyph size={22} tint={color.onAccent} weight={2.1} />
            {waiting > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{waiting > 9 ? '9+' : waiting}</Text>
              </View>
            )}
          </View>
        </Pressable>

        {/* The two seats on the far side of the mic. Insights sits outermost
            because it is the one you visit rather than live in: the day's two
            horizons stay either side of capture, where the thumb already
            knows to find them. */}
        {TABS.slice(2).map(({ key, label }) => (
          <TabSeat
            key={key}
            tab={key}
            label={label}
            active={key === active}
            onPress={() => onChange(key)}
          />
        ))}

      </View>
    </View>
  );
}

function TabSeat({
  tab,
  label,
  accessibilityLabel = label,
  active,
  onPress,
}: {
  tab: Tab;
  label: string;
  accessibilityLabel?: string;
  active: boolean;
  onPress: () => void;
}) {
  const tint = navTint(active);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel}
      style={styles.tab}
    >
      <View collapsable={false} style={[styles.pill, active && styles.pillOn]}>
        <TabIcon tab={tab} tint={tint} />
        <Text style={[styles.label, { color: tint }, active && styles.labelOn]} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const ICON = 19;

/**
 * The four seats: a clock, a person, a case, three bars.
 *
 * They were drawn here by hand before — a rail with two stations for the
 * timeline, and a person with a pencil for Personal — and each one had to be
 * read twice to be understood at 19 pixels. These are the plainest glyph for
 * each word, on the geometry the design uses (lucide's `clock`, `user`,
 * `briefcase` and `bar-chart-2`), so the dock reads as one family with
 * `MicGlyph` between them rather than five separate hands.
 *
 * Kept as paths rather than an icon dependency: five glyphs are cheaper than a
 * package, and the stroke weight has to match `MicGlyph`'s, which is drawn the
 * same way.
 */
function TabIcon({ tab, tint }: { tab: Tab; tint: string }) {
  const line = { stroke: tint, strokeWidth: 1.9, fill: 'none' } as const;

  if (tab === 'timeline') {
    return (
      <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={9} {...line} />
        <Path d="M12 6.8V12l3.6 1.8" {...line} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }

  if (tab === 'personal') {
    return (
      <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
        <Circle cx={12} cy={7.5} r={3.8} {...line} />
        <Path d="M19 20.5v-1.7a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v1.7" {...line} strokeLinecap="round" />
      </Svg>
    );
  }

  if (tab === 'professional') {
    return (
      <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
        <Rect x={2.8} y={7} width={18.4} height={13.2} rx={2.4} {...line} />
        <Path d="M16 20.2V5.6A1.6 1.6 0 0 0 14.4 4H9.6A1.6 1.6 0 0 0 8 5.6v14.6" {...line} strokeLinecap="round" />
      </Svg>
    );
  }

  return (
    <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
      <Path d="M6 20.2V14M12 20.2V4.4M18 20.2v-9.4" {...line} strokeLinecap="round" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  dock: { alignItems: 'center', paddingHorizontal: 12 },
  bar: { ...navBar, gap: 0 },
  tab: { alignItems: 'center', justifyContent: 'center' },
  pill: navPill,
  pillOn: { backgroundColor: color.navSurfacePill, borderRadius: navPill.borderRadius },
  label: { ...type.tab, fontSize: 10 },
  labelOn: { fontFamily: font.semibold },
  micSeat: { width: 44, alignItems: 'center', justifyContent: 'center' },
  micAction: {
    width: 42,
    height: 42,
    borderRadius: radius.full,
    backgroundColor: color.primaryStrong,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ translateY: -8 }],
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: radius.full,
    backgroundColor: color.overdue,
    borderWidth: 1.5,
    borderColor: color.navSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { ...type.tab, fontSize: 9, lineHeight: 11, color: color.onAccent, fontFamily: font.bold },
});
