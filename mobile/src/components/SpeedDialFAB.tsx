import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { color, font, hairline, radius, type } from '../theme';

export type SpeedDialAction = {
  key: string;
  label: string;
  emoji?: string;
  icon?: string;
  color?: string;
  onPress: () => void;
};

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
                {act.emoji ? (
                  <Text style={styles.pillEmoji}>{act.emoji}</Text>
                ) : act.icon ? (
                  <Text style={styles.pillIcon}>{act.icon}</Text>
                ) : null}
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
    backgroundColor: '#2563eb',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 8,
  },
  fabButtonOpen: {
    backgroundColor: '#1e293b',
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
    backgroundColor: '#1e293b',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: radius.full,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 6,
    borderWidth: hairline.borderWidth,
    borderColor: '#334155',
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
    color: '#ffffff',
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }],
  },
});
