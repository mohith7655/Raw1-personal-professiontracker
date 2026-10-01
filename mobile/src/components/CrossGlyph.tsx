import React from 'react';
import Svg, { Path } from 'react-native-svg';

/**
 * Leaving without keeping, as a glyph.
 *
 * The same weight and open ends as the rest of the set, so a row of pills —
 * this, a tick, a bin — reads as one family and only the colour says which
 * one does what.
 */
export function CrossGlyph({ size = 20, tint }: { size?: number; tint: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID="cross-glyph">
      <Path d="M7 7l10 10M17 7L7 17" stroke={tint} strokeWidth={2} strokeLinecap="round" fill="none" />
    </Svg>
  );
}
