import React from 'react';
import { Animated, StyleSheet, Text, View, ViewProps, ViewStyle } from 'react-native';
import { color, hairline, type } from '../theme';

/** Structural surface: sharp corners, 1px border, never a shadow. */
export function Card({ style, children, ...rest }: ViewProps) {
  return (
    <View style={[styles.card, style]} {...rest}>
      {children}
    </View>
  );
}

export function SectionLabel({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <Text style={[type.label, styles.sectionLabel, style]}>{children}</Text>;
}

export function Rule({ style }: { style?: ViewStyle }) {
  return <View style={[styles.rule, style]} />;
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <Text style={styles.empty}>{children}</Text>;
}

/** Skeleton rectangles with 1px borders, slow-pulsing between 0.5 and 1.0. */
export function Skeleton({ height, style }: { height: number; style?: ViewStyle }) {
  const pulse = React.useRef(new Animated.Value(1)).current;

  React.useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.5, duration: 800, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 800, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return <Animated.View style={[styles.skeleton, { height, opacity: pulse }, style]} />;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.surface,
    borderRadius: 0,
    ...hairline,
  },
  sectionLabel: {
    color: 'rgba(26,29,32,0.45)',
    marginBottom: 12,
  },
  rule: {
    height: hairline.borderWidth,
    backgroundColor: color.muted,
  },
  empty: {
    ...type.dataXs,
    color: 'rgba(26,29,32,0.45)',
  },
  skeleton: {
    ...hairline,
    borderRadius: 0,
    backgroundColor: 'transparent',
  },
});
