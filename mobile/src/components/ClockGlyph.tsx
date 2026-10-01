import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

/**
 * An hour, drawn once.
 *
 * A deadline is offered in three places — the talk row's tools, the entry
 * editor, the composer — and each had drawn its own: one an emoji, two a hand
 * rolled circle-and-hands at slightly different weights. Stroke-only and sized
 * in one number, like the rest of the app's glyphs.
 */
export function ClockGlyph({ size = 20, tint }: { size?: number; tint: string }) {
  const line = { stroke: tint, strokeWidth: 1.7, fill: 'none' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={8.5} {...line} />
      <Path d="M12 7.5V12l3 2" {...line} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
