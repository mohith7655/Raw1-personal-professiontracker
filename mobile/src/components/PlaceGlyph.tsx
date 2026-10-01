import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { PlaceKind } from '../types';
import { LocationGlyph } from './LocationGlyph';
import { TagGlyph } from './TagGlyph';

/**
 * What sort of place a place is, as a mark: a house, a case, a dumbbell.
 *
 * Drawn rather than an emoji because the kinds are a control now — the menu
 * over the saved places and the strip a place's kind is chosen on — and an
 * emoji is content, never a control's icon. On the tag glyphs' grid and
 * stroke, so a kind reads as one of the app's own marks.
 *
 * Food is the tag glyph's meal and Other the saved-location pin, rather than
 * second drawings of either.
 */
export function PlaceGlyph({ kind, color, size = 16 }: { kind: PlaceKind; color: string; size?: number }) {
  if (kind === 'food') return <TagGlyph name="meal" color={color} size={size} />;
  if (kind === 'other') return <LocationGlyph tint={color} size={size} />;

  const line = {
    stroke: color,
    strokeWidth: 1.7,
    fill: 'none' as const,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID={`place-glyph-${kind}`}>
      {kind === 'home' && (
        <>
          <Path d="M3.5 11 12 4l8.5 7" {...line} />
          <Path d="M5.5 9.5V19A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V9.5" {...line} />
          <Path d="M10 20.5v-5h4v5" {...line} />
        </>
      )}
      {kind === 'work' && (
        <>
          <Rect x={3} y={7} width={18} height={13} rx={2.4} {...line} />
          <Path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3 12.5h18" {...line} />
        </>
      )}
      {kind === 'gym' && (
        <>
          <Rect x={5} y={6.5} width={3} height={11} rx={1} {...line} />
          <Rect x={16} y={6.5} width={3} height={11} rx={1} {...line} />
          <Path d="M2.5 12H5M8 12h8M19 12h2.5" {...line} />
        </>
      )}
      {kind === 'outdoors' && (
        <>
          <Path d="M12 3.5 6.5 11h3l-4 5.5h13l-4-5.5h3z" {...line} />
          <Path d="M12 16.5v4" {...line} />
        </>
      )}
      {kind === 'social' && (
        <>
          <Circle cx={9} cy={8} r={3.5} {...line} />
          <Path d="M3 20v-1a4.5 4.5 0 0 1 4.5-4.5h3A4.5 4.5 0 0 1 15 19v1" {...line} />
          <Path d="M15.5 4.7a3.5 3.5 0 0 1 0 6.6M18 14.8a4.5 4.5 0 0 1 3 4.2v1" {...line} />
        </>
      )}
      {kind === 'errand' && (
        <>
          <Path d="M6.5 3.5 4 7v11.5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7l-2.5-3.5z" {...line} />
          <Path d="M4 7h16M15.5 10.5a3.5 3.5 0 0 1-7 0" {...line} />
        </>
      )}
    </Svg>
  );
}
