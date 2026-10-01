import React from 'react';
import Svg, { Path } from 'react-native-svg';

/**
 * Adding one more, as a glyph.
 *
 * The filing picker's ＋ was a text character beside the words "Add another";
 * the words went at the owner's call, and a character left alone is set in
 * whatever the font makes of it. Drawn on the grid and stroke `CrossGlyph`
 * uses, since the two sit on the same row.
 */
export function PlusGlyph({ size = 20, tint }: { size?: number; tint: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID="plus-glyph">
      <Path d="M12 6v12M6 12h12" stroke={tint} strokeWidth={2} strokeLinecap="round" fill="none" />
    </Svg>
  );
}
