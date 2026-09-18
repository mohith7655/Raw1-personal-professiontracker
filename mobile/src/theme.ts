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
  /**
   * A filled well: progress tracks, a quiet chip ground, the pressed state of
   * a light control.
   *
   * One token because it was five. Progress tracks were `#eef0f2` on three
   * screens and `#e9ecef` on a fourth; a chip ground was `#f1f5f9` in one
   * component, `#f8fafc` in another and `#f3f4f6` in a third; a menu's hover
   * was `#eef2f7`. Every one of those is the same instruction — sink this
   * surface slightly below the card it is on — and no two of them were the
   * same grey, which is visible the moment two of these sit on one screen.
   */
  sunken: '#eef0f2',
  /** The palest wash of the accent — a tint, where `primaryFixed` is a fill. */
  primarySoft: '#eff6ff',
  /** The single dimmed layer behind an app-owned popup. */
  modalScrim: 'rgba(17, 24, 39, 0.42)',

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
  /** Danger, as a fill and as text on that fill — a destructive confirmation. */
  dangerSoft: '#fef2f2',
  dangerInk: '#b91c1c',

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
} as const;

export type Accent = 'primary' | 'secondary';

/** The accent pair for a horizon, so a screen can be themed by one prop. */
export const accentOf = (accent: Accent) =>
  accent === 'secondary'
    ? { base: color.secondary, fixed: color.secondaryFixed, ink: color.secondaryInk }
    : { base: color.primary, fixed: color.primaryFixed, ink: color.primaryInk };

export const radius = {
  none: 0,
  /** A dot, a tick, a 4px bar — the smallest thing that is still rounded. */
  xs: 4,
  sm: 6,
  md: 10,
  lg: 12,
  /** `rounded-2xl` — the card radius, and the default for anything raised. */
  xl: 16,
  full: 999,
} as const;

/**
 * The app's one face, at four weights.
 *
 * Poppins — a geometric sans, so the letterforms are close to circles and the
 * numerals are even-width, which suits a page that is mostly counts, times and
 * short labels. Named by weight rather than by family on purpose: every
 * `fontFamily` in the app comes from here, so changing the face is this object
 * and the four `useFonts` entries in App.tsx, and nothing else.
 *
 * The names must match those `useFonts` keys exactly — React Native resolves a
 * face by name, not by family plus weight, so there is no synthetic bolding to
 * fall back on. A typo here is invisible in Expo Go and silently ships the
 * system face in a release build.
 */
export const font = {
  regular: 'Sans',
  medium: 'SansMedium',
  semibold: 'SansSemiBold',
  bold: 'SansBold',
} as const;

/** 1px hairline. The only border in the system. */
export const hairline = {
  borderWidth: StyleSheet.hairlineWidth < 1 ? 1 : StyleSheet.hairlineWidth,
  borderColor: color.line,
} as const;

/**
 * How far a surface sits off the page. Three heights, and nothing between.
 *
 * There were nine. Shadows were written per component — three different
 * shadow colours (`#000`, `#000000`, `#0f172a`) across nine opacities from
 * 0.04 to 0.3 — so a card on one screen floated differently from the same
 * card on the next, and the difference is exactly the sort a reader feels
 * without being able to name.
 *
 * The colour is a deep blue-grey rather than black: a neutral-black shadow on
 * a warm-white page reads as dirt, and the page's own ink is blue-biased.
 */
const SHADOW = '#0f172a';

export const lift = {
  /** A card on the page. Barely there — the hairline does most of the work. */
  card: {
    shadowColor: SHADOW,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  /** Something the user has opened or focused: a sheet, an expanded row. */
  raised: {
    shadowColor: SHADOW,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 6,
  },
  /** Off the page entirely: the tab bar, the capture button, a menu. */
  float: {
    shadowColor: SHADOW,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 12,
  },
} as const;

/**
 * The block palette: one triple per kind of thing a day is made of.
 *
 * `base` is the mark on the rail, `fixed` the surface behind a card of that
 * kind, `ink` the text on that fixed surface — the same three-part shape
 * `accentOf` returns, so a block tone and a horizon accent are interchangeable
 * wherever a component just needs "an accent".
 *
 * In the theme because it was in two components. `CheckInTimeline` and
 * `RoutineTimeline` draw the same day in two shapes and each carried its own
 * copy of this table, so the day was consistent only until somebody edited one
 * of them.
 */
export const blockTone = {
  focus: { base: '#3b82f6', fixed: '#eff6ff', ink: '#1d4ed8' },
  meal: { base: '#f59e0b', fixed: '#fffbeb', ink: '#b45309' },
  break: { base: '#10b981', fixed: '#ecfdf5', ink: '#047857' },
  personal: { base: '#8b5cf6', fixed: '#f5f3ff', ink: '#6d28d9' },
  meeting: { base: '#f43f5e', fixed: '#fff1f2', ink: '#be123c' },
} as const;

export type BlockTone = keyof typeof blockTone;

/** The tone for a kind, falling back to the quietest of them. */
export const toneOf = (kind: string) =>
  blockTone[kind as BlockTone] ?? blockTone.break;

/**
 * The scale, fitted to Poppins.
 *
 * Two things about this face drive every number below. Its letterforms are
 * near-circular, so a line of it is wider than the same string in a grotesque
 * and headings need negative tracking to stop reading as spaced-out; and its
 * ascenders and descenders are long against its x-height, so a line height
 * that was comfortable before is tight now. Headings are pulled in, leading is
 * pushed out, and uppercase labels — where the round forms crowd worst — get
 * the most tracking of anything here.
 */
export const type = StyleSheet.create({
  /** Screen titles — "Health Status", "October 2023". */
  h1: {
    fontFamily: font.bold,
    fontSize: 25,
    lineHeight: 32,
    letterSpacing: -0.5,
    color: color.ink,
  } as TextStyle,
  h2: {
    fontFamily: font.semibold,
    fontSize: 19,
    lineHeight: 26,
    letterSpacing: -0.3,
    color: color.ink,
  } as TextStyle,
  h3: {
    fontFamily: font.semibold,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.2,
    color: color.ink,
  } as TextStyle,

  body: { fontFamily: font.regular, fontSize: 14.5, lineHeight: 22, color: color.ink },
  bodyMuted: { fontFamily: font.regular, fontSize: 14.5, lineHeight: 22, color: color.inkSoft },
  small: { fontFamily: font.regular, fontSize: 12.5, lineHeight: 19, color: color.inkSoft },

  /** Card eyebrows — "HEALTH SCORE", "STEPS". Small, spaced, never shouted. */
  eyebrow: {
    fontFamily: font.semibold,
    fontSize: 10.5,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: color.inkSoft,
  } as TextStyle,

  /** The big number on a metric card. */
  metric: {
    fontFamily: font.bold,
    fontSize: 29,
    lineHeight: 36,
    letterSpacing: -0.8,
    color: color.ink,
  } as TextStyle,
  metricSm: {
    fontFamily: font.bold,
    fontSize: 21,
    lineHeight: 28,
    letterSpacing: -0.5,
    color: color.ink,
  } as TextStyle,
  /** The unit or denominator trailing a metric. */
  unit: { fontFamily: font.medium, fontSize: 12.5, color: color.inkSoft } as TextStyle,

  button: { fontFamily: font.semibold, fontSize: 14.5, letterSpacing: -0.1 } as TextStyle,
  tab: { fontFamily: font.medium, fontSize: 10.5 } as TextStyle,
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
  ...lift.float,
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
