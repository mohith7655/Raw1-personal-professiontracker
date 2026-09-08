import React from 'react';
import { Animated, Easing, StyleSheet, Text } from 'react-native';
import { color, radius, type } from '../theme';

type Listener = (message: string) => void;
let listener: Listener | null = null;

/** Fire a toast from anywhere; a no-op if the host is not mounted. */
export function toast(message: string) {
  listener?.(message);
}

export function ToastHost({ bottomInset = 24 }: { bottomInset?: number }) {
  const [message, setMessage] = React.useState('');
  const y = React.useRef(new Animated.Value(140)).current;
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    listener = (next: string) => {
      setMessage(next);
      if (timer.current) clearTimeout(timer.current);
      Animated.timing(y, {
        toValue: 0,
        duration: 240,
        easing: Easing.bezier(0.16, 1, 0.3, 1),
        useNativeDriver: true,
      }).start();
      timer.current = setTimeout(() => {
        Animated.timing(y, { toValue: 140, duration: 200, useNativeDriver: true }).start();
      }, 2200);
    };
    return () => {
      listener = null;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [y]);

  if (!message) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.toast, { bottom: bottomInset, transform: [{ translateY: y }] }]}
    >
      <Text style={styles.text}>{message}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: color.primary,
    borderRadius: radius.sm,
    paddingVertical: 14,
    paddingHorizontal: 16,
    zIndex: 90,
  },
  text: { ...type.eyebrow, color: color.onAccent },
});
