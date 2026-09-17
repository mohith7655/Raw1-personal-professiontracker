import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { inbox } from '../lib/inbox';
import { useStore } from '../store';
import { MicGlyph } from './MicGlyph';
import { color, font, navBar, navDockPadding, navPill, navTint, radius, type } from '../theme';

/** The app's three places. Timeline reads across both horizons. */
export type Tab = 'timeline' | 'personal' | 'professional';

/**
 * Chronology first.
 *
 * The month grid used to hold this slot, and it was the odd one out: every
 * other tab is something you read, and that one was somewhere you navigated.
 * It has not gone — it is on the dashboard's own list, which is where a place
 * you visit occasionally belongs. What replaced it is the timeline, which is
 * the same journal the other three tabs slice up, read end to end.
 */
export const TABS: { key: Tab; label: string }[] = [
  { key: 'timeline', label: 'Timeline' },
  { key: 'personal', label: 'Personal' },
  { key: 'professional', label: 'Professional' },
];

/**
 * The bottom bar — a floating capsule rather than a full-width shelf.
 *
 * Detached from the edges on purpose. A bar welded to the bottom of the screen
 * reads as part of the chrome; one that floats above the page reads as a
 * control sitting on top of it, and the content scrolling visibly past its
 * sides is what tells you there is more page down there. The active tab takes a
 * filled pill around the icon and its label together, so the selected item is
 * one shape rather than an icon with a highlight behind it.
 *
 * The fourth seat is not a tab. Health used to sit there and it was never a
 * fourth part of a life — it is the same day the Personal tab is about, and it
 * reads as a section of that page now. What takes the seat is the pair of
 * controls the bar was missing: what is waiting, and the way to say something.
 * Those were a bell in the top corner and a button floating over the bottom
 * right — two controls at opposite ends of the screen for the two things you
 * open this app to do. One seat, one badge, one sheet. See `ActionHub`.
 *
 * It is drawn deliberately unlike the three beside it: a filled accent circle,
 * with no selected state, because it goes nowhere. A tab you can be *on* and a
 * button that opens something are different promises, and a bar that drew them
 * the same way would be making the wrong one.
 *
 * One active tone for all three tabs rather than the horizon accents used above
 * it: this bar is the one element present on every screen, and a colour that
 * changed underfoot would make the most fixed thing on screen the least
 * predictable. Idle tabs are dark, not grey — they are destinations, and a
 * faded tab reads as a disabled one.
 */
