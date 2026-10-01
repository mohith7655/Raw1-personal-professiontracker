import React from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { color, layout, lift, radius, space } from '../theme';
import { PullToClose } from './PullToClose';
import { SheetPull, type SheetHandle } from './SheetPull';

/**
 * The common frame for an app-owned popup.
 *
 * TimeCue's useful part is not its dark paint: it is the single, calm object
 * above a dimmed app. Every internal form uses that shape — a short side gutter,
 * rounded surface, centred drag affordance, then the form's own controls — so
 * a deadline, an entry, and a conversation do not teach three popup layouts.
 */
export function BottomSheet({
  children,
  onClose,
  closeLabel = 'Close',
  animationType = 'fade',
  sheetStyle,
  embedded = false,
  showScrim = false,
  layer = 30,
  flush = false,
  pull,
}: {
  children: React.ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  animationType?: 'fade' | 'slide' | 'none';
  sheetStyle?: StyleProp<Animated.AnimatedProps<ViewStyle>>;
  /** The caller owns the route-level overlay and can opt into this frame's scrim. */
  embedded?: boolean;
  /** Embedded overlays may still need the dimmed dismissal surface. */
  showScrim?: boolean;
  /** Its position among the app's other overlays. */
  layer?: number;
  /**
   * Edge to edge: no side gutter, no gap under it, square at the foot.
   *
   * The conversation sheets, at the owner's call (1 Oct): a panel that is
   * pulled up to fill the screen reads as a page arriving, and a page with a
   * strip of the app showing down both sides of it reads as a card that
   * stopped short.
   */
  flush?: boolean;
  /** A sheet that pulls up to fill the screen: the grip becomes its handle — see `SheetPull`. */
  pull?: SheetHandle;
}) {
  const grip = <View style={styles.grip} />;
  const sheet = (
    <Animated.View style={[styles.sheet, flush && styles.flushSheet, sheetStyle]}>
      {/* A grip is a promise that the sheet can be pulled down, so wherever it
          knows how to close, it is a handle — the whole strip it sits in, not
          the four points of bar. See `PullToClose`. */}
      {pull ? (
        <SizeGrip pull={pull} onClose={onClose}>
          {grip}
        </SizeGrip>
      ) : onClose ? (
        <PullToClose onClose={onClose} style={styles.handle}>
          {grip}
        </PullToClose>
      ) : (
        grip
      )}
      {/* Cleared for what is inside: a sheet opened over this one is not
          this one's handle. A conversation sheet gives it again, inside. */}
      <SheetPull.Provider value={null}>{children}</SheetPull.Provider>
    </Animated.View>
  );

  if (embedded) {
    return (
      <View style={[styles.embedded, flush && styles.flushFrame, { zIndex: layer }]}>
        {/* A scrim that closes nothing is not a button — a host that gives no
            `onClose` dims the app behind it and nothing more. */}
        {showScrim &&
          (onClose ? (
            <Pressable
              style={styles.scrim}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
            />
          ) : (
            <View style={styles.scrim} />
          ))}
        {sheet}
      </View>
    );
  }

  return (
    <Modal visible transparent animationType={animationType} onRequestClose={onClose}>
      <View style={[styles.root, flush && styles.flushFrame]}>
        <Pressable
          style={styles.scrim}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
        />
        {sheet}
      </View>
    </Modal>
  );
}

/**
 * The grip of a sheet that changes size: dragged, it follows the finger; tapped,
 * it fills the screen or gives it back.
 *
 * The tap is there for whoever cannot drag — a screen reader, a stiff thumb —
 * and is claimed only on release, so a drag that starts on it still drags.
 */
function SizeGrip({
  pull,
  onClose,
  children,
}: {
  pull: SheetHandle;
  onClose?: () => void;
  children: React.ReactNode;
}) {
  const { grab, full, toggle } = pull;
  const drag = React.useMemo(() => grab(onClose), [grab, onClose]);
  return (
    <View {...drag.panHandlers} style={styles.handle}>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={full ? 'Make the sheet smaller' : 'Fill the screen'}
        style={styles.sizeGrip}
      >
        {children}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: layout.sheetGutter, paddingBottom: space(1.5) },
  embedded: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    paddingHorizontal: layout.sheetGutter,
    paddingBottom: space(1.5),
  },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: color.modalScrim },
  sheet: {
    overflow: 'hidden',
    backgroundColor: color.card,
    borderRadius: radius.xl,
    paddingTop: layout.sheetTop,
    ...lift.float,
  },
  grip: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: color.line,
    marginBottom: layout.controlGap,
  },
  /** The grip's strip, up into the sheet's top padding: a target, same look. */
  handle: { marginTop: -8, paddingTop: 8 },
  /** The tap's target: the strip's whole width, not the bar's forty points. */
  sizeGrip: { alignSelf: 'stretch', alignItems: 'center' },
  flushFrame: { paddingHorizontal: 0, paddingBottom: 0 },
  flushSheet: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
});
