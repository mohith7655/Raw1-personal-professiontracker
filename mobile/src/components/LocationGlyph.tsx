import Svg, { Path } from 'react-native-svg';

/**
 * The shared map-pin mark for a saved journal location.
 *
 * `fill` paints the pin's body and leaves its eye open, for the pin that
 * stands on a map: an outline alone vanishes into the roads under it.
 */
export function LocationGlyph({
  size = 18,
  tint,
  fill,
}: {
  size?: number;
  tint: string;
  fill?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 21s6-5.1 6-11A6 6 0 1 0 6 10c0 5.9 6 11 6 11zm0-8.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"
        stroke={tint}
        strokeWidth={1.8}
        fill={fill ?? 'none'}
        fillRule="evenodd"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
