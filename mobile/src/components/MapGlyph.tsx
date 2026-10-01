import Svg, { Path } from 'react-native-svg';

/**
 * Anywhere on a map, as a glyph: a folded map, on lucide's geometry.
 *
 * The Custom chip's mark on the place row — the way to a place nobody saved —
 * and so not the pin, which is a place the journal keeps.
 */
export function MapGlyph({ size = 18, tint }: { size?: number; tint: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID="map-glyph">
      <Path
        d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"
        stroke={tint}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
