import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { color, type } from '../theme';

/** Minimalist semi-circle gauge, 1px stroke, with a geometric end point. */
export function Gauge({ value, size = 180 }: { value: number; size?: number }) {
  const pct = Math.max(0, Math.min(100, value)) / 100;
  const r = size / 2 - 8;
  const cx = size / 2;
  const cy = r + 8;
  const height = cy + 8;

  const angle = Math.PI - pct * Math.PI;
  const px = cx + r * Math.cos(angle);
  const py = cy - r * Math.sin(angle);

  const track = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  const progress = `M ${cx - r} ${cy} A ${r} ${r} 0 ${pct > 0.5 ? 1 : 0} 1 ${px} ${py}`;

  return (
    <View style={styles.wrap}>
      <Svg width={size} height={height}>
        <Path d={track} stroke={color.muted} strokeWidth={1} fill="none" />
        {pct > 0 && <Path d={progress} stroke={color.professional} strokeWidth={1} fill="none" />}
        <Circle cx={px} cy={py} r={2.5} stroke={color.professional} strokeWidth={1} fill={color.background} />
        <Line x1={cx - r} y1={cy} x2={cx + r} y2={cy} stroke={color.muted} strokeWidth={1} />
      </Svg>

      <View style={[styles.readout, { width: size, top: cy - 44 }]}>
        <Text style={styles.value}>{Math.round(value)}</Text>
        <Text style={styles.unit}>%</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  readout: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  value: { ...type.data, fontSize: 36, lineHeight: 40 },
  unit: { ...type.dataXs, color: 'rgba(26,29,32,0.45)', marginTop: 6, marginLeft: 2 },
});
