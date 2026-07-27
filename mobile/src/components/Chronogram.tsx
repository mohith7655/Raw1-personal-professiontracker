import React from 'react';
import { LayoutChangeEvent, View } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { fromMinutes, minutesOfDay } from '../lib/date';
import { DEEP, LEVEL_LABEL, stageSeries } from '../lib/sleep';
import { color, font } from '../theme';
import type { Night } from '../types';

const GUTTER = 58;
const PAD_BOTTOM = 22;

/**
 * Sleep chronogram — a stepped hypnogram from lights-out to waking.
 *
 * The baseline trace is 1px slate across all stages; deep-sleep runs are
 * redrawn in sage so the deep/normal comparison reads without a legend.
 */
export function Chronogram({ night, height = 220 }: { night: Night; height?: number }) {
  const [width, setWidth] = React.useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const stages = React.useMemo(() => stageSeries(night), [night]);
  const totalMin = night.total * 60;

  const plotW = Math.max(0, width - GUTTER);
  const plotH = height - PAD_BOTTOM;
  const rowH = plotH / 4;

  const x = (min: number) => GUTTER + (min / totalMin) * plotW;
  const y = (level: number) => rowH * level + rowH / 2;

  // Stepped trace: hold each stage's level, then jump vertically at the seam.
  let trace = '';
  stages.forEach((s, i) => {
    const yy = y(s.level);
    trace += i === 0 ? `M ${x(s.start)} ${yy}` : ` L ${x(s.start)} ${yy}`;
    trace += ` L ${x(s.end)} ${yy}`;
  });

  const bedMin = minutesOfDay(night.bed);
  const tickEvery = totalMin > 420 ? 120 : 60;
  const ticks: number[] = [];
  for (let m = 0; m <= totalMin; m += tickEvery) ticks.push(m);

  return (
    <View onLayout={onLayout} style={{ height }}>
      {width > 0 && (
        <Svg width={width} height={height}>
          {/* Depth lanes */}
          {LEVEL_LABEL.map((label, level) => (
            <React.Fragment key={label}>
              <Line
                x1={GUTTER}
                x2={width}
                y1={y(level)}
                y2={y(level)}
                stroke={color.muted}
                strokeWidth={1}
                strokeOpacity={0.5}
                strokeDasharray="1 5"
              />
              <SvgText
                x={0}
                y={y(level) + 3}
                fill="rgba(26,29,32,0.4)"
                fontSize={9}
                fontFamily={font.bodyMedium}
                letterSpacing={1}
              >
                {label}
              </SvgText>
            </React.Fragment>
          ))}

          {/* Deep-sleep emphasis, drawn under the trace */}
          {stages
            .filter((s) => s.level === DEEP)
            .map((s, i) => (
              <Rect
                key={`deep-${i}`}
                x={x(s.start)}
                y={y(DEEP) - rowH / 2 + 2}
                width={Math.max(1, x(s.end) - x(s.start))}
                height={rowH - 4}
                stroke={color.personal}
                strokeWidth={1}
                fill="none"
              />
            ))}

          <Path d={trace} stroke={color.professional} strokeWidth={1} fill="none" />

          {/* Time axis */}
          <Line x1={GUTTER} x2={width} y1={plotH} y2={plotH} stroke={color.muted} strokeWidth={1} />
          {ticks.map((m) => (
            <React.Fragment key={m}>
              <Line
                x1={x(m)}
                x2={x(m)}
                y1={plotH}
                y2={plotH + 4}
                stroke={color.muted}
                strokeWidth={1}
              />
              <SvgText
                x={x(m)}
                y={plotH + 16}
                fill="rgba(26,29,32,0.45)"
                fontSize={10}
                fontFamily={font.mono}
                textAnchor={m === 0 ? 'start' : 'middle'}
              >
                {fromMinutes(bedMin + m)}
              </SvgText>
            </React.Fragment>
          ))}
        </Svg>
      )}
    </View>
  );
}
