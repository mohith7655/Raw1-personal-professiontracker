import { StyleSheet, TextStyle } from 'react-native';

/**
 * Horizon design system.
 *
 * Two horizons, two accents: blue is personal, emerald is professional, and a
 * screen only ever wears one of them. Everything else is neutral — white cards
 * on a light ground, one hairline, generous padding, and 16px corners.
 *
 * Token names track the Tailwind scale the design was specified in, so a class
 * like `bg-primary` or `rounded-2xl` has an obvious counterpart here.
 */

export const color = {
  /** Personal horizon, and the app's default accent. */
  primary: '#3b82f6',
  primaryFixed: '#dbeafe',
  primaryInk: '#1d4ed8',

  /** Professional horizon. */
  secondary: '#047857',
  secondaryFixed: '#d1fae5',
  secondaryInk: '#065f46',

  /**
   * The wordmark, and only the wordmark.
   *
   * Deliberately outside the accent pair: the name is the one thing on screen
   * that does not change with which half of the app you are in. Kept clear of
   * `warn` and `overdue` below, which are close in hue and carry meaning — an
   * orange that reads as a state is an orange that cannot be a name.
   */
  brand: '#ea580c',

  /** The ground behind the cards. Cards themselves are white. */
  surface: '#f8f9fa',
  card: '#ffffff',
  line: '#e5e7eb',

  ink: '#111827',
  inkSoft: '#6b7280',
  inkFaint: '#9ca3af',
  onAccent: '#ffffff',

  /** Reserved for state, never decoration. */
  good: '#059669',
  warn: '#d97706',
  /**
   * A check-in whose hour went by unanswered, and one that is properly behind.
   *
   * Two tones rather than one because "you have not got to it yet" and "this
   * is two check-ins behind" are different messages, and a single colour makes
   * the first as loud as the second — which is how a nudge becomes noise.
   */
  late: '#d97706',
  lateFixed: '#fef3c7',
  overdue: '#dc2626',
  overdueFixed: '#fee2e2',
  danger: '#dc2626',

  /** Measures that carry their own conventional colour on the health screen. */
  heart: '#e11d48',
  water: '#0ea5e9',
  sleep: '#6366f1',

  /**
   * The bottom bar keeps its own three tones.
   *
   * It sits under every screen, so it does not take the accent of whichever
   * horizon is above it — a bar that changed colour on each tab would make the
   * one fixed thing on screen the least stable. The idle tone is deliberately
   * dark: these are the app's four destinations, not disabled controls.
   */
  navActive: '#047857',
  navActiveFixed: '#a7f3d0',
  /**
   * The floating bar's own ground, and the pill on it.
   *
   * Solid and dark, against a page that is white cards on near-white. This is
   * the one inversion in the system and it is what makes the bar read as
   * floating at all: a white capsule on a #f8f9fa page has nothing to separate
   * itself from, and no amount of shadow rescues it.
   */
  navSurface: '#1f2937',
  navSurfacePill: '#3f4a5a',
  /** Idle glyphs on the dark bar. Light enough to read, quiet enough to rank below the selected one. */
  navSurfaceIdle: '#9ca9bb',
  /**
   * Ink on the active pill. Darker than `navActive` because the selected tab
   * now sits on a mint fill rather than on white, and the mid-green that read
   * cleanly against the card is thin against its own tint.
   */
  navActiveInk: '#064e3b',
  navIdle: '#374151',

  // ── migration shim ───────────────────────────────────────────────────
  // The screens not yet rebuilt on the Horizon system read these names. They
  // are aliases onto the palette above, not a second palette: an old screen
  // picks up the new colours without being touched, and each one can be
  // deleted as its screen is redrawn.
  /** @deprecated use `surface` */
  background: '#f8f9fa',
  /** @deprecated use `ink` */
  textDark: '#111827',
  /** @deprecated use `inkSoft` */
  textMuted: '#6b7280',
  /** @deprecated use `onAccent` */
  textLight: '#ffffff',
  /** @deprecated use `line` */
  muted: '#e5e7eb',
  /** @deprecated use `primary` */
  personal: '#3b82f6',
  /** @deprecated use `secondary` */
  professional: '#047857',
  /** @deprecated use `inkFaint` */
  disabled: '#9ca3af',
} as const;

export type Accent = 'primary' | 'secondary';

/** The accent pair for a horizon, so a screen can be themed by one prop. */
export const accentOf = (accent: Accent) =>
  accent === 'secondary'
    ? { base: color.secondary, fixed: color.secondaryFixed, ink: color.secondaryInk }
    : { base: color.primary, fixed: color.primaryFixed, ink: color.primaryInk };

export const radius = {
  none: 0,
  sm: 6,
  md: 10,
  lg: 12,
  /** `rounded-2xl` — the card radius, and the default for anything raised. */
  xl: 16,
  full: 999,
} as const;

export const font = {
  regular: 'Inter',
  medium: 'InterMedium',
  semibold: 'InterSemiBold',
  bold: 'InterBold',
} as const;

