import React from 'react';
import { Animated, Easing } from 'react-native';
import { color } from '../theme';
import Svg, { Circle } from 'react-native-svg';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type Props = {
  /** 0–1 */
  progress: number;
  size?: number;
  stroke?: string;
  trackOpacity?: number;
};

/** Thin-line completion ring. 1px stroke, no fill, no cap decoration. */
export function Ring({ progress, size = 64, stroke = color.onAccent, trackOpacity = 0.3 }: Props) {
  const r = size / 2 - 5;
  const circumference = 2 * Math.PI * r;
  const anim = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    Animated.timing(anim, {
      toValue: Math.max(0, Math.min(1, progress)),
      duration: 600,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      // strokeDashoffset is not a native-driver animatable prop
      useNativeDriver: false,
    }).start();
  }, [progress, anim]);

  const offset = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [circumference, 0],
  });

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={stroke}
        strokeOpacity={trackOpacity}
        strokeWidth={1}
        fill="none"
      />
      <AnimatedCircle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={stroke}
        strokeWidth={1}
        fill="none"
        strokeDasharray={`${circumference} ${circumference}`}
        strokeDashoffset={offset as unknown as number}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </Svg>
  );
}
