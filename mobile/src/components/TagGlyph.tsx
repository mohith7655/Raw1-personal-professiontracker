import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * A tag's icon, drawn rather than fetched.
 *
 * Eight shapes at one stroke weight, so a row of tags reads as a set instead
 * of a collection of borrowed artwork. They take the tag's colour like the
 * label does — the icon is part of the word, not a badge behind it.
 */
export function TagGlyph({ name, color, size = 16 }: { name: string; color: string; size?: number }) {
  const stroke = { stroke: color, strokeWidth: 1.7, fill: 'none' as const };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID="tag-glyph">
      {name === 'book' && (
        <>
          <Path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H19v14H5.5A1.5 1.5 0 0 0 4 19.5z" {...stroke} strokeLinejoin="round" />
          <Path d="M19 18v2H5.5A1.5 1.5 0 0 1 4 18.5" {...stroke} strokeLinejoin="round" />
        </>
      )}
      {name === 'bulb' && (
        <>
          <Path d="M9 15a6 6 0 1 1 6 0v2H9z" {...stroke} strokeLinejoin="round" />
          <Path d="M10 20h4" {...stroke} strokeLinecap="round" />
        </>
      )}
      {name === 'meal' && (
        <>
          <Path d="M6 3v8a2 2 0 0 0 4 0V3M8 11v10" {...stroke} strokeLinecap="round" />
          <Path d="M17 3c-1.5 2-2 4-2 6a2 2 0 0 0 4 0c0-2-.5-4-2-6zM17 11v10" {...stroke} strokeLinecap="round" />
        </>
      )}
      {name === 'heart' && (
        <Path
          d="M12 20s-7-4.4-7-9.2A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 2.8C19 15.6 12 20 12 20z"
          {...stroke}
          strokeLinejoin="round"
        />
      )}
      {name === 'star' && (
        <Path
          d="M12 4l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4L4.2 9.7l5.4-.8z"
          {...stroke}
          strokeLinejoin="round"
        />
      )}
      {name === 'flag' && (
        <>
          <Path d="M6 21V4" {...stroke} strokeLinecap="round" />
          <Path d="M6 4h11l-2 4 2 4H6z" {...stroke} strokeLinejoin="round" />
        </>
      )}
      {name === 'box' && (
        <Path
          d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-6l-2-2H5a2 2 0 0 0-2 2z"
          {...stroke}
          strokeLinejoin="round"
        />
      )}
      {(name === 'tag' || !KNOWN.has(name)) && (
        <>
          <Path d="M4 11V5a1 1 0 0 1 1-1h6l9 9-7 7-9-9z" {...stroke} strokeLinejoin="round" />
          <Circle cx={8} cy={8} r={1.4} {...stroke} />
        </>
      )}
    </Svg>
  );
}

/** Anything unrecognised falls through to the generic tag shape. */
const KNOWN = new Set(['book', 'bulb', 'meal', 'heart', 'star', 'flag', 'box', 'tag']);
