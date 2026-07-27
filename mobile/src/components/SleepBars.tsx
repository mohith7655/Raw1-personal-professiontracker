import React from 'react';
import { LayoutChangeEvent, View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { color } from '../theme';
import type { Night } from '../types';

type Props = {
  nights: Night[];
  height?: number;
  /** Draws a hairline at the mean total, for reference. */
  showMean?: boolean;
};

/**
 * Thin-line sleep bars: an outlined column per night for total sleep, with the
 * deep portion outlined in sage at its base. Strokes only — no fills, no
 * gradients.
 */
export function SleepBars({ nights, height = 200, showMean = true }: Props) {
  const [width, setWidth] = React.useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const data = nights.slice(-14);
  const max = Math.max(9, ...data.map((n) => n.total));
  const plotH = height - 16;
  const gap = 6;
  const barW = data.length && width ? Math.max(2, (width - gap * (data.length - 1)) / data.length) : 0;
  const mean = data.length ? data.reduce((s, n) => s + n.total, 0) / data.length : 0;

  return (
    <View onLayout={onLayout} style={{ height }}>
      {width > 0 && data.length > 0 && (
        <Svg width={width} height={height}>
          {showMean && (
            <Line
              x1={0}
              x2={width}
              y1={plotH - (mean / max) * plotH}
              y2={plotH - (mean / max) * plotH}
              stroke={color.muted}
              strokeWidth={1}
              strokeDasharray="2 4"
            />
          )}

          {data.map((n, i) => {
            const x = i * (barW + gap);
            const totalH = (n.total / max) * plotH;
            const deepH = (Math.min(n.deep, n.total) / max) * plotH;
            return (
              <React.Fragment key={n.date}>
                <Rect
                  x={x + 0.5}
                  y={plotH - totalH + 0.5}
                  width={Math.max(1, barW - 1)}
                  height={Math.max(1, totalH - 1)}
                  stroke={color.muted}
                  strokeWidth={1}
                  fill="none"
                />
                {deepH > 1 && (
                  <Rect
                    x={x + 0.5}
                    y={plotH - deepH + 0.5}
                    width={Math.max(1, barW - 1)}
                    height={Math.max(1, deepH - 1)}
                    stroke={color.personal}
                    strokeWidth={1}
                    fill="none"
                  />
                )}
              </React.Fragment>
            );
          })}

          <Line x1={0} x2={width} y1={plotH} y2={plotH} stroke={color.muted} strokeWidth={1} />
        </Svg>
      )}
    </View>
  );
}
