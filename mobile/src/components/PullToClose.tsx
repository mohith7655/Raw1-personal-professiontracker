import React from 'react';
import { PanResponder, View, type StyleProp, type ViewStyle } from 'react-native';
import { isPullDown, pullsDown } from '../lib/pull';

/**
 * The top of a sheet, as the thing you pull down to close it.
 *
 * A sheet's header used to be its top edge, and the header is what pulls
 * closed — see `ScreenHeader`. Filing went above the header on every form, so
 * the strip a thumb reaches for when it swipes a sheet away became a row of
 * categories that did nothing when pulled. This puts the pull back on whatever
 * is at the top: the grip, the filing, a sheet's own heading.
 *
 * Down only. `ScreenHeader` also takes a swipe to the right as "back", which
 * here would steal the sideways scroll of the categories and tags the filing
 * row is made of. Claimed on move rather than on touch, so a tap still reaches
 * the chip it landed on, and with the same thresholds as the header so a pull
 * that closes one closes the other.
 */
export function PullToClose({
  onClose,
  style,
  children,
}: {
  onClose: () => void;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const pull = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) => isPullDown(gesture),
        onMoveShouldSetPanResponderCapture: (_, gesture) => isPullDown(gesture),
        // Once it is the gesture it stays the gesture: a horizontal scroller
        // under the finger would otherwise ask for it back mid-pull.
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, gesture) => {
          if (pullsDown(gesture)) onClose();
        },
      }),
    [onClose],
  );

  return (
    <View testID="pull-to-close" {...pull.panHandlers} style={style}>
      {children}
    </View>
  );
}
