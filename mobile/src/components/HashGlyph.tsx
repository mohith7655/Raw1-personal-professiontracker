import Svg, { Path } from 'react-native-svg';

/**
 * Tagging from inside the words, as a glyph: a hash, drawn.
 *
 * Drawn rather than typed, because a control's icon is never a text
 * character — a `#` set in whatever the font makes of it sits at a different
 * weight and height from the microphone beside it.
 */
export function HashGlyph({ size = 18, tint }: { size?: number; tint: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID="hash-glyph">
      <Path
        d="M10 4 8 20M16 4l-2 16M4.5 9h15.5M4 15h15.5"
        stroke={tint}
        strokeWidth={1.7}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}
