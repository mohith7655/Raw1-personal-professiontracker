import React from 'react';
import { Animated, Dimensions, PanResponder, StyleSheet, View, type ViewStyle } from 'react-native';

/**
 * A full-screen sheet you can push off to the right to close.
 *
 * The ✕ is a small target in a corner, reached by moving a thumb across the
 * whole screen — and it is the only way out of a sheet that covers everything.
 * A drag from the left edge is the gesture every other app on the phone uses
 * for "back", and a sheet that ignores it feels stuck rather than modal.
 *
 * Only the sheets, deliberately. Screen navigation keeps its own back button:
 * the sheets are the ones that cover the page you were reading, and they are
 * where a wrong tap traps you.
 *
 * Built on `PanResponder` from React Native itself rather than a gesture
 * library. This is one drag along one axis, and it is not worth a dependency
 * that would then have to be installed into the native project, kept in step
 * with the SDK, and wrapped around the app's root.
 */

/** How far in from the left a drag must start to count as "back". */
const EDGE = 40;

/** How far it must travel before letting go closes rather than springs back. */
const TRAVEL = 90;

/** And how fast, for a flick that is short but plainly meant. */
const FLICK = 0.5;

export function SwipeToDismiss({
  onDismiss,
  enabled = true,
  style,
  children,
}: {
  onDismiss: () => void;
  /**
   * Off while something inside is mid-gesture of its own.
   *
   * A horizontal rail of chips and this are the same drag until one of them
   * claims it, and the rails are the thing most often under a thumb here.
   * The edge test below is what keeps them apart in practice; this is for the
   * caller that knows better.
   */
  enabled?: boolean;
  style?: ViewStyle;
  children: React.ReactNode;
}) {
  const shift = React.useRef(new Animated.Value(0)).current;
  const width = Dimensions.get('window').width;

  const responder = React.useMemo(
    () =>
      PanResponder.create({
        // Never on the touch itself: claiming a gesture before it has a
        // direction takes the tap away from every control inside the sheet.
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (event, gesture) => {
          if (!enabled) return false;
          // From the left edge only, and going right. Anywhere else this is a
          // scroll — the sheets are full of horizontal rails, and a swipe that
          // closed the form while you were choosing a tag would be worse than
          // no gesture at all.
          if (event.nativeEvent.pageX > EDGE) return false;
          if (gesture.dx < 8) return false;
          // Plainly sideways rather than a diagonal off a vertical scroll.
          return Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5;
        },
        onPanResponderMove: (_event, gesture) => {
          // Never left of where it started: the sheet closes to the right, and
          // dragging it the other way would promise something that cannot
          // happen.
          shift.setValue(Math.max(0, gesture.dx));
        },
        onPanResponderRelease: (_event, gesture) => {
          const meant = gesture.dx > TRAVEL || gesture.vx > FLICK;
          if (meant) {
            // Off the edge first, then report it. Closing on the release would
            // cut the sheet mid-slide, which reads as a crash rather than a
            // dismissal.
            Animated.timing(shift, {
              toValue: width,
              duration: 160,
              useNativeDriver: true,
            }).start(() => {
              shift.setValue(0);
              onDismiss();
            });
            return;
          }
          Animated.spring(shift, {
            toValue: 0,
            bounciness: 0,
            useNativeDriver: true,
          }).start();
        },
        // A gesture taken away mid-drag — a notification, a call — must not
        // leave the sheet parked half off the screen.
        onPanResponderTerminate: () => {
          Animated.spring(shift, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
        },
      }),
    [enabled, onDismiss, shift, width],
  );

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, style, { transform: [{ translateX: shift }] }]}
      {...responder.panHandlers}
    >
      <View style={styles.fill}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
