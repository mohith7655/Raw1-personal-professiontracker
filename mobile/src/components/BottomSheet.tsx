import React from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { color, lift, radius } from '../theme';

/**
 * The common frame for an app-owned popup.
 *
 * TimeCue's useful part is not its dark paint: it is the single, calm object
 * above a dimmed app. Every internal form uses that shape — a short side gutter,
 * rounded surface, centred drag affordance, then the form's own controls — so
 * a deadline, an entry, and a conversation do not teach three popup layouts.
 */
export function BottomSheet({
  children,
  onClose,
  closeLabel = 'Close',
  animationType = 'fade',
  sheetStyle,
  embedded = false,
  showScrim = false,
  layer = 30,
}: {
  children: React.ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  animationType?: 'fade' | 'slide' | 'none';
  sheetStyle?: StyleProp<Animated.AnimatedProps<ViewStyle>>;
  /** The caller owns the route-level overlay and can opt into this frame's scrim. */
  embedded?: boolean;
  /** Embedded overlays may still need the dimmed dismissal surface. */
  showScrim?: boolean;
  /** Its position among the app's other overlays. */
  layer?: number;
}) {
  const sheet = (
    <Animated.View style={[styles.sheet, sheetStyle]}>
      <View style={styles.grip} />
      {children}
    </Animated.View>
  );

  if (embedded) {
    return (
      <View style={[styles.embedded, { zIndex: layer }]}>
        {showScrim && (
          <Pressable
            style={styles.scrim}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
          />
        )}
        {sheet}
      </View>
    );
  }

  return (
    <Modal visible transparent animationType={animationType} onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.scrim}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
        />
        {sheet}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 10, paddingBottom: 6 },
  embedded: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    paddingHorizontal: 10,
    paddingBottom: 6,
  },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: color.modalScrim },
  sheet: {
    overflow: 'hidden',
    backgroundColor: color.card,
    borderRadius: radius.xl,
    paddingTop: 8,
    ...lift.float,
  },
  grip: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: color.line,
    marginBottom: 10,
  },
});
