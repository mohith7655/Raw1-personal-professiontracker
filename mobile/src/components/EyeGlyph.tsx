import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

/**
 * Seeing something as it will be seen — a question's preview.
 *
 * An eye rather than a play triangle: the preview puts the question on screen
 * the way the check-in asks it and keeps nothing, and a triangle promises it
 * will run. Content weight, since it sits among a card's chips.
 */
export function EyeGlyph({ size = 20, tint }: { size?: number; tint: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID="eye-glyph">
      <Path
        d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"
        stroke={tint}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Circle cx={12} cy={12} r={3} stroke={tint} strokeWidth={1.7} fill="none" />
    </Svg>
  );
}
