import Svg, { Path } from 'react-native-svg';

/** One step less, as a glyph — `PlusGlyph`'s other half, on its grid and stroke. */
export function MinusGlyph({ size = 20, tint }: { size?: number; tint: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID="minus-glyph">
      <Path d="M6 12h12" stroke={tint} strokeWidth={2} strokeLinecap="round" fill="none" />
    </Svg>
  );
}
