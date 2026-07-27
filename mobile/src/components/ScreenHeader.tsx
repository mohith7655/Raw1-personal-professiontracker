import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { color, hairline, type } from '../theme';

type Props = {
  title: string;
  onBack: () => void;
  /** Sleep Insights runs a longer title at a smaller size. */
  compact?: boolean;
};

/** Sticky screen header: back chevron, left-aligned Larken title, 1px rule. */
export function ScreenHeader({ title, onBack, compact }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
      <Pressable onPress={onBack} hitSlop={14} accessibilityRole="button" accessibilityLabel="Back">
        <Svg width={20} height={20} viewBox="0 0 24 24">
          <Path d="M15 5l-7 7 7 7" stroke={color.textDark} strokeWidth={1.25} fill="none" />
        </Svg>
      </Pressable>
      <Text style={compact ? type.h3 : type.h1}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingBottom: 16,
    backgroundColor: color.background,
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.muted,
  },
});
