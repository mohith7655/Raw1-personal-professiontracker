import { Platform, type ViewStyle } from 'react-native';

/**
 * The height of the viewport that is actually on screen, on web.
 *
 * Expo's HTML reset sizes html, body and #root with `height: 100%`. On a phone
 * browser that percentage resolves against the large viewport — the height the
 * page would have if the URL bar were collapsed — so while the URL bar is
 * showing, the page is taller than the part you can see. The tab bar is pinned
 * to the bottom of that page, which put it behind the URL bar or below the fold
 * entirely; and because the same reset sets `body { overflow: hidden }`, there
 * was no scrolling down to it. Hence half a tab bar, or none.
 *
 * `dvh` is the same measurement taken against the viewport as it currently
 * stands, and it follows the URL bar as it hides and returns. Web only: on
 * native the flex root already fills the window, and safe-area insets handle
 * the gesture bar.
 */
export const VIEWPORT: ViewStyle | null =
  Platform.OS === 'web' ? ({ height: '100dvh' } as unknown as ViewStyle) : null;

/**
 * Pins the tab bar to the viewport itself on web, not to the app root.
 *
 * `position: absolute` anchors to the nearest positioned ancestor, which is the
 * root view — so the bar only lands on the bottom edge of the window while the
 * root is exactly as tall as the window. That held on the phone and on a
 * maximised desktop window, and came apart everywhere else: a short window, a
 * zoom level, a browser whose chrome is a different height, and the root ends
 * up taller than what you can see, taking the bar down past the fold with it.
 * With `body { overflow: hidden }` from Expo's reset there is no scrolling to
 * reach it, so it is simply half a bar.
 *
 * `fixed` measures against the viewport regardless of what any ancestor is
 * doing, which is the one thing this element actually needs. Native has no such
 * value and does not need one — the root there is the window by construction.
 */
export const NAV_PIN: ViewStyle | null =
  Platform.OS === 'web' ? ({ position: 'fixed' } as unknown as ViewStyle) : null;

