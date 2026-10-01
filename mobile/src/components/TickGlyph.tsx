import React from 'react';
import Svg, { Path } from 'react-native-svg';

/**
 * Settled, or finished with — the tick on its own.
 *
 * Lifted out of `Checkbox` when the editor's Done became one: two ticks drawn
 * from two copies of a path are two ticks that will stop matching. The box
 * draws it heavy and small inside a filled square; a button draws it at the
 * weight of the rest of the glyph set.
 */
export function TickGlyph({
  size = 20,
  tint,
  weight = 2,
}: {
  size?: number;
  tint: string;
  weight?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M5 12.5l4.5 4.5L19 7.5"
        stroke={tint}
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
