import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PendingEntryLocation } from '../lib/entryLocation';
import { MIN_ZOOM, PICK_ZOOM, STREET_ZOOM } from '../lib/tileMap';
import { CAN_LOCATE, findAddress, hereNow, nameOf, type Coords, type Found } from '../places';
import { color, layout, space, type } from '../theme';
import { ActionPill } from './ActionPill';
import { BottomSheet } from './BottomSheet';
import { LocationGlyph } from './LocationGlyph';
import { PillRow } from './PillRow';
import { TileMap } from './TileMap';
import { toast } from './Toast';
import { useKeyboardHeight } from './useKeyboardHeight';
import { VoiceField } from './VoiceField';

/** Where a map with nothing to go on opens: the whole world, the right way up. */
const WORLD: Coords = { latitude: 20, longitude: 0 };
/** The map's share of the uncovered screen, and the bounds it keeps to. */
const MAP_SHARE = 0.45;
const MAP_SHORTEST = space(40);
const MAP_TALLEST = space(90);
/** The geocoder is asked once the map has been still this long, not per frame. */
const NAME_AFTER_MS = 500;

const sameSpot = (a: Coords, b: Coords) => a.latitude === b.latitude && a.longitude === b.longitude;

/**
 * Choosing a place on a map — what "Pick a place" opens.
 *
 * A search box over a map with a pin at its centre, in the shape of the
 * owner's reference, Samsung's reminder: type a name or an address, or drag
 * the map until the pin is on it, or press the sight to go to where the phone
 * is. What the pin rests on is named under the map, and the tick takes it.
 *
 * It hands back a coordinate and a name, never a saved place. The form decides
 * whether that point is one the journal already keeps — see `PlaceField` — and
 * a new one is only written when its entry is, so leaving an entry unsaved
 * leaves no stray place behind.
 */
