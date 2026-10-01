import React from 'react';
import Svg, { Rect } from 'react-native-svg';

/**
 * The square that ends a recording, drawn once.
 *
 * It was drawn twice — inside `MicButton` as a bare 12-point rect, and inside
 * `Listener` as its own small component — which was affordable only while the
 * two lived on separate screens. They do not any more: the microphone in a
 * talk row *becomes* this square while the room is being listened to, so the
 * same shape now has to mean "stop" in three places and look identical in all
 * of them.
 *
 * Filled rather than stroked, unlike `MicGlyph`: a stop is a state the app is
 * in, and an outline reads as an option.
 */
export function StopGlyph({ size = 18, tint }: { size?: number; tint: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={7} y={7} width={10} height={10} rx={1.5} fill={tint} />
    </Svg>
  );
}
