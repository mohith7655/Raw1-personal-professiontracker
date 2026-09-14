import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

/**
 * The app's microphone, drawn once.
 *
 * There are three places a mic is offered now — the floating capture button,
 * the assistant's own page, and the listener mid-turn — and they were three
 * hand-drawn glyphs waiting to drift apart. A microphone that is a capsule and
 * an arc on one screen and an emoji on the next reads as two different
 * features, which is the opposite of what a shared control is for.
 *
 * Stroke-only and sized in one number, so it sits on an accent circle and on a
 * pale one without a second version of itself.
 */
export function MicGlyph({
  size = 26,
  tint,
  /** Thinner at small sizes, or the capsule fills in. */
  weight = 1.9,
}: {
  size?: number;
  tint: string;
  weight?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={9} y={3} width={6} height={11} rx={3} fill="none" stroke={tint} strokeWidth={weight} />
      <Path
        d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"
        fill="none"
        stroke={tint}
        strokeWidth={weight}
        strokeLinecap="round"
      />
    </Svg>
  );
}
