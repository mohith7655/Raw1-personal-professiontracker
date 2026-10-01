import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { color, font, hairline, lift, radius, type } from '../theme';

export type SpeedDialAction = {
  key: string;
  label: string;
  emoji?: string;
  icon?: string;
  color?: string;
  onPress: () => void;
};

function ActionIcon({ actionKey, emoji, icon }: { actionKey: string; emoji?: string; icon?: string }) {
  const size = 18;
  const strokeColor = color.onAccent;

  if (actionKey === 'question' || actionKey === 'add_question') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Circle cx="12" cy="12" r="10" />
        <Path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
        <Line x1="12" y1="17" x2="12.01" y2="17" />
      </Svg>
    );
  }
  // A question that branches, drawn as one: a trunk with a limb off it.
  if (actionKey === 'flow' || actionKey === 'detailed') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Line x1="6" y1="3" x2="6" y2="15" />
        <Circle cx="18" cy="6" r="3" />
        <Circle cx="6" cy="18" r="3" />
        <Path d="M18 9a9 9 0 0 1-9 9" />
      </Svg>
    );
  }
  if (actionKey === 'tags' || actionKey === 'category') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
        <Line x1="7" y1="7" x2="7.01" y2="7" />
      </Svg>
    );
  }
  if (actionKey === 'routine' || actionKey === 'routines' || actionKey === 'triggers') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M23 4v6h-6M1 20v-6h6" />
        <Path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
      </Svg>
    );
  }
  if (actionKey === 'place' || actionKey === 'places') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
        <Circle cx="12" cy="10" r="3" />
      </Svg>
    );
  }
  if (emoji) {
    return <Text style={styles.pillEmoji}>{emoji}</Text>;
  }
  if (icon) {
    return <Text style={styles.pillIcon}>{icon}</Text>;
  }
  return null;
}

export function SpeedDialFAB({
  actions,
  visible = true,
}: {
  actions: SpeedDialAction[];
  visible?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = React.useState(false);

  if (!visible || actions.length === 0) return null;

  const toggle = () => setOpen((prev) => !prev);

  const handleAction = (action: SpeedDialAction) => {
    setOpen(false);
    // Execute action on next tick so modal dismiss feels instant and non-blocking
    setTimeout(() => {
      action.onPress();
    }, 50);
  };

  return (
    <>
      {/* Floating Speed Dial Container */}
      <View
        style={[styles.fabPosition, { bottom: insets.bottom + 80 }]}
        pointerEvents="box-none"
      >
        <Pressable
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel={open ? 'Close add menu' : 'Open add menu'}
          accessibilityState={{ expanded: open }}
          style={({ pressed }) => [
            styles.fabButton,
            open && styles.fabButtonOpen,
            pressed && styles.pressed,
          ]}
        >
          <Svg width={22} height={22} viewBox="0 0 24 24">
            {open ? (
              <Path
                d="M18 6L6 18M6 6l12 12"
                stroke="#ffffff"
                strokeWidth={2.2}
                strokeLinecap="round"
              />
            ) : (
              <Path
                d="M12 5v14M5 12h14"
                stroke="#ffffff"
                strokeWidth={2.5}
                strokeLinecap="round"
              />
            )}
          </Svg>
        </Pressable>
      </View>

      {/* Speed Dial Menu Modal */}
      <Modal
        transparent
        visible={open}
        animationType="fade"
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
      >
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <View
            style={[styles.menuStack, { bottom: insets.bottom + 145 }]}
            pointerEvents="box-none"
          >
            {actions.map((act) => (
              <Pressable
                key={act.key}
                onPress={() => handleAction(act)}
                accessibilityRole="button"
                accessibilityLabel={act.label}
                style={({ pressed }) => [styles.pillCard, pressed && styles.pressed]}
              >
                <ActionIcon actionKey={act.key} emoji={act.emoji} icon={act.icon} />
                <Text style={styles.pillLabel}>{act.label}</Text>
              </Pressable>
            ))}
          </View>

          {/* Duplicated FAB button inside Modal so tap outside closes cleanly */}
          <View
            style={[styles.fabPosition, { bottom: insets.bottom + 80 }]}
            pointerEvents="none"
          >
            <View style={[styles.fabButton, styles.fabButtonOpen]}>
              <Svg width={22} height={22} viewBox="0 0 24 24">
                <Path
                  d="M18 6L6 18M6 6l12 12"
                  stroke="#ffffff"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                />
              </Svg>
            </View>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fabPosition: {
    position: 'absolute',
    right: 20,
    zIndex: 999,
  },
  fabButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: color.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...lift.float,
  },
  fabButtonOpen: {
    backgroundColor: color.inkSurface,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    position: 'relative',
  },
  menuStack: {
    position: 'absolute',
    right: 20,
    alignItems: 'flex-end',
    gap: 10,
  },
  pillCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: color.inkSurface,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: radius.full,
    ...lift.raised,
    borderWidth: hairline.borderWidth,
    borderColor: color.ink,
  },
  pillEmoji: {
    fontSize: 18,
  },
  pillIcon: {
    fontSize: 16,
  },
  pillLabel: {
    ...type.body,
    fontFamily: font.semibold,
    fontSize: 14,
    color: color.onAccent,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }],
  },
});