export function BottomNav({
  active,
  onChange,
  onNotifications,
  onFlows,
  style,
}: {
  active: Tab;
  onChange: (tab: Tab) => void;
  /** Pressed: what the app asked and never heard — see `NotificationsSheet`. */
  onNotifications: () => void;
  /** Held: the day's questions and every kind of entry — see `CaptureDial`. */
  onFlows: () => void;
  /** The caller pins this to the bottom of the viewport. */
  style?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  /**
   * What is outstanding, counted here rather than handed in.
   *
   * `App` deliberately does not subscribe to the journal — it would re-render
   * the whole tree on every write — so a count passed down from there would be
   * stale. This is where the header read it from before the bell moved, and
   * `useMemo` on the journal is what makes it safe in a component mounted for
   * the life of the app. See `inbox`.
   */
  const waiting = React.useMemo(() => inbox(state).length, [state]);

  return (
    // The outer view carries the safe-area gap; the capsule inside is what is
    // actually painted, so the bar floats clear of the gesture bar rather than
    // padding itself into a taller rectangle.
    <View
      style={[styles.dock, { paddingBottom: navDockPadding(insets.bottom) }, style]}
      pointerEvents="box-none"
    >
      <View style={styles.bar}>
        {TABS.map(({ key, label }) => {
          const on = key === active;
          const tint = navTint(on);

          return (
            <Pressable
              key={key}
              onPress={() => onChange(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={label}
              style={styles.tab}
            >
            {/* The pill sits behind the icon only, so the label keeps its
                baseline whether or not the tab is the active one.

                collapsable={false} is load-bearing. An inactive tab's pill is a
                box with size and no paint, which Android is free to flatten
                away into its parent; the tab that later becomes active then had
                its corners applied to a view that no longer existed, and the
                indicator rendered as a mint rectangle. Pinning the view keeps
                it a real one for the whole of its life. */}
              <View collapsable={false} style={[styles.pill, on && styles.pillOn]}>
                <TabIcon tab={key} tint={tint} />
                <Text
                  style={[styles.label, { color: tint }, on && styles.labelOn]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </View>
            </Pressable>
          );
        })}

        {/* One seat, two gestures, and they are not the same errand.

            Pressed, it answers "what is waiting" — which is the question the
            badge on it has already raised, so a press is the reply to the
            thing that got your attention. Held, it opens the dial: the day's
            questions on the rings and every kind of entry around them.

            They were one sheet with the ways in stacked above the list, which
            made the commonest thing anybody does here — say something — cost a
            press and then a second press past a list they had not asked to
            read. A gesture each costs nothing and keeps both one move. */}
        <Pressable
          onPress={onNotifications}
          onLongPress={onFlows}
          delayLongPress={260}
          accessibilityRole="button"
          accessibilityLabel={
            waiting > 0 ? `${waiting} waiting, not answered` : 'Nothing waiting'
          }
          accessibilityHint="Hold for the day's questions and every kind of entry"
          style={styles.tab}
        >
          {/* A count, not a dot: "something is waiting" and "nine things are
              waiting" are different sentences and only the second gets acted
              on. Past nine it stops counting, because the exact size of a
              backlog stops mattering once it is a backlog. */}
          <View collapsable={false} style={styles.action}>
            <MicGlyph size={20} tint={color.onAccent} weight={2} />
            {waiting > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{waiting > 9 ? '9+' : waiting}</Text>
              </View>
            )}
          </View>
        </Pressable>
      </View>
    </View>
  );
}

/** Every tab glyph is drawn at this size. */
const ICON = 19;

function TabIcon({ tab, tint }: { tab: Tab; tint: string }) {
  const line = { stroke: tint, strokeWidth: 1.9, fill: 'none' } as const;

  if (tab === 'timeline') {
    // A line with events on it — the same figure the dashboard's check-in rail
    // draws, so the tab and the thing it opens are recognisably one idea.
    return (
      <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
        <Path d="M4 12h16" {...line} strokeLinecap="round" />
        <Circle cx={8} cy={12} r={2.4} {...line} />
        <Circle cx={16} cy={12} r={2.4} {...line} />
        <Path d="M8 5.5v4M16 14.5v4" {...line} strokeLinecap="round" />
      </Svg>
    );
  }

  if (tab === 'personal') {
    // A person and a pencil: this is the half of the app you write yourself.
    return (
      <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
        <Circle cx={10.5} cy={7.5} r={3.5} {...line} />
        <Path
          d="M4 19.5c0-3.2 2.9-5.5 6.5-5.5 1 0 1.9.2 2.7.5"
          {...line}
          strokeLinecap="round"
        />
        <Path
          d="M14.8 20.2l4.8-4.8a1.45 1.45 0 0 0-2.05-2.05l-4.8 4.8v2.05h2.05z"
          {...line}
          strokeLinejoin="round"
        />
      </Svg>
    );
  }

  // Professional, and the last of the three. There is no fourth glyph: the
  // fourth seat draws a microphone, because it is a button rather than a tab.
  return (
    <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
      <Rect x={3} y={7} width={18} height={13} rx={2.4} {...line} />
      <Path d="M9 7V5.6A1.6 1.6 0 0 1 10.6 4h2.8A1.6 1.6 0 0 1 15 5.6V7" {...line} strokeLinecap="round" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  // Transparent, and box-none: this spans the width only to centre the capsule,
  // and must not swallow taps either side of it.
  dock: { alignItems: 'center', paddingHorizontal: 12 },
  // The capsule, its pill, and the gap they float at are all shared with the
  // per-screen bar in SegmentedTabs. See the `nav*` tokens in the theme: two
  // bars land in this slot and they have to be the same object.
  bar: navBar,
  tab: { alignItems: 'center', justifyContent: 'center' },
  /**
   * Icon over label, and every tab keeps its name.
   *
   * Hiding the idle labels saved width but cost the thing a tab bar is for:
   * four unlabelled glyphs are a puzzle, and the reference this is modelled on
   * labels all of them. The pill is sized to the widest word instead.
   */
  pill: navPill,
  // The radius is repeated with the paint so the shape and the fill always
  // arrive together, the way Card and the capture button already declare theirs.
  pillOn: { backgroundColor: color.navSurfacePill, borderRadius: navPill.borderRadius },
  /**
   * The action seat: a filled circle, where the tabs are a rounded pill.
   *
   * Round and accented rather than wearing the bar's own pill colour, and it
   * never takes a selected state. Both differences do the same job — this one
   * takes you nowhere, and nothing about it should suggest it can be the tab
   * you are on.
   */
  action: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Ringed in the bar's own ground, so it reads as sitting on the circle. */
  badge: {
    position: 'absolute',
    top: -2,
    right: -3,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: radius.full,
    backgroundColor: color.overdue,
    borderWidth: 1.6,
    borderColor: color.navSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    ...type.tab,
    fontSize: 9.5,
    lineHeight: 12,
    color: color.onAccent,
    fontFamily: font.bold,
  },
  label: { ...type.tab, fontSize: 10 },
  labelOn: { fontFamily: font.semibold },
});
