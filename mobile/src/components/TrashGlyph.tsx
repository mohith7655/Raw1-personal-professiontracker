import React from 'react';
import Svg, { Path } from 'react-native-svg';

/**
 * Deleting, as a glyph rather than a word.
 *
 * The editor's delete was a 🗑 emoji beside "Delete this entry", which is a
 * full-width red row for the one action on the sheet nobody opens it to do.
 * The same weight and the same open shapes as the rest of the set, so a row of
 * them reads as one family — the colour is what says this one is different.
 */
export function TrashGlyph({ size = 20, tint }: { size?: number; tint: string }) {
  const line = { stroke: tint, strokeWidth: 1.7, fill: 'none' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M4 7h16" {...line} strokeLinecap="round" />
      <Path d="M9.5 7V5.6A1.6 1.6 0 0 1 11.1 4h1.8A1.6 1.6 0 0 1 14.5 5.6V7" {...line} strokeLinecap="round" />
      <Path d="M6.5 7l.8 12A1.8 1.8 0 0 0 9.1 20.7h5.8A1.8 1.8 0 0 0 16.7 19l.8-12" {...line} strokeLinejoin="round" />
      <Path d="M10.4 11v5.6M13.6 11v5.6" {...line} strokeLinecap="round" />
    </Svg>
  );
}
