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

/**
 * Two values the palette and the bottom bar both need. Named once, because a
 * grey that means "quiet" and a wash that means "the accent, barely" are the
 * same decision wherever they are spent.
 */
const inkFaint = '#9ca3af';
const blueWash = '#eff6ff';

export const color = {
  /** Personal horizon, and the app's default accent. */
  primary: '#3b82f6',
  primaryFixed: '#dbeafe',
  primaryInk: '#1d4ed8',
  /**
   * The accent as a filled control's ground — the capture button on the dock.
   *
   * One step down from `primary`, and the light bar is what made the step
   * necessary: `primary` on white reads as a pale disc, and this is the one
   * control on the bar that has to hold its weight.
   */
  primaryStrong: '#2563eb',

  /** Professional horizon. */
  secondary: '#047857',
  secondaryFixed: '#d1fae5',
  secondaryInk: '#065f46',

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
  primarySoft: blueWash,
  /** The single dimmed layer behind an app-owned popup. */
  modalScrim: 'rgba(17, 24, 39, 0.42)',

  ink: '#111827',
  inkSoft: '#6b7280',
  inkFaint,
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
   * The floating bar's own ground, and the pill on it.
   *
   * The bar sits under every screen, so it never takes the accent of whichever
   * horizon is above it — a bar that changed colour on each tab would make the
   * one fixed thing on screen the least stable. The selected tab is always
   * `primary` on `navSurfacePill`, in either half of the app; see `navTint`.
   *
   * The capsule was solid and dark for a long time, on the argument that a
   * near-white bar on a near-white page has nothing to separate itself from.
   * What it actually had was the heaviest object on the screen sitting under
   * every page, so the eye landed on the navigation before the day. It is
   * white now, and the separating is done by the hairline and the float
   * shadow on `navBar` — which is how every other raised surface here does it.
   *
   * A dark floating menu still exists, on the capture dial: that is
   * `inkSurface`, which is what this token used to be.
   */
  navSurface: '#ffffff',
  navSurfacePill: blueWash,
  /** Idle glyphs on the light bar: present, and ranked below the selected one. */
  navSurfaceIdle: inkFaint,
  /** The capture dial's pills — a dark menu thrown over a dimmed page. */
  inkSurface: '#1f2937',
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

/**
 * How far a part of the screen fades while it waits on something above it.
 *
 * `waiting` is the rest of a form before it has been filed — see
 * `AfterFiling`. Faint enough to say "not yet", not so faint that what comes
 * next cannot be read ahead of time.
 */
export const opacity = { waiting: 0.4 } as const;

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

/** Shared page and form rhythm. Compact by default; content can still grow. */
export const layout = {
  pageGutter: space(4),
  pageTop: space(3),
  sectionGap: space(3),
  controlGap: space(2),
  sheetGutter: space(2.5),
  sheetTop: space(2),
} as const;

/**
 * A category, shown or chosen: filled solid with its own colour, its icon and
 * its word in `onAccent` on top.
 *
 * Only categories. A tag is never filled — it is its icon and its hashed word
 * in its own colour, with nothing behind them — so the two can be told apart
 * at a glance on any row that carries both. See `TagWord`, and RULES.md.
 *
 * Every tag colour is dark enough to carry white text; see `TAG_COLORS`.
 */
export const solid = (hex: string) => ({ backgroundColor: hex, borderColor: hex }) as const;

/**
 * The floating tab bar, as geometry rather than as one component's private
 * numbers.
 *
 * Two bars sit in this slot: the app's four destinations at the root, and a
 * screen's own sub-views on the pages below it. They are the same object in
 * two places — same capsule, same pill, same corner — and the only way to
 * keep them that way is for neither of them to own the measurements. A screen
 * that invents its own bottom bar is a screen the user has to re-learn.
 */
export const nav = {
  /** The pill around the active tab, and so the height of every tab. */
  pillHeight: 44,
  /**
   * Sized to the widest label rather than to each one, so tabs align.
   *
   * 56 rather than 64 since Insights took the fourth seat: four pills and the
   * capture button have to sit inside a 360-point phone with the dock's own
   * margin still around them, and the labels themselves set the real width
   * anyway — this is the floor, not the size.
   */
  pillMinWidth: 56,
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
 * The capsule itself. White, on a page of white cards on near-white: it
 * floats on its shadow and its hairline rather than on an inversion, so the
 * navigation is no longer the heaviest object on every screen.
 *
 * The hairline is the edge. On the dark capsule this replaced, a border read
 * as a seam and the fill did the work; a light capsule on a light page has to
 * be given its boundary, and it is the same hairline every other raised
 * surface here wears.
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
  ...hairline,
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

/** Ink on the bar: the accent when selected, quiet-but-legible when not. */
export const navTint = (on: boolean) => (on ? color.primary : color.navSurfaceIdle);

/** How far the capsule floats above the gesture bar on a given device. */
export const navDockPadding = (insetBottom: number) =>
  Math.max(insetBottom, 8) + nav.dockGap;

export const TRANSITION_MS = 220;
