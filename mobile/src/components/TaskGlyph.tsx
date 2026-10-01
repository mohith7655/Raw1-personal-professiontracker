import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

/**
 * A thing to be done: a box with a tick in it.
 *
 * Square rather than round, because that is what a task wears everywhere else
 * in this app — see `Checkbox`, which is the same shape at the same weight on
 * the rows themselves. A circled tick would read as "done" rather than as
 * "make one of these".
 */
export function TaskGlyph({ size = 20, tint }: { size?: number; tint: string }) {
  const line = { stroke: tint, strokeWidth: 1.7, fill: 'none' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={3.5} y={3.5} width={17} height={17} rx={4} {...line} />
      <Path d="M8 12.3l2.6 2.6L16 9.5" {...line} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