/** 1px hairline. The only border in the system; cards carry no shadow. */
export const hairline = {
  borderWidth: StyleSheet.hairlineWidth < 1 ? 1 : StyleSheet.hairlineWidth,
  borderColor: color.line,
} as const;

export const type = StyleSheet.create({
  /** Screen titles — "Health Status", "October 2023". */
  h1: { fontFamily: font.bold, fontSize: 26, lineHeight: 32, color: color.ink } as TextStyle,
  h2: { fontFamily: font.semibold, fontSize: 20, lineHeight: 26, color: color.ink } as TextStyle,
  h3: { fontFamily: font.semibold, fontSize: 17, lineHeight: 22, color: color.ink } as TextStyle,

  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: color.ink },
  bodyMuted: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: color.inkSoft },
  small: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: color.inkSoft },

  /** Card eyebrows — "HEALTH SCORE", "STEPS". Small, spaced, never shouted. */
  eyebrow: {
    fontFamily: font.semibold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: color.inkSoft,
  } as TextStyle,

  /** The big number on a metric card. */
  metric: { fontFamily: font.bold, fontSize: 30, lineHeight: 36, color: color.ink } as TextStyle,
  metricSm: { fontFamily: font.bold, fontSize: 22, lineHeight: 28, color: color.ink } as TextStyle,
  /** The unit or denominator trailing a metric. */
  unit: { fontFamily: font.medium, fontSize: 13, color: color.inkSoft } as TextStyle,

  button: { fontFamily: font.semibold, fontSize: 15 } as TextStyle,
  tab: { fontFamily: font.medium, fontSize: 11 } as TextStyle,

  // ── migration shim ───────────────────────────────────────────────────
  // As with the colours above: the not-yet-rebuilt screens read these, and
  // each disappears when its screen is redrawn on the styles above.
  /** @deprecated use `eyebrow` */
  label: {
    fontFamily: font.semibold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: color.inkSoft,
  } as TextStyle,
  /** @deprecated use `metric` */
  data: { fontFamily: font.bold, fontSize: 30, lineHeight: 36, color: color.ink } as TextStyle,
  /** @deprecated use `body` */
  dataSm: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: color.ink },
  /** @deprecated use `small` */
  dataXs: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: color.inkSoft },
});

/** 4px base, matching the Tailwind spacing scale the design was drawn on. */
export const space = (n: number) => n * 4;

/**
 * The floating tab bar, as geometry rather than as one component's private
 * numbers.
 *
 * Two bars sit in this slot: the app's four destinations at the root, and a
 * screen's own sub-views on the pages below it. They are the same object in
 * two places — same dark capsule, same pill, same corner — and the only way to
 * keep them that way is for neither of them to own the measurements. A screen
 * that invents its own bottom bar is a screen the user has to re-learn.
 */
export const nav = {
  /** The pill around the active tab, and so the height of every tab. */
  pillHeight: 44,
  /** Sized to the widest label rather than to each one, so tabs align. */
  pillMinWidth: 64,
  /** The capsule's inset around the pills. */
  barPadding: 5,
  /** Between tabs — near-touching, so the row reads as one control. */
  gap: 2,
  /** The capsule's float above the safe-area edge. */
  dockGap: 14,
  /** What a scroll view must clear so its last row is never under the bar. */
  scrollClearance: 96,
} as const;

/**
 * The capsule itself. Solid and dark against a page of white cards on
 * near-white: this is the system's one inversion, and it is what makes the bar
 * read as floating rather than as a strip welded to the bottom of the screen.
 *
 * No border. On a dark capsule a hairline reads as a seam, not a boundary —
 * the fill is the edge.
 */
export const navBar = {
  flexDirection: 'row',
  alignItems: 'center',
  alignSelf: 'center',
  gap: nav.gap,
  backgroundColor: color.navSurface,
  borderRadius: radius.full,
  paddingHorizontal: nav.barPadding,
  paddingVertical: nav.barPadding,
  shadowColor: '#0f172a',
  shadowOpacity: 0.26,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 8 },
  elevation: 12,
} as const;

/**
 * One tab's footprint, and the active pill's paint.
 *
 * The radius is half the height rather than `radius.full`. A radius of 999 on
 * a box this size is dropped rather than clamped on the Android release build,
 * and the active tab came out as a rectangle.
 */
export const navPill = {
  alignItems: 'center',
  justifyContent: 'center',
  gap: 2,
  height: nav.pillHeight,
  minWidth: nav.pillMinWidth,
  paddingHorizontal: 6,
  borderRadius: nav.pillHeight / 2,
} as const;

/** Ink on the bar: white when selected, quiet-but-legible when not. */
export const navTint = (on: boolean) => (on ? color.onAccent : color.navSurfaceIdle);

/** How far the capsule floats above the gesture bar on a given device. */
export const navDockPadding = (insetBottom: number) =>
  Math.max(insetBottom, 8) + nav.dockGap;

export const TRANSITION_MS = 220;
