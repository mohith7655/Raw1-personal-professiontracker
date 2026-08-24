import React from 'react';
import { Pressable, StyleSheet, Platform, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { accentOf, color, radius, type Accent } from '../theme';

/**
 * The way in, on every screen.
 *
 * Speaking is the primary input, so it is the only control that floats — it
 * takes the current horizon's accent and stays in the same corner throughout,
 * which is what lets a thought be captured without first finding the right page.
 */
export function VoiceFab({
  onPress,
  onLongPress,
  accent = 'primary',
}: {
  onPress: () => void;
  /** Held: every kind of entry, on an arc — see `CaptureDial`. */
  onLongPress?: () => void;
  accent?: Accent;
}) {
  const insets = useSafeAreaInsets();
  const tone = accentOf(accent);

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={260}
      accessibilityRole="button"
      accessibilityLabel="Capture by voice"
      accessibilityHint="Hold for every kind of entry"
      style={({ pressed }) => [
        styles.fab,
        WEB_PIN,
        { backgroundColor: tone.base, bottom: 20 + Math.max(insets.bottom, 10) + 62 },
        pressed && styles.pressed,
      ]}
    >
      <Svg width={26} height={26} viewBox="0 0 24 24">
        <Rect
          x={9}
          y={3}
          width={6}
          height={11}
          rx={3}
          fill="none"
          stroke={color.onAccent}
          strokeWidth={1.9}
        />
        <Path
          d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"
          fill="none"
          stroke={color.onAccent}
          strokeWidth={1.9}
          strokeLinecap="round"
        />
      </Svg>
    </Pressable>
  );
}

/**
 * Measured against the viewport rather than the app root, on web.
 *
 * Same reason as the tab bar it sits above: `absolute` anchors to the root
 * view, and a root that ends up taller than the window carries anything pinned
 * to its bottom edge off the bottom of the screen. There is no scrolling to it
 * either, because Expo's reset hides body overflow.
 */
const WEB_PIN: ViewStyle | null =
  Platform.OS === 'web' ? ({ position: 'fixed' } as unknown as ViewStyle) : null;

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 18,
    width: 58,
    height: 58,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    // The one raised surface in the system, so it reads as floating over the
    // scroll rather than pinned into it.
    shadowColor: '#0f172a',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  pressed: { opacity: 0.85 },
});
