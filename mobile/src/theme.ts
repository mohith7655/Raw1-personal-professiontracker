import { StyleSheet, TextStyle } from 'react-native';

/**
 * Personal Tracker design tokens.
 *
 * Plain and legible on purpose. The system font at ordinary sizes, black text
 * on white, one grey for anything secondary, and a hairline rule where a
 * boundary is needed. Nothing here is decorative: no display serif, no
 * letter-spaced micro-caps, no monospace numerals, no faded greys that have to
 * be squinted at.
 */
export const color = {
  primary: '#1A1D20',
  background: '#FFFFFF',
  personal: '#4A6B4F',
  professional: '#3D5A80',
  surface: '#FFFFFF',
  textDark: '#111315',
  /** The one secondary tone. Passes AA on the background at every size. */
  textMuted: '#5B6167',
  textLight: '#FFFFFF',
  /** Rules and borders. Never used for text. */
  muted: '#D0D3D6',
  /**
   * A button that cannot be pressed yet. Dimmed, but still dark enough to hold
   * white text — the old disabled grey put white on near-white and the label
   * simply vanished.
   */
  disabled: '#767C82',
} as const;

export const radius = {
  none: 0,
  sm: 4,
} as const;

/**
 * Undefined means the platform's own UI font — San Francisco on iOS, Roboto on
 * Android. It is the face people already read everything else in, so it is the
 * one they read fastest. Kept as a token map so call sites need not change.
 */
export const font = {
  heading: undefined,
  body: undefined,
  bodyMedium: undefined,
  mono: undefined,
  monoMedium: undefined,
} as const;

/** 1px hairline — the only border in the system. No shadows anywhere. */
export const hairline = {
  borderWidth: StyleSheet.hairlineWidth < 1 ? 1 : StyleSheet.hairlineWidth,
  borderColor: color.muted,
} as const;

/**
 * Weight, not family, carries the hierarchy — and only three steps of it, so a
 * heading is obviously a heading without a second typeface to say so.
 */
export const type = StyleSheet.create({
  h1: { fontSize: 30, lineHeight: 36, fontWeight: '700', color: color.textDark } as TextStyle,
  h2: { fontSize: 24, lineHeight: 30, fontWeight: '700', color: color.textDark } as TextStyle,
  h3: { fontSize: 20, lineHeight: 26, fontWeight: '600', color: color.textDark } as TextStyle,
  body: { fontSize: 17, lineHeight: 24, color: color.textDark },
  /** Section and field names. Sentence case, full size — a label is text too. */
  label: { fontSize: 15, fontWeight: '600', color: color.textMuted } as TextStyle,
  button: { fontSize: 17, fontWeight: '600' } as TextStyle,
  /** Numbers. Bold and large enough to read at arm's length. */
  data: { fontSize: 28, fontWeight: '700', color: color.textDark } as TextStyle,
  dataSm: { fontSize: 17, color: color.textDark },
  dataXs: { fontSize: 15, color: color.textMuted },
});

export const space = (n: number) => n * 8;

/** Screen transitions: 300ms ease-out, per spec. */
export const TRANSITION_MS = 300;
export const EASE_OUT = [0.16, 1, 0.3, 1] as const;
