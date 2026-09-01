import React from 'react';
import { Dimensions, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { color, font, hairline, radius, type } from '../theme';

export type MenuItem = {
  key: string;
  label: string;
  emoji?: string;
  destructive?: boolean;
  onPress: () => void;
};

/** Where the popover was opened from, in window coordinates. */
type Anchor = { x: number; y: number; width: number; height: number };

const POPOVER_W = 240;
/** Roughly what a row costs, for deciding whether the menu opens up or down. */
const ROW_H = 44;
const EDGE = 12;

export function ThreeDotsMenu({
  items,
  /** `sm` for a menu sitting inside a card; `md` for a screen header. */
  size = 'md',
  label = 'More options',
}: {
  items: MenuItem[];
  size?: 'sm' | 'md';
  label?: string;
}) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = React.useState(false);
  /**
   * The button's place on screen, measured when the menu is opened.
   *
   * The popover used to be pinned to the top right of the window, which is
   * where the button happens to be when the menu belongs to a screen header
   * and nowhere near it for any other. Measuring means one menu can be used
   * wherever a thing needs managing.
   */
  const [anchor, setAnchor] = React.useState<Anchor | null>(null);
  const button = React.useRef<View>(null);

  if (!items || items.length === 0) return null;

  const dots = size === 'sm' ? 16 : 20;

  const show = () => {
    // Not every host measures — a test renderer does not — so the popover
    // falls back to the header corner rather than to nothing at all.
    button.current?.measureInWindow?.((x, y, width, height) =>
      setAnchor({ x, y, width, height }),
    );
    setOpen(true);
  };

  const handleSelect = (item: MenuItem) => {
    setOpen(false);
    setTimeout(() => {
      item.onPress();
    }, 50);
  };

  return (
    <View>
      <Pressable
        ref={button}
        onPress={show}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [
          styles.triggerBtn,
          size === 'sm' && styles.triggerBtnSm,
          pressed && styles.pressed,
        ]}
      >
        <Svg width={dots} height={dots} viewBox="0 0 24 24">
          <Circle cx="12" cy="5" r="2.2" fill={color.textDark} />
          <Circle cx="12" cy="12" r="2.2" fill={color.textDark} />
          <Circle cx="12" cy="19" r="2.2" fill={color.textDark} />
        </Svg>
      </Pressable>

      <Modal
        transparent
        visible={open}
        animationType="fade"
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
      >
        <Pressable
          style={styles.scrim}
          onPress={() => setOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Close menu"
        >
          <View style={[styles.popover, placeAt(anchor, items.length, insets.top)]}>
            {items.map((item, idx) => (
              <Pressable
                key={item.key}
                onPress={() => handleSelect(item)}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={({ pressed }) => [
                  styles.popoverItem,
                  idx < items.length - 1 && styles.itemBorder,
                  pressed && styles.pressedItem,
                ]}
              >
                {item.emoji && <Text style={styles.itemEmoji}>{item.emoji}</Text>}
                <Text
                  style={[
                    styles.itemLabel,
                    item.destructive && styles.destructiveLabel,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

/**
 * Where the popover sits, given the button it belongs to.
 *
 * Hung under the button and lined up with its right edge, which is the corner
 * a menu is read back from. It flips above when there is not room below, and
 * is held clear of both side edges — a menu half off the screen is a menu with
 * items nobody can read.
 */
function placeAt(anchor: Anchor | null, count: number, topInset: number) {
  const window = Dimensions.get('window');
  if (!anchor) return { top: topInset + 50, right: 16 };

  const height = count * ROW_H + 12;
  const below = anchor.y + anchor.height + 6;
  const above = anchor.y - height - 6;
  const top = below + height > window.height - EDGE && above > topInset ? above : below;

  const right = anchor.x + anchor.width;
  const left = Math.max(EDGE, Math.min(right - POPOVER_W, window.width - POPOVER_W - EDGE));

  return { top: Math.max(topInset + EDGE, top), left };
}

const styles = StyleSheet.create({
  triggerBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
  // Inside a card the button is one control among several, not the header's
  // one affordance, so it is drawn to the size of the row it sits in.
  triggerBtnSm: {
    width: 28,
    height: 28,
    borderColor: 'transparent',
    backgroundColor: '#eef2f7',
  },
  pressed: {
    opacity: 0.7,
  },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  popover: {
    position: 'absolute',
    width: POPOVER_W,
    backgroundColor: color.card,
    borderRadius: radius.lg,
    paddingVertical: 6,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 8,
    borderWidth: hairline.borderWidth,
    borderColor: color.line,
  },
  popoverItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  itemBorder: {
    borderBottomWidth: hairline.borderWidth,
    borderBottomColor: color.line,
  },
  pressedItem: {
    backgroundColor: color.surface,
  },
  itemEmoji: {
    fontSize: 16,
  },
  itemLabel: {
    ...type.body,
    fontSize: 14,
    fontFamily: font.medium,
    color: color.ink,
    flex: 1,
  },
  destructiveLabel: {
    color: color.overdue,
  },
});
