import React from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  PLACES_SUPPORTED,
  openPlaceSettings,
  placeAccess,
  requestPlaceAccess,
  type PlaceAccess,
} from '../places';
import { syncTriggers } from '../notify';
import { getState } from '../store';
import { color, font, radius, type } from '../theme';

/**
 * What the app is currently allowed to know about where you are.
 *
 * Stated rather than assumed, because the difference between the two granted
 * states is the difference between a trigger that fires and one that does not:
 * with foreground-only permission Android will not report a crossing while the
 * app is closed, which is every crossing that matters.
 *
 * It sits with the control that needs it rather than on one screen. A place
 * trigger can be built from the Triggers screen, from a trigger builder, or
 * from the question form's own "at a place" — and a fence armed from any of
 * them without background permission is the same silent failure: a trigger
 * that looks correct in every list and never once arrives.
 */
export function LocationAccess() {
  const [access, setAccess] = React.useState<PlaceAccess | null>(null);

  /**
   * Takes the new answer, and arms the fences the moment it becomes `ready`.
   *
   * Without this a permission granted here would sit unused until the next
   * cold start, because `syncGeofences` bails on anything short of `ready` and
   * nothing re-runs it when the answer changes.
   */
  const settle = React.useCallback((next: PlaceAccess) => {
    setAccess(next);
    if (next === 'ready') void syncTriggers(getState());
  }, []);

  React.useEffect(() => {
    let alive = true;
    void placeAccess().then((next) => alive && settle(next));

    // Granting "all the time" happens in Settings, outside the app — so the
    // answer changes while this screen is backgrounded, and re-reading it on
    // the way back is the only way to notice.
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void placeAccess().then((next) => alive && settle(next));
    });

    return () => {
      alive = false;
      sub.remove();
    };
  }, [settle]);

  // The browser says its own piece where the place controls are; repeating it
  // here would be the same sentence twice under one heading.
  if (!PLACES_SUPPORTED) return null;

  if (access === null) return null;
  if (access === 'ready') {
    return <Text style={styles.note}>Location is on, including in the background.</Text>;
  }

  /**
   * Ask, and fall through to Settings when asking cannot help.
   *
   * On Android 11 and up the background half is not grantable from a prompt at
   * all, so a request that comes back `foreground` is not a refusal — it is the
   * platform saying this has to happen somewhere else.
   */
  const grant = async () => {
    const next = await requestPlaceAccess();
    settle(next);
    if (next === 'foreground') await openPlaceSettings();
  };

  return (
    <Pressable onPress={() => void grant()} accessibilityRole="button" style={styles.grant}>
      <Text style={styles.grantText}>
        {access === 'foreground' ? 'Allow location all the time' : 'Allow location'}
      </Text>
      <Text style={styles.grantHint}>
        {access === 'foreground'
          ? 'Places are not being watched yet. This opens Settings — choose Permissions, then Location, then “Allow all the time”.'
          : 'Needed to recognise a place at all. Android asks twice: while using the app, then always.'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  note: { ...type.small, lineHeight: 18 },
  grant: {
    backgroundColor: color.primaryFixed,
    borderRadius: radius.md,
    padding: 14,
    gap: 4,
  },
  grantText: { ...type.body, fontFamily: font.semibold, color: color.primaryInk },
  grantHint: { ...type.small, fontSize: 12 },
});
