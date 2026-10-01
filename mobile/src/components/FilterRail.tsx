import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { color, radius } from '../theme';

/**
 * One row of chips, drawn as a single control rather than a line of loose
 * buttons.
 *
 * The chips slide inside a recessed track instead of floating over the card,
 * so a row that scrolls looks like a row that scrolls: the ground stays put
 * and only the selection moves along it. The hairline along the bottom says
 * how much of the row is still off-screen, and appears only when some of it
 * is — a scrollbar under a row that fits is a promise of more that isn't
 * there.
 *
 * Shared by the Questions filter strips and by the picker a question is filed
 * with, so choosing a category feels the same wherever you are doing it.
 *
 * `bare` drops the track and keeps the scrolling. The filing picker draws its
 * categories and tags that way — the owner's call: a tag is its word and its
 * icon with nothing behind it, and a grey track behind a row of them is a
 * background by another name. The hairline under the row still says when
 * some of it is off-screen.
 */
export function FilterRail({ children, bare = false }: { children: React.ReactNode; bare?: boolean }) {
  const [track, setTrack] = React.useState(0);
  const [content, setContent] = React.useState(0);
  const [offset, setOffset] = React.useState(0);

  const overflow = content - track;
  // A pixel or two of slack: sub-pixel measurements should not draw a bar.
  const scrolls = track > 0 && overflow > 2;
  const shown = scrolls ? Math.max(0.15, track / content) : 1;
  const along = scrolls ? Math.min(1, Math.max(0, offset / overflow)) : 0;

  return (
    <View style={[styles.rail, bare && styles.bare]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroller}
        contentContainerStyle={styles.strip}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onLayout={(e) => setTrack(e.nativeEvent.layout.width)}
        onContentSizeChange={(w) => setContent(w)}
        onScroll={(e) => setOffset(e.nativeEvent.contentOffset.x)}
      >
        {children}
      </ScrollView>

      {scrolls && (
        <View style={styles.bar}>
          <View
            style={[
              styles.thumb,
              { width: `${shown * 100}%`, left: `${along * (1 - shown) * 100}%` },
            ]}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    // The chips sit in the middle of whatever height the track is given. It is
    // usually its own content's, but where two rails share a row one of them
    // may be stretched to match the other.
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: color.sunken,
    paddingHorizontal: 4,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  /** No track: the chips on the card itself, still scrolling. */
  bare: { backgroundColor: 'transparent', borderRadius: 0, paddingHorizontal: 0 },
  /**
   * As tall as its chips and no taller.
   *
   * A sideways ScrollView grows to fill whatever height it is offered, and
   * inside a parent with no height of its own to give — the night's panel,
   * when it lived in the day's sideways canvas — it swelled into a grey slab
   * several screens tall. Pinned here, so no host can stretch it.
   */
  scroller: { flexGrow: 0 },
  strip: {
    gap: 6,
    paddingHorizontal: 2,
    alignItems: 'center',
  },
  bar: {
    height: 2,
    marginHorizontal: 16,
    marginBottom: 3,
    borderRadius: radius.full,
    backgroundColor: color.line,
  },
  thumb: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: radius.full,
    backgroundColor: color.inkFaint,
  },
});
