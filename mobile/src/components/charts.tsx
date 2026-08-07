import React from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import { fromMinutes } from '../lib/date';
import type { MealPoint } from '../lib/range';
import { color, font, hairline, type } from '../theme';

/**
 * The overview's two charts.
 *
 * Both follow the house rules: hairline axes that recede, thin marks, and no
 * fills beyond the one that carries meaning. Colour does no work either could
 * not do without it — the sleep chart separates its two measures by lightness
 * and by nesting, and the meal chart plots a single kind of thing, so neither
 * asks the reader to hold a colour key in their head.
 */

/** Ticks every six hours: enough to read a time, few enough to stay quiet. */
const HOUR_TICKS = [6, 12, 18];

const DAY_MINUTES = 1440;

// ── sleep ───────────────────────────────────────────────────────────────

type SleepChartProps = {
  series: { date: string; total: number; deep: number }[];
  meanTotal: number;
  height?: number;
};

/**
 * A column per night: total sleep outlined, the deep part solid at its base.
 *
 * Deep sleep is a part of the night rather than a rival measure, so it is drawn
 * inside the same column instead of beside it — one axis, one bar, no way to
 * read the two as competing. A night with nothing recorded draws nothing, which
 * is why the axis is the only thing crossing an empty day.
 */
export function SleepChart({ series, meanTotal, height = 120 }: SleepChartProps) {
  const [width, setWidth] = React.useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  // 9 hours as a floor for the scale, so a poor week does not redraw itself as
  // a good one — bar heights stay comparable between one look and the next.
  const max = Math.max(9, ...series.map((n) => n.total));
  const plotH = height - 14;
  const gap = series.length > 14 ? 2 : 5;
  const barW = width && series.length ? Math.max(2, (width - gap * (series.length - 1)) / series.length) : 0;
  const meanY = plotH - (meanTotal / max) * plotH;

  return (
    <View>
      <View onLayout={onLayout} style={{ height }}>
        {width > 0 && (
          <Svg width={width} height={height}>
            {meanTotal > 0 && (
              <Line
                x1={0}
                x2={width}
                y1={meanY}
                y2={meanY}
                stroke={color.muted}
                strokeWidth={1}
                strokeDasharray="2 4"
              />
            )}

            {series.map((night, i) => {
              if (night.total <= 0) return null;
              const x = i * (barW + gap);
              const totalH = (night.total / max) * plotH;
              const deepH = (Math.min(night.deep, night.total) / max) * plotH;
              return (
                <React.Fragment key={night.date}>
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
                      height={deepH - 1}
                      fill={color.primary}
                    />
                  )}
                </React.Fragment>
              );
            })}

            <Line x1={0} x2={width} y1={plotH} y2={plotH} stroke={color.muted} strokeWidth={1} />
          </Svg>
        )}
      </View>

      {/* Two measures share this chart, so they are named rather than guessed at. */}
      <View style={styles.legend}>
        <Legend swatch="solid" label="Deep" />
        <Legend swatch="outline" label="Total" />
        <Text style={styles.legendNote}>· · · mean {meanTotal.toFixed(1)}h</Text>
      </View>
    </View>
  );
}

function Legend({ swatch, label }: { swatch: 'solid' | 'outline'; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.swatch, swatch === 'solid' ? styles.swatchSolid : styles.swatchOutline]} />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

// ── eating ──────────────────────────────────────────────────────────────

type MealClockProps = {
  points: MealPoint[];
  /** The window's days, oldest first — one row each, including empty ones. */
  days: string[];
};

/**
 * When you ate, one row per day and one dot per meal.
 *
 * Counting meals says how much; this says when, which is the half of an eating
 * habit worth looking at. A regular day reads as a vertical alignment down the
 * chart, a ragged one as scatter, and a skipped meal as a gap — none of which
 * a bar chart of daily totals can show.
 */
export function MealClock({ points, days }: MealClockProps) {
  const [width, setWidth] = React.useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const rowH = days.length > 14 ? 5 : 12;
  const plotH = days.length * rowH;
  // Room under the plot for the hour labels, which are drawn in the same
  // coordinate space as the gridlines so the two cannot drift apart.
  const height = plotH + 16;
  const rowOf = new Map(days.map((date, i) => [date, i]));
  const x = (minutes: number) => (minutes / DAY_MINUTES) * width;

  return (
    <View onLayout={onLayout} style={{ height }}>
      {width > 0 && (
        <Svg width={width} height={height}>
          {HOUR_TICKS.map((hour) => (
            <React.Fragment key={hour}>
              <Line
                x1={x(hour * 60)}
                x2={x(hour * 60)}
                y1={0}
                y2={plotH}
                stroke={color.muted}
                strokeWidth={1}
              />
              <SvgText
                x={x(hour * 60)}
                y={height - 4}
                textAnchor="middle"
                fontFamily={font.mono}
                fontSize={10}
                fill="rgba(26,29,32,0.35)"
              >
                {fromMinutes(hour * 60)}
              </SvgText>
            </React.Fragment>
          ))}

          {points.map((point, i) => {
            const row = rowOf.get(point.date);
            if (row === undefined) return null;
            return (
              <Circle
                key={`${point.date}-${point.minutes}-${i}`}
                cx={x(point.minutes)}
                cy={row * rowH + rowH / 2}
                r={rowH > 8 ? 3.5 : 2}
                fill={color.primary}
              />
            );
          })}
        </Svg>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 9, height: 9 },
  swatchSolid: { backgroundColor: color.primary },
  swatchOutline: { borderWidth: hairline.borderWidth, borderColor: color.muted },
  legendLabel: { ...type.dataXs, fontSize: 10, color: 'rgba(26,29,32,0.55)' },
  legendNote: { ...type.dataXs, fontSize: 10, color: 'rgba(26,29,32,0.35)', marginLeft: 'auto' },
});
