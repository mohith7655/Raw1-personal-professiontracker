import { StyleSheet, TextStyle } from 'react-native';

/**
 * Personal Tracker design tokens.
 *
 * Larken and Switzer are licensed faces, so Fraunces and Inter stand in at the
 * same optical weights — the hierarchy holds without the paid files.
 */
export const color = {
  primary: '#2C363F',
  background: '#F7F7F4',
  personal: '#A3B19B',
  professional: '#6E7A83',
  surface: '#FFFFFF',
  textDark: '#1A1D20',
  textLight: '#FCFCFC',
  muted: '#D1D3D0',
} as const;

export const radius = {
  none: 0,
  sm: 4,
} as const;

export const font = {
  heading: 'Larken',
  body: 'Switzer',
  bodyMedium: 'SwitzerMedium',
  mono: 'JetBrainsMono',
  monoMedium: 'JetBrainsMonoMedium',
} as const;

/** 1px hairline — the only border in the system. No shadows anywhere. */
export const hairline = {
  borderWidth: StyleSheet.hairlineWidth < 1 ? 1 : StyleSheet.hairlineWidth,
  borderColor: color.muted,
} as const;

export const type = StyleSheet.create({
  h1: { fontFamily: font.heading, fontSize: 36, lineHeight: 40, color: color.textDark },
  h2: { fontFamily: font.heading, fontSize: 32, lineHeight: 36, color: color.textDark },
  h3: { fontFamily: font.heading, fontSize: 28, lineHeight: 32, color: color.textDark },
  body: { fontFamily: font.body, fontSize: 16, lineHeight: 24, color: color.textDark },
  label: {
    fontFamily: font.bodyMedium,
    fontSize: 12,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: color.textDark,
  } as TextStyle,
  button: { fontFamily: font.bodyMedium, fontSize: 14, letterSpacing: 0.2 },
  data: { fontFamily: font.mono, fontSize: 24, color: color.textDark },
  dataSm: { fontFamily: font.mono, fontSize: 14, color: color.textDark },
  dataXs: { fontFamily: font.mono, fontSize: 12, color: color.textDark },
});

export const space = (n: number) => n * 8;

/** Screen transitions: 300ms ease-out, per spec. */
export const TRANSITION_MS = 300;
export const EASE_OUT = [0.16, 1, 0.3, 1] as const;
