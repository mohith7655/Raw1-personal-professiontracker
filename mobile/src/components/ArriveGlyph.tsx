import React from 'react';
import Svg, { Path } from 'react-native-svg';

/**
 * Getting somewhere: an arrow going in through a door.
 *
 * For the crossing a place question hangs off, where "When I get there" was a
 * card of three words — see `LeaveGlyph`, its pair. Lucide's log-in geometry,
 * at the app's content stroke.
 */
export function ArriveGlyph({ size = 20, tint }: { size?: number; tint: string }) {
  const line = {
    stroke: tint,
    strokeWidth: 1.7,
    fill: 'none',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" {...line} />
      <Path d="M10 17l5-5-5-5" {...line} />
      <Path d="M15 12H3" {...line} />
    </Svg>
  );
}
