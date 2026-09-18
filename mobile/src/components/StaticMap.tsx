import React from 'react';
import { Image, StyleSheet, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { apiBase } from '../ai';
import { color } from '../theme';

/** A read-only Google map image, shared by a travel record and a single entry. */
export function StaticMap({
  points,
  label,
  style,
  imageStyle,
  children,
}: {
  points: { latitude: number; longitude: number }[];
  /** The complete description of what the preview maps. */
  label: string;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  children?: React.ReactNode;
}) {
  const coordinates = points
    .filter((point) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude))
    .map((point) => `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`)
    .join('|');
  const base = apiBase();
  const source =
    base !== null && coordinates
      ? { uri: `${base}/api/staticmap?points=${encodeURIComponent(coordinates)}&w=640&h=300&scale=2` }
      : undefined;

  return (
    <View accessible accessibilityLabel={label} style={[styles.root, style]}>
      <MapBackdrop />
      {source && <Image source={source} resizeMode="cover" style={[styles.image, imageStyle]} />}
      {children}
    </View>
  );
}

/** A quiet road pattern behind a map image or in a build without a map server. */
function MapBackdrop() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 320 150" style={styles.backdrop}>
      <Rect width="320" height="150" fill={color.sunken} />
      <Path d="M-20 28C64 48 104 10 194 42s92 60 158 36M20 164C76 94 166 134 236 88s86-18 120-58M78-12c-4 48 32 76 18 174M254-8c-16 50 28 77-4 167" stroke={color.card} strokeWidth={13} fill="none" />
      <Path d="M-20 28C64 48 104 10 194 42s92 60 158 36M20 164C76 94 166 134 236 88s86-18 120-58M78-12c-4 48 32 76 18 174M254-8c-16 50 28 77-4 167" stroke={color.line} strokeWidth={2.5} fill="none" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%', overflow: 'hidden', backgroundColor: color.sunken },
  backdrop: { ...StyleSheet.absoluteFill },
  image: { ...StyleSheet.absoluteFill },
});