export function PlacePicker({
  start,
  onPick,
  onClose,
}: {
  /** Where to open: the place already on the entry, when there is one. */
  start?: Coords;
  onPick: (at: PendingEntryLocation) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height: viewport } = useWindowDimensions();
  const keyboard = useKeyboardHeight();

  const [center, setCenter] = React.useState<Coords>(start ?? WORLD);
  const [zoom, setZoom] = React.useState(start ? STREET_ZOOM : MIN_ZOOM);
  const [address, setAddress] = React.useState<string | null>(null);
  const [naming, setNaming] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [found, setFound] = React.useState<Found[]>([]);
  const [seeking, setSeeking] = React.useState(false);
  const [finding, setFinding] = React.useState(false);
  /** Once the map has been moved by hand, a late fix does not snatch it back. */
  const moved = React.useRef(!!start);
  /**
   * A search hit's own name, kept over what its coordinate geocodes back to:
   * "Cult Fit Indiranagar" beats the street number it stands on.
   */
  const given = React.useRef<Found | null>(null);
  const close = zoom >= PICK_ZOOM;

  const moveTo = (at: Coords, z: number) => {
    moved.current = true;
    setCenter(at);
    setZoom(z);
  };

  // Opens on the phone where nothing else says where to open.
  React.useEffect(() => {
    if (start || !CAN_LOCATE) return;
    let alive = true;
    setFinding(true);
    void hereNow().then((at) => {
      if (!alive) return;
      setFinding(false);
      if (at && !moved.current) {
        setCenter(at);
        setZoom(STREET_ZOOM);
      }
    });
    return () => {
      alive = false;
    };
  }, [start]);

  // Names what the pin rests on, once the map is still.
  React.useEffect(() => {
    const hit = given.current;
    if (hit && sameSpot(hit, center)) {
      setAddress(hit.address);
      setNaming(false);
      return;
    }
    given.current = null;
    setAddress(null);
    if (!close) {
      setNaming(false);
      return;
    }
    let alive = true;
    setNaming(true);
    const wait = setTimeout(() => {
      void nameOf(center).then((name) => {
        if (!alive) return;
        setAddress(name);
        setNaming(false);
      });
    }, NAME_AFTER_MS);
    return () => {
      alive = false;
      clearTimeout(wait);
    };
  }, [center, close]);

  const here = async () => {
    if (finding) return;
    setFinding(true);
    const at = await hereNow();
    setFinding(false);
    if (!at) {
      toast('No location fix. Allow location, then try again outdoors.');
      return;
    }
    moveTo({ latitude: at.latitude, longitude: at.longitude }, STREET_ZOOM);
  };

  const go = (hit: Found) => {
    given.current = hit;
    setFound([]);
    moveTo({ latitude: hit.latitude, longitude: hit.longitude }, STREET_ZOOM);
  };

  const search = async () => {
    const wanted = query.trim();
    if (wanted.length < 3 || seeking) return;
    setSeeking(true);
    const hits = await findAddress(wanted);
    setSeeking(false);
    if (hits.length === 0) {
      toast('Nothing found for that. Try a fuller address.');
      return;
    }
    // One answer is the answer; several are a choice to offer.
    if (hits.length === 1) go(hits[0]);
    else setFound(hits);
  };

  const pick = () =>
    onPick({
      latitude: center.latitude,
      longitude: center.longitude,
      ...(address ? { address } : {}),
    });

  const uncovered = Math.max(viewport - keyboard, MAP_SHORTEST);
  const mapHeight = Math.round(Math.min(MAP_TALLEST, Math.max(MAP_SHORTEST, uncovered * MAP_SHARE)));
  const spot =
    address ??
    (naming
      ? '…'
      : close
        ? `${center.latitude.toFixed(5)}, ${center.longitude.toFixed(5)}`
        : 'Zoom in on the place');

  return (
    <BottomSheet
      onClose={onClose}
      closeLabel="Close the map"
      sheetStyle={[
        styles.sheet,
        { paddingBottom: Math.max(insets.bottom, space(3)) + space(2), marginBottom: keyboard },
      ]}
    >
      <View style={styles.search}>
        <VoiceField
          value={query}
          onChangeText={(next) => {
            setQuery(next);
            if (found.length > 0) setFound([]);
          }}
          placeholder="Search a place or address"
          placeholderTextColor={color.inkFaint}
          returnKeyType="search"
          onSubmitEditing={() => void search()}
          accessibilityLabel="Search for a place"
          boxed
          rowStyle={styles.queryRow}
          style={styles.query}
        />
        {seeking && <ActivityIndicator color={color.inkFaint} />}
      </View>

      {found.length > 0 && (
        <ScrollView style={styles.found} keyboardShouldPersistTaps="handled">
          {found.map((hit, index) => (
            <Pressable
              key={`${index}:${hit.address}`}
              onPress={() => go(hit)}
              accessibilityRole="button"
              accessibilityLabel={`Go to ${hit.address}`}
              style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
            >
              <LocationGlyph size={16} tint={color.inkSoft} />
              <Text style={styles.hitText} numberOfLines={2}>
                {hit.address}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      <TileMap
        center={center}
        zoom={zoom}
        height={mapHeight}
        onChange={moveTo}
        onHere={CAN_LOCATE ? () => void here() : undefined}
        finding={finding}
      />

      <View style={styles.spot} accessibilityLiveRegion="polite">
        <LocationGlyph size={16} tint={color.primaryInk} />
        <Text style={styles.spotText} numberOfLines={2}>
          {spot}
        </Text>
      </View>

      <PillRow style={styles.pills}>
        <ActionPill kind="cancel" onPress={onClose} accessibilityLabel="Leave without a place" />
        <ActionPill
          onPress={pick}
          disabled={!close}
          accessibilityLabel={address ? `Put it at ${address}` : 'Put it here'}
          accessibilityHint={close ? undefined : 'Zoom in on the place first.'}
        />
      </PillRow>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: layout.pageGutter, gap: layout.controlGap },
  search: { flexDirection: 'row', alignItems: 'center', gap: layout.controlGap },
  queryRow: { flex: 1 },
  query: { ...type.body, color: color.ink },
  found: { flexGrow: 0, maxHeight: space(45) },
  hit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: layout.controlGap,
    paddingVertical: space(2),
  },
  hitText: { ...type.body, flex: 1, color: color.ink },
  spot: { flexDirection: 'row', alignItems: 'center', gap: layout.controlGap, minHeight: space(10) },
  spotText: { ...type.small, flex: 1, color: color.ink },
  pills: { paddingTop: 0 },
  pressed: { opacity: 0.75 },
});
