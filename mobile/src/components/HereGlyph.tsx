import Svg, { Circle, Path } from 'react-native-svg';

/**
 * Where the phone is now, as a mark: a ring with a dot, sighted on four sides.
 *
 * Not the pin. The pin is a place the journal keeps; this is the fix the phone
 * has this minute, which is what "Current location" and the map's own locate
 * button both ask for — and the two marks side by side on one row have to say
 * different things.
 */
export function HereGlyph({ size = 18, tint }: { size?: number; tint: string }) {
  const line = { stroke: tint, strokeWidth: 1.7, fill: 'none' as const, strokeLinecap: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID="here-glyph">
      <Path d="M2.5 12h3M18.5 12h3M12 2.5v3M12 18.5v3" {...line} />
      <Circle cx={12} cy={12} r={6.5} {...line} />
      <Circle cx={12} cy={12} r={2.5} fill={tint} />
    </Svg>
  );
}
