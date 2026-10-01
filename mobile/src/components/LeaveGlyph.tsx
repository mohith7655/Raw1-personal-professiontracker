import React from 'react';
import Svg, { Path } from 'react-native-svg';

/**
 * Going: an arrow coming out through a door. The pair of `ArriveGlyph`, and
 * Lucide's log-out geometry at the app's content stroke.
 */
export function LeaveGlyph({ size = 20, tint }: { size?: number; tint: string }) {
  const line = {
    stroke: tint,
    strokeWidth: 1.7,
    fill: 'none',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" {...line} />
      <Path d="M16 17l5-5-5-5" {...line} />
      <Path d="M21 12H9" {...line} />
    </Svg>
  );
}
