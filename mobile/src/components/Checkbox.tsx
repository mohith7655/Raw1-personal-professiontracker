import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color, radius } from '../theme';

/**
 * A square that fills when the claim inside it is settled.
 *
 * There were four of these before there was one: a 21px box with an SVG tick
 * on the professional dashboard, a 22px box with a `✓` glyph on the
 * professional horizon, an 18px box with nothing inside it on the speak dial,
 * and the timeline about to grow a fifth. All four meant the same thing and no
 * two of them were the same size, the same corner or the same tick — which is
 * eleven bottom sheets all over again, in miniature.
 *
 * The tick is drawn rather than typed. `✓` is a font glyph: it lands on a
 * different baseline on every device, it is a different weight in every face,
 * and on the one screen that used it the tick sat a pixel low in a box 22
 * across. A path is the same shape everywhere and scales with the box.
 *
 * Not pressable itself. Three of the four callers want the whole row to be the
 * target — a task list where only a 21px square takes a tap is a list you have
 * to aim at — and the timeline wants the opposite, because pressing its row
 * already means something else. Which part is the button is the caller's
 * decision; this is only the mark.
 */
export function Checkbox({
  on,
  /**
   * The colour it fills with, and the colour of its border once it is on.
   *
   * Defaults to the professional accent because that is what a task is, and
   * every existing caller but one is a task. The timeline passes the row's own
   * accent instead, so an overdue task keeps the red that says so rather than
   * losing it to a tick.
   */
  tint = color.secondary,
  size = 21,
  style,
}: {
  on: boolean;
  tint?: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.box,
        { width: size, height: size, borderColor: on ? tint : color.line },
        on && { backgroundColor: tint },
        style,
      ]}
    >
      {on && (
        <Svg width={size * 0.57} height={size * 0.57} viewBox="0 0 24 24">
          <Path
            d="M5 12.5l4.5 4.5L19 7.5"
            stroke={color.onAccent}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  /**
   * Opaque even when it is empty, which the timeline depends on: its spine
   * draws a hairline down the column and the mark has to sit on top of it
   * rather than have it run through.
   */
  box: {
    borderRadius: radius.sm,
    borderWidth: 1.6,
    backgroundColor: color.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
