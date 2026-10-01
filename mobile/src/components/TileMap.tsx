import React from 'react';
import {
  Image,
  Linking,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageURISource,
} from 'react-native';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  TILE,
  dragged,
  pinchedZoom,
  spread,
  tilesAround,
} from '../lib/tileMap';
import type { Coords } from '../places';
import { color, hairline, lift, radius, space, type } from '../theme';
import { HereGlyph } from './HereGlyph';
import { LocationGlyph } from './LocationGlyph';
import { MinusGlyph } from './MinusGlyph';
import { PlusGlyph } from './PlusGlyph';

/**
 * Who is asking for the tiles. OpenStreetMap's tile policy turns away an app
 * that sends its HTTP library's default, so the product name stays fixed and
 * only the version may move.
 */
const AGENT = 'RA1Life/1.1 (us.raw1.personaltracker)';

/**
 * Native only. A browser sends its own User-Agent and a Referer, which is what
 * the policy asks of a web page — and a header on a web image turns it into a
 * fetch the tile server's CORS would have to allow.
 */
const tileSource = (uri: string): ImageURISource =>
  Platform.OS === 'web' ? { uri } : { uri, headers: { 'User-Agent': AGENT } };

const CREDIT_URL = 'https://www.openstreetmap.org/copyright';

/** The pin standing at the centre, and how far down its point is drawn. */
const PIN = space(9);
const PIN_TIP = 21 / 24;
/** A press that moved less than this was a tap, not a drag. */
const SLOP = 3;
/** One of the round buttons over the map. */
const BUTTON = space(9);

const REST = { dx: 0, dy: 0, scale: 1 };

/**
 * A map you drag under a fixed pin.
 *
 * The pin stays at the centre and the map moves, the way every phone's own
 * picker works: where the pin's point rests when the finger lifts is the
 * place. Two fingers pinch a step in or out; the buttons do the same for a
 * thumb and for a screen reader, which cannot drag.
 *
 * Controlled. It reports a new centre and zoom once a drag or pinch ends and
 * holds nothing between them, so the picker can move it too — to a search
 * hit, or to where the phone is.
 */
export function TileMap({
  center,
  zoom,
  height,
  onChange,
  onHere,
  finding = false,
}: {
  center: Coords;
  zoom: number;
  height: number;
  onChange: (center: Coords, zoom: number) => void;
  /** Absent where the device cannot say where it is: the button goes too. */
  onHere?: () => void;
  /** The phone is being asked where it is. */
  finding?: boolean;
}) {
  const [width, setWidth] = React.useState(0);
  const [drag, setDrag] = React.useState(REST);
  /** The latest of everything, for a responder made once. */
  const live = React.useRef({ center, zoom, onChange, drag });
  live.current = { center, zoom, onChange, drag };
  /** How far apart two fingers started, or 0 before a pinch. */
  const pinch = React.useRef(0);

  const responder = React.useMemo(() => {
    const show = (next: typeof REST) => {
      live.current.drag = next;
      setDrag(next);
    };
    const settle = () => {
      const { center: from, zoom: at, onChange: tell, drag: by } = live.current;
      pinch.current = 0;
      show(REST);
      if (Math.abs(by.dx) < SLOP && Math.abs(by.dy) < SLOP && by.scale === 1) return;
      tell(dragged(from, at, by.dx, by.dy), pinchedZoom(at, by.scale));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // The sheet around it would otherwise take a vertical drag as a scroll.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        pinch.current = 0;
      },
      onPanResponderMove: (event, gesture) => {
        const touches = event.nativeEvent.touches;
        const was = live.current.drag;
        if (touches.length >= 2) {
          const apart = spread(touches);
          if (!pinch.current) pinch.current = apart;
          show({ dx: was.dx, dy: was.dy, scale: apart / pinch.current });
        } else if (!pinch.current) {
          // Once pinched, a finger lifted early does not turn the rest into
          // a drag: the gesture's centre jumps when a touch leaves it.
          show({ dx: gesture.dx, dy: gesture.dy, scale: 1 });
        }
      },
      onPanResponderRelease: settle,
      onPanResponderTerminate: settle,
    });
  }, []);

  const view = drag.dx || drag.dy ? dragged(center, zoom, drag.dx, drag.dy) : center;
  const tiles = tilesAround(view, zoom, width, height);
  const step = (by: number) => onChange(center, Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom + by)));

  return (
    <View style={[styles.map, { height }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View
        {...responder.panHandlers}
        accessibilityRole="image"
        accessibilityLabel="Map. Drag it to put the pin on the place."
        style={[StyleSheet.absoluteFill, drag.scale !== 1 && { transform: [{ scale: drag.scale }] }]}
      >
        {tiles.map((tile) => (
          <Image
            key={tile.key}
            source={tileSource(tile.url)}
            style={[styles.tile, { left: tile.left, top: tile.top }]}
          />
        ))}
      </View>

      {width > 0 && (
        <View
          pointerEvents="none"
          style={[styles.pin, { left: width / 2 - PIN / 2, top: height / 2 - PIN * PIN_TIP }]}
        >
          <LocationGlyph size={PIN} tint={color.primaryInk} fill={color.primary} />
        </View>
      )}

      <View style={styles.controls}>
        <MapButton label="Zoom in" off={zoom >= MAX_ZOOM} onPress={() => step(1)}>
          <PlusGlyph size={18} tint={color.ink} />
        </MapButton>
        <MapButton label="Zoom out" off={zoom <= MIN_ZOOM} onPress={() => step(-1)}>
          <MinusGlyph size={18} tint={color.ink} />
        </MapButton>
        {onHere && (
          <MapButton
            label={finding ? 'Finding where you are' : 'Go to where I am'}
            off={finding}
            onPress={onHere}
          >
            <HereGlyph tint={finding ? color.primaryInk : color.ink} />
          </MapButton>
        )}
      </View>

      {/* Required wherever the tiles are shown, and never under a toggle. */}
      <Pressable
        onPress={() => void Linking.openURL(CREDIT_URL)}
        accessibilityRole="link"
        accessibilityLabel="Map data © OpenStreetMap contributors"
        style={styles.credit}
      >
        <Text style={styles.creditText}>© OpenStreetMap contributors</Text>
      </Pressable>
    </View>
  );
}

function MapButton({
  label,
  off,
  onPress,
  children,
}: {
  label: string;
  off: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.button, off && styles.off, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  map: { overflow: 'hidden', backgroundColor: color.sunken, borderRadius: radius.lg, ...hairline },
  tile: { position: 'absolute', width: TILE, height: TILE },
  pin: { position: 'absolute' },
  controls: { position: 'absolute', right: space(2), bottom: space(2), gap: space(2) },
  button: {
    width: BUTTON,
    height: BUTTON,
    borderRadius: BUTTON / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.card,
    ...hairline,
    ...lift.card,
  },
  credit: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    paddingHorizontal: space(1.5),
    borderTopRightRadius: radius.sm,
    backgroundColor: color.card,
  },
  creditText: { ...type.small, color: color.inkSoft },
  off: { opacity: 0.45 },
  pressed: { opacity: 0.75 },
});
