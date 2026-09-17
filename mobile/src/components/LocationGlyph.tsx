import Svg, { Path } from 'react-native-svg';

/** The shared map-pin mark for a saved journal location. */
export function LocationGlyph({ size = 18, tint }: { size?: number; tint: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 21s6-5.1 6-11A6 6 0 1 0 6 10c0 5.9 6 11 6 11zm0-8.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"
        stroke={tint}
        strokeWidth={1.8}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
