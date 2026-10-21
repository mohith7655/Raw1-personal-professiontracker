import React from 'react';
import Svg, { Path } from 'react-native-svg';
import { color } from '../theme';

export function FilterIcon({ tint = color.inkSoft }: { tint?: string }) {
  return <Svg width={18} height={18} viewBox="0 0 24 24">
    <Path d="M4 5h16l-6 7v6l-4 2v-8L4 5z" stroke={tint} strokeWidth={1.5} strokeLinejoin="round" fill="none" />
  </Svg>;
}
